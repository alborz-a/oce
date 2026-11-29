const test=require('node:test'),assert=require('node:assert'),fs=require('fs');
const P=require('../lib/checklist-patch'),{routes}=require('../modules/tasks');
const T='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',H=T.replace(/-/g,'').slice(0,24);
function ctx(role,calls,created){const oce={token:'t'+Math.random(),pages:async u=>/my-tasks/.test(u)?[]:[{id:T,project_id:T,title:'t',status:'open',created_by:created}],
  get:async()=>({checklist:[{id:null,text:'a',completed:false},{id:null,text:'b',completed:false}]}),call:async(m,u,b)=>{calls.push([m,u,b])}};
  return {oce,me:{role,hexId:'1'.repeat(24)},isManager:role==='manager'||role==='owner',b:{token:H,checklistId:'c1',checked:true},hex:null}}
test('client patch changes the assignee gate',()=>{const s='x;n.completed||n.deleted||!v(n))return t.checked=!t.checked,y';assert.ok(P.patch(s).includes('n.checklist_can'));assert.strictEqual(P.patch('zz'),'zz')});
test('checklist tick resolves another user task and PATCHes the toggled list',async()=>{const calls=[];const r=await routes['/api/tasks/setChecklistCheckedValue'](ctx('admin',calls,'u'));
  assert.deepStrictEqual(r,{});assert.deepStrictEqual(calls[0][2].checklist.map(x=>x.completed),[false,true])});
test('forbidden OCE write answers the Farsi checklist message',async()=>{const c=ctx('user',[],'u');c.oce.call=async()=>{throw new Error('oce 403')};
  const r=await routes['/api/tasks/setChecklistCheckedValue'](c);assert.match(r.error,/مجاز به تغییر چک لیست/)});
test('OCE 404 on a visible task answers the non-member message',async()=>{const c=ctx('user',[],'u');c.oce.get=async()=>{throw new Error('oce GET /tasks/'+T+' 404')};
  const r=await routes['/api/tasks/setChecklistCheckedValue'](c);assert.strictEqual(r.error,'شما عضو پروژهٔ این وظیفه نیستید. از مدیر پروژه بخواهید شما را به پروژه اضافه کند.')});
test('live a_.js checklist tick: refused tick reverts the box and shows the server message',()=>{const LIVE='r.invokeApi("tasks.setChecklistCheckedValue",{token:n.access_token,checklistId:t._id,checked:o}),o?(t.checked_at=new Date,t.checked_by=r.getUserId()):(t.checked_by=null,t.checked_at=null)';
  const out=P.patch(LIVE);assert.ok(out.includes('checked:o}).then(function(s){s&&s.error&&(t.checked=!t.checked,r.showToastError(s.error))}),o?(t.checked_at'));
  assert.strictEqual(P.patch(out),out);assert.strictEqual(P.patch('x=1'),'x=1');assert.strictEqual(P.patch(5),5)});
