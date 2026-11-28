"""Caption rule for files sent in project/group chat."""

import unicodedata

CAPTION_ERROR = "برای ارسال فایل باید توضیح بنویسید: دست‌کم دو کلمه و هشت حرف."


def caption_ok(text: str | None) -> bool:
    """Caption rule for files in project/group chat: >=2 words (whitespace split, ZWNJ is not a space)
    and >=8 non-space chars; emoji, symbols and format chars (ZWNJ/ZWJ/selectors) do not count."""
    t = (text or "").strip()
    words = [w for w in t.split() if any(c.isalnum() for c in w)]
    chars = sum(1 for c in t if not c.isspace() and unicodedata.category(c) not in ("So", "Sk", "Cf", "Mn"))
    return len(words) >= 2 and chars >= 8
