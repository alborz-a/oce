// Offline: stored old-Mizito snapshots (notes owner-only, monitoring/CRM manager-only). No network.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path');
const d=fs.mkdtempSync(path.join(os.tmpdir(),'r2-'));
fs.writeFileSync(path.join(d,'notes.json'),'[{"title":"n"}]');fs.writeFileSync(path.join(d,'customers.json'),'[{"name":"c"}]');fs.writeFileSync(path.join(d,'chart_tasksDone.json'),'{"labels":["a"],"values":[1]}');
process.env.MIZITO_DATA_DIR=d;process.env.MIZITO_DATA_OWNER='AAAA';
const {routes}=require('../modules/misc.js');
const mgr={me:{id:'aaaa'},isManager:true},emp={me:{id:'bbbb'},isManager:false};
test('notes only for owner; customers/charts only for managers',async()=>{
  assert.equal((await routes['/api/notes/getAll'](mgr)).length,1);assert.deepEqual(await routes['/api/notes/getAll'](emp),[]);
  assert.equal((await routes['/api/monitor/customers'](mgr)).length,1);assert.deepEqual(await routes['/api/monitor/customers'](emp),[]);
  assert.deepEqual((await routes['/api/monitor/chart/tasksDone'](emp)).values,[]);
});
// task charts and workspace task counters come from OCE tasks, never from the stored file (the stored tasksDone file above says [1])
test('monitor task numbers are live OCE',async()=>{
  const P='bbbbbbbb-0000-0000-0000-000000000009',now=new Date().toISOString(),T=(i,st)=>({id:'cccccccc-0000-0000-0000-00000000000'+i,title:'t'+i,status:st,project_id:P,created_at:now,updated_at:now,metadata:{}});
  const all=[T(1,'open'),T(2,'in_progress'),T(3,'completed')];
  const c=Object.assign({b:{},oce:{token:'tok-mon',pages:async p=>/\/projects\//.test(p)?[{id:P,status:'active'}]:all.filter(k=>p.includes('status='+k.status))}},mgr);
  const d=await routes['/api/monitor/chart/tasksDone'](c),k=await routes['/api/monitor/chart/tasksCreated'](c);
  assert.equal(d.values.length,12);assert.equal(d.values[11],1);assert.equal(k.values[11],3);
  const w=await routes['/api/monitor/workspace'](c);assert.equal(w.status.tasks_all,3);assert.equal(w.status.tasks_done,1);
});
