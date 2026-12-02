const t=require('node:test'),a=require('node:assert');
const {memo}=require('../lib/cache');
const {routes}=require('../modules/chat');
t.test('seen route drops the chat cache',async()=>{
  const tok='seen-test-token',room={id:'r1',kind:'group'};
  let calls=0;const fn=async()=>{calls++;return {rooms:[room],roomBy:{r1:room},col:[],colBy:{}}};
  await memo(tok,'chat',60000,fn);a.equal(calls,1);
  const posts=[];const c={b:{dialog:'r1'},oce:{token:tok,post:async p=>{posts.push(p)}}};
  await routes['/api/chat/seen'](c);
  a.equal(posts.length,1);
  await memo(tok,'chat',60000,fn);a.equal(calls,2);
});
t.test('getHistory offset 0 marks read and drops chat cache',async()=>{
  const tok='hist-test-token',room={id:'r2',kind:'group'};
  let calls=0;const fn=async()=>{calls++;return {rooms:[room],roomBy:{r2:room},col:[],colBy:{}}};
  await memo(tok,'chat',60000,fn);a.equal(calls,1);
  const posts=[];const c={b:{dialog:'r2',offset:0},oce:{token:tok,post:async p=>{posts.push(p)}}};
  await routes['/api/chat/getHistory'](c).catch(()=>{});
  a.equal(posts.length,1);a.ok(posts[0].includes('/read/'));
  await memo(tok,'chat',60000,fn);a.equal(calls,2);
});
t.test('getHistory offset 20 does not mark read',async()=>{
  const tok='hist-page-token',room={id:'r3',kind:'group'};
  const posts=[];const c={b:{dialog:'r3',offset:20},oce:{token:tok,post:async p=>{posts.push(p)}}};
  const fn=async()=>({rooms:[room],roomBy:{r3:room},col:[],colBy:{}});
  await memo(tok,'chat',60000,fn);
  await routes['/api/chat/getHistory'](c).catch(()=>{});
  a.equal(posts.length,0);
});
t.test('roomOf resolves a dashed room uuid via hex id',async()=>{
  const {roomOf}=require('../modules/chat');const {hex}=require('../lib/oce');
  const tok='roomof-hex-token',uuid='1b2c3d4e-0000-4000-8000-000000000001',room={id:uuid,kind:'group'};
  const fn=async()=>({rooms:[room],roomBy:{[hex(uuid)]:room},col:[],colBy:{}});
  await memo(tok,'chat',60000,fn);
  a.ok(await roomOf({oce:{token:tok}},hex(uuid)));
});
