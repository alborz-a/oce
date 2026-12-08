// Small per-user TTL cache. Key = sha256(token) + name; bounded; never shared across tokens.
// stale (ms, optional): after ttl expires and the first value resolved, serve that value at once and refresh in the background
// (stale-while-revalidate), so a slow OCE list never leaves the dashboard spinning. A failed refresh keeps the old value until stale ends.
const crypto=require('crypto');
const M=new Map(),MAX=5000;
// A token proven to belong to user U (OCE /users/me answered for it) shares U's cache entries: a new login (new token, same user) starts warm. Unbound tokens keep a per-token key.
const BOUND=new Map();
const sha=t=>crypto.createHash('sha256').update(t).digest('hex').slice(0,32);
function bind(token,uid){if(!token||!uid)return;if(BOUND.size>5000){const n=Date.now();for(const [k,v] of BOUND)if(v.exp<=n)BOUND.delete(k);while(BOUND.size>5000)BOUND.delete(BOUND.keys().next().value)}BOUND.set(token,{k:'u'+sha(String(uid)),exp:Date.now()+3600000})}
const hk=t=>{const b=BOUND.get(t);return b&&b.exp>Date.now()?b.k:sha(t)};
function start(k,fn,ttl){const now=Date.now(),e={p:null,v:undefined,ok:false,exp:now+ttl,at:now,busy:true};
  e.p=Promise.resolve().then(fn);
  e.p.then(v=>{e.v=v;e.ok=true;e.at=Date.now();e.busy=false},()=>{e.busy=false;if(!e.ok&&M.get(k)===e)M.delete(k)});return e}
async function memo(token,name,ttl,fn,stale){
  const k=hk(token)+':'+name,now=Date.now(),c=M.get(k);
  if(c&&c.exp>now)return c.p;
  if(c&&stale&&c.ok&&now-c.at<stale){
    if(!c.busy){c.busy=true;Promise.resolve().then(fn).then(v=>{c.v=v;c.p=Promise.resolve(v);c.ok=true;c.at=Date.now();c.exp=Date.now()+ttl;c.busy=false},()=>{c.busy=false;c.exp=Date.now()+5000})}
    return c.ok?c.v:c.p}
  if(M.size>=MAX){for(const [x,v] of M)if(v.exp<=now&&!v.busy)M.delete(x);while(M.size>=MAX)M.delete(M.keys().next().value)}
  const e=start(k,fn,ttl);M.set(k,e);return e.p}
const drop=(token,name)=>M.delete(hk(token)+':'+name);
const dropAll=name=>{for(const k of M.keys())if(k.endsWith(':'+name))M.delete(k)};
// every name starting with prefix (e.g. 'pstats:' for each project)
const dropPrefix=p=>{for(const k of M.keys())if(k.includes(':'+p))M.delete(k)};
module.exports={memo,drop,dropAll,dropPrefix,bind};
