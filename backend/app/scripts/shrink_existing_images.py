"""Shrink every stored image in place (bucket + local disk), keeping the original in the bucket first.

``python -m app.scripts.shrink_existing_images [--apply] [--prefix P] [--limit N] [--workers 4] --ledger FILE``

Per object: read, sha256, shrink (same format, so same path and extension stay true); if smaller, copy the original to
``orig-images-20261129/``, verify the copy's size, write the new bytes, verify, update the stored sizes. Resumable: the
ledger lists finished keys, and an existing backup is never overwritten (it is the source on a retry). Any backup or
write error stops the run. Without ``--apply`` nothing is written.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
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

BACKUP = "orig-images-20261129/"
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
    config=Config(retries={"max_attempts": 5, "mode": "standard"}, connect_timeout=20, read_timeout=120),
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
    def __init__(self, apply: bool, ledger: Path) -> None:
        self.apply, self.ledger = apply, ledger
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

    def bucket_object(self, key: str) -> None:
        backup = BACKUP + key
        had = head(backup)
        data = get(backup if had else key)
        out, fmt = shrink_image(data, allow_png_to_jpeg=False)
        rec = {"key": key, "sha256_before": sha(data), "size_before": len(data)}
        if fmt is None:
            if had and self.apply:  # earlier run saved the original, so the live object must equal it or the shrunk one
                self.set_size(db_paths(key), head(key)["ContentLength"])
            return self.record({**rec, "status": "kept"})
        rec.update(sha256_after=sha(out), size_after=len(out), status="changed")
        if self.apply:
            meta = head(key)
            if not had:
                if meta["ContentLength"] != len(data):
                    raise RuntimeError(f"object changed while reading: {key}")
                s3.copy_object(Bucket=BUCKET, Key=backup, CopySource={"Bucket": BUCKET, "Key": key})
                if head(backup)["ContentLength"] != len(data):
                    raise RuntimeError(f"backup size mismatch: {key}")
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
        backup = BACKUP + key
        f = Path(path)
        had = head(backup)
        data = get(backup) if had else f.read_bytes()
        out, fmt = shrink_image(data, allow_png_to_jpeg=False)
        rec = {"key": key, "sha256_before": sha(data), "size_before": len(data)}
        if fmt is None:
            return self.record({**rec, "status": "kept"})
        rec.update(sha256_after=sha(out), size_after=len(out), status="changed")
        if self.apply:
            if not had:
                s3.put_object(Bucket=BUCKET, Key=backup, Body=data)
                if sha(get(backup)) != rec["sha256_before"]:
                    raise RuntimeError(f"backup sha mismatch: {path}")
            tmp = f.with_name(f.name + ".shrink.tmp")
            tmp.write_bytes(out)
            os.chmod(tmp, f.stat().st_mode)
            os.replace(tmp, f)
            self.set_size([path], len(out))
        self.record(rec)

    def guard(self, fn, item: str) -> None:  # type: ignore[no-untyped-def]
        if stop.is_set():
            return
        try:
            fn(item)
        except Exception as exc:  # noqa: BLE001 - first failure stops everything; the ledger makes a rerun safe
            stop.set()
            print(f"STOP {item}: {type(exc).__name__}: {exc}", file=sys.stderr, flush=True)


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
    a = ap.parse_args()
    run = Run(a.apply, a.ledger)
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
    for prefix in prefixes:
        jobs += [(run.bucket_object, k) for k in bucket_keys(prefix) if k not in run.done]
        print(f"listed {prefix}: queue {len(jobs)}", flush=True)
    if a.limit:
        jobs = jobs[: a.limit]
    with ThreadPoolExecutor(a.workers) as pool:
        for _ in pool.map(lambda j: run.guard(*j), jobs):
            pass
    print("FINAL " + json.dumps({**run.stats, "queued": len(jobs), "stopped": stop.is_set()}), flush=True)
    return 1 if stop.is_set() else 0


if __name__ == "__main__":
    sys.exit(main())
