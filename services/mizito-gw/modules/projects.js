// Projects domain: OCE /projects/ (scoped by OCE to the caller). Settings members, Gantt phases/links: deferred.
const {hex}=require('../lib/oce');const chat=require('./chat');
const COLORS=['blue','green','red','orange','purple','teal'];
const ADMIN=['owner','lead','project_manager'];
const {memo}=require('../lib/cache');const OD=require('../lib/owner-dash');
const {groupLabel,groupsOf,coverFields,coverPhoto}=require('../lib/project-meta');const {hasCoverFile}=require('../lib/cover-store');
// a failed fetch is not cached: memo drops a rejected entry, so only this call gets []
async function members(c,pid){return memo(c.oce.token,'pm:'+pid,60000,()=>c.oce.get('/projects/'+pid+'/members/').then(m=>Array.isArray(m)?m:[]),900000).catch(()=>[])}
async function list(c){const arr=await memo(c.oce.token,'projects',15000,()=>c.oce.pages('/projects/',200,2000),600000);
  const s=await chat.load(c);const roomOf={};s.rooms.forEach(r=>{if(r.project_id&&!require('../lib/private-rooms').hiddenId(c,r.id))roomOf[hex(r.project_id)]=hex(r.id)});
  const act=arr.filter(p=>p.status!=='archived');const ms=await Promise.all(act.map(p=>members(c,p.id)));return act.map((p,i)=>{const o=c.J(c.T.project);o._id=hex(p.id);o.title=p.name;o.owner=p.owner_id?hex(p.owner_id):c.me.hexId;o.color=COLORS[i%6];
    o.deleted=false;const g=groupLabel(p);o.labels=g?[g._id]:[];const hc=hasCoverFile(String(p.id));Object.assign(o,coverFields(p,hc));const ph=coverPhoto(p,hc);if(ph)o.photo=ph;o.members_admin=(ms[i]||[]).filter(m=>ADMIN.includes(m.role)).map(m=>hex(m.user_id));if(p.owner_id&&!o.members_admin.includes(hex(p.owner_id)))o.members_admin.push(hex(p.owner_id));o.gantt_viewers=c.isManager?[c.me.hexId]:[];o.kanban_boards=[{_id:hex(p.id).slice(0,23)+'b',title:'برای انجام',color:'green2'}];o.dialog=roomOf[hex(p.id)]||null;o.archived=false;return o})}
// Project-wide task counts per project (all members, not caller-only): OCE GET /tasks/?project_id= paged, synthetic tasks hidden (lib/synthetic.js). Failure = zeros.
const {progressCounts,filterSynthetic}=require('../lib/synthetic');
const ZM={n:0,c:0,today:0,overdue:0,with_time:0,no_time:0};
// caller's own counts (responsible_id = caller) from the same project-wide list; open = not completed; today/overdue/with_time/no_time as dashboard.js
function tally(L){const today=new Date().toISOString().slice(0,10);const open=L.filter(t=>t.status!=='completed');const m={n:L.length,c:L.length-open.length,today:0,overdue:0,with_time:0,no_time:0};
  for(const t of open){if(!t.due_date){m.no_time++;continue}m.with_time++;const d=String(t.due_date).slice(0,10);if(d<today)m.overdue++;else if(d===today)m.today++}return m}
