// stale-while-revalidate memo: expired value is served at once, refresh runs in the background, failed refresh keeps the old value.
const test=require('node:test'),assert=require('node:assert');
const {memo}=require('../lib/cache');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
test('swr: expired entry answers stale at once and refreshes behind',async()=>{
  let n=0;const f=async()=>{n++;await wait(n===1?0:60);return 'v'+n};
  assert.equal(await memo('t-swr-1','k',20,f,5000),'v1');
  await wait(30);
  const t=Date.now();assert.equal(await memo('t-swr-1','k',20,f,5000),'v1');assert.ok(Date.now()-t<40,'stale answer must not wait for refresh');
  await wait(120);assert.equal(await memo('t-swr-1','k',20,f,5000),'v2');
});
test('swr: failed refresh keeps old value; first-call failure is not cached',async()=>{
  let n=0;const f=async()=>{n++;if(n===2)throw new Error('x');return 'ok'+n};
  assert.equal(await memo('t-swr-2','k',10,f,5000),'ok1');await wait(20);
  assert.equal(await memo('t-swr-2','k',10,f,5000),'ok1');await wait(20);
  let m=0;const g=async()=>{m++;if(m===1)throw new Error('boom');return 'g'};
  await assert.rejects(memo('t-swr-3','k',1000,g,5000));assert.equal(await memo('t-swr-3','k',1000,g,5000),'g');
});
test('no stale arg: old behaviour, expired entry waits for fresh value',async()=>{
  let n=0;const f=async()=>'p'+(++n);
  assert.equal(await memo('t-swr-4','k',10,f),'p1');await wait(20);assert.equal(await memo('t-swr-4','k',10,f),'p2');
});
