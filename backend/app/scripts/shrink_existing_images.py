"""Shrink every stored image in place (bucket + local disk), keeping the original in the bucket first.

``python -m app.scripts.shrink_existing_images [--apply] [--prefix P] [--limit N] --ledger FILE --backup-dir DIR``

Per object: read, sha256, shrink (same format, so same path and extension stay true); if smaller, save the original to
``--backup-dir`` (outside the bucket) with a sha256 manifest line, verify it, write the new bytes, verify, update the
stored sizes. Resumable: the ledger lists finished keys, and an existing backup is never overwritten (it is the source
on a retry). Any backup or write error, or the free-space floor, stops the run. ``--restore KEY`` puts an original back.
Without ``--apply`` nothing is written.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from sqlalchemy import create_engine, text

from app.config import get_settings
from app.core.image_shrink import shrink_image
from app.modules.documents.object_store import IMPORTED_KEY_PREFIX, IMPORTED_LOCAL_PREFIX, S3_PATH_PREFIX

BACKUP = "orig-images-20261129/"  # excluded from listing (older runs)
EXTS = (".jpg", ".jpeg", ".png", ".webp")
LOCAL_ROOTS = ("/data/photos", "/data/uploads", "/data/projects")
# thumbnails are regenerable derivatives; the mizito dir is the bucket mounted read-only (covered as bucket keys)
LOCAL_SKIP = ("/data/photos/mizito", "/data/photos/thumbs")

cfg = get_settings()
s3 = boto3.client(
    "s3",
    endpoint_url=cfg.s3_endpoint,
    aws_access_key_id=cfg.s3_access_key,
    aws_secret_access_key=cfg.s3_secret_key,
    region_name=cfg.s3_region,
    config=Config(retries={"max_attempts": 12, "mode": "adaptive"}, connect_timeout=20, read_timeout=120),
)
BUCKET = cfg.s3_bucket
APP_PREFIX = (cfg.s3_key_prefix or "").strip("/")
APP_PREFIX = APP_PREFIX + "/" if APP_PREFIX else ""
IMPORTED = IMPORTED_KEY_PREFIX.strip("/") + "/"
lock = threading.Lock()
stop = threading.Event()


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def head(key: str) -> dict | None:
    try:
        return s3.head_object(Bucket=BUCKET, Key=key)
    except ClientError as exc:
        if exc.response["ResponseMetadata"]["HTTPStatusCode"] == 404:
            return None
        raise


def get(key: str) -> bytes:
    return s3.get_object(Bucket=BUCKET, Key=key)["Body"].read()


def db_paths(key: str) -> list[str]:
    """Every ``file_path`` spelling the app stores for a bucket key."""
    out = []
    if key.startswith(IMPORTED):
        out.append(IMPORTED_LOCAL_PREFIX + key[len(IMPORTED) :])
    if key.startswith(APP_PREFIX):
        out.append(S3_PATH_PREFIX + key[len(APP_PREFIX) :])
    return out


class Run:
    def __init__(self, apply: bool, ledger: Path, backup_dir: Path, keep_free: int) -> None:
        self.apply, self.ledger = apply, ledger
        self.backup_dir, self.keep_free = backup_dir, keep_free
        self.no_backup = False
        self.done: set[str] = set()
        if apply and ledger.exists():
            self.done = {json.loads(x)["key"] for x in ledger.read_text().splitlines() if x.strip()}
        self.db = create_engine(os.environ["DATABASE_SYNC_URL"], pool_size=8)
        self.stats = {"seen": 0, "changed": 0, "kept": 0, "unreadable": 0, "before": 0, "after": 0}

    def record(self, rec: dict) -> None:
        with lock:
            self.stats["seen"] += 1
            self.stats[rec["status"]] += 1
            self.stats["before"] += rec.get("size_before", 0)
            self.stats["after"] += rec.get("size_after", rec.get("size_before", 0))
            if self.apply:
                with self.ledger.open("a") as fh:
                    fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
            if self.stats["seen"] % 200 == 0:
                print(json.dumps(self.stats), flush=True)

    def set_size(self, paths: list[str], size: int) -> None:
        with self.db.begin() as c:
            for p in paths:
                args = {"s": size, "p": p}
                c.execute(text("update oe_documents_document set file_size=:s where file_path=:p"), args)
                c.execute(
                    text(
                        "update oe_file_version set file_size=:s where file_id::text in ("
                        "select id::text from oe_documents_document where file_path=:p union all "
                        "select id::text from oe_documents_photo where file_path=:p)"
                    ),
                    args,
                )

    def save_original(self, key: str, data: bytes) -> None:
        """Original goes to disk, outside the bucket, with its sha256 in the manifest, before anything is overwritten."""
        if self.no_backup:  # owner order 2026-11-29: no backup for the imported run
            return
        dst = self.backup_dir / key
        if not dst.exists():
            self.backup_dir.mkdir(parents=True, exist_ok=True)
            if shutil.disk_usage(self.backup_dir).free - len(data) < self.keep_free:
                raise RuntimeError("backup disk reached the free-space floor")
            dst.parent.mkdir(parents=True, exist_ok=True)
            tmp = dst.with_name(dst.name + ".part")
            tmp.write_bytes(data)
            os.replace(tmp, dst)
        if sha(dst.read_bytes()) != sha(data):
            raise RuntimeError(f"backup sha mismatch: {key}")
        with lock, (self.backup_dir / "manifest.sha256").open("a") as fh:
            fh.write(f"{sha(data)}  {key}\n")

    def original(self, key: str) -> bytes | None:
        f = self.backup_dir / key
        return f.read_bytes() if f.exists() else None

    def restore(self, key: str) -> None:
        data = self.original(key)
        if data is None:
            raise RuntimeError(f"no backup for {key}")
        if key.startswith("local/"):
            path = key[len("local") :]
            f = Path(path)
            tmp = f.with_name(f.name + ".shrink.tmp")
            tmp.write_bytes(data)
            os.chmod(tmp, f.stat().st_mode)
            os.replace(tmp, f)
            self.set_size([path], len(data))
        else:
            meta = head(key)
            s3.put_object(
                Bucket=BUCKET, Key=key, Body=data,
                ContentType=meta.get("ContentType") or "application/octet-stream", Metadata=meta.get("Metadata") or {},
            )
            self.set_size(db_paths(key), len(data))
        print(f"restored {key} sha256={sha(data)}", flush=True)

    def bucket_object(self, key: str) -> None:
        saved = self.original(key)  # a crashed run left it: always shrink from the original
        data = get(key) if saved is None else saved
        out, fmt = shrink_image(data, allow_png_to_jpeg=False)
        rec = {"key": key, "sha256_before": sha(data), "size_before": len(data)}
        if fmt is None:
            if saved is not None and self.apply:  # live object is the original or the shrunk one
                self.set_size(db_paths(key), head(key)["ContentLength"])
            return self.record({**rec, "status": "kept"})
        rec.update(sha256_after=sha(out), size_after=len(out), status="changed")
        if self.apply:
            meta = head(key)
            if saved is None and meta["ContentLength"] != len(data):
                raise RuntimeError(f"object changed while reading: {key}")
            self.save_original(key, data)
            s3.put_object(
                Bucket=BUCKET, Key=key, Body=out,
                ContentType=meta.get("ContentType") or "application/octet-stream", Metadata=meta.get("Metadata") or {},
            )
            if head(key)["ContentLength"] != len(out):
                raise RuntimeError(f"written size mismatch: {key}")
            self.set_size(db_paths(key), len(out))
        self.record(rec)

    def local_file(self, path: str) -> None:
        key = "local" + path
        f = Path(path)
        saved = self.original(key)
        data = f.read_bytes() if saved is None else saved
        out, fmt = shrink_image(data, allow_png_to_jpeg=False)
        rec = {"key": key, "sha256_before": sha(data), "size_before": len(data)}
        if fmt is None:
            return self.record({**rec, "status": "kept"})
        rec.update(sha256_after=sha(out), size_after=len(out), status="changed")
        if self.apply:
            self.save_original(key, data)
            tmp = f.with_name(f.name + ".shrink.tmp")
            tmp.write_bytes(out)
            os.chmod(tmp, f.stat().st_mode)
            os.replace(tmp, f)
            self.set_size([path], len(out))
        self.record(rec)

    def guard(self, fn, item: str) -> None:  # type: ignore[no-untyped-def]
        for attempt in range(1, 11):
            if stop.is_set():
                return
            try:
                return fn(item)
            except Exception as exc:  # noqa: BLE001 - first real failure stops everything; the ledger makes a rerun safe
                if "(429)" in str(exc) and attempt < 10:  # bucket rate limit: wait and retry this object
                    stop.wait(30 * attempt)
                    continue
                stop.set()
                print(f"STOP {item}: {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
                return


def bucket_keys(prefix: str):  # type: ignore[no-untyped-def]
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix=prefix):
        for obj in page.get("Contents", []):
            k = obj["Key"]
            if k.lower().endswith(EXTS) and not k.startswith((BACKUP, "backups/")) and "_thumbs/" not in k:
                yield k


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--prefix", action="append", help="bucket prefix; default: imported + app prefixes")
    ap.add_argument("--no-local", action="store_true")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--ledger", type=Path, required=True)
    ap.add_argument("--backup-dir", type=Path, required=True)
    ap.add_argument("--keep-free-gb", type=float, default=8)
    ap.add_argument("--no-backup", action="store_true", help="overwrite without keeping the original")
    ap.add_argument("--no-bucket", action="store_true")
    ap.add_argument("--skip", action="append", default=[], help="leave out keys containing this text")
    ap.add_argument("--restore", action="append", help="ledger key to put back from the backup dir")
    a = ap.parse_args()
    run = Run(a.apply, a.ledger, a.backup_dir, int(a.keep_free_gb * 1e9))
    run.no_backup = a.no_backup
    if a.restore:
        for key in a.restore:
            run.restore(key)
        return 0
    prefixes = a.prefix or [IMPORTED, APP_PREFIX + "projects/"]

    jobs: list = []
    if not a.no_local:
        for root in LOCAL_ROOTS:
            for d, dirs, files in os.walk(root):
                dirs[:] = [x for x in dirs if os.path.join(d, x) not in LOCAL_SKIP]
                jobs += [
                    (run.local_file, os.path.join(d, n))
                    for n in files
                    if n.lower().endswith(EXTS) and "local" + os.path.join(d, n) not in run.done
                ]
    for prefix in [] if a.no_bucket else prefixes:
        jobs += [(run.bucket_object, k) for k in bucket_keys(prefix) if k not in run.done]
        print(f"listed {prefix}: queue {len(jobs)}", flush=True)
    jobs = [j for j in jobs if not any(x in j[1] for x in a.skip)]
    if a.limit:
        jobs = jobs[: a.limit]
    with ThreadPoolExecutor(a.workers) as pool:
        for _ in pool.map(lambda j: run.guard(*j), jobs):
            pass
    print("FINAL " + json.dumps({**run.stats, "queued": len(jobs), "stopped": stop.is_set()}), flush=True)
    return 1 if stop.is_set() else 0


if __name__ == "__main__":
    sys.exit(main())
