const test=require('node:test'),assert=require('node:assert');
const {groups,titleOf}=require('../shim/album.js');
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
    assert.deepStrictEqual(groups([photo(0),second]),[]);
});
test('text right after captionless photos becomes the album title',()=>{
  const txt=(s,o={})=>({thumbs:null,msg:Object.assign({from:'a',date:at(s),message:'عنوان'},o)});
  const items=[photo(0),photo(10),txt(20)];
  assert.strictEqual(titleOf(items,[0,1]),2);
  for(const t of [txt(20,{from:'b'}),txt(200),txt(20,{message:' '}),txt(20,{reply_to:'x'}),txt(20,{media:{}})])
    assert.strictEqual(titleOf([photo(0),photo(10),t],[0,1]),-1);
  assert.strictEqual(titleOf([photo(0,{media:{caption:'x'}}),photo(10,{media:{caption:'x'}}),txt(20)],[0,1]),-1);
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
