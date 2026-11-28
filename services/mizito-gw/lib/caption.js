// Caption rule for files in project/group rooms; mirrors backend team_chat/caption.py and frontend captionRule.ts.
const EMOJI=/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}]/gu,JOIN=/[\u200c\u200d\ufe0f]/g;
const MSG='برای ارسال فایل باید توضیح بنویسید: دست‌کم دو کلمه و هشت حرف.';
function ok(raw){const t=String(raw||'').replace(EMOJI,' ').replace(JOIN,'').trim();return t.split(/\s+/).filter(Boolean).length>=2&&t.replace(/\s/g,'').length>=8}
const required=kind=>kind==='project'||kind==='group';
module.exports={ok,required,MSG};
