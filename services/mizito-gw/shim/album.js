// Chat albums, display only: consecutive photo/file messages of one sender become one box. Photos: stack (2-3) or 2x2 grid with "+N" (4+); files: one row each.
// No data change, so old history groups too. Reply / info actions stay on the first message of the album.
(function(){
var GAP=120000;
function ms(d){return typeof d==='number'&&d<1e12?d*1000:new Date(d).getTime()}
function size(n){n=+n;if(!(n>0))return '';var u=n<1048576?[1024,' کیلوبایت']:[1048576,' مگابایت'];return (Math.round(n/u[0]*10)/10||0.1).toLocaleString('fa-IR')+u[1]}
function caption(m){return String((m.media&&m.media.caption)||'').trim()}
// items: [{msg, thumbs, file}] in screen order -> arrays of indexes; a single photo or file is a run too, so it gets the same card and title.
function groups(items){
  var out=[],run=[];
  function ok(i){var x=items[i],m=x&&x.msg;return !!(m&&(x.thumbs||x.file)&&!m.pending&&!m.reply_to&&!m.reply_to_mid&&!m.fwd_from&&!m.fwdFrom)}
  function joins(i){var a=items[run[run.length-1]].msg,b=items[i].msg,c=caption(b);
    return a.from===b.from&&!b.needDate&&Math.abs(ms(b.date)-ms(a.date))<=GAP&&(!c||c===caption(items[run[0]].msg))}
  function flush(){if(run.length)out.push(run);run=[]}
  for(var i=0;i<items.length;i++){
    if(!ok(i)){flush();continue}
    if(run.length&&!joins(i))flush();
    run.push(i)}
  flush();return out}
// Album title = the same sender's last text before a captionless run, or first text after it, whichever is closer.
// 5 min: in 11k old runs, nearer texts almost never had other messages in between; farther ones often did.
var TITLE_GAP=300000;
function side(items,run,d){
  var edge=items[run[d<0?0:run.length-1]].msg;
  for(var i=run[d<0?0:run.length-1]+d;items[i];i+=d){
    var x=items[i],m=x.msg;
    if(!m)continue;
    var gap=(ms(m.date)-ms(edge.date))*d;
    if(gap>TITLE_GAP)break;
    if(m.from!==edge.from||x.thumbs||x.file||m.media||!String(m.message||'').trim())continue;
    return m.pending||m.reply_to||m.reply_to_mid||m.fwd_from||m.fwdFrom?null:{i:i,gap:Math.abs(gap),d:d}}
  return null}
// -> per run the title's item index or -1; closest pairs first, one text titles one album only (tie: text after).
function titles(items,runs){
  var all=[],out=runs.map(function(){return -1}),used={};
  runs.forEach(function(run,r){
    if(run.some(function(i){return caption(items[i].msg)}))return;
    [1,-1].forEach(function(d){var c=side(items,run,d);if(c){c.r=r;all.push(c)}})});
  all.sort(function(a,b){return a.gap-b.gap||b.d-a.d});
  all.forEach(function(c){if(out[c.r]<0&&!used[c.i]){out[c.r]=c.i;used[c.i]=1}});
  return out}
if(typeof module!=='undefined'&&module.exports){module.exports={groups:groups,titles:titles,retry:retry,size:size};return}

// voice notes keep their own player, so they never join an album
var AUDIO=/\.(ogg|oga|opus|mp3|m4a|wav|aac|amr)$/i;
// [right, top, rotation] per card, first picture at the back (right side: the app is RTL only)
var FAN={1:[[0,0,0]],2:[[0,0,5],[62,26,-4]],3:[[0,22,6],[48,2,-2],[96,16,-8]]};
var CSS='.rs-album{position:relative;direction:rtl;width:264px;max-width:100%;margin:4px 0}'+
'.rs-album button{padding:0;border:0;background:#d9dee2;cursor:pointer;overflow:hidden;border-radius:14px}'+
'.rs-album button img{display:block;width:100%;height:100%;object-fit:cover}'+
'.rs-album .rs-stack{position:relative;height:218px}'+
'.rs-album .rs-stack button{position:absolute;width:162px;height:182px;border:3px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.35),0 4px 14px rgba(0,0,0,.45)}'+
'.rs-album .rs-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}'+
'.rs-album .rs-grid button{position:relative;aspect-ratio:1;border:3px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.35),0 2px 8px rgba(0,0,0,.35)}'+
'.rs-album .rs-grid img{position:absolute;inset:0}'+
'.rs-album .rs-play{position:absolute;inset:0;margin:auto;width:40px;height:40px;line-height:40px;border-radius:999px;background:rgba(0,0,0,.55);color:#fff}'+
'.rs-album .rs-more{position:absolute;left:8px;bottom:8px;padding:1px 9px;border-radius:999px;background:rgba(0,0,0,.7);color:#fff;font-weight:700;font-size:13px}'+
'.rs-album .rs-file{display:block;width:100%;margin-top:6px;padding:11px 12px;text-align:right;overflow-wrap:anywhere;background:#fff;color:#222;border:1px solid #c5ccd2;box-shadow:0 2px 8px rgba(0,0,0,.2)}'+
'.rs-album .rs-size{display:block;margin-top:2px;font-size:12px;color:#6b747c}'+
// owner 2026-12-07: no coloured bubble behind an album
'.rs-bare{background:transparent!important;box-shadow:none!important}'+
'.rs-album .rs-cap{margin-top:6px;white-space:pre-wrap;word-break:break-word}';

// Imported pictures are redirected to S3. The app loads pictures with a CORS fetch, which that redirect refuses,
// so a plain <img> (cookie auth) draws them, and a click opens the same address instead of the app's viewer.
// one retry before giving up: a single dropped request must not turn a picture into a file row
function retry(img,url,fail){img.onerror=function(){
  if(img.rsRetried){if(fail)fail();return}
  img.rsRetried=1;setTimeout(function(){img.removeAttribute('src');img.setAttribute('src',url)},1500)}}
function direct(media,img,url){
  // some imported pictures have no record in OCE and answer 404: those fall back to a file row
  if(!img.getAttribute('src')){img.style.objectFit='cover';retry(img,url,function(){media.rsBroken=1;img.alt='تصویر در دسترس نیست';schedule()});img.setAttribute('src',url)}
  if(media.rsOpen)return;media.rsOpen=1;
  media.addEventListener('click',function(e){e.preventDefault();e.stopImmediatePropagation();window.open(url,'_blank','noopener')},true)}
function read(el){
  var s=window.angular&&window.angular.element(el).scope(),m=s&&s.historyMessage;
  var media=el.querySelector('[my-message-photo],[my-message-video],[my-message-document]'),file=null,src=null,bytes=0;
  if(media&&media.hasAttribute('my-message-document')){
    var d=m&&m.media&&m.media.document,name=d&&String(d.file_name||d.name||'');
    if(name&&!AUDIO.test(name)&&!/^audio/.test(d.mime_type||''))file=name,bytes=d.size}
  else{var img=media&&media.querySelector('img'),id=m&&m.media&&m.media.photo&&String(m.media.photo._id);
    if(img&&/^mf-/.test(id))direct(media,img,'cdn/'+id);
    if(media&&media.rsBroken)file=String(m.media.photo.name||'')||null;
    else src=(img&&img.getAttribute('src'))||null}
  return {el:el,msg:m,media:media,thumbs:src,file:file,bytes:bytes}}
function hide(el,on){if(!el)return;if(on){if(el.style.display!=='none'){el.style.display='none';el.setAttribute('data-rs-hidden','1')}}
  else if(el.getAttribute('data-rs-hidden')){el.style.display='';el.removeAttribute('data-rs-hidden')}}
function build(list,title){
  var box=document.createElement('div'),inner=document.createElement('div');
  var pics=list.filter(function(x){return x.thumbs}),n=pics.length,stack=n<4;
  box.className='rs-album';inner.className=stack?'rs-stack':'rs-grid';
  pics.slice(0,4).forEach(function(x,i){
    var b=document.createElement('button'),img=document.createElement('img');
    b.type='button';b.setAttribute('aria-label','نمایش عکس '+(i+1).toLocaleString('fa-IR')+' از '+n.toLocaleString('fa-IR'));
    retry(img,x.thumbs);img.src=x.thumbs;img.alt='';img.loading='lazy';b.appendChild(img);
    if(stack){var p=FAN[n][i];b.style.cssText='right:'+(p[0]+6)+'px;top:'+(p[1]+6)+'px;transform:rotate('+p[2]+'deg);z-index:'+(i+1)}
    if(x.media.hasAttribute('my-message-video')){var play=document.createElement('span');play.className='rs-play';play.textContent='▶';b.appendChild(play)}
    if(i===3&&n>4){var more=document.createElement('span');more.className='rs-more';more.dir='ltr';more.textContent='+'+(n-4).toLocaleString('fa-IR');b.appendChild(more)}
    // the original picture element owns Mizito's viewer click handler
    b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();x.media.click()});
    inner.appendChild(b)});
  if(n)box.appendChild(inner);
  list.forEach(function(x){if(!x.file)return;
    var f=document.createElement('button');f.type='button';f.className='rs-file';f.dir='auto';f.textContent='📄 '+x.file;
    var sz=size(x.bytes);if(sz){var sp=document.createElement('span');sp.className='rs-size';sp.textContent=sz;f.appendChild(sp)}
    f.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();x.media.click()});
    box.appendChild(f)});
  var text=title||caption(list[0].msg);
  if(text){var c=document.createElement('div');c.className='rs-cap';c.dir='auto';c.textContent=text;box.appendChild(c)}
  return box}
