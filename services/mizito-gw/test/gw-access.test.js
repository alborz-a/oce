// Offline: customer-file/monitoring gate (lib/access.js) and getAccess stub.
const test=require('node:test'),assert=require('node:assert');
const A=require('../lib/access'),misc=require('../modules/misc').routes||require('../modules/misc');
const c=r=>({me:{role:r}});
test('roles',()=>{assert.ok(A.can(c('admin')));assert.ok(A.can(c('manager')));assert.ok(!A.can(c('editor')));assert.ok(!A.can(c('viewer')));assert.ok(!A.can(c(null)));assert.ok(!A.can({}))});
test('gated paths',()=>{for(const p of ['/api/monitor/user','/api/customers/getAll','/api/deal/getAll'])assert.ok(A.gated(p),p);for(const p of ['/api/payment/getReportDetails','/api/tasks/badge','/api/workspace/getUsers'])assert.ok(!A.gated(p),p)});
test('getAccess',async()=>{assert.deepEqual(await misc['/api/workspace/getAccess'](c('editor')),{crm:false,monitoring:false});assert.equal((await misc['/api/workspace/getAccess'](c('admin'))).crm,true)});
