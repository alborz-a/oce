// Customer file (menu_crm) and monitoring (menu_monitoring) are for OCE roles in MIZITO_CRM_ROLES (default admin,manager,owner) only.
// Everyone else: menu hidden by the shim, API routes answer 403. Unknown role = no access.
const roles=()=>(process.env.MIZITO_CRM_ROLES||'admin,manager,owner').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
const can=c=>!!(c&&c.me&&c.me.role&&roles().includes(String(c.me.role).toLowerCase()));
const GATED=/^\/api\/(monitor|customers?|crm|deal)\//;
const gated=p=>GATED.test(p);
module.exports={can,gated,roles};
