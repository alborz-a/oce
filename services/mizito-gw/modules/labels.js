// Mailbox labels («برچسب‌ها») of the letters screens, on OCE /correspondence/labels (per owner, like Mizito's own per-user labels).
// OCE keeps name only: colour lives in shapes/label-colors.json (imported labels) + data/label-colors.json (UI-made, best effort).
// Rename (PATCH) and delete (DELETE) go to OCE /correspondence/labels/{id}/ (owner only); failures answer a Farsi message, never a fake success.
const fs=require('fs'),path=require('path');
const {hex}=require('../lib/oce');
const {memo,drop}=require('../lib/cache');
const L=require('./letters'),P=require('./projects');
const GENERAL=process.env.MIZITO_GENERAL_PROJECT_ID||'d4665ee3-30a7-427c-9e43-e0d541caa03e';
const BOXES=['inbox','outbox','archived'];
const PALETTE=['blue','green','purple','red','grey','light-blue','red-dark'];
const DATA=process.env.GW_DATA_DIR||'/opt/mizito-gw/data/label-colors.json';
const rd=f=>{try{const o=JSON.parse(fs.readFileSync(f,'utf8'));return o&&typeof o==='object'&&!Array.isArray(o)?o:{}}catch(e){return {}}};
// colours: imported defaults by name (Arash's labels) + UI-made ones keyed per owner, so one user never recolours another's labels
const DEF=Object.assign(Object.create(null),rd(path.join(__dirname,'../shapes/label-colors.json')));
const USER=Object.assign(Object.create(null),rd(DATA));
const key=(c,n)=>(c.me&&c.me.id)+'\u0000'+n;
const colorOf=(n,c)=>(c&&USER[key(c,n)])||DEF[n]||PALETTE[[...n].reduce((a,ch)=>a+ch.charCodeAt(0),0)%PALETTE.length];
const setColor=(c,n,col)=>{if(typeof col!=='string'||!PALETTE.includes(col))return;USER[key(c,n)]=col;try{fs.writeFileSync(DATA,JSON.stringify(USER))}catch(e){console.log('WARN label colour not persisted',e.code||e.message)}};
const obj=(l,c)=>({_id:hex(l.id),title:l.name,color:colorOf(l.name,c),type:'inbox',deleted:false});
const fail=m=>({success:false,msg:m});
const NOPE='این عملیات روی برچسب هنوز پشتیبانی نمی‌شود';

const labelList=c=>memo(c.oce.token,'lb:list',10000,async()=>{const r=await c.oce.get('/correspondence/labels/');return Array.isArray(r)?r:(r.items||[])});
const mailbox=(c,box)=>memo(c.oce.token,'mb:'+box,10000,()=>c.oce.pages('/correspondence/mailbox/?box='+box,100,2000));
const mzRows=c=>memo(c.oce.token,'mz:general',10000,async()=>{try{const a=await c.oce.pages('/correspondence/?project_id='+GENERAL,100,3000);return a.filter(x=>x&&x.metadata&&x.metadata.source==='mizito-export')}catch(e){return []}},900000);
const bust=c=>{['lb:list','lb:map','bm:alias'].concat(BOXES.map(b=>'mb:'+b)).forEach(n=>drop(c.oce.token,n))};

// bookmarks («نشان‌شده‌ها»): per user thread list in data/bookmarks.json (OCE has no store for them)
const BMF=path.join(path.dirname(DATA),'bookmarks.json');
const BM=Object.assign(Object.create(null),rd(BMF));
const bmSet=c=>new Set(BM[c.me&&c.me.id]||[]);
const bmSave=()=>{try{fs.writeFileSync(BMF,JSON.stringify(BM))}catch(e){console.log('WARN bookmarks not persisted',e.code||e.message)}};
// one letter has several ids (mailbox thread, letter, Mizito thread of the duplicate export row): a bookmark on any of them counts
function aliasGroups(sets){const g=new Map();for(const ids of sets){const s=new Set(ids.filter(Boolean).flatMap(i=>[...(g.get(i)||[i])]));for(const i of s)g.set(i,s)}return g}
const sameIds=(g,i)=>[...(g.get(i)||[i])];
const aliases=c=>memo(c.oce.token,'bm:alias',10000,async()=>{const th={},sets=[];for(const x of await mzRows(c)){const t=(x.metadata||{}).thread;if(t){th[hex(x.id)]=hex(t);sets.push([hex(x.id),hex(t)])}}
  for(const box of BOXES)for(const r of await mailbox(c,box))sets.push([hex(r.thread_id),hex(r.id),th[hex(r.id)]]);return aliasGroups(sets)});
// thread / letter hex id -> label hex ids, from the caller's mailbox rows (labels sit on every letter of a thread; the list shows the newest)
async function tmap(c){return memo(c.oce.token,'lb:map',10000,async()=>{const t={},l={};
  for(const box of BOXES)for(const r of await mailbox(c,box)){const ids=(r.labels||[]).map(x=>hex(x.id));if(!ids.length)continue;t[hex(r.thread_id)]=ids;l[hex(r.id)]=ids}
  return {t,l}})}
