// Chat domain: rooms/colleagues/messages straight from OCE team-chat with the caller's token. Reads and send.
const {WID}=require('../lib/ctx');
const {groupLabel,coverPhoto}=require('../lib/project-meta');const {hasCoverFile}=require('../lib/cover-store');
const {hex}=require('../lib/oce');
const PR=require('../lib/private-rooms');
const {memo,drop}=require('../lib/cache');
const load=c=>memo(c.oce.token,'chat',15000,()=>loadFresh(c),120000);
// people outside the caller's colleague list (invite picker, new private chats) come from the recipients list
const everyone=c=>c.oce.get('/correspondence/recipients/?limit=500').then(a=>Array.isArray(a)?a:a.items||[]).catch(()=>[]);
async function loadFresh(c){
  const [rooms,col]=await Promise.all([c.oce.get('/team-chat/rooms/'),c.oce.get('/team-chat/colleagues/')]);
  const known=new Set(col.map(u=>u.full_name)),extra=rooms.some(r=>r.kind==='dm'&&!known.has(r.name))?await everyone(c):[];
  return {rooms,col,extra,at:Date.now(),roomBy:Object.fromEntries(rooms.map(r=>[hex(r.id),r])),colBy:Object.fromEntries(col.map(u=>[hex(u.id),u]))}}
const COMPANY_TITLE=process.env.MIZITO_COMPANY_TITLE||'شرکت ساختمانی رویال استار';
// MIZITO_COMPANY_MEMBERS: comma list of OCE user uuids = old Mizito workspace members (empty = every visible colleague)
const COMPANY_MEMBERS=(process.env.MIZITO_COMPANY_MEMBERS||'').split(',').map(x=>hex(x.trim())).filter(Boolean);
const COMPANY_MID='chat:67dc270b7ccb82944b59ccae:';
const isCoMsg=m=>String(((m||{}).metadata||{}).mizito_id||'').startsWith(COMPANY_MID);
function dialog(c,r,s){const mem=(r.member_ids||[]).map(hex);
  // company room = whole workspace (Mizito public group): every colleague the caller can see
  if(r.kind==='company'&&s){const only=COMPANY_MEMBERS.length?new Set(COMPANY_MEMBERS):null;
    for(const u of s.col){const h=hex(u.id);if((!only||only.has(h))&&!mem.includes(h))mem.push(h)}
    if(only)for(const h of only)if(!mem.includes(h))mem.push(h)}if(!mem.includes(c.me.hexId))mem.push(c.me.hexId);
  // OCE returns empty member_ids for DMs and puts the peer's name in r.name: resolve the peer from the caller's colleagues.
  if(r.kind==='dm'&&s&&!mem.some(x=>x!==c.me.hexId)){const p=s.col.find(u=>u.full_name===r.name)||(s.extra||[]).find(u=>u.full_name===r.name);if(p)mem.push(hex(p.id))}
  const d={_id:hex(r.id),is_group:r.kind!=='dm',is_public_group:r.kind==='company',is_customer_entity:false,unread_count:(OD.on(c)&&process.env.MIZITO_OWNER_ZERO_UNREAD==='1'&&r.kind==='dm')?0:(Number(r.unread)||0),history_unread_count:0,
    messages_count:0,last_message_date:c.iso(r.last_message_at||r.created_at),pinned_messages:[],seen:[{user:c.me.hexId,seen_count:0}],labels:[],kicked:false,deleted:false,members:mem,group_admins:[],bots:[],meetings:[],tags:[]};
  if(r.kind==='dm')d.peer_user=mem.find(x=>x!==c.me.hexId)||c.me.hexId;
  else{d.title=r.kind==='company'?COMPANY_TITLE:(r.name||'گروه');if(r.kind==='project'&&r.project_id){d.is_project_group=true;d.project_entity=hex(r.project_id)}}
  return d}
