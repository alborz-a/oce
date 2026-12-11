const test=require('node:test'),assert=require('node:assert');
const P=require('../modules/projects'),T=require('../shapes/templates.json');
const {hex}=require('../lib/oce');
const pid='00000000-0000-0000-0000-000000000001';
let n=0;
function mk(isManager){const calls=[],proj={id:pid,name:'p1',status:'active',metadata:{keep:1}},tasks=[{id:'t-1',title:'a',project_id:pid,due_date:'2026-12-20',status:'open',metadata:{}},{id:'t-2',title:'b',project_id:pid,due_date:'2026-12-22',status:'open',metadata:{}}];
  const c={isManager,me:{id:'u1',hexId:'u1'},iso:x=>x,J:x=>JSON.parse(JSON.stringify(x)),T,b:{project:hex(pid)},calls,proj,tasks,oce:{token:'w'+(n++),
    pages:async u=>u.startsWith('/projects/')?[proj]:u.includes('status=open')?tasks:[],get:async()=>[],
    call:async(m,u,b)=>{calls.push([m,u,b]);if(u.startsWith('/projects/'))proj.metadata=b.metadata;else{const k=tasks.find(x=>u.endsWith(x.id));if(b.due_date)k.due_date=b.due_date;k.metadata=Object.assign({},k.metadata,b.metadata)}return {}}}};return c}
test('phase save, add task, timeline, link survive in OCE data',async()=>{
  const c=mk(true),R=P.routes;
  const ph=await R['/api/projects/ganttSaveGroup'](Object.assign(c,{b:{project:hex(pid),phase:{title:'فاز یک',prevPhase:-1}}}));
  assert.equal(ph.title,'فاز یک');assert.equal(c.proj.metadata.keep,1);assert.equal(c.proj.metadata.mizito_phases.length,1);
  c.b={project:hex(pid),group:ph._id,taskIds:[hex('t-1')]};await R['/api/projects/ganttGroupAddTasks'](c);
  c.b={project:hex(pid)};let g=(await R['/api/projects/getGanttData'](c)).groups;
  assert.deepEqual(g.map(x=>x._id),[-1,1,ph._id,99999]);assert.deepEqual(g[2].task_ids,[hex('t-1')]);assert.deepEqual(g[1].task_ids,[hex('t-2')]);
  c.b={project:hex(pid),tasks:[{_id:hex('t-1'),start_date:'2026-12-10T00:00:00.000Z',finish_date:'2026-12-15T00:00:00.000Z'}]};await R['/api/projects/ganttSetTaskTimeline'](c);
  assert.equal(c.tasks[0].due_date,'2026-12-15');assert.equal(c.tasks[0].metadata.mizito_start,'2026-12-10');
  c.b={project:hex(pid),fromTaskId:hex('t-1'),toTaskId:hex('t-2')};await R['/api/projects/ganttTaskLinkAdd'](c);
  assert.equal(c.tasks[0].metadata.mizito_links[hex('t-2')],1);assert.equal(c.tasks[1].metadata.mizito_links[hex('t-1')],2);
  await R['/api/projects/ganttTaskLinkRemove'](c);assert.deepEqual(c.tasks[0].metadata.mizito_links,{});
  c.b={project:hex(pid),taskId:hex('t-1'),fromGroup:ph._id,toGroup:1};await R['/api/projects/ganttMoveTask'](c);
  g=(await R['/api/projects/getGanttData'](Object.assign(c,{b:{project:hex(pid)}}))).groups;assert.deepEqual(g[1].task_ids.sort(),[hex('t-1'),hex('t-2')].sort());
  c.b={project:hex(pid),phaseId:ph._id};await R['/api/projects/ganttRemoveGroup'](c);assert.equal(c.proj.metadata.mizito_phases.length,0);
});
test('non-manager cannot write the gantt',async()=>{const c=mk(false);c.b={project:hex(pid),phase:{title:'x',prevPhase:-1}};
  assert.equal((await P.routes['/api/projects/ganttSaveGroup'](c)).error,'forbidden');assert.equal(c.calls.length,0)});