// Mizito-export rows carry the Mizito thread id: reach it through the mailbox row of the same letter id
async function mzThread(c,m){const rows=await mzRows(c),out={};for(const x of rows){const ids=m.l[hex(x.id)];if(ids&&x.metadata&&x.metadata.thread)out[hex(x.metadata.thread)]=ids}return out}
async function decorate(c,rows){if(!Array.isArray(rows)||!rows.length)return rows;const m=await tmap(c);const bm=bmSet(c),g=bm.size?await aliases(c):new Map();let mz=null;
  for(const r of rows){let ids=m.t[r.thread]||m.l[r._id];
    if(!ids&&Object.keys(m.l).length){mz=mz||await mzThread(c,m);ids=mz[r.thread]}
    r.labels=ids||[];r.bookmarked=[r.thread,r._id].some(k=>sameIds(g,k).some(i=>bm.has(i)))}
  return rows}

const routes={};
const getAllBase=P.routes['/api/labels/getAll'];
// task / notes / crm label definitions come from the export captures (read-only: OCE has no store for them)
const DEFS=rd(path.join(__dirname,'../shapes/label-defs.json'));
const defList=t=>Object.entries(DEFS[t]||{}).map(([id,d])=>({_id:id,title:d.title,color:d.color,type:t,deleted:false}));
// project labels are the OCE project groups (the ids on each project card); the export only supplies their colours
async function projectLabels(c){const r=await getAllBase(c),col=new Map(defList('project').map(d=>[d.title,d.color]));return {labels:r.labels.map(l=>Object.assign({},l,{color:col.get(l.title)||l.color})),label_status:r.label_status}}
routes['/api/labels/getAll']=async c=>{if(c.b.type==='project')return projectLabels(c);if(c.b.type!=='inbox'){if(DEFS[c.b.type]){const a=defList(c.b.type);return {labels:a,label_status:a.map((l,i)=>({label_id:l._id,order:a.length-i}))}}return getAllBase?getAllBase(c):{labels:[],label_status:[]}}
  const a=await labelList(c);return {labels:a.map(l=>obj(l,c)),label_status:a.map((l,i)=>({label_id:hex(l.id),order:a.length-i}))}};
routes['/api/labels/sendUsage']=async()=>({success:true});
routes['/api/labels/add']=async c=>{if(c.b.type!=='inbox')return fail(NOPE);const title=String(c.b.title||'').trim();if(!title)return fail('عنوان برچسب خالی است');
  try{const l=await c.oce.post('/correspondence/labels/',{name:title});setColor(c,title,c.b.color);bust(c);return {success:true,label:obj(l,c)}}
  catch(e){return fail(/ 409$/.test(e.message)?'برچسبی با این نام وجود دارد':'ایجاد برچسب ناموفق بود')}};
routes['/api/labels/save']=async c=>{if(c.b.type!=='inbox')return fail(NOPE);const a=await labelList(c),l=a.find(x=>hex(x.id)===String(c.b.label_id));if(!l)return fail('برچسب پیدا نشد');
  const title=String(c.b.title||'').trim()||l.name;let name=l.name;
  if(title!==l.name){try{const r=await c.oce.call('PATCH','/correspondence/labels/'+l.id+'/',{name:title});name=r.name;setColor(c,name,colorOf(l.name,c))}
    catch(e){return fail(/ 409$/.test(e.message)?'برچسبی با این نام وجود دارد':'تغییر نام برچسب ناموفق بود')}bust(c)}
  setColor(c,name,c.b.color);return {success:true}};
routes['/api/labels/delete']=async c=>{if(c.b.type!=='inbox')return fail(NOPE);const a=await labelList(c),l=a.find(x=>hex(x.id)===String(c.b.label_id));if(!l)return fail('برچسب پیدا نشد');
  try{await c.oce.call('DELETE','/correspondence/labels/'+l.id+'/');bust(c);return {success:true}}catch(e){return fail('حذف برچسب ناموفق بود')}};

// OCE letter uuids of a thread (hex thread id = OCE thread or Mizito thread); null when the caller cannot see it
async function threadObj(c,h){h=String(h);let id=null;
  for(const b of BOXES){const r=(await mailbox(c,b)).find(x=>hex(x.thread_id)===h||hex(x.id)===h);if(r){id=r.id;break}}
  if(!id){const x=(await mzRows(c)).find(x=>hex(x.id)===h||hex((x.metadata||{}).thread)===h);if(x)id=x.id}
  if(!id)return null;return c.oce.get('/correspondence/'+id+'/thread/')}
async function threadLetters(c,h){const t=await threadObj(c,h);return t?(t.messages||[]).map(m=>m.id):null}
routes['/api/inbox/getMessageLabels']=async c=>{const m=await tmap(c);let ids=m.t[String(c.b.thread)]||m.l[String(c.b.thread)];
  if(!ids)ids=(await mzThread(c,m))[String(c.b.thread)]||[];const a=await labelList(c);return a.filter(l=>ids.includes(hex(l.id))).map(l=>obj(l,c))};
