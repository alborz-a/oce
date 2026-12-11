// Tasks domain: OCE /tasks/ (reads: my-tasks; writes: add, save, setCompleted, comments) as the caller. Hex ids map to uuids only through lists OCE returns for this user.
const {hex}=require('../lib/oce');
const {memo}=require('../lib/cache');
const {filterSynthetic}=require('../lib/synthetic');
// OCE has two not-done statuses (open, in_progress); a list that asks only for open hides in_progress tasks and their checklist ticks
const openOf=(c,p)=>Promise.all(['open','in_progress'].map(x=>c.oce.pages('/tasks/?project_id='+p.id+'&status='+x,500,5000).catch(()=>[]))).then(r=>r.flat());
const mine=c=>memo(c.oce.token,'mine',10000,async()=>filterSynthetic(await c.oce.pages('/tasks/my-tasks/',500,5000)),300000);
function row(c,k){const o=c.J(c.T.task);o._id=hex(k.id);o.access_token=hex(k.id);o.title=k.title;o.notes=k.description||'';o.owner=k.created_by?hex(k.created_by):c.me.hexId;o.assignee=[k.responsible_id?hex(k.responsible_id):null];o.assignee_last=[];o.responsible=null;
  o.progress=Math.round((k.checklist_progress||0)*100)/100;o.created_at=c.iso(k.created_at);o.modified_at=c.iso(k.updated_at);o.completed_by=[];o.completed_at=k.status==='completed'?c.iso(k.updated_at):null;
  o.project=hex(k.project_id);o.labels=(k.metadata&&Array.isArray(k.metadata.mizito_labels))?k.metadata.mizito_labels.map(String):[];o.attachments=[];o.has_attachments=false;o.deleted=false;o.completed=k.status==='completed';o.last_comment=null;o.has_comments=false;o.has_comments_with_deleted=false;o.dialog=null;o.dialog_message=null;o.checklist=(k.checklist||[]).map((x,i)=>({_id:String(x.id||'c'+i),title:x.text,checked:!!x.completed,checked_at:null,checked_by:null}));o.checklist_can=c.me.role==='admin'||c.isManager||(!!k.created_by&&hex(k.created_by)===c.me.hexId);
  if(k.due_date){o.alarm_at=new Date(k.due_date+'T08:00:00Z').toISOString();o.sort_date=o.alarm_at;o.deadline=o.alarm_at;o.has_deadline=true;o.deadline_used=true;const m=k.metadata||{};if(m.mizito_start){o.deadline_start=new Date(m.mizito_start+'T08:00:00Z').toISOString();o.has_deadline_start=true}}else{o.alarm_at=null;o.sort_date=null}if(k.metadata&&k.metadata.mizito_links)o.links=k.metadata.mizito_links;return o}
const pers=d=>new Intl.DateTimeFormat('en-u-ca-persian-nu-latn',{year:'numeric',month:'numeric'}).formatToParts(d).reduce((a,x)=>(a[x.type]=+x.value,a),{});
const OD=require('../lib/owner-dash');
// every open task of one project the caller can see (the Gantt shows the whole team, not only the caller)
async function projectOpen(c,h){const p=(await require('./projects').listRaw(c)).find(x=>hex(x.id)===String(h));return p?filterSynthetic(await openOf(c,p)):[]}
// owner dashboard lists
async function ownerList(c,kind){const all=await memo(c.oce.token,'ownerOpenTasks',120000,async()=>{const ps=await require('./projects').listRaw(c);const out=[];
    for(let i=0;i<ps.length;i+=6){const r=await Promise.all(ps.slice(i,i+6).map(p=>openOf(c,p)));r.forEach(a=>out.push(...a))}return filterSynthetic(out)},900000);
  const mineId=hex(c.me.id),sn=OD.snap('dash-tasks',{}),ids=new Set(sn[kind]||[]),mz=k=>k.metadata&&k.metadata.mizito_id;
  // inbox/outbox = live OCE rows (assigned to me / created by me for someone else) plus the OCE tasks the stored dashboard lists name by metadata.mizito_id (imported tasks have no OCE responsible). Row data stays live OCE; status decides done.
  const l=all.filter(k=>k.status!=='completed'&&(ids.has(mz(k))||(kind==='inbox'?hex(k.responsible_id)===mineId:(k.created_by&&hex(k.created_by)===mineId&&hex(k.responsible_id)!==mineId))));
  const col=l.some(k=>ids.has(mz(k)))?(await require('./chat').load(c)).col:[];
  return l.map(k=>{const o=row(c,k),m=mz(k);if(ids.has(m)){const as=(sn.assignees||{})[m];if(as&&as.length)o.assignee=as.map(x=>OD.uid(c,x,col));else if(kind==='inbox')o.assignee=[c.me.hexId];if(kind==='outbox')o.owner=c.me.hexId}return o})}
