"""Caption rule for files sent in project/group chat (mirrors frontend lib/captionRule.ts and gw lib/caption.js)."""

import re
import unicodedata

CAPTION_ERROR = "برای ارسال فایل باید توضیح بنویسید: دست‌کم دو کلمه و هشت حرف."
_JOINERS = re.compile("[\u200c\u200d\ufe0f]")


def caption_ok(text: str | None) -> bool:
    """>=2 words (whitespace split; ZWNJ is not a space) and >=8 non-space chars; emoji/symbols do not count."""
    t = "".join(" " if unicodedata.category(c) in ("So", "Sk") else c for c in (text or ""))
    t = _JOINERS.sub("", t).strip()
    return len(t.split()) >= 2 and len("".join(t.split())) >= 8
