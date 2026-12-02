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
