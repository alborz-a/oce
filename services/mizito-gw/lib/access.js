// Customer file (menu_crm) and monitoring (menu_monitoring): who sees them is the Mizito permission crm_access / monitoring_access (lib/perms.js).
// No access: menu hidden by the shim, API routes answer 403.
const P=require('./perms');
const can=(c,key)=>P.can(c,key);
const keyFor=p=>/^\/api\/monitor\//.test(p)?'monitoring_access':/^\/api\/(customers?|crm|deal)\//.test(p)?'crm_access':null;
const gated=p=>keyFor(p)!==null;
const allowed=(c,p)=>{const k=keyFor(p);return !k||can(c,k)};
module.exports={can,gated,keyFor,allowed};