// manager monitoring list: tasks of every visible project (open, or done when filter.done_status), Mizito filter subset
const monPool=(c,st)=>memo(c.oce.token,'monTasks:'+st,120000,async()=>{const ps=await require('./projects').listRaw(c);const out=[];
    for(let i=0;i<ps.length;i+=6){const r=await Promise.all(ps.slice(i,i+6).map(p=>(st==='open'?openOf(c,p):c.oce.pages('/tasks/?project_id='+p.id+'&status='+st,500,5000).catch(()=>[]))));r.forEach(a=>out.push(...a))}return filterSynthetic(out)},900000);
// top search, tasks part: every task of the visible projects for managers, the caller's own tasks for everyone else; open or completed by filter.done_status; 10 per page by `from`
const norm=s=>String(s||'').replace(/[\u064a\u0649]/g,'\u06cc').replace(/\u0643/g,'\u06a9').replace(/[\u0660-\u0669]/g,d=>d.charCodeAt(0)-0x660).replace(/[\u06f0-\u06f9]/g,d=>d.charCodeAt(0)-0x6f0).toLowerCase();
async function searchTasks(c){const f=c.b.filter||{},done=!!(f.done_status||f.completed),q=norm(String(c.b.search_str).trim()),off=Math.max(0,Number(c.b.from)||0);
  const pool=c.isManager?await monPool(c,done?'completed':'open'):(await mine(c)).filter(k=>(k.status==='completed')===done);
  const l=pool.filter(k=>norm(k.title).includes(q)||norm(k.description).includes(q));
  l.sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));return l.slice(off,off+10).map(k=>row(c,k))}
async function monitorList(c){const f=c.b.filter||{},st=f.done_status?'completed':'open';
  const all=await monPool(c,st);
  const today=new Date().toISOString().slice(0,10),q=String(f.title||'').trim();
  let l=all.filter(k=>(!f.project||hex(k.project_id)===String(f.project))&&(!f.assignee||(k.responsible_id&&hex(k.responsible_id)===String(f.assignee)))&&(!f.owner||(k.created_by&&hex(k.created_by)===String(f.owner)))&&(!f.overdue_status||(k.due_date&&String(k.due_date).slice(0,10)<today))&&(!q||String(k.title||'').includes(q)));
  l.sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));return l.slice(0,200).map(k=>row(c,k))}
const routes={
 '/api/tasks/upcoming':async c=>{if(c.b.search&&String(c.b.search_str||'').trim())return searchTasks(c);if(c.b.monitor_tasks&&c.isManager)return monitorList(c);if(OD.on(c)&&c.b.from_dashboard&&(c.b.inbox||c.b.outbox))return ownerList(c,c.b.inbox?'inbox':'outbox');
  if(c.b.from_gantt_view&&c.b.project_id&&await require('./projects').canGantt(c,c.b.project_id))return (await projectOpen(c,c.b.project_id)).map(k=>row(c,k));
  const all=await mine(c),open=all.filter(k=>k.status!=='completed'),f=c.b.filter||{};
  if(c.b.project_id)return open.filter(k=>hex(k.project_id)===String(c.b.project_id)).map(k=>row(c,k));
  if(f.calendar_year){const p=open.filter(k=>{if(!k.due_date)return false;const q=pers(new Date(k.due_date));return q.year===f.calendar_year&&q.month===f.calendar_month});return p.map(k=>row(c,k))}
  return open.filter(k=>!k.due_date).slice(0,40).concat(open.filter(k=>k.due_date).slice(0,20)).map(k=>row(c,k))},
 '/api/tasks/getAll':async c=>{const all=await mine(c);const pid=c.b.project?String(c.b.project):null;return all.filter(k=>!pid||hex(k.project_id)===pid).map(k=>row(c,k))},
 '/api/tasks/badge':async c=>{const a=await mine(c);return {today:0,count:a.filter(k=>k.status!=='completed').length,total_count:a.length}},
};

