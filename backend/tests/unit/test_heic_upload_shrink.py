from io import BytesIO

import pytest
from PIL import Image
from starlette.datastructures import Headers, UploadFile

from app.core import image_shrink

pillow_heif = pytest.importorskip("pillow_heif")


async def test_heic_part_becomes_a_small_jpeg_with_matching_name_and_mime():
    pillow_heif.register_heif_opener()
    raw = BytesIO()
    Image.new("RGB", (3000, 2000), "red").save(raw, "HEIF")
    raw.seek(0)
    part = UploadFile(raw, filename="IMG_1.HEIC", headers=Headers({"content-type": "image/heic"}))
    await image_shrink._shrink_part(part)
    out = Image.open(BytesIO(await part.read()))
    assert (out.format, out.size) == ("JPEG", (1280, 853))
    assert (part.filename, part.content_type) == ("IMG_1.jpg", "image/jpeg")
