// Offline: letters recipient lookup (own id, picker list capped at 500, colleague fallback) and the letter-send client patch.
const test=require('node:test');const assert=require('node:assert');
const {hex}=require('../lib/oce');
const {recipientUuids}=require('../modules/letters');
const {patch}=require('../lib/letter-send-patch');

const ME='11111111-1111-4111-8111-111111111111',PICK='22222222-2222-4222-8222-222222222222',COL='33333333-3333-4333-8333-333333333333';
function fakeCtx(responses){
  const calls=[];
  return {calls,me:{id:ME,hexId:hex(ME)},oce:{get:async p=>{calls.push(p);return responses[p]??[]}}};
}

test('own hex resolves to own uuid without any oce call',async()=>{
  const c=fakeCtx({});
  assert.deepStrictEqual(await recipientUuids(c,[hex(ME)]),[ME]);
  assert.strictEqual(c.calls.length,0);
});

test('hex only in colleague list (not in picker list) resolves',async()=>{
  const c=fakeCtx({'/correspondence/recipients/?limit=500':[],'/team-chat/colleagues/':[{id:COL}]});
  assert.deepStrictEqual(await recipientUuids(c,[hex(COL)]),[COL]);
  assert.ok(c.calls.includes('/team-chat/colleagues/'));
});

test('unknown hex resolves to null',async()=>{
  const c=fakeCtx({'/correspondence/recipients/?limit=500':[{id:PICK}],'/team-chat/colleagues/':[]});
  assert.strictEqual(await recipientUuids(c,[hex(COL)]),null);
});

test('picker list is requested with limit=500',async()=>{
  const c=fakeCtx({'/correspondence/recipients/?limit=500':[{id:PICK}]});
  assert.deepStrictEqual(await recipientUuids(c,[hex(PICK)]),[PICK]);
  assert.ok(c.calls.includes('/correspondence/recipients/?limit=500'));
  assert.ok(!c.calls.includes('/team-chat/colleagues/'));
});

const FROM='g.invokeApi("inbox.send",b).then(()=>{j&&j.hide()})';
test('letter-send patch replaces the exact string, idempotent, unchanged when absent',()=>{
  const src=`x();${FROM};y()`;
  const once=patch(src);
  assert.ok(once.includes('r&&r.error?(a.processing=!1,g.showToast(r.error))'));
  assert.ok(!once.includes(FROM));
  assert.strictEqual(patch(once),once);
  assert.strictEqual(patch('no match here'),'no match here');
});