function apply(){
  var items=Array.prototype.map.call(document.querySelectorAll('[my-message]'),read);
  var role={};
  var title={};
  var runs=groups(items),found=titles(items,runs);
  runs.forEach(function(g,n){var list=g.map(function(i){return items[i]});g.forEach(function(i,k){role[i]=k?'follow':list});
    var t=found[n];if(t>=0){role[t]='follow';title[g[0]]=String(items[t].msg.message).trim()}});
  items.forEach(function(x,i){
    var r=role[i],lead=Array.isArray(r),body=x.el.querySelector('.im_message_media'),old=x.el.querySelector('.rs-album');
    var key=lead?r.map(function(y){return y.msg.mid+' '+y.thumbs+' '+y.file+' '+y.bytes+' '+caption(y.msg)}).join('|')+'#'+(title[i]||''):'';
    if(old&&(!lead||old.getAttribute('data-key')!==key)){old.parentNode.removeChild(old);old=null}
    if(lead&&body&&!old){var box=build(r,title[i]);box.setAttribute('data-key',key);body.parentNode.insertBefore(box,body.nextSibling)}
    var album=x.el.querySelector('.rs-album');
    Array.prototype.forEach.call(x.el.querySelectorAll('.rs-bare'),function(b){b.classList.remove('rs-bare')});x.el.classList.remove('rs-bare');
    for(var p=album&&album.parentNode;p;p=p===x.el?null:p.parentNode)p.classList.add('rs-bare');
    // a hidden title can be the first message of its day: keep the date line the app put inside it
    var sep=x.el.querySelector('.date-separator');
    if(sep)Array.prototype.forEach.call(sep.parentNode.children,function(c){if(c!==sep)hide(c,r==='follow')});
    hide(body,lead);hide(x.el,r==='follow'&&!sep)})}
var queued=false;
function schedule(){if(queued)return;queued=true;setTimeout(function(){queued=false;try{apply()}catch(e){if(window.console)console.warn('rs-album',e)}},60)}
document.addEventListener('DOMContentLoaded',function(){
  var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});schedule()});
})();
