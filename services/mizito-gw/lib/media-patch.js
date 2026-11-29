// Client patches for the caption rule (files in every non-DM chat): the served uploader had no caption box for multi send,
// auto-sent picked files before a caption could be typed, and swallowed the gateway's {error} answer.
const rsOk="function(s){var t=String(s||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\u200c\\u200d\\ufe0f]/gu,' ').trim();return t.split(/\\s+/).filter(Boolean).length>=2&&t.replace(/\\s/g,'').length>=8}";
const HINT='توضیح لازم است: دست‌کم دو کلمه و هشت حرف.';
const JS=[
  ['safeExtendObject(e,{file:d,multi:!0,showCaption:!0}),o.showUploader(a,e)','safeExtendObject(e,{file:d,multi:!0,showCaption:!0,rsNeed:!!(b.dialog&&b.dialog.is_group)}),o.showUploader(a,e)'],
  ['return!f.fromDropzone||!f.showCaption||1!==r.length||!r[0].src||(v=!1),k(r,!!f.showCaption,{initialCaption:f.initialCaption||"",','return!f.fromDropzone||!f.showCaption||1!==r.length||!r[0].src||(v=!1),f.rsNeed&&(v=!1),k(r,!!f.showCaption,{rsNeed:!!f.rsNeed,initialCaption:f.initialCaption||"",'],
  ['b.previews=a||[],b.caption=e.initialCaption||"",b.showCaption=!!d,','b.previews=a||[],b.caption=e.initialCaption||"",b.showCaption=!!d,b.rsNeed=!!e.rsNeed,b.rsMissing=function(){return b.rsNeed&&!('+rsOk+')(b.caption)},'],
  ['b.send=function(){if(!b.uploading&&','b.send=function(){if(!b.rsMissing()&&!b.uploading&&'],
  // several files: every message carries the caption (the rule is per message)
  ['const b=g.message,d=g.mention;var c=100;angular.forEach(a,function(a){var e={message:"",media:a,file_last_message:b,mention:d};','const rsCap=b||"",rsRest=g.message===rsCap?"":g.message,d=g.mention;var c=100;angular.forEach(a,function(a){var e={message:rsCap,media:a,file_last_message:rsRest,mention:d};'],
  // new view URL, so a browser never pairs this script with a cached old uploader template
  ['return"views/"+a+".html?v="+Config.App.cache_id','return"views/"+a+".html?rs=1&v="+Config.App.cache_id'],
  ['function z(b){return h.invokeApi("chat.send",b).then(function(){','function z(b){return h.invokeApi("chat.send",b).then(function(r){if(r&&r.error)return h.showToast(r.msg),void a.$broadcast("chat_send_error",b._id);'],
];
const HTML=[
  ['ng-show="previews.length === 1\n              && showCaption','ng-show="(previews.length === 1 || rsNeed)\n              && showCaption'],
  ['ng-attr-contenteditable="{{uploading ? \'false\' : \'true\'}}"></div>','ng-attr-contenteditable="{{uploading ? \'false\' : \'true\'}}"></div>\n            <div class="rs-caption-hint" ng-if="rsMissing()" style="color:#d32f2f;font-size:12px;padding-top:4px">'+HINT+'</div>'],
  ['ng-disabled="uploading || !previews.length">','ng-disabled="uploading || !previews.length || rsMissing()">'],
];
function patch(s){if(typeof s!=='string')return s;const list=s.includes('class="modal-file-uploader"')?HTML:s.includes('b.showCaption=!!d')?JS:null;if(!list)return s;
  if(list===HTML)s=s.replace(/\r\n/g,'\n');for(const [f,t] of list)s=s.split(f).join(t);return s}
module.exports={patch,JS,HTML};
