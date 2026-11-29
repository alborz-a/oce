/** Words-and-length rule for the caption of a file send in project and group chats. */
const MIN_WORDS = 2;
const MIN_CHARS = 8;
// Emoji, joiners, variation selectors and flags carry no wording; ZWNJ/ZWJ never count as characters.
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}]/gu;
const JOINERS = /[\u200c\u200d\ufe0f]/g;

export function isCaptionValid(raw: string): boolean {
  const text = raw.replace(EMOJI, ' ').replace(JOINERS, '').trim();
  if (!text) return false;
  const words = text.split(/\s+/).filter(Boolean);
  const chars = text.replace(/\s/g, '').length;
  return words.length >= MIN_WORDS && chars >= MIN_CHARS;
}

/** Every room kind but a DM requires a caption on a file send; an unknown kind counts as required. */
export function captionRequiredFor(kind: string | null | undefined): boolean {
  return kind !== 'dm';
}

export const CAPTION_HINT = 'برای ارسال فایل، یک توضیح حداقل دو کلمه‌ای و دست‌کم هشت حرف بنویسید';
