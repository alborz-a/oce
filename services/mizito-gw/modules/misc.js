// Neutral answers for Mizito housekeeping endpoints (billing, support, whats-new). No OCE data involved.
const k=v=>async()=>v;

const R=require('../lib/round2');
const routes={
 '/api/support/getClientUnreadCount':k({count:0}),'/api/chat/loadSettings':k([]),'/api/notes/getAll':async c=>R.isOwner(c)?R.get('notes',[]):[],
 // client reads d.settings.support_workspace_roles (Mizito perms modal); no OCE permission model yet, so roles off
 // org mode (سمت سازمانی): on by default (MIZITO_ORG_MODE=0 turns off); admin toggle kept in process memory only (shortcut: resets on restart, upgrade when OCE has a company-settings store)
 // shim reads this to show or hide the customer-file and monitoring menu items
 '/api/workspace/getAccess':async c=>{const A=require('../lib/access');return {crm:A.can(c,'crm_access'),monitoring:A.can(c,'monitoring_access')}},
  '/api/workspace/getPermissions':async()=>require('../lib/perms').payload(),
 // Settings > مجوزها + سمت سازمانی toggles; editors = OCE roles admin/manager/owner
 '/api/workspace/setWorkspaceSettings':async c=>{const P=require('../lib/perms');if(!P.canEdit(c))throw new Error('forbidden');P.setSetting(c.b&&c.b.title,c.b&&c.b.value);return {}},
 '/api/workspace/updateUserPermission':async c=>{const P=require('../lib/perms');if(!P.canEdit(c))throw new Error('forbidden');P.setAccess(c.b.user,c.b.permission,!!c.b.access);return {}},
 // client: plans list (empty = no plan rows; highest-plan loop skipped)
 // Mizito invite form -> OCE. OCE decides who may invite and which role the new account gets.
 '/api/workspace/inviteMember':async c=>{const no=m=>({success:false,message:m});
  try{const r=await c.oce.post('/users/invite-member/',{full_name:String(c.b.name||''),identifier:String(c.b.email_phone||''),is_guest:!!c.b.is_guest});
   require('../lib/cache').drop(c.oce.token,'chat');
   return {success:true,user:{_id:c.hex(r.user_id)},message:'کاربر ساخته شد. این پیوند یک‌بارمصرف را برای او بفرستید تا رمز بگذارد (۳۰ روز اعتبار دارد). سپس با همان ایمیل یا شمارهٔ همراه وارد می‌شود:\n'+r.url}}
  catch(e){const m=/ (403|409|422)$/.exec(e.message);if(!m)throw e;
   return no({403:'اجازهٔ افزودن کاربر ندارید.',409:'این ایمیل یا شمارهٔ همراه قبلاً ثبت شده است.',422:'نام و ایمیل یا شمارهٔ همراه معتبر وارد کنید.'}[m[1]])}},
 '/api/workspace/getPlans':k([]),
 // client: monitor customers list is an array (angular.forEach then a.customers = d)
 '/api/monitor/customers':R.guard('customers',[]),
 // owner tools (تنظیمات اختصاصی مالک میزکار: اصلاح دسترسی پرونده مشتریان/پروژه‌ها/گروه‌های گفتگو). Gateway has no bulk-access model: lists answer empty arrays (was 404 = page stuck on spinner), every write is refused (403) so nothing pretends to save.
 // shortcut: read-only empty lists, upgrade when OCE has a bulk membership API
 '/api/fix/customer/getAll':k([]),'/api/fix/projects/getAll':k([]),'/api/fix/chatGroups/getAll':k([]),
 '/api/fix/customer/getMembers':k([]),'/api/fix/projects/getMembers':k([]),'/api/fix/chatGroups/getMembers':k([]),'/api/fix/changeUser/history':k([]),
 ...Object.fromEntries(['customer','projects','chatGroups'].map(x=>['/api/fix/'+x+'/grantAccess',async()=>{throw new Error('forbidden')}]).concat(['changeChatGroups','changeCustomers','changeTasks'].map(x=>['/api/fix/changeUser/'+x,async()=>{throw new Error('forbidden')}]))),
 '/api/dashboard/getAllWorkspacesUsers':async c=>{const OD=require('../lib/owner-dash');if(!OD.on(c))return [];const r=await require('./chat').routes['/api/workspace/getUsers'](c);const us=r.users.filter(u=>!u.deleted);const ws=OD.snap('dash-wsusers',null);
  if(!ws)return [{workspace_id:c.WID,users:us.map(u=>Object.assign({},u,{workspace_id:c.WID}))}];
  const nm=u=>((u.first_name||'')+' '+(u.last_name||'')).trim();
  return ws.map((w,i)=>{const last=i===ws.length-1,id=last?c.WID:w.workspace_id;const list=last?us:w.names.map(n=>r.users.find(u=>nm(u)===n||(n==='آرش پیرنیا'&&u._id===c.me.hexId))).filter(Boolean);return {workspace_id:id,users:list.map(u=>Object.assign({},u,{workspace_id:id},last?{}:{deleted:false,_id:u.deleted?u._id.slice(0,-1)+((parseInt(u._id.slice(-1),16)+1)%16).toString(16):u._id}))}})},
 '/api/dashboard/notifySeen':k(true),'/api/dashboard/getPending':k([]),
 // client getPlanInfo(true) (settings pages): loader clears loadingPlanInfo only when max_members_count is truthy, so the details branch must return non-null plan fields. owner_id = caller id (client compares it with getUserId()). No users field: client passes it to saveApiUsers as an array.
 '/api/workspace/planInfo':async c=>{const base={used:0,volume:1099511627776,remain_days:3650}; // Royal Stars has no plan: never expose the old Mizito plan (modal 'اتمام طرح')
   if(!(c.b&&c.b.details))return base;
   return Object.assign(base,{max_members_count:1000,max_members:1000,gift_members:0,max_file_size_mb:1024,max_inbox_size:1024,max_delay:0,max_nonzero_coeff:0,remain_in_board:0,plan_type:'enterprise',plan_code:'enterprise',plan_expired_at:'2099-12-31T23:59:59.000Z',is_enterprise_plan:true,business_type:'',owner_id:c.me&&c.me.hexId});
 },
 // client reads c.items (|| []), c.recordingStartedAt, hasMore, nextCursor
 '/api/workspace/getSettingsHistory':async()=>({items:[],recordingStartedAt:null,hasMore:false,nextCursor:null}),
 // client: deal and payment lists/statistics are arrays (angular.forEach / direct return)
 '/api/deal/getAll':k([]),'/api/deal/getReportStatistics':R.guard('deal_stats',[]),'/api/payment/getReportStatistics':R.guard('payment_stats',[]),'/api/payment/getAllPayments':k([]),
 // monitor user page: profile object; minutes list; tasksAssigned chart has labels/values plus user and total sub-charts (b.user.values, b.total.values)
 '/api/monitor/user':k({}),'/api/monitor/workspace':c=>require('../lib/mon-tasks').workspace(c),'/api/monitor/projectsSummary':async c=>c.isManager?require('./projects').routes['/api/projects/allSummary'](c):{summaries:[]},'/api/monitor/minutes':k([]),
 '/api/monitor/chart/tasksAssigned':k({labels:[],values:[],all_count:0,user:{labels:[],values:[],all_count:0},total:{labels:[],values:[],all_count:0}}),
 '/api/payment/getReportDetails':k([]),
 '/api/chat/setTyping':k(true),'/api/workspace/sendContactUsage':k({}),'/api/feedback/checkRequireParticipant':k({require:false}),'/api/dashboard/checkWhatsNew':k({count:0,message:null}),
 '/api/dashboard/getAllBadges':async c=>[{workspace_id:c.WID,chat:0,inbox:0,task:0}],
 '/api/support/clientOnlineHistory':k([]),
};
// monitoring charts: stored snapshots of old Mizito (manager only), empty shape otherwise
for(const [ep,f] of [['chatMessages','chatMessages'],['inboxMessages','inboxMessages'],['customers','customers_chart'],['notes','notes_chart']])
  routes['/api/monitor/chart/'+ep]=R.guard('chart_'+f,{labels:[],values:[]});
// task charts: live OCE, not the stored files
routes['/api/monitor/chart/tasksCreated']=c=>require('../lib/mon-tasks').chart(c,false);routes['/api/monitor/chart/tasksDone']=c=>require('../lib/mon-tasks').chart(c,true);
module.exports={routes};