// project rooms: members/admins/owner from OCE project members (the list the settings modal shows); used by getDialogs and getFullChat
async function enrichProject(c,r,d){if(r.kind!=='project'||!r.project_id)return d;const P=require('./projects');d.labels=[];const pr=(await P.listRaw(c)).find(p=>hex(p.id)===hex(r.project_id));const g=pr?groupLabel(pr):null;if(g)d.labels=[g._id];
  // card circle: Mizito reads the dialog photo (peerId "-<dialog>" -> AppChatsManager.getChat), so the project cover goes on the dialog too
  if(pr){const ph=coverPhoto(pr,hasCoverFile(String(pr.id)));if(ph)d.photo=ph}const ms=await P.members(c,r.project_id);
  if(ms.length){d.members=ms.map(m=>hex(m.user_id));if(!d.members.includes(c.me.hexId))d.members.push(c.me.hexId);
    d.group_admins=ms.filter(m=>P.ADMIN.includes(m.role)).map(m=>hex(m.user_id));const own=ms.find(m=>m.role==='owner');d.owner=own?hex(own.user_id):(d.group_admins[0]||c.me.hexId)}
  return d}
const OD=require('../lib/owner-dash');
const AVD=process.env.MIZITO_DATA_DIR?require('path').join(process.env.MIZITO_DATA_DIR,'avatars'):'';
const avFile=h=>{if(!AVD)return null;const f=require('path').join(AVD,h+'.jpg');return require('fs').existsSync(f)?f:null};
function mizUser(c,u){const p=(u.full_name||'?').trim().split(/\s+/);const o=c.J(c.T.user);if(c.isManager&&hex(u.id)===c.me.hexId)o.role=1; /* workspace admin flag for the caller's own row (frontend e.isAdmin = role 1) */if(OD.on(c)){const w=OD.workStatus(u.full_name);if(w.last_working_on_title)o.work_status=w}const rn=(u.job_title||'').trim()||OD.roleName(u.full_name);if(rn)o.workspace_role_name=rn;o._id=hex(u.id);o.first_name=p[0];o.last_name=p.slice(1).join(' ');
  if(u.avatar_url||avFile(hex(u.id))||(OD.on(c)&&OD.photoFile(u.full_name))){const t='av-'+hex(u.id);o.photo={_id:hex(u.id),name:'a.webp',photo_medium:{content:t,size:-1,w:173,h:173,content_key:t},photo_large:{content:t,size:-1,w:173,h:173,content_key:t}}}else delete o.photo;
  o.email='';o.phone='';o.username=u.full_name||'?';o.deleted=/^کاربر آزمایشی/.test(o.username)&&o._id!==c.me.hexId; // standing test accounts stay out of pickers and lists
  o.workspace_id=WID;return o}
