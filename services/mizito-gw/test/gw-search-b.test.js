// Top search (tasks, completed tasks, letters, chats), message detail route, send echo tags, emoji patch. Offline: fake OCE client, no network.
const test=require('node:test'),assert=require('node:assert');
const {hex}=require('../lib/oce'),X=require('../lib/ctx'),chat=require('../modules/chat'),tasks=require('../modules/tasks'),letters=require('../modules/letters');
const U='aaaaaaaa-0000-0000-0000-000000000001',R1='11111111-1111-1111-1111-111111111111',R2='22222222-2222-2222-2222-222222222222';
let n=0;const mk=(b,role,oce)=>({b,me:{id:U,hexId:hex(U),role:role||'editor',name:'A'},isManager:role==='manager',J:X.J,T:X.T,iso:X.iso,hex,
  oce:Object.assign({token:'tok'+(++n)},oce)});
const rooms=[{id:R1,kind:'group',name:'g1',member_ids:[U],project_id:null},{id:R2,kind:'group',name:'g2',member_ids:[U],project_id:null}];
const base={get:async p=>{if(p==='/team-chat/rooms/')return rooms;if(p==='/team-chat/colleagues/')return [];if(/\/rooms\/.+\/messages\//.test(p))return [{id:'5'.repeat(8)+'-0000-0000-0000-000000000005',room_id:R1,author_id:U,text:'x',created_at:'2026-11-20T10:00:00Z',document_ids:[]}];throw new Error('oce GET '+p+' 404')}};
test('chat.search maps OCE hits to Mizito messages and skips rooms the caller cannot list',async()=>{
  let url='';const c=mk({search_str:'بتن',mode:'chat',offset:20},'editor',{get:async p=>{if(p.startsWith('/team-chat/messages/search/')){url=p;return [
    {id:'1'.repeat(8)+'-0000-0000-0000-000000000001',room_id:R1,author_id:U,text:'بتن ریخته شد',created_at:'2026-11-20T10:00:00Z',document_ids:[]},
    {id:'2'.repeat(8)+'-0000-0000-0000-000000000002',room_id:'99999999-9999-9999-9999-999999999999',author_id:U,text:'بتن',created_at:'2026-11-20T10:00:00Z',document_ids:[]}]}return base.get(p)}});
  const out=await chat.routes['/api/chat/search'](c);
  assert.match(url,/q=%D8%A8%D8%AA%D9%86&offset=20&limit=20/);assert.equal(out.length,1);assert.equal(out[0].dialog,hex(R1));assert.equal(out[0].message,'بتن ریخته شد');
  assert.deepEqual(await chat.routes['/api/chat/search'](mk({search_str:'ب',mode:'chat'},'editor',base)),[]); // too short
  assert.deepEqual(await chat.routes['/api/chat/search'](mk({search_str:'بتن',mode:'customers'},'editor',base)),[]);
  assert.deepEqual(await chat.routes['/api/chat/search'](mk({search_str:'بتن',mode:'chat'},'editor',base)),[]); // endpoint missing (404) = no hits, no crash
});
test('getStatusDetails answers an object so the message detail modal stops spinning',async()=>{
  const r=await chat.routes['/api/chat/getStatusDetails'](mk({dialog:hex(R1),mid:hex('5'.repeat(8)+'-0000-0000-0000-000000000005')},'editor',base));
  assert.equal(typeof r,'object');assert.equal(r.can_delete,false);assert.equal(r.from,hex(U));assert.ok(r.msg_date);assert.deepEqual(r.seen,[]);
});
test('send tags the OCE message and the echo carries the client tag back (no second bubble)',async()=>{
  const sent=[];const c=mk({dialog:hex(R1),message:'سلام',randomId:12345,local:7},'editor',{get:base.get,post:async(p,b)=>{sent.push(b);return {id:'3'.repeat(8)+'-0000-0000-0000-000000000003',room_id:R1,author_id:U,text:b.text,created_at:'2026-11-20T10:00:00Z',document_ids:[],metadata:b.metadata}}});
  const o=await chat.routes['/api/chat/send'](c);
  assert.deepEqual(sent[0].metadata,{cl:{rid:12345,local:7}});assert.equal(o.randomId,12345);assert.equal(o.local,7);
  const echo=chat.echoTo(chat.message({id:'4'.repeat(8)+'-0000-0000-0000-000000000004',room_id:R1,author_id:U,text:'x',created_at:'2026-11-20T10:00:00Z',document_ids:[]}),sent[0].metadata);
  assert.equal(echo.randomId,12345);assert.equal(echo.local,7);
  assert.deepEqual(chat.echoMeta({randomId:{a:1},local:7}),{}); // junk tags are dropped
  assert.deepEqual(chat.echoMeta({}),{});
});
const T=(i,t,st,d)=>({id:'%08x-0000-0000-0000-000000000000'.replace('%08x',(i+0x20000000).toString(16)),title:t,description:d||'',status:st,project_id:'bbbbbbbb-0000-0000-0000-000000000009',updated_at:'2026-11-2'+(i%9)+'T00:00:00Z'});
test('tasks search: open vs completed, Persian normalisation, 10 per page',async()=>{
  const all=[...Array.from({length:14},(_,i)=>T(i,'بتن‌ریزی '+i,'open')),T(30,'كابل كشي','open'),T(40,'بتن قدیمی','completed'),T(41,'آرماتور','completed','شرح بتن')];
  const mkc=(b,role)=>mk(b,role,{pages:async()=>all,get:base.get});
  const open=await tasks.routes['/api/tasks/upcoming'](mkc({search:true,search_str:'بتن',from:null,filter:null}));assert.equal(open.length,10);
  const more=await tasks.routes['/api/tasks/upcoming'](mkc({search:true,search_str:'بتن',from:10,filter:null}));assert.equal(more.length,4);
  const done=await tasks.routes['/api/tasks/upcoming'](mkc({search:true,search_str:'بتن',from:null,filter:{done_status:true,completed:true}}));assert.equal(done.length,2);assert.ok(done.every(r=>r.completed));
  const kab=await tasks.routes['/api/tasks/upcoming'](mkc({search:true,search_str:'کابل',from:null,filter:null}));assert.equal(kab.length,1); // Arabic yeh/kaf in data, Persian in query
});
test('letters search: all boxes, subject or text, one row per thread, paged',async()=>{
  const L=(i,s,sn)=>({id:'%08x-0000-0000-0000-000000000000'.replace('%08x',(i+0x30000000).toString(16)),thread_id:'%08x-0000-0000-0000-000000000001'.replace('%08x',(i+0x40000000).toString(16)),subject:s,snippet:sn||'',sent_at:'2026-11-1'+(i%9)+'T00:00:00Z'});
  const boxes={inbox:[L(1,'قرارداد بتن'),L(2,'سایر')],outbox:[L(3,'نامه','ارسال بتن به کارگاه')],archived:[L(1,'قرارداد بتن')]};
  const c=mk({mode:'search',offset:0,search_str:'بتن'},'editor',{get:base.get,pages:async p=>boxes[/box=(\w+)/.exec(p)[1]]||[]});
  const r=await letters.routes['/api/inbox/getInbox'](c);assert.equal(r.length,2);
  const plain=await letters.routes['/api/inbox/getInbox'](mk({mode:'inbox',offset:0},'editor',{get:base.get,pages:async p=>boxes[/box=(\w+)/.exec(p)[1]]||[]}));assert.equal(plain.length,2); // no search_str: box listing as before
});
test('emoji: CDN data source and English texts are replaced; completed show-more keeps the completed filter',()=>{
  const E=require('../lib/emoji');
  const src='x=a.dataSource||"'+E.CDN+'";var Ke={categoriesLabel:"Categories",networkErrorMessage:"Could not load emoji.",categories:{custom:"Custom",flags:"Flags"}};b.task_searching_completed=!0,h.loadUpcoming(u,null,a).then(';
  const out=E.patch(src,'/_rs');assert.ok(out.includes('"/_rs/emoji-data.json"'));assert.ok(!out.includes('jsdelivr'));assert.ok(!out.includes('Could not load emoji'));assert.ok(out.includes('بارگذاری ایموجی‌ها انجام نشد'));assert.ok(out.includes('loadUpcoming(u,{done_status:!0,completed:!0},a)'));
  assert.ok(require('fs').statSync(require('path').join(__dirname,'../overrides/emoji/data.json')).size>100000);
});

test('emoji art: glyph SVG for apple png paths, nothing else',()=>{
  const e=require('../lib/emoji');
  const g=e.glyphSvg('/assets/img/emoji/img/apple/img-apple-64/1f600.png');assert.ok(g.includes('😀')&&g.startsWith('<svg'));
  assert.ok(e.glyphSvg('/assets/img/emoji/img/apple/img-apple-64/1f590-fe0f.png').includes('🖐'));
  assert.equal(e.glyphSvg('/assets/img/emoji/img/apple/img-apple-64/zz.png'),null);
  assert.equal(e.glyphSvg('/assets/img/emoji/img/apple/img-apple-64/../x.png'),null);
  assert.equal(e.glyphSvg('/assets/img/other/1f600.png'),null);
});
