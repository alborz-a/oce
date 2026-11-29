// Original names of letter attachments. OCE stores them as <letter>_<hex>.<ext> and drops the upload name,
// so the gateway keeps its own map in its systemd state dir. Files sent before this map keep the machine name.
// shortcut: gateway-local JSON, only the web gateway sees these names; move into OCE letter metadata when another client needs them.
const fs=require('fs'),path=require('path');
const file=()=>{const d=process.env.MIZITO_STATE_DIR||process.env.STATE_DIRECTORY;return d?path.join(d,'letter-attachment-names.json'):''};
let map=null;
function load(){if(map)return map;map={};const f=file();if(f){try{map=JSON.parse(fs.readFileSync(f,'utf8'))||{}}catch(e){if(e.code!=='ENOENT'){console.log('att-names: unreadable',e.message);try{fs.renameSync(f,f+'.broken-'+Date.now())}catch(_){}}}}return map}
// key: letter + the part after the last "_", the same in the letter listing and in the download header
const key=(letterId,stored)=>String(letterId).replace(/-/g,'')+'/'+String(stored||'').split(/[\/_]/).pop();
function put(letterId,stored,name){load()[key(letterId,stored)]=name;const f=file();if(!f)return console.log('att-names: no state dir, name not kept');
  try{fs.writeFileSync(f+'.tmp',JSON.stringify(map));fs.renameSync(f+'.tmp',f)}catch(e){console.log('att-names: save failed',e.message)}}
const get=(letterId,stored)=>load()[key(letterId,stored)];
module.exports={put,get,_reset:()=>{map=null}};
