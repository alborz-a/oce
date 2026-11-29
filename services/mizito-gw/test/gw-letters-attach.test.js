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

test('original attachment name survives upload, listing and download header',async()=>{
  const fs=require('fs'),os=require('os'),path=require('path');process.env.MIZITO_STATE_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'attn-'));
  const N=require('../lib/att-names');N._reset();const F=require('../modules/files');const id='fb569b40-97c7-4436-a570-d0f631604cc1',stored='correspondence/attachments/'+id+'_fb570e24.pdf';
  const real=global.fetch;global.fetch=async()=>({ok:true,status:201,json:async()=>({attachments:[stored]})});
  try{await F.attachToLetter({oce:{token:'t'}},id,[{id:'x',name:'گزارش "ماه".pdf',mime:'application/pdf',buf:Buffer.from('a')}])}finally{global.fetch=real}
  N._reset();assert.equal(F.letterFile(id,0,{name:id+'_fb570e24.pdf'}).name,'گزارش "ماه".pdf');
  const c={oce:{raw:async()=>({headers:{get:()=>'attachment; filename="fb570e24.pdf"'},arrayBuffer:async()=>new ArrayBuffer(1)})}};
  const r=await F.cdn(c,'dl/la-'+id.replace(/-/g,'')+'-0');
  assert.ok(r.headers['content-disposition'].endsWith("filename*=UTF-8''"+encodeURIComponent('گزارش "ماه".pdf')));
  assert.equal(decodeURI(r.headers['content-name']),'گزارش "ماه".pdf');
});
