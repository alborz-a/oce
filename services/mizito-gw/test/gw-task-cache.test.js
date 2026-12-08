const test=require('node:test'),assert=require('node:assert');
const cache=require('../lib/cache');
test('dropAll clears a named cache for every user',async()=>{let n=0;const f=()=>++n;
  await cache.memo('tokA','monTasks:open',1e6,f);await cache.memo('tokB','monTasks:open',1e6,f);await cache.memo('tokA','other',1e6,f);
  cache.dropAll('monTasks:open');
  await cache.memo('tokA','monTasks:open',1e6,f);await cache.memo('tokB','monTasks:open',1e6,f);await cache.memo('tokA','other',1e6,f);
  assert.strictEqual(n,5)});
const fs=require('fs'),path=require('path');
const src=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const T2='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',H2=T2.replace(/-/g,'').slice(0,24);
function wctx(tok,checklist,calls){return {oce:{token:tok,pages:async()=>[{id:T2,project_id:T2,title:'t',status:'open',created_by:'u'}],get:async()=>({checklist}),call:async(m,u,b)=>{calls.push([m,u,b])}},
  me:{role:'admin',hexId:'1'.repeat(24)},isManager:true,b:{token:H2,checklistId:'c1',checked:true}}}
test('a task write drops mine, manager, owner and project count caches for every user',async()=>{const {routes}=require('../modules/tasks');const cache=require('../lib/cache');
  const hits={},names=['mine','monTasks:open','monTasks:completed','ownerOpenTasks','pstats:P1'];const rows=[{id:T2,project_id:T2,title:'t',status:'open',created_by:'u'}];
  const mk=k=>async()=>{hits[k]=(hits[k]||0)+1;return k==='mine'?rows:[]};
  for(const k of names)await cache.memo('tokW',k,1e6,mk(k));
  const before={...hits};
  const r=await routes['/api/tasks/setChecklistCheckedValue'](wctx('tokW',[{id:null,text:'a',completed:false},{id:null,text:'b',completed:false}],[]));
  assert.deepStrictEqual(r,{});
  for(const k of names)await cache.memo('tokW',k,1e6,mk(k));
  for(const k of names)assert.strictEqual(hits[k],before[k]+1,k+' not dropped');});
test('id-less checklist: toggling item c1 changes only that item and keeps the others exact',async()=>{const {routes}=require('../modules/tasks');
  const calls=[];await routes['/api/tasks/setChecklistCheckedValue'](wctx('tokL',[{id:null,text:'a',completed:false},{id:null,text:'b',completed:false},{id:'x-1',text:'  c ',completed:true}],calls));
  assert.deepStrictEqual(calls[0][2].checklist,[{id:null,text:'a',completed:false},{id:null,text:'b',completed:true},{id:'x-1',text:'  c ',completed:true}])});