// ---- writes (OCE enforces project access and permissions; errors come back as {error} like Mizito) ----
const fail=m=>({error:m});
const deny=e=>/ 40[13]$/.test(e.message);
// OCE answers 404 for a task of a project the caller is not in, even when the task is in their own list; ids were resolved above, so 404 here means non-member
const msgOf=(e,denyText,failText)=>fail(/ 404$/.test(e.message)?'شما عضو پروژهٔ این وظیفه نیستید. از مدیر پروژه بخواهید شما را به پروژه اضافه کند.':deny(e)?denyText:failText);
const full=id=>String(id).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
async function projectUuid(c,h){const a=await require('./projects').listRaw(c);const p=a.find(x=>hex(x.id)===String(h));return p?p.id:null}
// own list first; else any task of the caller's visible projects (tasks of others: dashboard follow-up lists, creator view). OCE still enforces who may write.
async function taskUuid(c,h){h=String(h||'');const f=a=>a.find(k=>hex(k.id)===h);let t=f(await mine(c));if(!t)for(const st of['open','completed']){t=f(await monPool(c,st));if(t)break}return t?t.id:null}
const dueOf=d=>{if(!d)return null;const t=new Date(d);return isNaN(t)?null:t.toISOString().slice(0,10)};
async function responsibleOf(c,b){const a=(b.assignee||[]).find(x=>x&&x!==-1);if(!a||a===c.me.hexId)return c.me.id;
  const s=await require('./chat').load(c);const u=s.colBy[a];return u?u.id:c.me.id}
async function commentUuid(c,tok,h){const id=await taskUuid(c,tok);if(!id||!h)return null;const l=await c.oce.get('/collaboration/comments/?entity_type=task&entity_id='+id+'&limit=500');
  const all=(l.items||[]).flatMap(m=>[m].concat(m.replies||[]));const m=all.find(x=>hex(x.id)===String(h));return m?m.id:null}
async function oneRow(c,id){const k=await c.oce.get('/tasks/'+id);return row(c,k)}
function commentRow(c,m){return {_id:hex(m.id),comment:m.text,comment_owner:hex(m.author_id),created_at:c.iso(m.created_at),modified_at:c.iso(m.edited_at||m.updated_at),attachments:[],mention:[],replied_comment_id:m.parent_comment_id?hex(m.parent_comment_id):null,deleted:!!m.is_deleted}}
async function addOne(c,b){
  const pid=b.project?await projectUuid(c,b.project):null;if(!pid)return fail('پروژه پیدا نشد');
  const body={project_id:pid,task_type:'task',title:String(b.title||'').trim(),description:b.notes||null,status:'open',responsible_id:await responsibleOf(c,b),due_date:dueOf(b.deadline)};
  if(!body.title)return fail('عنوان وظیفه خالی است');
  const k=await c.oce.post('/tasks/',body);
  if(b.comment&&String(b.comment).trim())await c.oce.post('/collaboration/comments/',{entity_type:'task',entity_id:k.id,text:String(b.comment)});
  return row(c,k)}