// Mizito service rows arrive as text '[رویداد: messageActionX]' (imported) or empty text. Map to Farsi; unknown/empty -> hidden (null).
const SVC_TEXT={messageActionChatCreate:'گروه ساخته شد',messageActionChatAddUser:'عضو جدید اضافه شد',messageActionChatDeleteUser:'عضو حذف شد',messageActionChatEditPhoto:'تصویر گروه تغییر کرد',messageActionChatEditTitle:'عنوان گروه تغییر کرد'};
// imported rows: optional first line '«actor» — date', tag on the last line
const svcEvent=t=>{const x=/^(?:([^\n]*)\n)?\s*\[رویداد:\s*([^\]\n]*?)\s*\]\s*$/.exec(String(t||''));return x?{ev:x[2],pre:(x[1]||'').trim()}:null};
// deleted Mizito sender (no OCE account): display-only user so letters keep the sender's name
function delUser(c,n){const LS=require('../lib/letter-senders');const p=n.trim().split(/\s+/);const o=c.J(c.T.user);o._id=LS.idOf(n);o.first_name=p[0];o.last_name=p.slice(1).join(' ');delete o.photo;if(OD.on(c)){const rn=OD.roleName(n);if(rn)o.workspace_role_name=rn}if(OD.on(c)&&OD.photoFile(n)){const t='av-'+o._id;o.photo={_id:o._id,name:'a.webp',photo_medium:{content:t,size:-1,w:173,h:173,content_key:t},photo_large:{content:t,size:-1,w:173,h:173,content_key:t}}}o.email='';o.phone='';o.username=n;o.deleted=true;o.workspace_id=WID;return o}
// importer writes imported files as text `[فایل: <name>] mizito/general/chats/...`: serve them as a document attachment
const FS=require('../lib/fsize'); // sizes come from a local index, never from the bucket mount
const PIC=/\.(jpe?g|png|webp|gif)$/i;
const FTAG=/\[فایل: (.+?)\] (mizito\/[^\n]+)/;
function message(m,idx){const ids=(m.document_ids||[]).filter(Boolean);
  const ev=svcEvent(m.text);let text=m.text||'';
  const ft=!ids.length?FTAG.exec(text):null;if(ft)text=text.replace(FTAG,'').trim();
  if(ev!==null){text=SVC_TEXT[ev.ev]||'';if(!text&&!ids.length)return null;if(text&&ev.pre)text=ev.pre+'\n'+text}
  else if(!text&&!ids.length&&!ft)return null; // a file row without caption is not empty
  const o={_id:hex(m.id),_:'message',dialog:hex(m.room_id),from:m.author_id?hex(m.author_id):'',message:text,date:new Date(m.created_at).toISOString(),msg_index:idx||0,workspace_id:WID,seen:[]};
  if(ids.length){const t='ph-'+String(ids[0]).replace(/-/g,'');o.media={_:'messageMediaPhoto',caption:m.text||'',photo:{_id:t,id:t,name:'a.webp',photo_medium:{content:t,size:-1,w:800,h:800,content_key:t},photo_large:{content:t,size:-1,w:800,h:800,content_key:t}}}}
  // imported pictures show as photos (HEIC stays a file: browsers other than Safari cannot draw it)
  if(ft&&PIC.test(ft[2].trim())){const t='mf-'+Buffer.from(ft[2]).toString('base64url'),p={content:t,size:-1,w:800,h:800,content_key:t};o.message='';o.media={_:'messageMediaPhoto',caption:text,photo:{_id:t,id:t,name:ft[1],photo_medium:p,photo_large:p}}}
  else if(ft){const t='mf-'+Buffer.from(ft[2]).toString('base64url');o.message='';o.media={_:'messageMediaDocument',caption:text,document:{_id:t,id:t,name:ft[1],size:FS.get(ft[2]),mime_type:'',content:t,file_name:ft[1]}}}
  return o}
async function markSeen(c,dialog){const r=await roomOf(c,dialog);if(r){const s=await load(c);const ids=[r.id].concat(r.kind==='dm'?s.rooms.filter(x=>x.kind==='dm'&&x.id!==r.id&&canonMap(c,s)[x.id]===r.id).map(x=>x.id):[]);await Promise.all(ids.map(i=>c.oce.post('/team-chat/rooms/'+i+'/read/',{}).catch(()=>{})));drop(c.oce.token,'chat');drop(c.oce.token,'dash')}}
async function history(c,dialogId,offset,limit){const r=await roomOf(c,dialogId);if(!r)return [];
  const a=await messages(c,r);const off=Math.max(0,Number(offset)||0),lim=Math.max(1,Math.min(100,Number(limit)||15));
  // The client sends offset = items it already shows, and message() drops empty system rows, so page over the RENDERED list, not raw rows.
  const cnt=a.map(m=>message(m,0)?Math.max(1,(m.document_ids||[]).filter(Boolean).length):0);
  const R=cnt.reduce((x,y)=>x+y,0),hi=Math.max(0,R-off),lo=Math.max(0,hi-lim);
  const win=[];let pos=0;for(let i=0;i<a.length&&pos<hi;i++){if(pos+cnt[i]>lo)win.push([a[i],pos]);pos+=cnt[i]}
  const F=require('./files');await Promise.all([F.prefetch(c,win.map(x=>x[0]))]);
  return peerRead(c,r,win.flatMap(([m,p])=>F.expand(m,p+1,message).filter(Boolean).map((e,j)=>Object.assign(e,{msg_index:p+j+1,_pos:p+j}))).filter(e=>e._pos>=lo&&e._pos<hi).map(e=>{delete e._pos;return e}).reverse())}// client renders each getHistory page reversed: send newest first
