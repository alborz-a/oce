// Gantt phases, task timeline and task links. All data lives in OCE: phases on the project metadata (mizito_phases),
// per task metadata (mizito_phase, mizito_start, mizito_links). No second store.
const crypto=require('crypto');
const {hex}=require('./oce');
const DEFAULT=1; // phase for dated tasks that were never put in a phase

const phasesOf=p=>{const a=p&&p.metadata&&p.metadata.mizito_phases;return Array.isArray(a)?a.filter(x=>x&&x.id&&x.title):[]};
// groups the client draws: root -1, the default phase (dated tasks without a phase), saved phases, closing 99999
function groups(p,tasks){
  const ph=phasesOf(p),by=new Map(ph.map(x=>[String(x.id),[]])),dflt=[];
  for(const k of tasks){const f=k.metadata&&k.metadata.mizito_phase;
    if(f===0)continue; // taken off the Gantt
    if(f&&by.has(String(f)))by.get(String(f)).push(hex(k.id));else if(k.due_date)dflt.push(hex(k.id))}
  return [{_id:-1,title:p.name,task_ids:[]}].concat(dflt.length?[{_id:DEFAULT,title:'وظایف دارای مهلت',task_ids:dflt}]:[],ph.map(x=>({_id:String(x.id),title:x.title,task_ids:by.get(String(x.id))})),{_id:99999,title:null,task_ids:[]})}
// Tehran calendar day of an ISO instant (OCE due_date is a plain date)
const day=s=>new Date(s).toLocaleDateString('en-CA',{timeZone:'Asia/Tehran'});
// add or drop one phase in the ordered list; prev = id of the phase it follows (-1 = first)
function savePhase(list,ph){
  const old=list.find(x=>String(x.id)===String(ph.id)),id=old?String(old.id):crypto.randomBytes(12).toString('hex'),a=list.filter(x=>x!==old);
  const pi=a.findIndex(x=>String(x.id)===String(ph.prevPhase)),at=ph.prevPhase===-1?0:pi>=0?pi+1:old?list.indexOf(old):a.length;
  a.splice(Math.min(at,a.length),0,{id,title:String(ph.title||'').trim().slice(0,200)||'فاز'});return {list:a,id}}
const linkSet=(m,other,v)=>{const l=Object.assign({},m&&m.mizito_links);if(v)l[other]=v;else delete l[other];return l};
module.exports={DEFAULT,phasesOf,groups,day,savePhase,linkSet};
