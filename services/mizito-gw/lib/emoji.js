// Emoji picker (emoji-picker-element inside a_.js): data comes from this gateway (overrides/emoji/data.json, emoji-picker-element-data 1.6.0, en/emojibase), never from a CDN;
// the picker texts are Farsi. Also fixes "show more" of completed-task search results, which the client sent without the completed filter.
const CDN='https://cdn.jsdelivr.net/npm/emoji-picker-element-data@^1/en/emojibase/data.json';
const I18N=/\{categoriesLabel:"Categories",[\s\S]*?flags:"Flags"\}\}/;
const FA='{categoriesLabel:"دسته‌ها",emojiUnsupportedMessage:"مرورگر شما از ایموجی رنگی پشتیبانی نمی‌کند.",favoritesLabel:"پرکاربردها",loadingMessage:"در حال بارگذاری…",networkErrorMessage:"بارگذاری ایموجی‌ها انجام نشد. صفحه را دوباره باز کنید.",regionLabel:"انتخاب ایموجی",searchDescription:"وقتی نتیجه‌ای هست، با کلیدهای بالا و پایین انتخاب کنید و با اینتر تأیید کنید.",searchLabel:"جستجو (به انگلیسی)",searchResultsLabel:"نتایج جستجو",skinToneDescription:"وقتی باز است، با کلیدهای بالا و پایین انتخاب کنید و با اینتر تأیید کنید.",skinToneLabel:"انتخاب رنگ پوست (فعلی: {skinTone})",skinTonesLabel:"رنگ‌های پوست",skinTones:["پیش‌فرض","روشن","نیمه‌روشن","متوسط","نیمه‌تیره","تیره"],categories:{custom:"سفارشی","smileys-emotion":"لبخند و احساسات","people-body":"آدم‌ها و بدن","animals-nature":"حیوانات و طبیعت","food-drink":"غذا و نوشیدنی","travel-places":"سفر و مکان‌ها",activities:"فعالیت‌ها",objects:"اشیا",symbols:"نمادها",flags:"پرچم‌ها"}}';
const DONE_MORE='b.task_searching_completed=!0,h.loadUpcoming(u,null,a).then(';
function patch(s,base){if(s.indexOf(CDN)>=0)s=s.split(CDN).join(base+'/emoji-data.json');if(I18N.test(s))s=s.replace(I18N,()=>FA);
  if(s.indexOf(DONE_MORE)>=0)s=s.replace(DONE_MORE,'b.task_searching_completed=!0,h.loadUpcoming(u,{done_status:!0,completed:!0},a).then(');return s}
// Apple art PNGs (picker grid, nav, sent emoji) are not in the mirror: answer each with an SVG holding the native glyph (system emoji font), no art files shipped.
const ART=/^\/assets\/img\/emoji\/img\/apple\/img-apple-64\/([0-9a-f]{2,6}(?:-[0-9a-f]{2,6}){0,9})\.png$/;
function glyphSvg(p){const m=ART.exec(p);if(!m)return null;let g;try{g=String.fromCodePoint(...m[1].split('-').map(h=>parseInt(h,16)))}catch(e){return null}
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="32" y="50" font-size="48" text-anchor="middle" font-family="Noto Color Emoji,Apple Color Emoji,Segoe UI Emoji,sans-serif">'+g+'</text></svg>'}
module.exports={patch,CDN,glyphSvg};
