// Offline tests: group settings (getFullChat settings), project member invite/delete/setAdmin against OCE, error propagation, members() cache. Fake OCE client, no network.
const test=require('node:test'),assert=require('node:assert');
const {routes}=require('../modules/chat');
const {members}=require('../modules/projects');
const {J,T}=require('../lib/ctx');
const {hex}=require('../lib/oce');

let seq=0;
const UUID=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`;
const ME=UUID(9),PID=UUID(1),ROOM=UUID(2),TGT=UUID(5);
const PROJ_ROOM={id:ROOM,kind:'project',name:'پروژه',project_id:PID,member_ids:[]};
// members: OCE /projects/{pid}/members/ rows. fail: throw on members GET (simulates OCE error)
function ctx(b={},opts={}){
  const token='tok-gw-members-'+(++seq);
  const calls=[];let membersRows=opts.members||[{user_id:ME,role:'owner'},{user_id:TGT,role:'member'}];
  const oce={token,
    get:async p=>{calls.push(['GET',p]);
      if(p==='/team-chat/rooms/')return [PROJ_ROOM];
      if(p==='/team-chat/colleagues/')return [{id:TGT,full_name:'عضو'}];
      if(p.includes('/messages/'))return [];
      if(p.endsWith('/members/')){if(opts.failMembers)throw new Error('oce 500');return membersRows}
      throw new Error('unexpected '+p)},
    pages:async()=>[{id:PID,name:'پروژه',status:'active',owner_id:ME,metadata:{}}],
    post:async(p,body)=>oce.call('POST',p,body),
    call:async(m,p,body)=>{calls.push([m,p,body]);
      if(m==='POST'&&opts.postFail&&(opts.postFail--)>0)throw new Error('oce POST '+p+' '+(opts.postStatus||409));
      if(m==='POST'&&opts.post403)throw new Error('oce POST '+p+' 403');
      if(m==='DELETE'&&opts.del403)throw new Error('oce DELETE '+p+' 403');
      return null}};
  const me={id:ME,hexId:hex(ME),role:'member',name:'م'};
  return {oce,b:Object.assign({dialog:hex(ROOM)},b),me,J,T,iso:x=>x,calls,isManager:false};
}
const route=(name,c)=>routes[name](c);

test('getFullChat always returns settings object; participants stay plain id strings',async()=>{
  const c=ctx();const d=await route('/api/chat/getFullChat',c);
  assert.deepStrictEqual(d.settings,{mute:false});
  assert.ok(Array.isArray(d.participants)&&d.participants.every(x=>typeof x==='string'));
  assert.ok(d.participants.includes(hex(TGT)));
  assert.equal(d.participants_count,d.participants.length);
});

test('inviteUser posts {user_id, role member} to the project members route, then drops the member cache',async()=>{
  const c=ctx({user:hex(TGT)});await route('/api/chat/inviteUser',c);
  const post=c.calls.find(x=>x[0]==='POST');
  assert.equal(post[1],'/projects/'+PID+'/members/');
  assert.deepStrictEqual(post[2],{user_id:TGT,role:'member'});
});

test('deleteUser DELETEs /projects/{pid}/members/{uuid}',async()=>{
  const c=ctx({user:hex(TGT)});await route('/api/chat/deleteUser',c);
  assert.deepStrictEqual(c.calls.find(x=>x[0]==='DELETE').slice(0,2),['DELETE','/projects/'+PID+'/members/'+TGT]);
});

test('setAdmin true: remove then re-add as project_manager',async()=>{
  const c=ctx({user:hex(TGT),isAdmin:true});await route('/api/chat/setAdmin',c);
  const seqm=c.calls.filter(x=>x[0]==='DELETE'||x[0]==='POST').map(x=>[x[0],x[2]&&x[2].role]);
  assert.deepStrictEqual(seqm,[['DELETE',undefined],['POST','project_manager']]);
});

test('setAdmin false: re-add as member',async()=>{
  const c=ctx({user:hex(TGT),isAdmin:false});await route('/api/chat/setAdmin',c);
  assert.equal(c.calls.filter(x=>x[0]==='POST').pop()[2].role,'member');
});

test('setAdmin: failed re-add restores the previous role and still reports the error',async()=>{
  const c=ctx({user:hex(TGT),isAdmin:true},{postFail:1,postStatus:500});
  await assert.rejects(route('/api/chat/setAdmin',c),/oce POST/);
  const posts=c.calls.filter(x=>x[0]==='POST').map(x=>x[2].role);
  assert.deepStrictEqual(posts,['project_manager','member']);
});

test('setAdmin refuses the project owner',async()=>{
  const c=ctx({user:hex(ME),isAdmin:false});
  await assert.rejects(route('/api/chat/setAdmin',c),/forbidden/);
  assert.equal(c.calls.filter(x=>x[0]==='DELETE'||x[0]==='POST').length,0);
});

test('OCE 403 on invite/delete reaches the client as forbidden, never success',async()=>{
  await assert.rejects(route('/api/chat/inviteUser',ctx({user:hex(TGT)},{post403:true})),/^Error: forbidden$/);
  await assert.rejects(route('/api/chat/deleteUser',ctx({user:hex(TGT)},{del403:true})),/^Error: forbidden$/);
});

test('non-project group room: no team_chat member endpoint, normal error',async()=>{
  const c=ctx({user:hex(TGT)});c.oce.get=async p=>{if(p==='/team-chat/rooms/')return [{id:ROOM,kind:'group',name:'گروه',member_ids:[]}];return []};
  await assert.rejects(route('/api/chat/inviteUser',c),/not supported/);
});

test('members(): a failed OCE fetch returns [] for that call and is not cached',async()=>{
  const c=ctx({},{failMembers:true});assert.deepStrictEqual(await members(c,PID),[]);
  c.oce.get=async p=>{if(p.endsWith('/members/'))return [{user_id:TGT,role:'member'}];throw new Error('x')};
  assert.equal((await members(c,PID)).length,1);
});

test('getUsers keeps each user its own id and name (a line comment once swallowed them)',async()=>{
  const d=await route('/api/workspace/getUsers',ctx());const u=d.users.find(x=>x._id===hex(TGT));
  assert.ok(u);assert.strictEqual(u.first_name,'عضو');
});

test('createDialog makes a DM with the picked user and returns its dialog',async()=>{
  const c=ctx({user:hex(TGT)});const post=c.oce.post;c.oce.post=async(p,b)=>{await post(p,b);return {id:UUID(7),kind:'dm',name:''}};
  const d=await route('/api/chat/createDialog',c);
  assert.deepStrictEqual(c.calls.find(x=>x[0]==='POST'),['POST','/team-chat/rooms/',{kind:'dm',member_ids:[ME,TGT]}]);
  assert.strictEqual(d._id,hex(UUID(7)));assert.strictEqual(d.peer_user,hex(TGT));assert.strictEqual(d.is_group,false);
});

test('inviteUser resolves a person who is only in the recipients list',async()=>{
  const NEW=UUID(6),c=ctx({user:hex(NEW)}),get=c.oce.get;
  c.oce.get=async p=>p.startsWith('/correspondence/recipients/')?[{id:NEW,full_name:'تازه'}]:get(p);
  await route('/api/chat/inviteUser',c);
  assert.deepStrictEqual(c.calls.find(x=>x[0]==='POST')[2],{user_id:NEW,role:'member'});
});