// whole room history, paged backwards with the `before` cursor (OCE page max 100), capped at 2000
const raw=(c,r,max=60)=>memo(c.oce.token,'msg:'+r.id+(max===60?'':':'+max),10000,async()=>{let all=[],before=null;
  for(let i=0;i<max;i++){const l=await c.oce.get('/team-chat/rooms/'+r.id+'/messages/?limit=100'+(before?'&before='+before:''));const a=(Array.isArray(l)?l:(l.results||[])).slice().sort(byTime);
    const seen=new Set(all.map(m=>m.id));const fresh=a.filter(m=>!seen.has(m.id));all=fresh.concat(all);if(a.length<100||!fresh.length)break;before=a[0].id}
  return all});
// MIZITO_COMPANY_HIDE_TEST_BEFORE (ISO): company-room messages without a mizito_id created before it are hidden (old Mizito has no such messages); unset = off
const HIDE_TEST_BEFORE=process.env.MIZITO_COMPANY_HIDE_TEST_BEFORE||'';
const messages=async(c,r)=>{let all=await raw(c,r);
  if(r.kind==='company'&&HIDE_TEST_BEFORE)all=all.filter(m=>(m.metadata&&m.metadata.mizito_id)||String(m.created_at||'')>=HIDE_TEST_BEFORE);
  if(r.kind==='company'){const s=await load(c);const g=s.rooms.find(x=>x.kind==='project'&&x.name==='عمومی');
    if(g&&!PR.hiddenId(c,g.id)&&!all.some(isCoMsg)){const gm=await raw(c,g,80);all=all.concat(gm.filter(isCoMsg).map(m=>Object.assign({},m,{room_id:r.id})));all.sort(byTime)}}
  else if(r.kind==='dm'){const s=await load(c),cm=canonMap(c,s);for(const x of s.rooms){if(x.kind==='dm'&&x.id!==r.id&&cm[x.id]===r.id&&!PR.hiddenId(c,x.id)){const o=await raw(c,x);all=all.concat(o.map(m=>Object.assign({},m,{room_id:r.id})))}}all.sort(byTime)}
  else if(r.kind==='project'&&r.name==='عمومی')all=all.filter(m=>!isCoMsg(m));
  return all};
// Two DM rooms with the same peer: getDialogs keeps one (oneDmPerPeer). Any later reference to the dropped room (opened chat, history, WS push) would make the client call chat.fixDialogs + workspace.switch in a loop, so every DM id resolves to the kept (canonical) room. Same order as getDialogs: newest first.
// cache per caller role (s is memoized per token): built only from rooms this caller may see
function canonMap(c,s){const K=PR.isAdmin(c)?'_canonA':'_canonN';if(s[K])return s[K];const dms=PR.visibleRooms(c,s.rooms).filter(r=>r.kind==='dm').map(r=>({r,d:dialog(c,r,s)})).sort((a,b)=>(b.d.last_message_date||'').localeCompare(a.d.last_message_date||''));
  const seen={},map={};for(const x of dms){const k=x.d.peer_user;if(!k)continue;if(!seen[k])seen[k]=x.r.id;map[x.r.id]=seen[k]}return s[K]=map}
// own DM messages the peer has read (OCE room peer_read_at, max over merged duplicate DM rooms): seen_count 1, seen true
async function peerRead(c,r,list){if(r.kind!=='dm')return list;const s=await load(c),cm=canonMap(c,s);let t=0;
  for(const x of s.rooms)if(x.kind==='dm'&&x.peer_read_at&&(x.id===r.id||cm[x.id]===r.id))t=Math.max(t,Date.parse(x.peer_read_at));
  if(t)for(const o of list)if(o.from===c.me.hexId&&Date.parse(o.date)<=t){o.seen_count=1;o.seen=true}
  return list}
