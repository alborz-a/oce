// Sizes of imported files, read from the rclone bucket mount. A lookup there can hang for many minutes, so never a
// sync fs call, wait at most WAIT, and never have more than MAX stats outstanding: each hung one holds a libuv thread
// (4 by default, shared with DNS and file serving) until the mount answers.
const fs=require('fs');
const DIR=process.env.MIZITO_FILES_DIR||'/mnt/mizito-photos/';
const MAX=2,WAIT=1500;
function make(stat,wait=WAIT){
  const cache=new Map(),busy=new Map();
  const get=k=>cache.get(k)||0;
  function one(k){
    let p=busy.get(k);
    if(!p){p=stat(DIR+k.replace(/^mizito\//,'')).then(s=>{cache.set(k,s.size)},e=>{if(e.code==='ENOENT')cache.set(k,0)}).finally(()=>busy.delete(k));busy.set(k,p)}
    return p}
  async function warm(keys){
    const todo=[...new Set(keys)].filter(k=>!cache.has(k));let late=false,timer;
    const lane=async()=>{while(!late&&todo.length&&(busy.size<MAX||busy.has(todo[0])))await one(todo.shift())};
    await Promise.race([Promise.all([lane(),lane()]),new Promise(r=>{timer=setTimeout(()=>{late=true;r()},wait)})]);
    clearTimeout(timer)}
  return {get,warm}}
module.exports=Object.assign(make(k=>fs.promises.stat(k)),{make});
