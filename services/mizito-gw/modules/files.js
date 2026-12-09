// File/photo send in chat. Per-user: the caller's own OCE token does every upload and the team-chat post.
// Wire: POST /api/content/upload (multipart, field "upload") is buffered per user (the room is unknown at upload time);
// chat.send {dialog,message,media} uploads it to OCE (Document, plus Photo for images) in the room's project, then posts
// a team-chat message with document_ids + metadata.files. Download: content.getDownloadLink -> /cdn/dl/<token>.
const crypto=require('crypto');
const {BASE,hex}=require('../lib/oce');
const NAMES=require('../lib/att-names');
const PENDING=new Map(); // content id -> {user,name,mime,buf,at}
const META=new Map();    // OCE photo uuid -> {name,mime,size} for imported attachments
const TTL=3600000, MAX_UPLOAD=+process.env.MAX_UPLOAD||26214400, MAX_PENDING_USER=8;
const {Unauthorized}=require('../lib/oce');
const cleanName=n=>String(n||'file').replace(/[\u0000-\u001f\u007f\\/"<>|:*?]/g,'_').replace(/^\.+/,'_').slice(0,150)||'file';
const hex32=u=>String(u).replace(/-/g,'');
const uuidOf=h=>h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
const isImg=(mime,name)=>/^image\/(png|jpe?g|webp|gif)/.test(mime||'')||/\.(png|jpe?g|webp|gif)$/i.test(name||'');
// ASCII fallback plus RFC 5987 form, so a Farsi file name downloads as typed
const disposition=n=>'attachment; filename="'+n.replace(/[^\x20-\x7e]|["\\]/g,'_')+'"; filename*=UTF-8\x27\x27'+encodeURIComponent(n).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
const plain=s=>String(s||'').replace(/<[^>]*>/g,'').trim();
function sweep(){const n=Date.now();for(const [k,v] of PENDING)if(n-v.at>TTL)PENDING.delete(k)}
function mediaObj(id,name,mime,size,image){
  if(image){const ph={_id:id,id,name,photo_medium:{content:id,size,w:800,h:800,content_key:id},photo_large:{content:id,size,w:800,h:800,content_key:id}};return {_:'messageMediaPhoto',photo:ph}}
  return {_:'messageMediaDocument',document:{_id:id,id,name,size:size>0?size:0,mime_type:mime,content:id,file_name:name}}; // unknown size = 0: the client then hides the size line (-1 showed "-1 B")
}
const readBody=(req,max)=>new Promise((ok,no)=>{const c=[];let n=0;req.on('data',d=>{n+=d.length;if(n>max){c.length=0;req.removeAllListeners('data');req.resume();return no(Object.assign(new Error('too large'),{code:413}))}c.push(d)});req.on('end',()=>ok(Buffer.concat(c)));req.on('error',no)});

// raw (pre-body) handler: multipart upload. Returns true when it took the request.
function raw(req,res,p,ctxlib,json){
  if(!(req.method==='POST'&&p==='/api/content/upload'))return false;
  (async()=>{
    const c=await ctxlib.make(req,'');const cl=+req.headers['content-length'];if(cl>MAX_UPLOAD+65536)return json(res,413,{error:'too large'});const buf=await readBody(req,MAX_UPLOAD+65536);
    const fd=await new Request('http://x/',{method:'POST',headers:{'content-type':req.headers['content-type']||''},body:buf,duplex:'half'}).formData();
    const f=fd.get('upload');if(!f||typeof f==='string')return json(res,200,{error:true,msg:'no file'});
    if(f.size>MAX_UPLOAD)return json(res,413,{error:'too large'});sweep();let mine=0;for(const v of PENDING.values())if(v.user===c.me.hexId)mine++;if(mine>=MAX_PENDING_USER)return json(res,429,{error:'too many pending uploads'});const id='gw'+crypto.randomBytes(12).toString('hex');const b=Buffer.from(await f.arrayBuffer());
    PENDING.set(id,{user:c.me.hexId,name:cleanName(f.name),mime:f.type||'application/octet-stream',buf:b,at:Date.now()});
    json(res,200,mediaObj(id,cleanName(f.name),f.type,b.length,isImg(f.type,f.name)&&fd.get('sendAsFile')!=='true'));
  })().catch(e=>{console.log('ERR upload',e.message);json(res,e instanceof Unauthorized?401:(e.code===413?413:500),{error:'upload'})});
  return true;
}

async function sendMedia(c,chat,room){
  const m=c.b.media||{};const cid=(m.photo&&m.photo.photo_medium&&m.photo.photo_medium.content)||(m.document&&m.document.content);
  const p=PENDING.get(cid);if(!p||p.user!==c.me.hexId)throw new Error('unknown content');
  const t=c.oce.token,image=isImg(p.mime,p.name),text=plain(c.b.message);
  const CAP=require('../lib/caption');if(CAP.required(room.kind)&&!CAP.ok(text))return {error:true,msg:CAP.MSG}; // upload stays pending: user adds a caption and sends again
  const mk=cap=>{const fd=new FormData();if(cap)fd.append('caption',cap);fd.append('file',new Blob([p.buf],{type:p.mime}),p.name);return fd};
  const H={authorization:'Bearer '+t};
  // RSD-1.8+: room-authorised upload (any room; stored in the room's project or MZ-GENERAL). Older backend: 404 -> project path.
  let doc=null,photoId=null,roomFile=false;
  const rr=await fetch(BASE+'/api/v1/team-chat/rooms/'+room.id+'/files/?category='+(image?'photo':'other'),{method:'POST',headers:H,body:mk()});
  if(rr.ok){doc=await rr.json();roomFile=true}
  else if(rr.status===401)throw new Unauthorized('oce 401');
  else if(rr.status===403)return {error:true,msg:'نقش شما در این پروژه اجازهٔ ارسال عکس و فایل در گفت‌وگو را ندارد. از مدیر پروژه بخواهید نقش شما را «عضو» کند.'};
  else if(!room.project_id||(rr.status!==404&&rr.status!==405))throw new Error('oce room file upload '+rr.status);
  else{
    const dr=await fetch(BASE+'/api/v1/documents/upload/?project_id='+room.project_id+'&category='+(image?'photo':'other'),{method:'POST',headers:H,body:mk()});
    if(!dr.ok)throw new Error('oce document upload '+dr.status);doc=await dr.json();
    if(image){const pr=await fetch(BASE+'/api/v1/documents/photos/upload/?project_id='+room.project_id,{method:'POST',headers:H,body:mk(text||p.name)});if(pr.ok)photoId=(await pr.json()).id}
  }
  const sha=crypto.createHash('sha256').update(p.buf).digest('hex');
  const msg=await c.oce.post('/team-chat/rooms/'+room.id+'/messages/',{text,reply_to_id:null,document_ids:[doc.id],mentions:[],metadata:Object.assign({files:[{document_id:doc.id,photo_id:photoId,room_file:roomFile||undefined,name:p.name,mime:p.mime,size:doc.size||doc.file_size||p.buf.length,sha256:sha}]},chat.echoMeta(c.b))});
  require('../lib/cache').drop(t,'msg:'+room.id);PENDING.delete(cid);return expand(msg,0,chat.message)[0];
}

// OCE message -> array of Mizito messages, one per attachment (caption on the first). `base` is chat.message.
function expand(m,idx,base){
  const b=base(m,idx);const ids=(Array.isArray(m.document_ids)?m.document_ids:[]).filter(Boolean);
  if(!ids.length)return [b];
  const files=m.metadata&&Array.isArray(m.metadata.files)?m.metadata.files:null;
  return ids.map((id,i)=>{
    const f=files&&files.find(x=>x.document_id===id);const meta=f||META.get(id)||{};
    const image=f?(isImg(f.mime,f.name)&&(!!f.photo_id||!!f.room_file)):(META.has(id)?isImg(meta.mime,meta.name):true);
    const content=f?(f.photo_id?'ph-'+hex32(f.photo_id):(f.room_file&&image?'cf-'+hex32(f.document_id):'dl-'+hex32(f.document_id))):(meta.room?(image?'cf-':'dl-')+hex32(id):'ph-'+hex32(id));
    const o=Object.assign({},b,{_id:i?b._id+'-'+i:b._id,message:''});
    const media=mediaObj(content,meta.name||'file',meta.mime,meta.size||-1,image);media.caption=i?'':(m.text||'');o.media=media;return o});
}
// names/mimes of imported attachments (tells images from files, e.g. a DWG that is not a picture)
async function prefetch(c,list){
  const ids=[...new Set((list||[]).flatMap(m=>(m.metadata&&m.metadata.files)?[]:(m.document_ids||[])))].filter(i=>!META.has(i)).slice(0,60);
  await Promise.all(ids.map(async id=>{try{const j=await c.oce.get('/documents/photos/'+id);
    META.set(id,{name:j.filename||j.file_name||j.name||(j.file_path||'').split('/').pop()||'',mime:j.mime_type||j.content_type||'',size:j.file_size||-1})}catch(e){
    // not a project photo: a DM/group room file sent without metadata. Ask the room-authorised route (1 byte) for its name/type/size.
    try{const r=await fetch(BASE+'/api/v1/team-chat/files/'+id+'/',{headers:{authorization:'Bearer '+c.oce.token,range:'bytes=0-0'},signal:AbortSignal.timeout(8000)});
      if(r.ok){const cd=r.headers.get('content-disposition')||'';const nm=(cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i)||[])[1]||'file';
        let name=nm;try{name=decodeURIComponent(nm)}catch(_){}
        const tot=/\/(\d+)$/.exec(r.headers.get('content-range')||'');
        META.set(id,{name,mime:(r.headers.get('content-type')||'').split(';')[0],size:tot?+tot[1]:-1,room:true})}}catch(_){}}}));
}

const SAFE_HDR={'x-content-type-options':'nosniff','content-security-policy':"sandbox; default-src 'none'"};
const safeImg=t=>/^image\/(png|jpe?g|webp|gif)/.test(t||'')?t.split(';')[0]:'application/octet-stream';

// same-origin photo cache: avoids CORS + reduces OCE load
const PH_CACHE=new Map(),PH_MAX=200,PH_TTL=600000;
const PH_INFLIGHT=new Map();
let PH_SEM=0;const PH_SEM_MAX=6;
const phEvict=()=>{if(PH_CACHE.size<=PH_MAX)return;const now=Date.now();for(const [k,v] of PH_CACHE)if(now-v.at>PH_TTL){PH_CACHE.delete(k);if(PH_CACHE.size<=PH_MAX)return}
  if(PH_CACHE.size>PH_MAX){const it=PH_CACHE.keys().next();if(!it.done)PH_CACHE.delete(it.value)}};
const phWait=()=>PH_SEM<PH_SEM_MAX?Promise.resolve():new Promise(r=>{const iv=setInterval(()=>{if(PH_SEM<PH_SEM_MAX){clearInterval(iv);r()}},50)});

async function phFetch(c,uuid){
  // cache key includes the caller's token: a photo cached for one user is never served to another (OCE decides access per user)
  const K=require('crypto').createHash('sha256').update(c.oce.token).digest('hex').slice(0,32)+':'+uuid;
  const cached=PH_CACHE.get(K);if(cached&&Date.now()-cached.at<PH_TTL)return cached;
  if(PH_INFLIGHT.has(K))return PH_INFLIGHT.get(K);
  const p=(async()=>{await phWait();PH_SEM++;try{
    const j=await c.oce.get('/documents/photos/'+uuid+'/file-url/');const url=j.url||j.file_url||j.download_url;
    let buf,ct;
    if(url&&/^https?:\/\//i.test(url)){const r=await fetch(url,{signal:AbortSignal.timeout(15000)});buf=Buffer.from(await r.arrayBuffer());ct=r.headers.get('content-type')}
    else{const r=await c.oce.raw('/documents/photos/'+uuid+'/file/');buf=Buffer.from(await r.arrayBuffer());ct=r.headers.get('content-type')}
    const entry={type:safeImg(ct),body:buf,headers:{...SAFE_HDR,'cache-control':'private, max-age=86400'},at:Date.now()};
    PH_CACHE.set(K,entry);phEvict();return entry;
  }finally{PH_SEM--;PH_INFLIGHT.delete(K)}})();
  PH_INFLIGHT.set(K,p);return p;
}
// Letter attachments. Same PENDING buffer as chat uploads. null = an attachment this user has no pending upload for.
function pendingList(c,atts){const out=(atts||[]).map(a=>{const id=(a&&a.photo&&a.photo.photo_medium&&a.photo.photo_medium.content)||(a&&a.document&&a.document.content);const p=PENDING.get(id);return p&&p.user===c.me.hexId?Object.assign({id},p):null});return out.every(Boolean)?out:null}
async function attachToLetter(c,letterId,list){for(const p of list){const fd=new FormData();fd.append('file',new Blob([p.buf],{type:p.mime}),p.name);
  const r=await fetch(BASE+'/api/v1/correspondence/'+letterId+'/attachments/',{method:'POST',headers:{authorization:'Bearer '+c.oce.token},body:fd,signal:AbortSignal.timeout(60000)});
  if(r.status===401)throw new Unauthorized('oce 401');if(!r.ok)throw new Error('oce letter attachment '+r.status);
  const j=await Promise.resolve().then(()=>r.json()).catch(()=>null),stored=j&&Array.isArray(j.attachments)&&j.attachments[j.attachments.length-1];if(stored)NAMES.put(letterId,stored,p.name);PENDING.delete(p.id)}}
const letterFile=(messageId,k,a)=>{const stored=a.filename||a.name||'file',name=NAMES.get(messageId,stored)||stored,o=mediaObj('la-'+hex32(messageId)+'-'+k,name,a.mime_type||'application/octet-stream',a.size||-1,false);return Object.assign(o,{_id:hex32(messageId)+'-'+k,name,size:o.document.size})};
// /cdn/<name> additions: pending preview, dl-<doc> stream, ph-<photo> stream when OCE has no presigned url. Returns {status,type,body,headers} or null.
async function cdn(c,name){
  let m;
  if((m=/^(gw[0-9a-f]{24})$/.exec(name))){const f=PENDING.get(m[1]);return f&&f.user===c.me.hexId?{type:safeImg(f.mime),body:f.buf,headers:SAFE_HDR}:{status:404}}
  if((m=/^(?:dl\/)?cf-([0-9a-f]{32})$/.exec(name))){ // chat image through room access
    const r=await c.oce.raw('/team-chat/files/'+uuidOf(m[1])+'/');return {type:safeImg(r.headers.get('content-type')),body:Buffer.from(await r.arrayBuffer()),headers:{...SAFE_HDR,'cache-control':'private, max-age=3600'}};
  }
  if((m=/^dl\/dl-([0-9a-f]{32})$/.exec(name))||(m=/^dl-([0-9a-f]{32})$/.exec(name))){
    const r=await c.oce.raw('/team-chat/files/'+uuidOf(m[1])+'/').catch(()=>c.oce.raw('/documents/'+uuidOf(m[1])+'/download/'));const body=Buffer.from(await r.arrayBuffer());
    const cd=r.headers.get('content-disposition')||'';const nm=(cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i)||[])[1]||'download.bin';
    return {type:'application/octet-stream',body,headers:{...SAFE_HDR,'content-name':encodeURI(decodeURIComponent(nm)),'content-disposition':'attachment; filename="'+encodeURIComponent(decodeURIComponent(nm))+'"'}};
  }
  if((m=/^(?:dl\/)?la-([0-9a-f]{32})-(\d{1,3})$/.exec(name))){ // letter attachment: OCE allows thread participants only
    const r=await c.oce.raw('/correspondence/'+uuidOf(m[1])+'/attachments/'+m[2]);const body=Buffer.from(await r.arrayBuffer());
    const cd=r.headers.get('content-disposition')||'';const nm=(cd.match(/filename\*?=(?:UTF-8''|utf-8'')?"?([^";]+)/i)||[])[1]||'download.bin';
    const stored=decodeURIComponent(nm),orig=NAMES.get(m[1],stored)||stored;
    return {type:'application/octet-stream',body,headers:{...SAFE_HDR,'content-name':encodeURI(orig),'content-disposition':disposition(orig)}};
  }
  if((m=/^(?:dl\/)?ph-([0-9a-f]{32})$/.exec(name))){
    const u=uuidOf(m[1]);return phFetch(c,u);
  }
  if((m=/^(?:dl\/)?mf-([A-Za-z0-9_-]+)$/.exec(name))){ // imported chat file: presigned URL from OCE (checks the caller's project access)
    const j=await c.oce.get('/documents/chat-file-url/?key='+encodeURIComponent(Buffer.from(m[1],'base64url').toString()));const url=j.url||j.file_url;
    return url&&/^https?:\/\//i.test(url)?{redirect:url}:{status:404};
  }
  return null;
}

// Account modal: the client uploads via /api/content/upload (PENDING), then calls profile.updatePhoto {base:<content id>,points}.
// shortcut: crop points ignored, OCE centre-crops to a 256px square; upgrade if exact crop is wanted.
async function setAvatar(c){
  const p=PENDING.get(String(c.b.base||''));if(!p||p.user!==c.me.hexId||!isImg(p.mime,p.name))return {error:true,msg:'no image'};
  const fd=new FormData();fd.append('file',new Blob([p.buf],{type:p.mime}),p.name);
  const r=await fetch(BASE+'/api/v1/users/me/avatar/',{method:'PUT',headers:{authorization:'Bearer '+c.oce.token},body:fd,signal:AbortSignal.timeout(30000)});
  if(r.status===401)throw new Unauthorized('oce 401');
  if(!r.ok)throw new Error('oce avatar '+r.status);
  PENDING.delete(String(c.b.base));require('../lib/oce').dropMe(c.oce.token);return {success:true};
}
async function dropAvatar(c){await c.oce.call('DELETE','/users/me/avatar/');require('../lib/oce').dropMe(c.oce.token);return {success:true}}

function mkRoutes(chat){return {
  // account modal «ذخیره» (was 404 = «خطایی رخ داد»). shortcut: only the name is saved, the other form fields have no OCE route here
  '/api/profile/update':async c=>{const norm=s=>String(s||'').trim().replace(/\s+/g,' '),name=norm([c.b.first_name,c.b.last_name].map(norm).join(' '));
    if(name&&name!==norm(c.me.raw.full_name)){await c.oce.call('PATCH','/users/me/',{full_name:name});require('../lib/oce').dropMe(c.oce.token)}return {success:true}},
  '/api/profile/updatePhoto':setAvatar,'/api/profile/removePhoto':dropAvatar,
  // account modal reads these on open; 404 shows «بخشی از اطلاعات حساب دریافت نشد». No OCE data behind them yet.
  '/api/profile/getEmailInfo':async c=>({email:c.me.raw.email||'',verified_email:true,email_send_notifications:false,email_readonly:true,pending_email:'',email_verification_expired:false}),
  '/api/profile/getProfileSecurity':async()=>({login_active_sessions:[],login_attempt_history:[],login_success_history:[],two_step_login:false,has_phone:false,security_code_available:false,totp_enabled:false}),
  '/api/content/getDownloadLink':async c=>String(c.b.content||''),
  '/api/chat/send':async c=>{
    const m=c.b.media;if(!m||!(m._==='messageMediaPhoto'||m._==='messageMediaDocument'))return chat.routes['/api/chat/send'](c);
    const r=await chat.roomOf(c,c.b.dialog);if(!r)throw new Error('unknown dialog');
    return sendMedia(c,chat,r)}}}
module.exports={pendingList,attachToLetter,letterFile,raw,expand,prefetch,cdn,get routes(){return mkRoutes(require('./chat'))},isImg};
