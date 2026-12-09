// Request context: user's token -> OCE client -> /me. Lookup maps (hex id -> uuid) are built only from lists OCE returns for this user.
const {client,hex}=require('./oce');
const T=require('../shapes/templates.json');
const J=x=>JSON.parse(JSON.stringify(x));
const LABEL_ROLES=(process.env.LABEL_ROLES||'owner,manager').split(',');
const WID='0'.repeat(23)+'1';
const PLABEL='0000000000000000000000a1';
const label=()=>process.env.MIZITO_OLD_UI==='1'?(process.env.MIZITO_WORKSPACE_LABEL||'شرکت ساختمانی رویال استار'):'رویال استار'; // served title is always رویال استار (owner parity)
const iso=s=>s?new Date(s).toISOString():null;
function tokenOf(req){const a=req.headers.authorization||'';const m=/^Bearer\s+(\S+)$/i.exec(a);if(m)return m[1];
  // Chat file download is a plain browser navigation (no header). The shim sets rs_dl (Path=/_rs/cdn/, SameSite=Strict); accepted for GET /cdn/ only.
  if(req.method==='GET'&&/^\/(?:_rs\/)?cdn\//.test(req.url||'')){const c=/(?:^|;\s*)rs_dl=([^;\s]+)/.exec(req.headers.cookie||'');if(c)try{return decodeURIComponent(c[1])}catch(e){}}
  return null}
async function make(req,body){
  const oce=client(tokenOf(req));const me=await oce.me();require('./cache').bind(oce.token,me.id);
  let b={};try{b=JSON.parse(body||'{}')}catch(e){}if(!b||typeof b!=='object'||Array.isArray(b))b={};
  return {oce,me,b,T,J,hex,WID,PLABEL,iso,label:label(me),isManager:['admin','manager','owner'].includes(me.role),tok:tokenOf(req)};
}
module.exports={make,label,LABEL_ROLES,WID,PLABEL,J,T,iso,tokenOf};
