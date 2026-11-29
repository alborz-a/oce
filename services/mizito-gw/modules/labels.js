// Mailbox labels («برچسب‌ها») of the letters screens, on OCE /correspondence/labels (per owner, like Mizito's own per-user labels).
// OCE keeps name only: colour lives in shapes/label-colors.json (imported labels) + data/label-colors.json (UI-made, best effort).
// Rename and delete need an OCE backend change (follow-up): they answer a clear message, never a fake success.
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
const bust=c=>{['lb:list','lb:map'].concat(BOXES.map(b=>'mb:'+b)).forEach(n=>drop(c.oce.token,n))};

// thread / letter hex id -> label hex ids, from the caller's mailbox rows (labels sit on every letter of a thread; the list shows the newest)
async function tmap(c){return memo(c.oce.token,'lb:map',10000,async()=>{const t={},l={};
  for(const box of BOXES)for(const r of await mailbox(c,box)){const ids=(r.labels||[]).map(x=>hex(x.id));if(!ids.length)continue;t[hex(r.thread_id)]=ids;l[hex(r.id)]=ids}
  return {t,l}})}
// Mizito-export rows carry the Mizito thread id: reach it through the mailbox row of the same letter id
async function mzThread(c,m){const rows=await mzRows(c),out={};for(const x of rows){const ids=m.l[hex(x.id)];if(ids&&x.metadata&&x.metadata.thread)out[hex(x.metadata.thread)]=ids}return out}
async function decorate(c,rows){if(!Array.isArray(rows)||!rows.length)return rows;const m=await tmap(c);let mz=null;
  for(const r of rows){let ids=m.t[r.thread]||m.l[r._id];
    if(!ids&&Object.keys(m.l).length){mz=mz||await mzThread(c,m);ids=mz[r.thread]}
    r.labels=ids||[]}
  return rows}

const routes={};
const getAllBase=P.routes['/api/labels/getAll'];
routes['/api/labels/getAll']=async c=>{if(c.b.type!=='inbox')return getAllBase?getAllBase(c):{labels:[],label_status:[]};
  const a=await labelList(c);return {labels:a.map(l=>obj(l,c)),label_status:a.map((l,i)=>({label_id:hex(l.id),order:a.length-i}))}};
routes['/api/labels/sendUsage']=async()=>({success:true});
routes['/api/labels/add']=async c=>{if(c.b.type!=='inbox')return fail(NOPE);const title=String(c.b.title||'').trim();if(!title)return fail('عنوان برچسب خالی است');
  try{const l=await c.oce.post('/correspondence/labels/',{name:title});setColor(c,title,c.b.color);bust(c);return {success:true,label:obj(l,c)}}
  catch(e){return fail(/ 409$/.test(e.message)?'برچسبی با این نام وجود دارد':'ایجاد برچسب ناموفق بود')}};
routes['/api/labels/save']=async c=>{if(c.b.type!=='inbox')return fail(NOPE);const a=await labelList(c),l=a.find(x=>hex(x.id)===String(c.b.label_id));if(!l)return fail('برچسب پیدا نشد');
  if(String(c.b.title||'').trim()!==l.name)return fail(NOPE+' (تغییر نام)');setColor(c,l.name,c.b.color);return {success:true}};
routes['/api/labels/delete']=async()=>fail(NOPE+' (حذف)');

// OCE letter uuids of a thread (hex thread id = OCE thread or Mizito thread); null when the caller cannot see it
async function threadLetters(c,h){h=String(h);let id=null;
  for(const b of BOXES){const r=(await mailbox(c,b)).find(x=>hex(x.thread_id)===h||hex(x.id)===h);if(r){id=r.id;break}}
  if(!id){const x=(await mzRows(c)).find(x=>hex(x.id)===h||hex((x.metadata||{}).thread)===h);if(x)id=x.id}
  if(!id)return null;const t=await c.oce.get('/correspondence/'+id+'/thread/');return (t.messages||[]).map(m=>m.id)}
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
routes['/api/inbox/getInbox']=async c=>{const lid=String(c.b.label_id||'');if(!lid)return decorate(c,await baseInbox(c));
  const seen=new Set();let rows=[];
  for(const box of BOXES)for(const r of await baseInbox(Object.assign({},c,{b:Object.assign({},c.b,{mode:box,label_id:undefined,search_str:undefined,offset:0})}))){const k=r.thread||r._id;if(!seen.has(k)){seen.add(k);rows.push(r)}}
  rows=(await decorate(c,rows)).filter(r=>r.labels.includes(lid)).sort((a,b)=>String(b.send_date||'').localeCompare(String(a.send_date||'')));
  const off=Math.max(0,Number(c.b.offset)||0);return rows.slice(off,off+50)};
routes['/api/inbox/getHistory']=async c=>{const o=await baseHist(c);if(o&&o._id){const m=await tmap(c);let ids=m.t[o._id]||m.l[o._id]||(await mzThread(c,m))[o._id];o.labels=ids||[]}return o};
module.exports={routes,colorOf};
