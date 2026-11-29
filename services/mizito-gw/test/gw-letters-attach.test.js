// Offline: letter send with pending attachments. Stubs the files module exports (read at call time by letters.js) and global fetch; no network.
const test=require('node:test');const assert=require('node:assert');
const {hex}=require('../lib/oce');
const {routes}=require('../modules/letters');
const F=require('../modules/files');

const ME='11111111-1111-4111-8111-111111111111',COMPOSED='44444444-4444-4444-8444-444444444444',THREAD='55555555-5555-4555-8555-555555555555';

function fakeCtx(body){
  const posts=[];
  return {posts,me:{id:ME,hexId:hex(ME)},b:body,oce:{token:'t',post:async(p,b)=>{posts.push([p,b]);return {id:COMPOSED,thread_id:THREAD}},get:async()=>[]}};
}

async function withStubs(pending,fn){
  const origPending=F.pendingList,origFetch=globalThis.fetch;
  const fetched=[];
  F.pendingList=()=>pending;
  globalThis.fetch=async(url)=>{fetched.push(url);return {ok:true,status:201}};
  try{return await fn(fetched)}finally{F.pendingList=origPending;globalThis.fetch=origFetch}
}

const BODY=(content)=>({to:[hex(ME)],subject:'s',content:'x',attachments:[{photo:{photo_medium:{content}}}]});

test('send with a pending upload composes once then posts the file to /correspondence/<id>/attachments/',async()=>{
  const c=fakeCtx(BODY('la-cid-1'));
  const pending=[{id:'la-cid-1',buf:Buffer.from('png'),mime:'image/png',name:'a.png'}];
  await withStubs(pending,async fetched=>{
    const res=await routes['/api/inbox/send'](c);
    assert.ok(!res.error,JSON.stringify(res));
    assert.strictEqual(res.success,true);
    assert.strictEqual(c.posts.length,1);
    assert.strictEqual(c.posts[0][0],'/correspondence/compose/');
    assert.strictEqual(fetched.length,1);
    assert.match(fetched[0],new RegExp('/api/v1/correspondence/'+COMPOSED+'/attachments/$'));
  });
});

test('send with an unknown content id returns an error and does not compose',async()=>{
  const c=fakeCtx(BODY('la-unknown'));
  await withStubs(null,async fetched=>{
    const res=await routes['/api/inbox/send'](c);
    assert.ok(res.error,'expected {error}, got '+JSON.stringify(res));
    assert.strictEqual(c.posts.length,0);
    assert.strictEqual(fetched.length,0);
  });
});
