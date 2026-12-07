// Client patches for the caption rule (files in every non-DM chat): the served uploader had no caption box for multi send,
// auto-sent picked files before a caption could be typed, and swallowed the gateway's {error} answer.
const {MSG}=require('./caption');
const rsOk="function(s){var t=String(s||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\u200c\\u200d\\ufe0f]/gu,' ').trim();return t.split(/\\s+/).filter(Boolean).length>=2&&t.replace(/\\s/g,'').length>=8}";
const JS=[
  ['safeExtendObject(e,{file:d,multi:!0,showCaption:!0}),o.showUploader(a,e)','safeExtendObject(e,{file:d,multi:!0,showCaption:!0,rsNeed:!!(b.dialog&&b.dialog.is_group)}),o.showUploader(a,e)'],
  ['return!f.fromDropzone||!f.showCaption||1!==r.length||!r[0].src||(v=!1),k(r,!!f.showCaption,{initialCaption:f.initialCaption||"",','return!f.fromDropzone||!f.showCaption||1!==r.length||!r[0].src||(v=!1),f.rsNeed&&(v=!1),k(r,!!f.showCaption,{rsNeed:!!f.rsNeed,initialCaption:f.initialCaption||"",'],
  ['b.previews=a||[],b.caption=e.initialCaption||"",b.showCaption=!!d,','b.previews=a||[],b.caption=e.initialCaption||"",b.showCaption=!!d,b.rsNeed=!!e.rsNeed,b.rsMissing=function(){return b.rsNeed&&!('+rsOk+')(b.caption)},'],
  ['b.send=function(){if(!b.uploading&&','b.send=function(){if(!b.rsMissing()&&!b.uploading&&'],
  // several files: every message carries the caption (the rule is per message)
  ['const b=g.message,d=g.mention;var c=100;angular.forEach(a,function(a){var e={message:"",media:a,file_last_message:b,mention:d};','const rsCap=b||"",rsRest=g.message===rsCap?"":g.message,d=g.mention;var c=100;angular.forEach(a,function(a){var e={message:rsCap,media:a,file_last_message:rsRest,mention:d};'],
  // own avatar: refetch the cached picture and reload, otherwise big avatars stay old until a manual reload
  ['a.success&&(b.profile.has_profile_image=!0,','a.success&&(Promise.all(Array.from(document.images,function(i){return/\\/av-/.test(i.src)&&fetch(i.src,{cache:"reload"})})).catch(function(){}).then(function(){setTimeout(function(){location.reload()},1200)}),b.profile.has_profile_image=!0,'],
];
const HTML=[
  ['ng-show="previews.length === 1\n              && showCaption','ng-show="(previews.length === 1 || rsNeed)\n              && showCaption'],
  ['ng-disabled="uploading || !previews.length">','ng-disabled="uploading || !previews.length || rsMissing()">'],
  // say why Send is grey, otherwise users think files cannot be sent at all; third item = only in the uploader template
  ['<md-dialog-actions','<div ng-show="previews.length && rsMissing()" role="alert" style="padding:8px 16px;color:#c62828;text-align:right;direction:rtl">'+MSG+'</div><md-dialog-actions','rsMissing()'],
];
// The templates live in the bundle's own $templateCache loop, not in views/*.html: rewrite them as they are put.
const PUT=/e\.put\("views\/"\+k\+"\?v=([\w.\-]+)", h\)/;
const html=h=>HTML.reduce((x,[f,t,only])=>only&&!x.includes(only)?x:x.split(f).join(t),String(h).replace(/\r\n/g,'\n'));
function patch(s){if(typeof s!=='string'||!s.includes('b.showCaption=!!d'))return s;
  for(const [f,t] of JS)s=s.split(f).join(t);
  return s.replace(PUT,(m,v)=>'e.put("views/"+k+"?v='+v+'", '+JSON.stringify(HTML)+'.reduce(function(x,r){return r[2]&&x.indexOf(r[2])<0?x:x.split(r[0]).join(r[1])},String(h).replace(/\\r\\n/g,"\\n")))')}
module.exports={patch,html,JS,HTML,PUT};
