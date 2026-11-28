// Mizito workspace permissions (Settings > مجوزها), same shape as the original: getPermissions returns {settings:{...}, <key>:[hex user ids]}.
// Stored in one JSON file (MIZITO_PERMS_FILE, default /opt/mizito-gw/state/perms.json, atomic write). Editors: OCE roles admin/manager/owner.
// Enforced here: crm_access (customer file), monitoring_access (monitoring). A key never written falls back to the role default (admin/manager/owner).
const fs=require('fs'),path=require('path');
const FILE=()=>process.env.MIZITO_PERMS_FILE||'/opt/mizito-gw/state/perms.json';
const KEYS=['chat_group_creator','chat_advanced','project_creator','project_monitoring','crm_access','crm_creator','crm_print','sales','sales_payments','sales_monitoring','sales_payments_monitoring','monitoring_access','monitoring_user_tasks','hide_last_working_on_title','guest_contacts','secretariat','support_admin','support_feedback_monitor'];
const SETTINGS=['support_workspace_roles','custom_project_creators','custom_chat_group_creators','custom_crm_creators'];
const ROLES=()=>(process.env.MIZITO_CRM_ROLES||'admin,manager,owner').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
const roleOk=c=>!!(c&&c.me&&c.me.role&&ROLES().includes(String(c.me.role).toLowerCase()));
let mem=null,mt=0;
function load(){try{const st=fs.statSync(FILE());if(mem&&st.mtimeMs===mt)return mem;mem=JSON.parse(fs.readFileSync(FILE(),'utf8'));mt=st.mtimeMs}catch(e){if(!mem)mem={lists:{},settings:{}}}
  mem.lists=mem.lists||{};mem.settings=mem.settings||{};return mem}
function save(d){const f=FILE();fs.mkdirSync(path.dirname(f),{recursive:true});const t=f+'.tmp'+process.pid;fs.writeFileSync(t,JSON.stringify(d,null,1));fs.renameSync(t,f);mem=d;try{mt=fs.statSync(f).mtimeMs}catch(e){}}
const settingOn=name=>{const s=load().settings;return name in s?!!s[name]:name==='support_workspace_roles'?process.env.MIZITO_ORG_MODE!=='0':false};
function payload(){const d=load(),o={settings:{}};for(const n of SETTINGS)o.settings[n]=settingOn(n);o.settings.support_admin_management=false;for(const k of KEYS)o[k]=(d.lists[k]||[]).slice();return o}
// c.me.hexId is the 24-char id the SPA sees. Unwritten list = role default.
const can=(c,key)=>{const l=load().lists[key];if(Array.isArray(l))return !!(c&&c.me&&l.includes(c.me.hexId));return roleOk(c)};
const canEdit=roleOk;
function setAccess(user,key,on){if(!KEYS.includes(key)||!/^[0-9a-f]{24}$/.test(String(user)))throw new Error('bad permission');const d=load();const l=(d.lists[key]||[]).filter(x=>x!==user);if(on)l.push(user);d.lists[key]=l;save(d)}
function setSetting(title,on){const n=String(title||'').replace(/^en_/,'');if(!SETTINGS.includes(n))throw new Error('bad setting');const d=load();d.settings[n]=!!on;save(d)}
module.exports={KEYS,SETTINGS,payload,can,canEdit,setAccess,setSetting,settingOn,load,roleOk};