const writes={
 '/api/tasks/add':async c=>{try{return await addOne(c,c.b)}catch(e){if(e.name==='Unauthorized'||/oce 401/.test(e.message))throw e;console.log('ERR tasks.add',e.message);return fail(deny(e)?'اجازهٔ ثبت وظیفه در این پروژه را ندارید':'ثبت وظیفه انجام نشد')}},
 '/api/tasks/save':async c=>{try{const id=await taskUuid(c,c.b.token||c.b.task_id);if(!id)return fail('وظیفه پیدا نشد');
   const body={};if(c.b.title!=null)body.title=String(c.b.title).trim()||undefined;if(c.b.notes!=null)body.description=c.b.notes;
   if('deadline' in c.b)body.due_date=dueOf(c.b.deadline);if(c.b.assignee)body.responsible_id=await responsibleOf(c,c.b);
   await c.oce.call('PATCH','/tasks/'+id,body);return await oneRow(c,id)}catch(e){if(/oce 401/.test(e.message))throw e;console.log('ERR tasks.save',e.message);return msgOf(e,'اجازهٔ ویرایش این وظیفه را ندارید','ذخیره وظیفه انجام نشد')}},
 '/api/tasks/setCompleted':async c=>{try{const id=await taskUuid(c,c.b.token);if(!id)return fail('وظیفه پیدا نشد');
   if(c.b.completed)await c.oce.post('/tasks/'+id+'/complete/',{});else await c.oce.call('PATCH','/tasks/'+id,{status:'open'});
   return await oneRow(c,id)}catch(e){if(/oce 401/.test(e.message))throw e;console.log('ERR tasks.setCompleted',e.message);return msgOf(e,'اجازهٔ تغییر وضعیت این وظیفه را ندارید','تغییر وضعیت وظیفه انجام نشد')}},
 '/api/tasks/setChecklistCheckedValue':async c=>{try{const id=await taskUuid(c,c.b.token);if(!id)return fail('وظیفه پیدا نشد');const k=await c.oce.get('/tasks/'+id),l=(k.checklist||[]).map((x,i)=>({id:x.id||null,text:x.text,completed:!!x.completed,_k:String(x.id||'c'+i)})),it=l.find(x=>x._k===String(c.b.checklistId));if(!it)return fail('مورد چک لیست پیدا نشد');it.completed=!!c.b.checked;
   await c.oce.call('PATCH','/tasks/'+id,{checklist:l.map(({_k,...x})=>x)});return {}}catch(e){if(/oce 401/.test(e.message))throw e;console.log('ERR tasks.checklist',e.message);return msgOf(e,'شما مجاز به تغییر چک لیست نمی‌باشید','تغییر چک لیست انجام نشد')}},
 '/api/tasks/get':async c=>{const id=await taskUuid(c,c.b.token||c.b.taskId);if(!id)return {no_access_deleted:true};const o=await oneRow(c,id);
   const l=await c.oce.get('/collaboration/comments/?entity_type=task&entity_id='+id);o.has_comments=o.has_comments_with_deleted=((l.items||[]).length>0);return o},
 '/api/tasks/getComments':async c=>{const id=await taskUuid(c,c.b.token);if(!id)return [];
   const l=await c.oce.get('/collaboration/comments/?entity_type=task&entity_id='+id+'&limit=500');
   return (l.items||[]).flatMap(m=>[m].concat(m.replies||[])).filter(m=>!m.is_deleted).sort((x,y)=>x.created_at.localeCompare(y.created_at)).map(m=>commentRow(c,m))},
 '/api/tasks/newComment':async c=>{try{const id=await taskUuid(c,c.b.token);if(!id)return fail('وظیفه پیدا نشد');if(!String(c.b.comment||'').trim())return fail('متن گزارش خالی است');
   const m=await c.oce.post('/collaboration/comments/',{entity_type:'task',entity_id:id,text:String(c.b.comment),parent_comment_id:c.b.reply_id?await commentUuid(c,c.b.token,c.b.reply_id):null});return commentRow(c,m)}catch(e){if(/oce 401/.test(e.message))throw e;console.log('ERR tasks.newComment',e.message);return fail('ثبت گزارش انجام نشد')}},
 '/api/tasks/editComment':async c=>{try{const id=await commentUuid(c,c.b.token,c.b.commentId);if(!id)return fail('گزارش پیدا نشد');const m=await c.oce.call('PATCH','/collaboration/comments/'+id,{text:String(c.b.newComment)});return commentRow(c,m)}catch(e){if(/oce 401/.test(e.message))throw e;return fail(deny(e)?'فقط نویسندهٔ گزارش می‌تواند آن را ویرایش کند':'ویرایش گزارش انجام نشد')}},
 '/api/tasks/deleteComment':async c=>{try{const id=await commentUuid(c,c.b.token,c.b.commentId);if(!id)return fail('گزارش پیدا نشد');await c.oce.call('DELETE','/collaboration/comments/'+id);return {}}catch(e){if(/oce 401/.test(e.message))throw e;return fail(deny(e)?'فقط نویسندهٔ گزارش می‌تواند آن را حذف کند':'حذف گزارش انجام نشد')}},
};
// writes invalidate every cached task list (all users: assignee and manager views must not serve the old tick/state)
for(const k of Object.keys(writes)){const f=writes[k];writes[k]=async c=>{try{return await f(c)}finally{for(const n of ['mine','monTasks:open','monTasks:completed','ownerOpenTasks'])require('../lib/cache').dropAll(n);require('../lib/cache').dropPrefix('pstats:')}}}
Object.assign(routes,writes);
module.exports={projectOpen,routes,mine,row,monPool};
