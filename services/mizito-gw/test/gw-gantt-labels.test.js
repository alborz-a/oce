const test=require('node:test'),assert=require('node:assert');
const P=require('../modules/projects'),L=require('../modules/labels'),T=require('../shapes/templates.json');
const {hex}=require('../lib/oce');
const proj=(n,o)=>Object.assign({id:'00000000-0000-0000-0000-00000000000'+n,name:'p'+n,status:'active'},o);
let n=0;
function ctx(projects,b,isManager){return {b,T,J:x=>JSON.parse(JSON.stringify(x)),isManager,me:{id:'u1',hexId:'u1'},iso:x=>x,oce:{token:'g'+(n++),
  pages:async u=>u.startsWith('/projects/')?projects:u.includes('status=open')?[{id:'t-1',title:'dated',project_id:projects[0].id,due_date:'2026-12-20',status:'open'},{id:'t-2',title:'undated',project_id:projects[0].id,status:'open'}]:[],
  get:async()=>[]}}}
test('project labels route (as served) knows every id on the project cards',async()=>{
  const c=ctx([proj(1,{metadata:{mizito_group:'واحد سازمانی'}})],{type:'project'},false);
  const r=await L.routes['/api/labels/getAll'](c),p=(await P.list(c))[0];
  assert.ok(r.labels.some(l=>l._id===p.labels[0]&&l.title==='واحد سازمانی'&&l.color==='red'));
});
test('manager sees the gantt tab and the dated tasks; others do not',async()=>{
  const pr=[proj(1)],id=hex(pr[0].id);
  const m=ctx(pr,{project:id},true);
  assert.deepEqual((await P.list(m))[0].gantt_viewers,['u1']);
  assert.deepEqual((await P.routes['/api/projects/getGanttData'](m)).groups[1].task_ids,[hex('t-1')]);
  const u=ctx(pr,{project:id},false);
  assert.deepEqual((await P.list(u))[0].gantt_viewers,[]);
  assert.equal((await P.routes['/api/projects/getGanttData'](u)).error,'forbidden');
  assert.equal(await P.canGantt(u,id),null);
});
