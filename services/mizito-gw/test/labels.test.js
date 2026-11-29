const test=require('node:test'),assert=require('node:assert');
const L=require('../modules/labels');
test('label routes exist and imported colours map',()=>{
  for(const r of ['labels/getAll','labels/add','labels/save','labels/delete','inbox/changeMessageLabels','inbox/getMessageLabels','inbox/getInbox','inbox/getHistory'])assert.equal(typeof L.routes['/api/'+r],'function',r);
  assert.equal(L.colorOf('باطل شد'),'red');assert.equal(L.colorOf('خودرو'),'purple');
  assert.ok(['blue','green','purple','red','grey','light-blue','red-dark'].includes(L.colorOf('نام-تازه')));
});
