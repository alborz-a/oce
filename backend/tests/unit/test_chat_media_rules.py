"""Caption rule for chat files and the on-upload image shrink."""
from io import BytesIO

import pytest
from PIL import Image

from app.core.image_shrink import MAX_SIDE, shrink_image
from app.modules.team_chat.caption import caption_ok


@pytest.mark.parametrize(
    "text,ok",
    [
        ("نقشه طبقه دوم", True),
        ("سلام", False),
        ("", False),
        (None, False),
        ("😀😀😀 😀😀😀😀", False),
        ("ab cd", False),
        ("می‌خواهم دیدن", True),  # ZWNJ is not a space: 2 words
        ("می‌خواهم", False),  # one word despite ZWNJ
        ("عکس 😀😀😀😀😀😀", False),
        ("ab ❤️ cd efgh", True),
        ("  Site photo west wall  ", True),
    ],
)
def test_caption_ok(text, ok):
    assert caption_ok(text) is ok


def _img(fmt, size, mode="RGB", **kw):
    b = BytesIO()
    im = Image.effect_noise(size, 80).convert(mode) if mode != "RGBA" else Image.new("RGBA", size, (1, 2, 3, 128))
    im.save(b, fmt, **kw)
    return b.getvalue()


def test_large_jpeg_shrinks_to_1280():
    data = _img("JPEG", (3000, 2000), quality=95)
    out, fmt = shrink_image(data)
    assert fmt == "JPEG" and len(out) < len(data)
    assert max(Image.open(BytesIO(out)).size) == MAX_SIDE


def test_small_image_never_upscaled():
    out, _ = shrink_image(_img("JPEG", (400, 300), quality=98))
    assert max(Image.open(BytesIO(out)).size) <= 400


def test_exif_orientation_applied_and_stripped():
    im = Image.effect_noise((2000, 1000), 80).convert("RGB")
    ex = Image.Exif()
    ex[0x0112] = 6  # rotate 90
    b = BytesIO()
    im.save(b, "JPEG", exif=ex, quality=95)
    out, _ = shrink_image(b.getvalue())
    r = Image.open(BytesIO(out))
    assert r.size[1] > r.size[0] and not r.getexif()


def test_png_alpha_kept_png_rgb_becomes_jpeg():
    assert shrink_image(_img("PNG", (2000, 1500), "RGBA"))[1] in ("PNG", None)
    out, fmt = shrink_image(_img("PNG", (2000, 1500)))
    assert fmt == "JPEG" and Image.open(BytesIO(out)).format == "JPEG"


def test_gif_and_garbage_untouched():
    b = BytesIO()
    Image.new("RGB", (2000, 2000)).save(b, "GIF")
    assert shrink_image(b.getvalue()) == (b.getvalue(), None)
    assert shrink_image(b"not an image") == (b"not an image", None)


def test_over_pixel_cap_keeps_original(monkeypatch):
    from app.core import image_shrink

    monkeypatch.setattr(image_shrink, "MAX_PIXELS", 100)
    data = _img("JPEG", (400, 300))
    assert shrink_image(data) == (data, None)


def test_every_multipart_route_shrinks_and_keeps_name_and_exif_source():
    from fastapi import FastAPI, File, UploadFile
    from fastapi.testclient import TestClient

    from app.core.image_shrink import install_upload_shrink

    install_upload_shrink()
    app = FastAPI()

    @app.post("/u")
    async def u(file: UploadFile = File(...)):
        body = await file.read()
        return {"n": file.filename, "len": len(body), "size": file.size, "orig": len(getattr(file, "original", b""))}

    c = TestClient(app)
    for fmt, name, mime in (("JPEG", "a.jpg", "image/jpeg"), ("PNG", "a.png", "image/png")):
        data = _img(fmt, (3000, 2000))
        r = c.post("/u", files={"file": (name, data, mime)}).json()
        assert r["n"] == name and r["len"] == r["size"] < len(data) and r["orig"] == len(data)
    r = c.post("/u", files={"file": ("a.txt", b"hello" * 100, "text/plain")}).json()
    assert r == {"n": "a.txt", "len": 500, "size": 500, "orig": 0}
