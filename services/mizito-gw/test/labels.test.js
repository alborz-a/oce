const test=require('node:test'),assert=require('node:assert');
const L=require('../modules/labels');
test('label routes exist and imported colours map',()=>{
  for(const r of ['labels/getAll','labels/add','labels/save','labels/delete','inbox/changeMessageLabels','inbox/getMessageLabels','inbox/getInbox','inbox/getHistory'])assert.equal(typeof L.routes['/api/'+r],'function',r);
  assert.equal(L.colorOf('باطل شد'),'red');assert.equal(L.colorOf('خودرو'),'purple');
  assert.ok(['blue','green','purple','red','grey','light-blue','red-dark'].includes(L.colorOf('نام-تازه')));
});
test('bookmark ids of one letter share an alias group',()=>{
  const g=L.aliasGroups([['letter','mizito'],['mailbox','letter','mizito'],['other','x',undefined]]);
  assert.ok(g.get('mailbox').has('mizito'));assert.ok(g.get('mizito').has('mailbox'));assert.ok(!g.get('mailbox').has('other'));
});
test('labels/save renames and labels/delete removes through OCE; failure is a Farsi message',async()=>{
  const calls=[],id='aaaaaaaa-0000-0000-0000-000000000001',hexId=id.replace(/-/g,'').slice(0,24);
  const mk=fail=>({b:{type:'inbox',label_id:hexId,title:'تازه'},me:{id:'u1'},oce:{token:'t-'+Math.random(),get:async()=>[{id,name:'کهنه'}],pages:async()=>[{id,name:'کهنه'}],call:async(m,p,b)=>{calls.push([m,p,b]);if(fail)throw new Error('oce '+m+' '+p+' 409');return m==='PATCH'?{id,name:b.name}:null}}});
  assert.deepEqual(await L.routes['/api/labels/save'](mk()),{success:true});
  assert.deepEqual(calls[0],['PATCH','/correspondence/labels/'+id+'/',{name:'تازه'}]);
  assert.deepEqual(await L.routes['/api/labels/delete'](mk()),{success:true});
  assert.deepEqual(calls[1].slice(0,2),['DELETE','/correspondence/labels/'+id+'/']);
  assert.equal((await L.routes['/api/labels/save'](mk(true))).success,false);
});
