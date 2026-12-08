// Chat photo albums, display only: consecutive photo messages of one sender become one stack (2-3) or a 2x2 grid with "+N" (4+).
// No data change, so old history groups too. Reply / info actions stay on the first message of the album.
(function(){
var GAP=120000;
function ms(d){return typeof d==='number'&&d<1e12?d*1000:new Date(d).getTime()}
function caption(m){return String((m.media&&m.media.caption)||'').trim()}
// items: [{msg, thumbs}] in screen order -> arrays of indexes, only runs of 2+.
function groups(items){
  var out=[],run=[];
  function ok(i){var x=items[i],m=x&&x.msg;return !!(m&&x.thumbs&&!m.pending&&!m.reply_to&&!m.reply_to_mid&&!m.fwd_from&&!m.fwdFrom)}
  function joins(i){var a=items[run[run.length-1]].msg,b=items[i].msg,c=caption(b);
    return a.from===b.from&&!b.needDate&&Math.abs(ms(b.date)-ms(a.date))<=GAP&&(!c||c===caption(items[run[0]].msg))}
  function flush(){if(run.length>1)out.push(run);run=[]}
  for(var i=0;i<items.length;i++){
    if(!ok(i)){flush();continue}
    if(run.length&&!joins(i))flush();
    run.push(i)}
  flush();return out}
// A text message right after a run of captionless photos (same sender, within GAP) is the album title: index or -1.
function titleOf(items,run){
  var i=run[run.length-1]+1,x=items[i],m=x&&x.msg,a=items[run[0]].msg,l=items[run[run.length-1]].msg;
  if(!m||x.thumbs||m.media||m.pending||m.reply_to||m.reply_to_mid||m.fwd_from||m.fwdFrom||m.needDate)return -1;
  if(!String(m.message||'').trim()||m.from!==a.from||Math.abs(ms(m.date)-ms(l.date))>GAP)return -1;
  for(var k=0;k<run.length;k++)if(caption(items[run[k]].msg))return -1;
  return i}
if(typeof module!=='undefined'&&module.exports){module.exports={groups:groups,titleOf:titleOf};return}

// [right, top, rotation] per card, first picture at the back (right side: the app is RTL only)
var FAN={2:[[0,0,5],[62,26,-4]],3:[[0,22,6],[48,2,-2],[96,16,-8]]};
var CSS='.rs-album{position:relative;direction:rtl;width:264px;max-width:100%;margin:4px 0}'+
'.rs-album button{padding:0;border:0;background:#d9dee2;cursor:pointer;overflow:hidden;border-radius:14px}'+
'.rs-album button img{display:block;width:100%;height:100%;object-fit:cover}'+
'.rs-album .rs-stack{position:relative;height:218px}'+
'.rs-album .rs-stack button{position:absolute;width:162px;height:182px;box-shadow:0 0 0 1px rgba(0,0,0,.25),0 3px 10px rgba(0,0,0,.2)}'+
'.rs-album .rs-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}'+
'.rs-album .rs-grid button{position:relative;aspect-ratio:1}'+
'.rs-album .rs-grid img{position:absolute;inset:0}'+
'.rs-album .rs-play{position:absolute;inset:0;margin:auto;width:40px;height:40px;line-height:40px;border-radius:999px;background:rgba(0,0,0,.55);color:#fff}'+
'.rs-album .rs-more{position:absolute;left:8px;bottom:8px;padding:1px 9px;border-radius:999px;background:rgba(0,0,0,.7);color:#fff;font-weight:700;font-size:13px}'+
'.rs-album .rs-cap{margin-top:6px;white-space:pre-wrap;word-break:break-word}';

function read(el){
  var s=window.angular&&window.angular.element(el).scope(),m=s&&s.historyMessage;
  var media=el.querySelector('[my-message-photo],[my-message-video]'),img=media&&media.querySelector('img');
  var src=img&&img.getAttribute('src');
  return {el:el,msg:m,media:media,thumbs:src?src:null}}
function hide(el,on){if(!el)return;if(on){if(el.style.display!=='none'){el.style.display='none';el.setAttribute('data-rs-hidden','1')}}
  else if(el.getAttribute('data-rs-hidden')){el.style.display='';el.removeAttribute('data-rs-hidden')}}
function build(list,title){
  var box=document.createElement('div'),inner=document.createElement('div'),n=list.length,stack=n<4;
  box.className='rs-album';inner.className=stack?'rs-stack':'rs-grid';
  list.slice(0,4).forEach(function(x,i){
    var b=document.createElement('button'),img=document.createElement('img');
    b.type='button';b.setAttribute('aria-label','نمایش عکس '+(i+1).toLocaleString('fa-IR')+' از '+n.toLocaleString('fa-IR'));
    img.src=x.thumbs;img.alt='';img.loading='lazy';b.appendChild(img);
    if(stack){var p=FAN[n][i];b.style.cssText='right:'+(p[0]+6)+'px;top:'+(p[1]+6)+'px;transform:rotate('+p[2]+'deg);z-index:'+(i+1)}
    if(x.media.hasAttribute('my-message-video')){var play=document.createElement('span');play.className='rs-play';play.textContent='▶';b.appendChild(play)}
    if(i===3&&n>4){var more=document.createElement('span');more.className='rs-more';more.dir='ltr';more.textContent='+'+(n-4).toLocaleString('fa-IR');b.appendChild(more)}
    // the original picture element owns Mizito's viewer click handler
    b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();x.media.click()});
    inner.appendChild(b)});
  box.appendChild(inner);
  var text=title||caption(list[0].msg);
  if(text){var c=document.createElement('div');c.className='rs-cap';c.dir='auto';c.textContent=text;box.appendChild(c)}
  return box}
function apply(){
  var items=Array.prototype.map.call(document.querySelectorAll('[my-message]'),read);
  var role={};
  var title={};
  groups(items).forEach(function(g){var list=g.map(function(i){return items[i]});g.forEach(function(i,k){role[i]=k?'follow':list});
    var t=titleOf(items,g);if(t>=0){role[t]='follow';title[g[0]]=String(items[t].msg.message).trim()}});
  items.forEach(function(x,i){
    var r=role[i],lead=Array.isArray(r),body=x.el.querySelector('.im_message_media'),old=x.el.querySelector('.rs-album');
    var key=lead?r.map(function(y){return y.msg.mid+' '+y.thumbs+' '+caption(y.msg)}).join('|')+'#'+(title[i]||''):'';
    if(old&&(!lead||old.getAttribute('data-key')!==key)){old.parentNode.removeChild(old);old=null}
    if(lead&&body&&!old){var box=build(r,title[i]);box.setAttribute('data-key',key);body.parentNode.insertBefore(box,body.nextSibling)}
    hide(body,lead);hide(x.el,r==='follow')})}
var queued=false;
function schedule(){if(queued)return;queued=true;setTimeout(function(){queued=false;try{apply()}catch(e){if(window.console)console.warn('rs-album',e)}},60)}
document.addEventListener('DOMContentLoaded',function(){
  var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});schedule()});
})();
