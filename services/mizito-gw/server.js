// mizito-gw 1.4: real Mizito frontend on the OCE backend. Per-user, live, same origin under BASE (default /_rs).
// No snapshot, no fixed credential, no service account, no request to any *.mizito.ir host.
const http=require('http'),fs=require('fs'),path=require('path'),zlib=require('zlib'),crypto=require('crypto');
const BASE=process.env.MIZITO_BASE_PATH||'/_rs';
const GW_VER=require('./package.json').version||'1.4.0';
const GW_DISP='RSD-'+GW_VER.split('.').slice(0,2).join('.');
const ROOT=path.resolve(process.env.MIRROR_DIR||path.join(__dirname,'mirror'));
const OVERRIDES=path.join(__dirname,'overrides');
const ctxlib=require('./lib/ctx'),{Unauthorized}=require('./lib/oce');
const brand=require('./modules/brand'),chat=require('./modules/chat');
const routes=Object.assign({},...['brand','chat','projects','tasks','letters','dashboard','misc','files','labels'].map(m=>require('./modules/'+m).routes));
const MIME={'.js':'application/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.gif':'image/gif','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.ico':'image/x-icon','.json':'application/json','.jpg':'image/jpeg'};
const ABS=/(["'(=`])\/(assets\/|views\/|lib\/|c_\.js|a_\.js|app\.css|manifest\.webmanifest|sw\.js)/g;
// Self-unregistering cleanup SW: clears rs-* caches and unregisters itself
const CLEANUP_SW="self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('rs-')||k.includes('_rs')).map(k=>caches.delete(k)))).then(()=>self.registration.unregister()).then(()=>self.clients.matchAll()).then(cs=>cs.forEach(c=>{if(c.navigate)c.navigate(c.url)})))});";
// missing art images under assets/img answer a tiny placeholder (200) instead of 404; real files and overrides win. jpg has no alpha (white 1x1).
const ART_PH={'.png':Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==','base64'),'.gif':Buffer.from('R0lGODlhAQABAIEAAAAAAAAAAAAAAAAAACH5BAEAAAAALAAAAAABAAEAAAgEAAEEBAA7','base64'),'.webp':Buffer.from('UklGRkAAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAIAAAAAAFZQOCAYAAAAMAEAnQEqAQABAAFAJiWkAANwAP79NmgA','base64'),'.jpg':Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==','base64'),'.svg':Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')};
const artPlaceholder=(p,f)=>{if(!p.startsWith('/assets/img/')||!f.startsWith(ROOT+path.sep+'assets'+path.sep+'img'+path.sep))return null;const e=path.extname(f).toLowerCase();return ART_PH[e]?e:null};
const HOSTS=/https?:\/\/(?:[a-z0-9-]+\.)*mizito\.ir/gi;
const MAXBODY=+process.env.MAX_API_BODY||2097152;
const SEC={'x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN','referrer-policy':'same-origin'};
const text=t=>/javascript|html|json|manifest|css/.test(t);
function proc(body,type){if(!text(type||''))return body;body=Buffer.isBuffer(body)?body.toString():body;if(typeof body==='string'){if(/manifest/.test(type))body=brand.manifest(body,BASE);else if(/json/.test(type))body=brand.brand(body);else{body=brand.brandStatic(body);if(/javascript|html|css/.test(type))body=brand.neutralLinks(body).replace(ABS,'$1'+BASE+'/$2');if(/javascript/.test(type)){body=require('./lib/emoji').patch(body,BASE);body=require('./lib/letter-send-patch').patch(body);body=require('./lib/checklist-patch').patch(body)}if(/javascript/.test(type))body=require('./lib/media-patch').patch(body)}}return body}
function send(res,code,body,type,extra){if(code===200)body=proc(body,type);
  res.writeHead(code,Object.assign({'content-type':type||'text/plain','cache-control':'no-store'},SEC,extra||{}));res.end(body)}
// Static files (never API, never index.html): processed once per file+mtime, ETag/304, gzip, browser cache. URL with gw=<version> is immutable (version bumps each deploy); the rest revalidates after 1 h.
const SC=new Map();let SCB=0;
function sendStatic(req,res,f,type,raw){let st;try{st=fs.statSync(f)}catch(e){return send(res,404,'')}
  const k=f+'|'+st.mtimeMs+'|'+st.size;let e=SC.get(k);
  if(!e){const b=Buffer.from(proc(raw(),type));e={b,etag:'"'+crypto.createHash('sha1').update(b).digest('hex').slice(0,24)+'"',gz:/^(image|font)\//.test(type)||/woff/.test(type)?null:zlib.gzipSync(b,{level:6}),br:null};
    if(e.gz&&b.length>2048)zlib.brotliCompress(b,{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:b.length>1e6?11:9,[zlib.constants.BROTLI_PARAM_SIZE_HINT]:b.length}},(er,r)=>{if(!er)e.br=r}); // br ready after a few s (10 MB bundle: ~35 s at q11, off the event loop); gzip meanwhile
    if(SCB+b.length>150e6){SC.clear();SCB=0}SC.set(k,e);SCB+=b.length}
  const cc=/[?&]gw=/.test(req.url)?'public, max-age=31536000, immutable':/manifest/.test(type)?'no-cache':'public, max-age=3600',h=Object.assign({'content-type':type,'cache-control':cc,etag:e.etag,vary:'Accept-Encoding'},SEC);
  if(req.headers['if-none-match']===e.etag){res.writeHead(304,h);return res.end()}
  const ae=req.headers['accept-encoding']||'',br=e.br&&/\bbr\b/.test(ae),gz=!br&&e.gz&&/\bgzip\b/.test(ae);if(br||gz)h['content-encoding']=br?'br':'gzip';const out=br?e.br:gz?e.gz:e.b;h['content-length']=out.length;res.writeHead(200,h);res.end(req.method==='HEAD'?undefined:out)}
const json=(res,code,o)=>send(res,code,JSON.stringify(o),'application/json; charset=utf-8');
// neutral person logo for any /cdn/av-* miss: always 200 image/png, never 404 or the upstream body
function avPlaceholder(res){let b;try{b=fs.readFileSync(path.join(ROOT,'assets/img/person-logo.png'))}catch(e){b=ART_PH['.png']}
  res.writeHead(200,Object.assign({'content-type':'image/png','cache-control':'no-store'},SEC));return res.end(b)}
function readFileCached(f){return fs.readFileSync(f)}
for(const f of ['c_.js','a_.js','index.html']){try{brand.CACHE_ID=brand.CACHE_ID||brand.cacheId(fs.readFileSync(path.join(ROOT,f),'utf8'))}catch(e){}}
const srv=http.createServer((req,res)=>{
  let p;try{p=decodeURIComponent((req.url.split('?')[0]))}catch(e){return send(res,400,'')}
  if(p.indexOf('\0')>=0)return send(res,400,'');
  if(p.startsWith(BASE+'/'))p=p.slice(BASE.length);
  if(p==='/healthz')return json(res,200,{ok:true,version:GW_VER,displayVersion:GW_DISP});
  if(p==='/sw.js'||p==='/notification_service_worker.js')return send(res,200,CLEANUP_SW,'application/javascript',{'service-worker-allowed':BASE+'/','cache-control':'no-store'});
  if(require('./modules/files').raw(req,res,p,ctxlib,json))return;
  if(p.startsWith('/api/')||p.startsWith('/capi/')){
    const chunks=[];let n=0,big=false;req.on('data',c=>{n+=c.length;if(n>MAXBODY){big=true;chunks.length=0;return}chunks.push(c)});req.on('end',async()=>{
      if(big)return json(res,413,{error:'too large'});
      if(req.method==='OPTIONS')return send(res,204,'');
      const h=routes[p];if(!h)return json(res,404,{error:'not implemented in gateway',path:p});
      try{const c=await ctxlib.make(req,Buffer.concat(chunks).toString());if(!require('./lib/access').allowed(c,p))return json(res,403,{error:'forbidden'});if(require('./lib/private-rooms').hiddenId(c,c.b.dialog))return json(res,404,{error:'not found'});return json(res,200,await h(c))}
      catch(e){if(e instanceof Unauthorized)return json(res,401,{error:'unauthorized'});console.log('ERR',p,e.message);if(e.message==='forbidden')return json(res,403,{error:'forbidden'});return json(res,500,{error:'upstream'})}
    });return;
  }
  if(p.startsWith('/cdn/cover/'))return require('./modules/cover').handle(res,p.slice('/cdn/cover/'.length),{make:()=>ctxlib.make(req,'')});
  // project photo object (photo_medium/photo_large content_key cv-<projectId>): same cover file, same owner check
  {const cid=require('./lib/project-meta').coverKeyId(p.slice(5));if(p.startsWith('/cdn/')&&cid)return require('./modules/cover').handle(res,cid,{make:()=>ctxlib.make(req,'')})}
  if(p.startsWith('/cdn/')){return (async()=>{try{const c=await ctxlib.make(req,'');if(await chat.hiddenDoc(c,p.slice(5)))return send(res,404,'');const r=await require('./modules/files').cdn(c,p.slice(5))||await chat.cdn(c,p.slice(5));
      if(r&&r.body){res.writeHead(r.status||200,Object.assign({'content-type':r.type||'application/octet-stream','content-length':r.body.length,'cache-control':'no-store'},SEC,r.headers||{}));return res.end(r.body)}
      if(r&&r.status){res.writeHead(r.status,r.headers||{});return res.end()}
      if(r&&r.redirect&&/^https?:\/\//i.test(r.redirect)){res.writeHead(302,{Location:r.redirect,'cache-control':'no-store'});return res.end()}
      if(r&&r.oceAvatar){const ap=r.oceAvatar.replace(/^\/api\/v1/,'');
        // every avatar miss answers 200 placeholder (was 404 for protocol-relative or query-bearing avatar_url, the cause of the 404 probe failures)
        if(!/^\/[A-Za-z0-9_\/.-]+$/.test(ap)||ap.includes('..')||ap.startsWith('//'))return avPlaceholder(res);
        const u=await c.oce.raw(ap);const b=Buffer.from(await u.arrayBuffer());const ct=(u.headers.get('content-type')||'').split(';')[0].trim();
        if(!/^image\/(png|jpe?g|webp|gif)$/.test(ct))return avPlaceholder(res);
        res.writeHead(200,Object.assign({'content-type':ct,'cache-control':'private, max-age=20','content-security-policy':"sandbox; default-src 'none'"},SEC));return res.end(b)}
      const f=path.join(ROOT,'assets/img/person-logo.png');return send(res,200,fs.readFileSync(f),'image/png')}catch(e){if(e instanceof Unauthorized)return send(res,401,'');
    // avatar with no OCE file: neutral placeholder, never 404 (OCE 404 on the avatar file throws in lib/oce)
    if(/^\/cdn\/(dl\/)?av-/.test(p))return avPlaceholder(res);
    if(e&&(e.name==='AbortError'||e.name==='TimeoutError'||/aborted|timeout/i.test(e.message))){res.writeHead(503,Object.assign({'retry-after':'2','cache-control':'no-store'},SEC));return res.end()}
    return send(res,404,'')}})()}
  if(p==='/emoji-data.json'){const ef=path.join(OVERRIDES,'emoji','data.json');return sendStatic(req,res,ef,'application/octet-stream',()=>fs.readFileSync(ef))}
  {const g=require('./lib/emoji').glyphSvg(p);if(g&&!fs.existsSync(path.join(ROOT,p))){res.writeHead(200,Object.assign({'content-type':'image/svg+xml','cache-control':'public, max-age=86400'},SEC));return res.end(g)}}
  if(p==='/')p='/index.html';
  // Royal Star replacements (committed) win over mirror assets with Mizito branding
  if(p.startsWith('/assets/img/')){const of=path.normalize(path.join(OVERRIDES,p.slice('/assets/img/'.length)));if(of.startsWith(OVERRIDES+path.sep)&&fs.existsSync(of))return sendStatic(req,res,of,MIME[path.extname(of)]||'application/octet-stream',()=>fs.readFileSync(of))}
  const f=path.normalize(path.join(ROOT,p));if(f!==ROOT&&!f.startsWith(path.resolve(ROOT)+path.sep))return send(res,403,'');
  fs.readFile(f,(e,d)=>{if(e){const ph=artPlaceholder(p,f);if(ph)return send(res,200,ART_PH[ph],MIME[ph],{'cache-control':'public, max-age=300'});return send(res,404,'')}const ext=path.extname(f);
    if(p==='/index.html')return send(res,200,brand.indexHtml(d.toString()).replace(/<head>/,'<head><base href="'+BASE+'/">'),MIME['.html']);
    if(p==='/c_.js')return sendStatic(req,res,f,MIME['.js'],()=>brand.c_js(d.toString().replace(HOSTS,''),BASE));
    sendStatic(req,res,f,MIME[ext]||'application/octet-stream',()=>d)});
});
srv.on('clientError',(e,s)=>{try{s.destroy()}catch(x){}});
require('./modules/realtime').attach(srv);
// safety net only: handlers catch their own errors; never let one stray rejection kill every user's session
process.on('unhandledRejection',e=>console.log('ERR unhandledRejection',e&&e.message));
process.on('uncaughtException',e=>console.log('ERR uncaughtException',e&&e.message));
if(require.main===module)srv.listen(+process.env.PORT||18090,process.env.HOST||'0.0.0.0',()=>console.log('mizito-gw listening',process.env.PORT||18090,'base',BASE,'cache_id',brand.CACHE_ID));
module.exports=srv;
