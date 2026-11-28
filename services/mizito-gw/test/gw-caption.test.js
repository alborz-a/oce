const test=require('node:test'),assert=require('node:assert');
const C=require('../lib/caption.js');
test('caption rule vectors',()=>{
  for(const [t,v] of [['نقشه طبقه دوم',true],['سلام',false],['',false],['😀😀😀 😀😀😀😀',false],['ab cd',false],['می‌خواهم دیدن',true],['می‌خواهم',false],['عکس 😀😀😀😀😀😀',false],['ab ❤️ cd efgh',true]])assert.equal(C.ok(t),v,t);
  assert.ok(C.required('project')&&C.required('group')&&!C.required('dm')&&!C.required('company'));
});
