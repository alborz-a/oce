const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process');
const gw=path.join(__dirname,'..'),d=fs.mkdtempSync(path.join(os.tmpdir(),'fsz-')),idx=path.join(d,'s.json');
fs.writeFileSync(idx,'{"general/a.pdf":7}');
test('sizes come from the local index',()=>{process.env.MIZITO_FILE_SIZES=idx;const f=require('../lib/fsize');
  assert.deepStrictEqual([f.get('mizito/general/a.pdf'),f.get('mizito/general/none')],[7,0])});
// fake stalled mount: every fs call on it blocks (sync) or never answers (promise, callback)
const STALL=`const fs=require('fs'),hit=a=>String(a).startsWith('/mnt/mizito-photos');
for(const [o,wrap] of [[fs,f=>function(p,...r){if(hit(p)){process.stdout.write('MOUNT TOUCHED\\n');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)}return f.call(this,p,...r)}],[fs.promises,f=>function(p,...r){if(hit(p)){process.stdout.write('MOUNT TOUCHED\\n');return new Promise(()=>{})}return f.call(this,p,...r)}]])
  for(const n of ['stat','statSync','lstat','lstatSync','readFile','readFileSync','readdir','readdirSync','open','openSync','access','accessSync','existsSync','realpathSync'])if(o[n])o[n]=wrap(o[n]);`;
test('start and stop never wait for a stalled mount',async()=>{
  const pre=path.join(d,'stall.js'),port=20000+process.pid%20000;fs.writeFileSync(pre,STALL);
  const p=spawn(process.execPath,['-r',pre,'server.js'],{cwd:gw,env:{...process.env,PORT:String(port),HOST:'127.0.0.1',MIZITO_FILE_SIZES:idx}});
  let out='';p.stdout.on('data',x=>out+=x);const t=setTimeout(()=>p.kill('SIGKILL'),5000);
  try{while(!out.includes('listening'))await new Promise((r,j)=>{if(p.exitCode!==null||p.signalCode)j(new Error('server did not start: '+out));setTimeout(r,50)});
    assert.equal((await fetch('http://127.0.0.1:'+port+'/healthz')).status,200);
    const end=new Promise(r=>p.on('exit',(c,s)=>r(s)));p.kill('SIGTERM');assert.equal(await end,'SIGTERM');
    assert.ok(!out.includes('MOUNT TOUCHED'))}
  finally{clearTimeout(t);p.kill('SIGKILL')}});
test('no gateway code names the photo mount',()=>{
  const files=['server.js',...['lib','modules'].flatMap(x=>fs.readdirSync(path.join(gw,x)).map(f=>x+'/'+f))];
  assert.deepStrictEqual(files.filter(f=>fs.readFileSync(path.join(gw,f),'utf8').includes('/mnt/mizito-photos')),[])});
