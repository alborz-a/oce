const test=require('node:test'),assert=require('node:assert');
const {make}=require('../lib/fsize');

test('sizes are read once and cached',async()=>{
  let n=0;const f=make(async()=>{n++;return {size:7}},50);
  await f.warm(['mizito/a','mizito/a','mizito/b','mizito/c']);await f.warm(['mizito/a']);
  assert.deepStrictEqual([f.get('mizito/a'),f.get('mizito/c'),n],[7,7,3]);
});
test('a hung mount answers in time and never holds more than two threads',async()=>{
  let n=0;const f=make(()=>{n++;return new Promise(()=>{})},50),t=Date.now();
  await f.warm(['a','b','c','d']);await f.warm(['e','f']);
  assert.ok(Date.now()-t<1000);assert.deepStrictEqual([n,f.get('a')],[2,0]);
});
