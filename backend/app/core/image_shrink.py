"""Shrink every uploaded photo (long side 1280, quality 75) with the already-installed Pillow."""

from __future__ import annotations

import asyncio
import logging
from io import BytesIO

logger = logging.getLogger(__name__)

MAX_SIDE = 1280
QUALITY = 75
MAX_PIXELS = 64 * 1024 * 1024  # same cap as documents.service.MAX_PHOTO_PIXELS; above it the original is kept


def shrink_image(data: bytes, *, allow_png_to_jpeg: bool = True) -> tuple[bytes, str | None]:
    """Return ``(bytes, format)``; ``format`` is the output format ("JPEG"/"PNG"/"WEBP") or ``None`` when unchanged.

    EXIF-rotates then drops all metadata, caps the long side at ``MAX_SIDE`` (never upscales), skips animated or
    non-JPEG/PNG/WEBP images, keeps PNG when it has alpha (or when ``allow_png_to_jpeg`` is false), and returns the
    original bytes unless the result is strictly smaller. Never raises: any decoder problem keeps the original.
    """
    try:
        from PIL import Image, ImageOps

        with Image.open(BytesIO(data)) as img:
            fmt = img.format
            if fmt not in ("JPEG", "PNG", "WEBP") or getattr(img, "is_animated", False):
                return data, None
            if img.width * img.height > MAX_PIXELS:
                return data, None
            img.draft("RGB", (MAX_SIDE, MAX_SIDE))  # cheap DCT downscale for big JPEGs, never below the target
            img.load()
            icc = img.info.get("icc_profile") if img.mode in ("RGB", "RGBA") else None  # keep Display P3 colours
            img = ImageOps.exif_transpose(img)
            img.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)  # shrinks only, never upscales
            has_alpha = img.mode in ("RGBA", "LA", "PA") or "transparency" in img.info
            out_fmt = "JPEG" if (fmt == "PNG" and not has_alpha and allow_png_to_jpeg) else fmt
            out = BytesIO()
            if out_fmt == "JPEG":
                img.convert("RGB").save(out, "JPEG", quality=QUALITY, optimize=True, icc_profile=icc)
            elif out_fmt == "PNG":
                img.save(out, "PNG", optimize=True, icc_profile=icc)
            else:
                img.save(out, "WEBP", quality=QUALITY, icc_profile=icc)
            if out.tell() >= len(data):
                return data, None
            return out.getvalue(), out_fmt
    except Exception:  # noqa: BLE001 - never block an upload over an optimisation
        logger.warning("Could not shrink image; storing it unchanged")
        return data, None


_MAGIC = (b"\xff\xd8\xff", b"\x89PNG\r\n", b"RIFF")


async def _shrink_part(part) -> None:  # type: ignore[no-untyped-def]
    """Shrink one multipart image in place, same format, so the declared name and mime stay true."""
    head = await part.read(12)
    await part.seek(0)
    if not head.startswith(_MAGIC):
        return
    data = await part.read()
    out, fmt = await asyncio.to_thread(shrink_image, data, allow_png_to_jpeg=False)
    if fmt is not None:
        part.file.seek(0)
        part.file.write(out)
        part.file.truncate()
        part.size = len(out)
        part.original = data  # EXIF (GPS, capture time) is read from here, never stored
    await part.seek(0)


def install_upload_shrink() -> None:
    """Every multipart upload of every route passes this parser: the one choke point for "compress everywhere"."""
    from starlette.datastructures import UploadFile
    from starlette.formparsers import MultiPartParser

    if getattr(MultiPartParser.parse, "_shrinks", False):
        return
    original = MultiPartParser.parse

    async def parse(self):  # type: ignore[no-untyped-def]
        form = await original(self)
        for _, value in form.multi_items():
            if isinstance(value, UploadFile):
                await _shrink_part(value)
        return form

    parse._shrinks = True  # type: ignore[attr-defined]
    MultiPartParser.parse = parse
