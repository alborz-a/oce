// Monitoring task numbers (charts, workspace counters) computed live from OCE tasks the manager can see; never from the stored old-Mizito files.
const R=require('./round2');
const MONTHS=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const FA=n=>String(n).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d]);
const ym=d=>{const p=new Intl.DateTimeFormat('en-u-ca-persian-nu-latn',{year:'numeric',month:'numeric'}).formatToParts(d).reduce((a,x)=>(a[x.type]=+x.value,a),{});return p.year*12+p.month-1};
const all=async c=>{const T=require('../modules/tasks');return [...await T.monPool(c,'open'),...await T.monPool(c,'completed')]};
// 12 Jalali months ending now; field = which task timestamp is counted (created_at, or updated_at of completed tasks)
async function chart(c,done){if(!c.isManager)return {labels:[],values:[]};const now=ym(new Date()),v=new Array(12).fill(0);
  for(const k of await all(c)){if(done&&k.status!=='completed')continue;const t=new Date(done?k.updated_at:k.created_at);if(isNaN(t))continue;const i=ym(t)-(now-11);if(i>=0&&i<12)v[i]++}
  return {labels:v.map((_,i)=>{const m=now-11+i;return MONTHS[((m%12)+12)%12]+' '+FA(Math.floor(m/12))}),values:v}}
// non-task fields (members, storage, letters...) stay from the stored file; the two task counters are live
async function workspace(c){const o=await R.guard('workspace',{})(c);if(!c.isManager)return o;const l=await all(c),d=l.filter(k=>k.status==='completed'),last=a=>a.reduce((m,k)=>String(k.updated_at||'')>m?String(k.updated_at):m,'')||null;
  return Object.assign({},o,{status:Object.assign({},o.status,{tasks_all:l.length,tasks_all_last_time:last(l),tasks_all_last_user:null,tasks_done:d.length,tasks_done_last_time:last(d),tasks_done_last_user:null})})}
module.exports={chart,workspace};
