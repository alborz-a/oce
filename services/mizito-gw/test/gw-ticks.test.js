const t=require('node:test'),a=require('node:assert');
const {memo}=require('../lib/cache');
const {peerRead}=require('../modules/chat');
t.test('own DM messages read by peer get seen_count 1',async()=>{
  const tok='ticks-test-token',me='me1';
  const room={id:'r1',kind:'dm',peer_read_at:'2026-12-01T10:00:00.000Z'};
  await memo(tok,'chat',60000,async()=>({rooms:[room],roomBy:{r1:room},col:[],colBy:{}}));
  const c={me:{hexId:me},oce:{token:tok},iso:x=>x,J:x=>Object.assign({},x),T:{}};
  const list=[
    {from:me,date:'2026-12-01T09:00:00.000Z',seen:[]},
    {from:me,date:'2026-12-01T11:00:00.000Z',seen:[]},
    {from:'peer1',date:'2026-12-01T09:00:00.000Z',seen:[]}];
  await peerRead(c,room,list);
  a.equal(list[0].seen_count,1);a.equal(list[0].seen,true);
  a.equal(list[1].seen_count,undefined);a.deepEqual(list[1].seen,[]);
  a.equal(list[2].seen_count,undefined);a.deepEqual(list[2].seen,[]);
});