routes['/api/inbox/changeMessageLabels']=async c=>{const want=new Set((c.b.labels||[]).map(String)),all=await labelList(c);
  const letters=await threadLetters(c,c.b.thread);if(!letters)return fail('نامه پیدا نشد');
  const m=await tmap(c);const have=new Set(m.t[String(c.b.thread)]||m.l[String(c.b.thread)]||(await mzThread(c,m))[String(c.b.thread)]||[]);
  const job=[];for(const l of all){const h=hex(l.id),w=want.has(h);if(w===have.has(h)&&!w)continue;
    for(const lid of letters)job.push(c.oce.call(w?'POST':'DELETE','/correspondence/'+lid+'/labels/'+l.id+'/').catch(()=>null))}
  await Promise.all(job);bust(c);return {success:true}};

// list: one row per thread with its label ids; label_id filter spans inbox, outbox and archive (Mizito's search mode), 50 per page
const baseInbox=L.routes['/api/inbox/getInbox'],baseHist=L.routes['/api/inbox/getHistory'];
routes['/api/inbox/getInbox']=async c=>{const lid=String(c.b.label_id||''),bmOnly=c.b.bookmarked===true&&!String(c.b.search_str||'').trim();if(!lid&&!bmOnly)return decorate(c,await baseInbox(c));
  const seen=new Set();let rows=[];const idT={};for(const x of await mzRows(c))if(x.metadata&&x.metadata.thread)idT[hex(x.id)]=hex(x.metadata.thread);
  for(const box of BOXES)for(const r of await baseInbox(Object.assign({},c,{b:Object.assign({},c.b,{mode:box,label_id:undefined,bookmarked:undefined,search_str:undefined,offset:0})}))){const k=idT[r._id]||r.thread||r._id;if(!seen.has(k)){seen.add(k);rows.push(r)}}
  rows=(await decorate(c,rows)).filter(r=>(!lid||r.labels.includes(lid))&&(!bmOnly||r.bookmarked)).sort((a,b)=>String(b.send_date||'').localeCompare(String(a.send_date||'')));
  const off=Math.max(0,Number(c.b.offset)||0);return rows.slice(off,off+50)};
routes['/api/inbox/getHistory']=async c=>{const o=await baseHist(c);if(o&&o._id){const m=await tmap(c);let ids=m.t[o._id]||m.l[o._id]||(await mzThread(c,m))[o._id];o.labels=ids||[];const bm=bmSet(c),g=bm.size?await aliases(c):new Map();o.bookmarked=sameIds(g,o._id).some(i=>bm.has(i))}return o};

// inbox actions on OCE: archive/unarchive exist; reads are recorded when the thread is opened; bookmarks live in the gateway; delete and chat links have no OCE backing
const arch=up=>async c=>{const ls=await threadLetters(c,c.b.thread);if(!ls||!ls.length)return fail('نامه پیدا نشد');
  try{await c.oce.post('/correspondence/'+ls[0]+(up?'/archive/':'/unarchive/'));bust(c);return {success:true}}catch(e){return fail('انجام نشد')}};
for(const [n,f] of [['archive',arch(true)],['unArchive',arch(false)]]){routes['/api/inbox/'+n]=f;routes['/api/inbox/'+n+'/sender']=f;routes['/api/inbox/'+n+'.sender']=f}
routes['/api/inbox/seen']=async()=>({success:true});
routes['/api/inbox/toggleBookmark']=async c=>{const u=c.me&&c.me.id,t=String(c.b.thread||'');if(!u||!t)return fail('نامه پیدا نشد');const a=new Set(BM[u]||[]);if(c.b.bookmarked)a.add(t);else for(const i of sameIds(await aliases(c),t))a.delete(i);BM[u]=[...a];bmSave();return {success:true}};
// shortcut: OCE thread API exposes no per-recipient read time, so answer nothing rather than "all read"; map it when the API does
routes['/api/inbox/getSeenDetails']=async()=>[];
routes['/api/inbox/expandInboxRow']=async c=>{const t=await threadObj(c,c.b.thread);if(!t)return [];const m=await tmap(c),ids=m.t[hex(t.thread_id)]||[];
  return (t.messages||[]).map(x=>{const o=c.J(c.T.letter);o._id=o.msg_id=hex(x.id);o.from=x.sender_user_id?hex(x.sender_user_id):'';o.subject=t.subject||'';o.raw_content=o.short_content='';o.send_date=c.iso(x.sent_at);o.count=1;
    o.thread=String(c.b.thread);o.labels=ids;o.dialogs=[];o.attachments_count=(x.attachments||[]).length;o.unread=false;delete o.secretariat;return o})};
routes['/api/inbox/deleteMessage']=async()=>({ok:false,error:true,errorMessage:'حذف نامه هنوز پشتیبانی نمی‌شود'});
routes['/api/inbox/getMessageDialogs']=async()=>[];
routes['/api/inbox/changeMessageDialogs']=async()=>fail('اتصال نامه به گفتگو هنوز پشتیبانی نمی‌شود');
routes['/api/notes/setLabels']=async()=>fail('برچسب‌گذاری یادداشت هنوز پشتیبانی نمی‌شود');
module.exports={routes,colorOf,aliasGroups};
