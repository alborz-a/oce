// Brand + boot shim + workspace identity. No mizito.ir host may reach the browser. Visible text is Royal Star (رویال استار).
const fs=require('fs'),path=require('path');
const {WID}=require('../lib/ctx');
const FA='رویال استار';
const ESC=[...FA].map(c=>c===' '?' ':'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')).join('');
const RAW_RE=/م[یي]‌?ز[یي]‌?تو/g;
const ESC_RE=/\\u0645(?:\\u06cc|\\u064a)(?:\\u200c)?\\u0632(?:\\u06cc|\\u064a)(?:\\u200c)?\\u062a\\u0648/gi;
// «میزکار» (Mizito workspace word): static assets only, never API JSON
const KAR_RAW_RE=/م[یي]‌?ز[كک]‌?[اآ]ر/g;
const KAR_ESC_RE=/\\u0645(?:\\u06cc|\\u064a)(?:\\u200c)?\\u0632(?:\\u06a9|\\u0643)\\u0627\\u0631/gi;
const OLDB=process.env.MIZITO_OLD_BRAND==='1'; // owner 2026-11-25: brand word «میزیتو» never shown unless this extra flag is set
const OLD=process.env.MIZITO_OLD_UI==='1';
const brand=s=>OLDB?s:s.replace(RAW_RE,FA).replace(ESC_RE,ESC);
const brandStatic=s=>OLDB?s:OLD?brand(s):brand(s).replace(KAR_RAW_RE,FA).replace(KAR_ESC_RE,ESC);
const SECTION=process.env.MIZITO_BASE_PATH||'/_rs';
const OCE_LOGIN=process.env.OCE_LOGIN_PATH||'/login';
const HIDE_SEL=['.license','.menu-workspace-selector','.mobile-workspace-selector','.other-workspaces','.new-workspace','.show_more_other_workspaces','.workspace_count_badge','.dashboard-workspaces-title','.header_support_btn','.support-btn','.help-btn','.help-button','.help-buttons-container','.dashboard-help-container','.dashboard_online_support','.tw-help-center','.tab-help','[ng-click*="switchWorkspace"]','[ng-click*="newWorkspace"]','[ng-click*="createNewWorkspace"]','[ng-click*="showHelp"]','[ng-click*="showHelpCenterMenu"]','[ng-click*="showHelpVideos"]','[ng-click*="showNewFeatureHelp"]','[ng-click*="showRobotHelp"]','.header_workspace_name','.menu-profile-container .workspace-name'];
// MIZITO_OLD_UI=1 (owner ruling 2026-11-25): show old Mizito header/brand/workspaces/help; only the license box stays hidden
HIDE_SEL.push('.support-chat-panel','.dashboard_online_support','.welcome-message'); // .welcome-message: greeting text carries the Mizito brand word (owner 2026-11-27)
if(OLD)HIDE_SEL.splice(0,HIDE_SEL.length,'.license','.buy_workspace_alert','.buy-plan-btn','.support-btn','.header_support_btn','.support-chat-panel','.dashboard_online_support','.welcome-message'); // owner 2026-11-26: plan-renewal banner/button and support buttons stay hidden even in old-UI mode
const HIDE_CSS=HIDE_SEL.join(',')+'{display:none!important}.project_pane .edit_btn{opacity:1!important}';
// splash: loader keeps app background, no logo, no text, no dots (ng-hide still hides the box after boot)
const LOADER_CSS='.loader{padding:0!important;background:#fff!important}.loader *{display:none!important}md-dialog .md-dialog-content-body{overflow-wrap:anywhere}';
const GW_VER=require('../package.json').version||'1.4.0';
const GW_DISP='RSD-'+GW_VER.split('.').slice(0,2).join('.');
const SHIM=fs.readFileSync(path.join(__dirname,'..','shim','boot.js'),'utf8').replace('__OCE_LOGIN__',OCE_LOGIN).replace('__OLD_UI__',OLD?'1':'').replace('__OLD_BRAND__',OLDB?'1':'').replace('__BASE__',SECTION).replace('__GW_VER__',GW_VER).replace('__GW_DISP__',GW_DISP).replace('__HIDE_SEL__',HIDE_SEL.join(',').replace(/'/g,"\\'"))
  +'\n'+fs.readFileSync(path.join(__dirname,'..','shim','album.js'),'utf8');
const LOGO_SVG='assets/img/royal-star-logo.svg';
// Icon files are versioned (-v2) so no cached old icon URL is ever reused; rewrite the mirror's old names.
function icons(s){return s.replace(/assets\/img\/favicon\.ico(\?v=\d+)?/g,'assets/img/favicon-v2.ico').replace(/assets\/img\/icon-(192|512)\.png/g,'assets/img/icon-v2-$1.png').replace(/assets\/img\/icons\/icon_(152|167)\.png/g,'assets/img/icons/icon-v2-$1.png')}
function indexHtml(raw){
  let s=icons(raw).replace(/<head>/,'<head><style>'+HIDE_CSS+LOADER_CSS+'</style><script>'+SHIM+'</script>');
  s=s.replace(/<script async src="https:\/\/www\.googletagmanager[\s\S]*?<\/script>\s*<script>[\s\S]*?<\/script>/,'');
  s=s.replace(/<script>[^<]*navigator\.serviceWorker\.register\([^)]*\/sw\.js[^)]*\)[^<]*<\/script>/gi,'');
  s=s.replace(/((?:src|href)=["'](?:c_\.js|a_\.js|app\.css)\?v=[^"'&]+)(["'])/g,'$1&gw='+GW_VER+'$2');
  if(!OLDB)s=s.replace(/assets\/img\/mizito_logo_full\.png(\?v=\d+)?/g,LOGO_SVG+'?v=1');
  if(!OLDB)s=s.replace(/<title>[\s\S]*?<\/title>/,'<title>'+FA+'</title>');
  s=s.replace(/<img class="app_logo" src="assets\/img\/mizito\.svg"\/>/,''); // splash logo node removed: nothing in app JS reads it
  return s;
}
// Neutralise Mizito links in served JS/HTML: any mizito.ir URL becomes "#" (no-op), never a relative gateway path.
const MIZITO_URL_RE=/https?:\/\/(?:[a-z0-9-]+\.)*mizito\.ir[^"'\s)`]*/gi;
function neutralLinks(s){return s.replace(MIZITO_URL_RE,'#')}
// Manifest: Royal Star name, icons served from overrides.
function manifest(raw,base){try{const m=JSON.parse(icons(raw));m.name=FA;m.short_name=FA;m.lang='fa';m.dir='rtl';m.start_url='/';m.scope='/';if(Array.isArray(m.icons))m.icons=m.icons.map(i=>Object.assign({},i,{src:typeof i.src==='string'&&i.src.startsWith('/')&&!i.src.startsWith('//')?(base||'')+i.src:i.src}));return JSON.stringify(m)}catch(e){return raw}}
// cache_id gate: Mizito reloads in a loop unless workspace/userId client_version == Config.App.cache_id.
// first API call of a page load (workspace/userId): start the heavy OCE lists in the background so dashboard calls hit warm caches
const WARMED=new Map();
function warm(c){try{const n=Date.now(),k=c.oce.token;if(WARMED.get(k)>n)return;WARMED.set(k,n+30000);if(WARMED.size>2000)for(const [x,t] of WARMED)if(t<=n)WARMED.delete(x);
  setImmediate(()=>{const P=require('./projects'),T=require('./tasks');const q=async f=>{try{await f()}catch(e){}};(async()=>{await Promise.all([q(()=>P.routes['/api/projects/getList'](c)),q(()=>T.mine(c)),q(()=>require('./chat').load(c)),q(()=>require('./letters').mzNames(c))]);await Promise.all([q(()=>T.routes['/api/tasks/upcoming'](Object.assign({},c,{b:{from_dashboard:true,inbox:true}}))),q(()=>P.routes['/api/projects/allSummary'](c))])})()})}catch(e){}}
function cacheId(s){const m=/cache_id\W{1,4}(\d[\d.\-]*\d)/.exec(s)||/c_\.js\?v=(\d[\d.\-]*\d)/.exec(s);return m?m[1]:null}
function c_js(raw,base){const b=base||'';return raw+`;try{var _o=location.origin;Config.App.api_url=_o+"${b}";Config.App.cdn_url=_o+"${b}";Config.App.io_url=_o;Config.App.domains=[location.hostname];Config.App.client_url=_o+"${b}/#/";}catch(e){}`}
module.exports={HIDE_SEL,brand,brandStatic,neutralLinks,manifest,indexHtml,c_js,cacheId,FA,routes:{
  '/api/workspace/name':async c=>c.label,
  // Mizito session logout: no OCE logout endpoint exists (OCE clears its session client-side); answer ok so the app logout does not 404
  '/api/session/logout':async c=>({ok:true}),
  // Monitor page (a_.js monitor.workspace + monitor.chart.*): gateway has no monitor data yet, answer well-formed empty shapes instead of 404.
  '/api/monitor/workspace':async c=>({}),
  '/api/monitor/chart/chatMessages':async c=>({labels:[],values:[]}),
  '/api/monitor/chart/inboxMessages':async c=>({labels:[],values:[]}),
  '/api/monitor/chart/tasksCreated':async c=>({labels:[],values:[]}),
  '/api/monitor/chart/tasksDone':async c=>({labels:[],values:[]}),
  '/api/monitor/chart/customers':async c=>({labels:[],values:[]}),
  '/api/monitor/chart/notes':async c=>({labels:[],values:[]}),
  // getPast30DoneTasksPercents lives in projects.js (live OCE data)
  // workspace switch (a_.js r(): setToken(b.token) then go('workspace_switching')). Single workspace: answer the current session token, never undefined (undefined cleared the session and looped Home <-> switch screen).
  '/api/workspace/switch':async c=>({token:c.tok,ok:true,_id:WID,title:c.label,active:true,workspaces:[{_id:WID,title:c.label,active:true}]}),
  '/api/workspace/userId':async c=>{warm(c);const w=c.J(c.T.userId);w.uid=c.me.hexId;w.wid=WID;w.phone='';
    if(module.exports.CACHE_ID)w.client_version=module.exports.CACHE_ID; // equals c_.js cache_id by construction
    w.workspaces=[{_id:WID,title:c.label,active:true}];
    Object.assign(w,{wallpaper:'back-pattern',plan_upgrade_need:false,plan_is_demo:false,plan_ds_near_ex:false,plan_ds_ex:false,plan_storage_almost_full:false,remain_days:3650});
    {const OD=require('../lib/owner-dash');if(OD.on(c)){const ws=OD.snap('dash-workspaces',null);if(ws&&ws.length)w.workspaces=ws.map((x,i)=>({_id:i?x._id:WID,title:x.title,active:!i}));w.access_workspace_role_names=true;}}
    w.access_owner=c.isManager;w.access_admin=c.isManager||!!(c.me.raw&&c.me.raw.can_invite);return w},
}};
