// Static cache: ETag/304, gzip, immutable for gw= URLs, API stays no-store. Temp mirror, no network.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const d=fs.mkdtempSync(path.join(os.tmpdir(),'gw-static-'));fs.writeFileSync(path.join(d,'a_.js'),'var x="'+'abc'.repeat(2000)+'";');
fs.writeFileSync(path.join(d,'index.html'),'<head></head><script src="a_.js?v=1"></script>');
process.env.MIRROR_DIR=d;const srv=require('../server');
const get=(p,h={})=>new Promise(r=>{http.get({port:srv.address().port,path:p,headers:h},res=>{const c=[];res.on('data',x=>c.push(x));res.on('end',()=>r({res,body:Buffer.concat(c)}))})});
test('static asset: etag, 304, gzip, cache headers',async()=>{
  await new Promise(r=>srv.listen(0,'127.0.0.1',r));
  const a=await get('/a_.js?v=1&gw=9',{'accept-encoding':'gzip'});
  assert.equal(a.res.statusCode,200);assert.equal(a.res.headers['content-encoding'],'gzip');assert.match(a.res.headers['cache-control'],/immutable/);
  const b=await get('/a_.js?v=1&gw=9',{'if-none-match':a.res.headers.etag});assert.equal(b.res.statusCode,304);assert.equal(b.body.length,0);
  assert.match((await get('/a_.js?v=1')).res.headers['cache-control'],/max-age=3600/);
  assert.equal((await get('/index.html')).res.headers['cache-control'],'no-store');
  assert.equal((await get('/healthz')).res.headers['cache-control'],'no-store');
  await new Promise(r=>setTimeout(r,300));const c=await get('/a_.js?v=1&gw=9',{'accept-encoding':'br, gzip'});assert.equal(c.res.headers['content-encoding'],'br');
  srv.close();
});