// numeric: localeCompare ranks '.' before '+', so '47.548+00:00' sorted before '47+00:00'
const byTime=(x,y)=>(Date.parse(x.created_at)-Date.parse(y.created_at))||String(x.id).localeCompare(String(y.id));
const roomOf=async(c,id)=>{const s=await load(c);const r=s.roomBy[id]||null;if(!r)return null;let out=r;if(r.kind==='dm'){const k=canonMap(c,s)[r.id];if(k&&k!==r.id){console.log('dm-dup remap',hex(r.id),'->',hex(k));out=s.rooms.find(x=>x.id===k)||r}}
  // gate after the remap too: a remap target must never expose a hidden room
  return PR.hiddenId(c,id)||PR.hiddenId(c,out.id)?null:out};
// Mizito keys DM dialogs by peerId (peer_user). Two DM rooms with the same peer make the client's dialog loader return undefined for the second one (chat bounces with TypeError undefined.dialog_type). Keep the first (newest, list is pre-sorted) per peer.
function oneDmPerPeer(list){const seen=new Set();return list.filter(d=>{if(d.is_group)return true;const k=d.peer_user;if(!k)return true;if(seen.has(k))return false;seen.add(k);return true})}
// The client tags a message it sends with randomId and local (its pending bubble). OCE stores the tag in message metadata, the realtime echo returns it,
// and the client swaps its pending bubble for the real message instead of drawing a second one. Shared by text and file sends, all room kinds.
const tagOk=v=>typeof v==='number'?Number.isFinite(v):(typeof v==='string'&&v.length>0&&v.length<=64);
const echoMeta=b=>{b=b||{};return tagOk(b.randomId)&&tagOk(b.local)?{cl:{rid:b.randomId,local:b.local}}:{}};
const echoTo=(o,meta)=>{const t=meta&&meta.cl;if(o&&t&&tagOk(t.rid)&&tagOk(t.local)){o.randomId=t.rid;o.local=t.local}return o};
// group settings member actions: project rooms only. OCE decides who may change members; its errors reach the client (403 -> forbidden).
const MP=r=>'/projects/'+r.project_id+'/members/';
const oce403=e=>{if(/ 403$/.test(e.message))throw new Error('forbidden');throw e};
async function memberRoom(c){const r=await roomOf(c,c.b.dialog);if(!r)throw new Error('unknown dialog');if(r.kind!=='project'||!r.project_id)throw new Error('member change not supported for this room');return r}
async function memberId(c,r){const h=String(c.b.user||'');if(h===c.me.hexId)return c.me.id;const u=(await load(c)).colBy[h];if(u)return u.id;
  const m=(await require('./projects').members(c,r.project_id)).find(x=>hex(x.user_id)===h);if(m)return m.user_id;
  const x=(await everyone(c)).find(x=>hex(x.id)===h);if(x)return x.id;throw new Error('user not found')}
