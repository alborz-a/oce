const test=require('node:test'),assert=require('node:assert');
const {groups,titles,size}=require('../shim/album.js');
const at=s=>new Date(Date.UTC(2026,0,1,10,0,s)).toISOString();
const photo=(s,o={})=>({thumbs:'u'+s,msg:Object.assign({from:'a',date:at(s),media:{caption:''}},o)});

test('consecutive photos of one sender group, old uncaptioned history included',()=>{
  assert.deepStrictEqual(groups([photo(0),photo(60),photo(170),photo(180)]),[[0,1,2,3]]);
});
test('same caption repeated by multi-send groups',()=>{
  const c={media:{caption:'دو کلمه متن'}};
  assert.deepStrictEqual(groups([photo(0,c),photo(1,c)]),[[0,1]]);
});
test('breaks on sender, time gap, new caption, date line, reply, non-photo, pending',()=>{
  for(const second of [photo(1,{from:'b'}),photo(200),photo(1,{media:{caption:'متن دیگر'}}),photo(1,{needDate:true}),
    photo(1,{reply_to:'x'}),{msg:{from:'a',date:at(1)},thumbs:null},photo(1,{pending:true})])
    assert.ok(!groups([photo(0),second]).some(r=>r.length>1));
});
test('a single photo forms a run, and a text 2 minutes after it is its title',()=>{
  assert.deepStrictEqual(groups([photo(0)]),[[0]]);
  assert.strictEqual(one([photo(0),txt(120)],[0]),1);
});
test('file size text: KB below 1 MB, MB above, empty when unknown',()=>{
  assert.strictEqual(size(2048),'۲ کیلوبایت');
  assert.strictEqual(size(0),'');
});
const txt=(s,o={})=>({thumbs:null,msg:Object.assign({from:'a',date:at(s),message:'عنوان'},o)});
const one=(items,run)=>titles(items,[run])[0];
test('title is the closest text of the sender, before or after',()=>{
  assert.strictEqual(one([photo(0),photo(10),txt(20)],[0,1]),2);
  assert.strictEqual(one([txt(0),photo(30),photo(40)],[1,2]),0);
  assert.strictEqual(one([txt(0),photo(100),photo(110),txt(120)],[1,2]),3);
  assert.strictEqual(one([txt(90),photo(100),photo(110),txt(200)],[1,2]),0);
  assert.strictEqual(one([txt(0),txt(5,{from:'b'}),photo(30),photo(40)],[2,3]),0);
});
test('no title: too far, other sender, empty, reply, media, captioned run',()=>{
  for(const t of [txt(400),txt(20,{from:'b'}),txt(20,{message:' '}),txt(20,{reply_to:'x'}),txt(20,{media:{}})])
    assert.strictEqual(one([photo(0),photo(10),t],[0,1]),-1);
  const c={media:{caption:'x'}};
  assert.strictEqual(one([photo(0,c),photo(10,c),txt(20)],[0,1]),-1);
});
test('one text titles one album, the nearer one; the other falls back',()=>{
  const items=[txt(0),photo(10),photo(20),txt(100),photo(110),photo(120)];
  assert.deepStrictEqual(titles(items,[[1,2],[4,5]]),[0,3]);
  assert.deepStrictEqual(titles([photo(0),photo(10),txt(100),photo(110),photo(120)],[[0,1],[3,4]]),[-1,2]);
});
test('files and mixed files plus photos group and take the title the same way',()=>{
  const file=s=>({thumbs:null,file:'f'+s+'.pdf',msg:{from:'a',date:at(s),media:{caption:''}}});
  assert.deepStrictEqual(groups([file(10),file(20)]),[[0,1]]);
  assert.deepStrictEqual(groups([photo(10),file(20),photo(30)]),[[0,1,2]]);
  assert.strictEqual(one([txt(0),file(10),photo(20)],[1,2]),0);
  assert.strictEqual(one([file(10),file(20),txt(30)],[0,1]),2);
});

require('node:test')('a failed picture is retried once, then falls back', (t) => {
  const assert = require('node:assert');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const set = [], img = { removeAttribute() {}, setAttribute: (k, v) => set.push(v) };
  let failed = 0;
  require('../shim/album.js').retry(img, 'u', () => failed++);
  img.onerror(); t.mock.timers.tick(1500);
  assert.deepStrictEqual([set, failed], [['u'], 0]);
  img.onerror();
  assert.strictEqual(failed, 1);
});
