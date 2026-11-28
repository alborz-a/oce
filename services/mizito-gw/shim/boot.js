(function(){
// Boot shim: reuse the user's OCE session. Token read from sessionStorage and localStorage.
// No token -> OCE login with return URL (one-shot guard). Still no token or 401 after a login -> static error page with backup link. Never a redirect loop.
var LOGIN='__OCE_LOGIN__',O=location.origin,KEY='oe_access_token',GUARD='rsd_gw_login_once',BACKUP='/legacy-mizito/',T=null;
function read(){try{return localStorage.getItem(KEY)||sessionStorage.getItem(KEY)}catch(e){return null}}
function guardOn(){try{return sessionStorage.getItem(GUARD)==='1'}catch(e){return false}}
function guardSet(v){try{if(v)sessionStorage.setItem(GUARD,'1');else sessionStorage.removeItem(GUARD)}catch(e){}}
function errPage(){try{window.stop()}catch(e){}
  document.open();document.write('<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>رویال استار</title></head><body style="font-family:sans-serif;text-align:center;padding:40px;direction:rtl"><h2>ورود به رویال استار انجام نشد</h2><p>لطفاً دوباره وارد حساب خود شوید، یا از نسخهٔ پشتیبان استفاده کنید.</p><p><a href="'+BACKUP+'">ورود به نسخهٔ پشتیبان</a></p></body></html>');document.close()}
// OCE session end: same keys as frontend useAuthStore clearSession (oe_access_token, oe_refresh_token) plus the shim token; cookie oce_ui (not httpOnly) expired.
function clearOce(keepCookie){try{var ks=[KEY,'oe_refresh_token','token'];for(var i=0;i<ks.length;i++){localStorage.removeItem(ks[i]);sessionStorage.removeItem(ks[i])}sessionStorage.setItem('oe_manual_login','1')}catch(e){}
  if(!keepCookie)try{document.cookie='oce_ui=; Path=/; Max-Age=0; SameSite=Lax; Secure'}catch(e){}} // cookie oce_ui routes / to the gateway shell: only a deliberate logout may drop it, never a session-expiry bounce to login
function toLogin(){clearOce(true);if(guardOn()){errPage();return}guardSet(true);var r=encodeURIComponent(location.pathname+location.search+location.hash);location.replace(LOGIN+'?next='+r)}
// Routing cookie: nginx serves the gateway shell on / while oce_ui=1. Re-set it on every gateway load (30 days) so a re-login that returns to / lands here, not on the OCE dashboard.
try{document.cookie='oce_ui=1; Path=/; Max-Age=2592000; SameSite=Lax; Secure'}catch(e){}
T=read();
if(!T){toLogin();return}
try{localStorage.setItem('token',T);sessionStorage.setItem('token',T)}catch(e){}
var lastDl='';function dlCookie(t){try{if(t&&t!==lastDl){lastDl=t;document.cookie='rs_dl='+encodeURIComponent(t)+'; Path=/_rs/cdn/; Max-Age=3600; SameSite=Strict; Secure'}}catch(e){}}
function tok(){var t=read()||T;dlCookie(t);return t}
dlCookie(T);
function same(u){return typeof u==='string'&&((u.charAt(0)==='/'&&u.charAt(1)!=='/'&&u.charAt(1)!=='\\')||u===O||u.indexOf(O+'/')===0||u.indexOf(O+'?')===0)}
function okSeen(){guardSet(false)}
var f=window.fetch;if(f)window.fetch=function(a,b){if(typeof a==='string'&&same(a)){b=b||{};b.headers=Object.assign({},b.headers||{},{Authorization:'Bearer '+tok()})}
  return f.call(this,a,b).then(function(r){if(isLogoutUrl(typeof a==='string'?a:''))logoutDone();if(r.status===401)toLogin();else if(r.status>=200&&r.status<300&&same(typeof a==='string'?a:''))okSeen();return r})};
var xo=XMLHttpRequest.prototype.open,xs=XMLHttpRequest.prototype.send;
XMLHttpRequest.prototype.open=function(m,u){this.__u=u;return xo.apply(this,arguments)};
XMLHttpRequest.prototype.send=function(){var x=this;try{if(same(x.__u)){x.setRequestHeader('Authorization','Bearer '+tok());if(!x.timeout&&!/socket\.io|upload|\/files?\//i.test(x.__u))x.timeout=60000}}catch(e){}
  x.addEventListener('load',function(){if(isLogoutUrl(x.__u))logoutDone();if(x.status===401&&same(x.__u))toLogin();else if(x.status>=200&&x.status<300&&same(x.__u))okSeen()});return xs.apply(this,arguments)};
// Logout: the Mizito profile menu item (ng-click logout()) clears the OCE session at once (the app reloads /login, which kills timers), then OCE login. Logout requests also end here.
var lgDone=false;function logoutDone(){if(lgDone)return;lgDone=true;clearOce();try{location.replace(LOGIN)}catch(e){}}
function isLogoutUrl(u){return typeof u==='string'&&/\/(auth|session)\/logout(\?|\/|$)/.test(u)}
try{document.addEventListener('click',function(e){var t=e.target;while(t&&t.nodeType===1){var ng=t.getAttribute&&t.getAttribute('ng-click');if(ng&&/(^|[^A-Za-z_])logout\(/.test(ng)){clearOce();setTimeout(logoutDone,4000);return}t=t.parentNode}},true)}catch(e){}
try{if(/^#\/ws\/im\/[0-9a-f]{24}$/.test(location.hash))location.hash=location.hash+'/'}catch(e){}
// Watchdog: a gateway call hung 60 s times out (the app shows a failure, not a spinner for ever); a Home spinner that stays 30 s reloads once per 2 min.
try{var spinAt=0;setInterval(function(){try{var sp=document.querySelector('md-progress-circular'),on=sp&&sp.offsetParent!==null&&!document.querySelector('md-dialog')&&/^#\/ws(\/home)?\/?$/.test(location.hash);
 if(!on){spinAt=0;return}if(!spinAt){spinAt=Date.now();return}
 if(Date.now()-spinAt>30000){var l=+sessionStorage.getItem('rsd_gw_wd')||0;spinAt=0;if(Date.now()-l>120000){sessionStorage.setItem('rsd_gw_wd',String(Date.now()));location.reload()}}}catch(e){}},5000)}catch(e){}
// Loop breaker: at most 3 shim redirects per 10 s. Beyond that the shim stops redirecting (no navigation).
function redirOk(){try{var now=Date.now(),a=JSON.parse(sessionStorage.getItem('rsd_gw_redir')||'[]').filter(function(t){return now-t<10000});var ok=a.length<3;if(ok)a.push(now);sessionStorage.setItem('rsd_gw_redir',JSON.stringify(a));return ok}catch(e){return false}}
// Single workspace: the switch screen never shows. Its hash route (workspace_switching, ws/choose) is replaced with Home.
var SWITCH_RE=/#\/(workspace_switching|ws\/choose)/;
function switchGuard(){try{if(SWITCH_RE.test(location.hash)&&redirOk())location.hash='#/ws/home'}catch(e){}}
try{window.addEventListener('hashchange',switchGuard);switchGuard()}catch(e){}
// Menu gate: customer file + monitoring stay hidden until /api/workspace/getAccess says yes for that item; a no also bounces its route to home.
try{var NA=document.createElement('style');NA.id='rs-noaccess';NA.textContent='.menu_crm,.menu_monitoring{display:none!important}';(document.head||document.documentElement).appendChild(NA);
var NA_ROUTES={crm:/#\/ws\/cu/,monitoring:/#\/ws\/monitoring/},NA_CLS={crm:'.menu_crm',monitoring:'.menu_monitoring'},denied={};
function gateRoute(){try{for(var k in denied)if(denied[k]&&NA_ROUTES[k].test(location.hash))location.hash='#/ws/home'}catch(e){}}
window.addEventListener('hashchange',gateRoute);
var tk=read();if(tk)fetch((typeof BASE==='string'?BASE:'/_rs')+'/api/workspace/getAccess',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(function(r){return r.ok?r.json():null}).then(function(a){if(!a)return;var css='';for(var k in NA_CLS){if(a[k])continue;denied[k]=true;css+=NA_CLS[k]+','}NA.textContent=css?css.slice(0,-1)+'{display:none!important}':'';gateRoute()}).catch(function(){})}catch(e){}
// Tab title: gateway shell keeps رویال استار on every route (Mizito a_.js sets document.title to the workspace name).
var FA_TITLE='رویال استار';var OLD_UI='__OLD_UI__'==='1';var OLD_BRAND='__OLD_BRAND__'==='1';function pinTitle(){if(OLD_BRAND)return;try{if(document.title!==FA_TITLE)document.title=FA_TITLE}catch(e){}}
// Hide workspace switcher/create card and support/help buttons that render after the CSS (class list mirrors brand.js HIDE_SEL).
try{var SEL='__HIDE_SEL__';function hide(){try{var n=document.querySelectorAll(SEL);for(var i=0;i<n.length;i++)n[i].style.setProperty('display','none','important')}catch(e){}hideText()}
var HIDE_TXT=['تمدید','پشتیبانی','ارتباط با پشتیبانی','تمدید / ارتقاء طرح'],HIDE_RE=/مهلت تمدید پلن/;function hideText(){try{var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),t;while((t=w.nextNode())){var v=t.nodeValue.trim().replace(/ي/g,'ی').replace(/ك/g,'ک');if((HIDE_TXT.indexOf(v)>-1||HIDE_RE.test(v))&&t.parentElement){var c=t.parentElement.closest('a,button,md-button,li,[ng-click]')||t.parentElement;c.style.setProperty('display','none','important')}}}catch(e){}}
var QT_RE=/["“”«]/,QT_G=/["“”«]/g,CO_NAME='شرکت ساختمانی رویال استار';function fixQuotes(){try{var hh=document.querySelector('h3.active-workspace-title');if(hh){var hw=document.createTreeWalker(hh,NodeFilter.SHOW_TEXT),ht;while((ht=hw.nextNode())){if(QT_RE.test(ht.nodeValue)||/»/.test(ht.nodeValue))ht.nodeValue=ht.nodeValue.replace(/["“”«»]/g,'').replace(/\s{2,}/g,' ')}}}catch(e){}try{var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),t;while((t=w.nextNode())){if(t.nodeValue.indexOf(CO_NAME)>-1&&QT_RE.test(t.nodeValue))t.nodeValue=t.nodeValue.replace(QT_G,'')}}catch(e){}}
var FA='رویال استار',MZT=/م[یي]زِ?[كک]ار/,MZ=/م[یي]زِ?[كک]ار/g,REG='md-toolbar,.workspace_header,.bl-appbar,.active-workspace-container,.header_workspace_name,.menu-profile-container';
function fixText(){fixQuotes();if(OLD_UI)return;try{var h=document.querySelector('h3.active-workspace-title');if(h&&h.textContent.trim()!==FA)h.textContent=FA;
var rs=document.querySelectorAll(REG);for(var r=0;r<rs.length;r++){var w=document.createTreeWalker(rs[r],NodeFilter.SHOW_TEXT),t;while((t=w.nextNode())){if(MZT.test(t.nodeValue))t.nodeValue=t.nodeValue.replace(MZ,'').replace(/\s{2,}/g,' ')}}}catch(e){}}
var mo=new MutationObserver(function(){hide();fixText();pinTitle()});document.addEventListener('DOMContentLoaded',function(){hide();mo.observe(document.body,{childList:true,subtree:true});hide();fixText();pinTitle();try{new MutationObserver(pinTitle).observe(document.head||document.documentElement,{childList:true,subtree:true,characterData:true})}catch(e){}})}catch(e){}
})();