const changed=(c,r)=>{drop(c.oce.token,'pm:'+r.project_id);drop(c.oce.token,'chat');return {}};
const routes={
 // org mode: admin or manager sets a member's سمت سازمانی = OCE job_title (PATCH /users/{id}/job-title); Mizito sends {user_id (hex24), workspaceRoleName}
 '/api/workspace/updateWorkspaceRoleName':async c=>{if(!c.me||!['admin','manager'].includes(c.me.role))throw new Error('forbidden');const s=await load(c),u=s.col.find(x=>hex(x.id)===c.b.user_id);if(!u)throw new Error('user not found');await c.oce.call('PATCH','/users/'+u.id+'/job-title',{job_title:String(c.b.workspaceRoleName||'').trim()});require('../lib/cache').drop(c.oce.token,'chat');return {}},
 '/api/workspace/getUsers':async c=>{const s=await load(c);const us=s.col.slice();if(!s.colBy[c.me.hexId])us.push({id:c.me.id,full_name:c.me.name,avatar_url:c.me.raw&&c.me.raw.avatar_url||null});const all=await c.oce.get('/correspondence/recipients/?limit=500').catch(()=>[]);const seen=new Set(us.map(u=>hex(u.id)));(Array.isArray(all)?all:all.items||[]).forEach(u=>{if(!seen.has(hex(u.id))){seen.add(hex(u.id));us.push(u)}});if(OD.on(c)){const P=require('./projects'),have=new Set(us.map(u=>hex(u.id)));await Promise.all(s.rooms.filter(r=>r.kind==='project'&&r.project_id).map(r=>P.members(c,r.project_id)));for(const r of s.rooms)if(r.kind==='project'&&r.project_id)for(const m of await P.members(c,r.project_id)){const h=hex(m.user_id),nm=m.full_name||m.name||m.user_name;if(h&&nm&&!have.has(h)){have.add(h);us.push({id:m.user_id,full_name:nm})}}} // project-room senders missing from colleagues: real name+photo instead of the generic icon
  const mz=await require('./letters').mzNames(c);
  const del=[...new Set([...(mz.length?require('../lib/letter-senders').names():[]),...mz,...(OD.on(c)?OD.extraNames():[])])].map(n=>delUser(c,n));return {users:us.map(u=>mizUser(c,u)).concat(del),user_status:us.map((u,i)=>({user_id:hex(u.id),order:i}))}},
 '/api/chat/getDialogs':async c=>{const s=await load(c);const ds=await Promise.all(PR.visibleRooms(c,s.rooms).map(async r=>enrichProject(c,r,dialog(c,r,s))));const out=oneDmPerPeer(ds.filter(d=>d&&typeof d==='object'&&d._id).sort((a,b)=>(b.last_message_date||'').localeCompare(a.last_message_date||'')||String(a._id).localeCompare(String(b._id))));
  // owner old-UI parity: project badge counts one unread project room (old Arash value 1), imported history never inflates it
  if(OD.on(c)&&process.env.MIZITO_OWNER_ZERO_UNREAD==='1'){let seen=false;out.forEach(d=>{if(d.is_project_group||d.project_entity){if(!seen){d.unread_count=1;seen=true}else d.unread_count=0}else d.unread_count=0})}
  // owner old-UI parity: the 77 CRM customer entities are chat dialogs in old Mizito (stored snapshot, managers' own data)
  if(OD.on(c)){const cu=OD.snap('dash-customer-dialogs',[]);for(const d of cu){const x=c.J(d);x.seen=[{user:c.me.hexId,seen_count:x.messages_count||0}];out.push(x)}out.sort((a,b)=>(b.last_message_date||'').localeCompare(a.last_message_date||''))}
  return {dialogs:out,pin_dialogs:[]}},
 '/api/chat/getChatView':async c=>{const r=await roomOf(c,c.b.dialog);if(!r)return {};const d=dialog(c,r,await load(c));await enrichProject(c,r,d);d.messages_count=(await messages(c,r)).length;d.seen=[{user:c.me.hexId,seen_count:d.messages_count}];return d},
 '/api/chat/getFullChat':async c=>{const r=await roomOf(c,c.b.dialog);if(!r)return {};const d=dialog(c,r,await load(c));d.messages_count=(await messages(c,r)).length;
  await enrichProject(c,r,d);
  // settings: the client's group dialog does r.settings.not_mute=!r.settings.mute, so a missing object threw and showed 0 members
  return Object.assign({},d,{settings:d.settings||{mute:false},participants:d.members,participants_count:d.members.length,admins:d.group_admins||[]})},
 '/api/chat/inviteUser':async c=>{const r=await memberRoom(c),u=await memberId(c,r);await c.oce.post(MP(r),{user_id:u,role:'member'}).catch(oce403);return changed(c,r)},
 '/api/chat/deleteUser':async c=>{const r=await memberRoom(c),u=await memberId(c,r);await c.oce.call('DELETE',MP(r)+u).catch(oce403);return changed(c,r)},
 // admin = project_manager, else member. Remove then re-add; if the re-add fails, put the previous role back.
 '/api/chat/setAdmin':async c=>{const r=await memberRoom(c),u=await memberId(c,r),prev=(await require('./projects').members(c,r.project_id)).find(m=>hex(m.user_id)===hex(u));
  if(prev&&prev.role==='owner')throw new Error('forbidden');
  if(prev)await c.oce.call('DELETE',MP(r)+u).catch(oce403);
  await c.oce.post(MP(r),{user_id:u,role:c.b.isAdmin===true?'project_manager':'member'}).catch(async e=>{if(prev)await c.oce.post(MP(r),{user_id:u,role:prev.role}).catch(()=>{});oce403(e)});
  return changed(c,r)},
 // start a private chat: OCE returns the existing DM or makes one. Group creation (no `user`) is not handled here.
 '/api/chat/createDialog':async c=>{const h=String(c.b.user||'');if(!h||h===c.me.hexId)throw new Error('private chat needs another user');const s=await load(c);
  const u=s.colBy[h]||(await everyone(c)).find(x=>hex(x.id)===h);if(!u)throw new Error('user not found');
  const r=await c.oce.post('/team-chat/rooms/',{kind:'dm',member_ids:[c.me.id,u.id]}).catch(oce403);drop(c.oce.token,'chat');
  return dialog(c,Object.assign({created_at:new Date().toISOString()},r,{name:u.full_name,member_ids:[c.me.id,u.id]}),s)},
 '/api/chat/getHistory':async c=>{if(!(Number(c.b.offset)>0))await markSeen(c,c.b.dialog).catch(()=>{});return history(c,c.b.dialog,c.b.offset,c.b.limit||15)},
 '/api/chat/getMessages':async c=>{const r=await roomOf(c,c.b.dialog);if(!r)return [];const a=await messages(c,r);const mids=new Set(c.b.mids||[]);const hits=a.filter(m=>mids.has(hex(m.id)));const F=require('./files');await Promise.all([F.prefetch(c,hits)]);return peerRead(c,r,hits.flatMap((m,i)=>F.expand(m,i+1,message)).filter(Boolean))},
// fixDialogs: client only waits for it, then switches workspace; nothing to repair in OCE
 '/api/chat/fixDialogs':async()=>({}),
 '/api/chat/seen':async c=>{await markSeen(c,c.b.dialog);return {}},
 '/api/chat/send':async c=>{const r=await roomOf(c,c.b.dialog);if(!r)throw new Error('unknown dialog');
  const m=await c.oce.post('/team-chat/rooms/'+r.id+'/messages/',{text:c.b.message||'',reply_to_id:null,document_ids:[],mentions:[],metadata:echoMeta(c.b)});drop(c.oce.token,'msg:'+r.id);return echoTo(message(m),m.metadata)},
 // top search, chats part: OCE text search over every room the caller can read (company, project, group, direct). msg_index 0: the client asks getMessageIndex when a hit is opened.
 '/api/chat/search':async c=>{const q=String(c.b.search_str||'').trim();if(c.b.mode==='customers'||q.length<2||c.b.bookmarked)return [];
  const off=Math.max(0,Number(c.b.offset)||0);let rows;
  try{rows=await c.oce.get('/team-chat/messages/search/?q='+encodeURIComponent(q)+'&offset='+off+'&limit=20')}catch(e){if(/ 40[34]$/.test(e.message))return [];throw e}
  const s=await load(c),cm=canonMap(c,s),co=s.rooms.find(x=>x.kind==='company'),out=[];
  for(const m of (Array.isArray(rows)?rows:[])){const r=s.roomBy[hex(m.room_id)];if(!r||PR.hiddenId(c,r.id))continue;
    let rid=r.kind==='dm'&&cm[r.id]?cm[r.id]:r.id;
    if(r.kind==='project'&&r.name==='عمومی'&&isCoMsg(m)&&co)rid=co.id;
    if((rid===(co&&co.id))&&HIDE_TEST_BEFORE&&!(m.metadata&&m.metadata.mizito_id)&&String(m.created_at||'')<HIDE_TEST_BEFORE)continue;
    const o=message(Object.assign({},m,{room_id:rid}),0);if(o)out.push(o)}
  return out},
 // message detail modal (جزئیات پیام): the client waits for this answer, so an unknown route kept the spinner for ever. OCE keeps no per-message delivery, so lists are empty and edit/delete are not offered.
 '/api/chat/getStatusDetails':async c=>{const r=await roomOf(c,c.b.dialog);if(!r)return {};const m=(await messages(c,r)).find(x=>hex(x.id)===String(c.b.mid));return {from:m&&m.author_id?hex(m.author_id):null,msg_date:m?c.iso(m.created_at):null,can_delete:false,can_delete_admin:false,can_delete_admin_:false,can_update:false,last_msg:'',seen:[],delivered:[],seen_users:[],delivered_users:[]}},
 // position of a message in the rendered history (search hit opened)
 '/api/chat/getMessageIndex':async c=>{const r=await roomOf(c,c.b.dialog);if(!r)return {};const a=await messages(c,r);let pos=0;
  for(const m of a){const n=message(m,0)?Math.max(1,(m.document_ids||[]).filter(Boolean).length):0;if(hex(m.id)===String(c.b.mid))return {msg_index:pos+1,mid:String(c.b.mid)};pos+=n}return {}},
};
// avatar / chat-photo redirects: presigned, per user
async function cdn(c,name){
  if(/^ph-[0-9a-f]{32}$/.test(name)){const u=name.slice(3).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
    const j=await c.oce.get('/documents/photos/'+u+'/file-url/');return {redirect:j.url||j.file_url||j.download_url||null}}
  const m=/^(?:dl\/)?av-([0-9a-f]{24})$/.exec(name);if(m){const s=await load(c);const u=s.colBy[m[1]]||(m[1]===c.me.hexId&&c.me.raw&&c.me.raw.avatar_url?{id:c.me.id,full_name:c.me.name,avatar_url:c.me.raw.avatar_url}:undefined); // own photo: caller is not in own colleague list
    // OCE colleagues avatar_url is relative with a cache-buster: /api/v1/users/<id>/avatar?v=<stamp>. server.js rejects query strings, so strip it here.
    if(!(u&&u.avatar_url)){const f=avFile(m[1])||(OD.on(c)&&(u?OD.photoFile(u.full_name):OD.photoFileById(m[1])));if(f)return {body:require('fs').readFileSync(f),type:'image/jpeg'}}
    if(u&&u.avatar_url){const abs=/^https?:\/\//i.test(u.avatar_url);return {redirect:abs?u.avatar_url:null,oceAvatar:abs?null:u.avatar_url.split('?')[0]}}}
  return null}
// document ids (dashless, lowercase) of messages in rooms hidden from this caller; /cdn ph-/dl- for these answer 404
async function hiddenDocs(c){const s=await load(c),out=new Set();for(const r of s.rooms){if(!PR.hiddenId(c,r.id))continue;for(const m of await raw(c,r))for(const d of (m.document_ids||[]))out.add(String(d).replace(/-/g,'').toLowerCase())}return out}
async function hiddenDoc(c,name){const m=/^(?:dl[-\/])?(?:ph-)?([0-9a-fA-F-]{32,36})$/.exec(String(name||''));if(!m)return false;return (await hiddenDocs(c)).has(m[1].replace(/-/g,'').toLowerCase())}
module.exports={routes,cdn,load,message,messages,echoMeta,echoTo,canonMap,dialog,roomOf,hiddenDoc,peerRead};