function mineCounts(c,L){const me=String((c.me&&c.me.id)||'').toLowerCase();return tally(filterSynthetic(L).filter(t=>String(t.responsible_id||'').toLowerCase()===me))}
let SEM=0;const SEMQ=[];const slot=()=>SEM<4?(SEM++,Promise.resolve()):new Promise(r=>SEMQ.push(r));const free=()=>{const n=SEMQ.shift();if(n)n();else SEM--};
// per-project task lists are heavy for OCE: at most 4 at once so the small boot lists (projects, members, rooms) are never starved
async function stats(c,pid){return memo(c.oce.token,'pstats:'+pid,30000,async()=>{await slot();try{const L=await c.oce.pages('/tasks/?project_id='+pid,500,20000);const k=progressCounts(L);return {n:k.n,c:k.c,p:k.p,me:mineCounts(c,L),all:tally(filterSynthetic(L))}}catch(e){console.warn('projects: tasks list failed for project '+pid+' status '+((e&&(e.status||e.statusCode))||'none'));return {n:0,c:0,p:0,me:ZM}}finally{free()}},900000)}
async function counts(c,raw){const ks=await Promise.all(raw.map(p=>stats(c,p.id)));const per={};raw.forEach((p,i)=>{per[hex(p.id)]=ks[i]});return per}
// whole-team task view: managers and project admins only; returns the project, else null
async function canGantt(c,h){const p=(await list(c)).find(x=>x._id===String(h));return p&&(c.isManager||p.members_admin.includes(c.me.hexId))?p:null}
const routes={
 '/api/projects/getList':async c=>{const p=await list(c);return {projects:p,project_status:p.map((x,i)=>({project_id:x._id,order:i}))}},
// chatSummary: per-chat task counters, same live OCE counts as allSummary; project from body.project or the room's project, zeros when unknown
 '/api/projects/chatSummary':async c=>{const z={me_completed:0,others_completed:0,me_completed_count:0,others_completed_count:0,me_remain_count:0};const raw=await listRaw(c);let p=raw.find(x=>hex(x.id)===String(c.b.project||''));
  if(!p&&c.b.dialog){const rm=(await chat.load(c)).roomBy[String(c.b.dialog)];if(rm&&rm.project_id)p=raw.find(x=>x.id===rm.project_id)}
  if(!p)return z;const k=await stats(c,p.id),m=k.me||ZM;const oc=Math.max(0,k.c-m.c);return {me_completed:m.c,others_completed:oc,me_completed_count:m.c,others_completed_count:oc,me_remain_count:m.n-m.c}}, '/api/projects/getListAdmin':async c=>list(c),
 '/api/projects/allSummary':async c=>{const t=c.J(c.T.summary),s0=t.summaries[0]||{};const raw=await listRaw(c);const [p,per]=await Promise.all([list(c),counts(c,raw.filter(x=>x.status!=='archived'))]);
  t.summaries=p.map(pr=>{const o=c.J(s0),k=per[pr._id]||{n:0,c:0,me:ZM},m=k.me||ZM;Object.keys(o).forEach(x=>{if(typeof o[x]==='number')o[x]=0});
   o.project=pr._id;o.name=pr.title;o.project_title=pr.title;o.total_tasks=o.total_tasks_count=k.n;o.others_completed=o.others_completed_count=Math.max(0,k.c-m.c);
   o.me_completed=o.me_completed_count=m.c;o.me_remain_count=m.n-m.c;o.others_today=(k.all?k.all.today:0)-m.today;o.others_overdue=(k.all?k.all.overdue:0)-m.overdue;o.others_with_time=(k.all?k.all.with_time:0)-m.with_time;o.others_no_time=(k.all?k.all.no_time:0)-m.no_time;o.me_today=m.today;o.me_overdue=m.overdue;o.me_with_time=m.with_time;o.me_no_time=m.no_time;o.is_archived=false;o.dialog=pr.dialog;o.boards={null:{_id:null,total_tasks:o.total_tasks,me_completed:m.c,me_today:m.today,me_overdue:m.overdue,me_with_time:m.with_time,me_no_time:m.no_time,others_completed:o.others_completed,last_completed:null}};o.last_completed=null;return o});
   if(OD.on(c)){const a=OD.snap('dash-allsummary',null);if(a&&a.summaries){const nz=v=>String(v||'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\s+/g,' ').trim(),by={};t.summaries.forEach(x=>{by[nz(x.name)]=x});const col=(await chat.load(c)).col;
     const sm=a.summaries.map(sn=>{const g=by[nz(sn.name)];if(!g)return null;const o=Object.assign({},sn,{project:g.project,dialog:g.dialog,boards:(sn.boards&&Object.keys(sn.boards).length)?sn.boards:(g.boards||{}),project_title:g.project_title||sn.name,is_archived:false});
       // live OCE counts override the stored snapshot counts (project-wide and caller's own)
       ['total_tasks','total_tasks_count','others_completed','others_completed_count','me_completed','me_completed_count','me_remain_count','me_today','me_overdue','me_with_time','me_no_time','others_today','others_overdue','others_with_time','others_no_time'].forEach(x=>{if(sn[x]==null&&x in g)o[x]=g[x]});return o}).filter(Boolean);
     // live projects not matched to a snapshot row stay in the list with live counts (were dropped before)
     if(sm.length){const hit=new Set(sm.map(x=>x.project));t.summaries=sm.concat(t.summaries.filter(x=>!hit.has(x.project)));if(a.max_delay){const md=c.J(a.max_delay);md.user=OD.uid(c,md.user,col);if(md.task){const tk=md.task;const sn=a.summaries.find(x=>x.project===tk.project),g=sn&&by[nz(sn.name)];if(g){tk.project=g.project;tk.dialog=g.dialog}tk.owner=OD.uid(c,tk.owner,col);tk.assignee=(tk.assignee||[]).map(x=>OD.uid(c,x,col))}t.max_delay=md}
     if(a.max_inbox_size)t.max_inbox_size={user:OD.uid(c,a.max_inbox_size.user,col),size:a.max_inbox_size.size}}}}
   return t},
 '/api/labels/getAll':async c=>{if(c.b.type==='crm')return c.isManager?require('../lib/round2').get('crm_labels',{labels:[],label_status:[]}):{labels:[],label_status:[]};if(c.b.type!=='project')return {labels:[],label_status:[]};const raw=(await listRaw(c)).filter(x=>x.status!=='archived');
   const all=groupsOf(raw).map(g=>({_id:g._id,title:g.title,color:g.color,type:'project',deleted:false}));
   return {labels:all,label_status:all.map((l,i)=>({label_id:l._id,order:i}))}},
 '/api/projects/get':async c=>{const id=String(c.b.projectId||c.b.project||c.b._id||'');return (await list(c)).find(x=>x._id===id)||{}},
 // deferred: phases/links need OCE schedule data, so every dated open task sits in one phase (the client ignores task_ids on the root group -1). Managers and project admins only.
 '/api/projects/getGanttData':async c=>{const id=String(c.b.project||'');const p=await canGantt(c,id);if(!p)return {groups:[],links:[],error:'forbidden'};
  const ids=(await require('./tasks').projectOpen(c,id)).filter(k=>k.due_date).map(k=>hex(k.id));return {groups:[{_id:-1,title:p.title,task_ids:[]}].concat(ids.length?[{_id:1,title:'وظایف دارای مهلت',task_ids:ids}]:[],{_id:99999,title:null,task_ids:[]}),links:[]}},
};
const listRaw=c=>memo(c.oce.token,'projects',15000,()=>c.oce.pages('/projects/',200,2000),600000);
module.exports={canGantt,routes,list,members,ADMIN,listRaw};
