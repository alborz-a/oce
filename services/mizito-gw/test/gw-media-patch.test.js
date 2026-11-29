const test=require('node:test'),assert=require('node:assert');
const P=require('../lib/media-patch');
test('every caption patch changes its anchor and the dialog rule matches the gateway rule',()=>{
  const js=P.patch(P.JS.map(x=>x[0]).join('\n'));for(const [,to] of P.JS)assert.ok(js.includes(to));
  const raw=P.HTML.map(x=>x[0]).join('\n').replace(/\n/g,'\r\n');
  // the template loop of the bundle, patched, must put the rewritten template
  const bundle=P.patch('b.showCaption=!!d\n;e.put("views/"+k+"?v=1.0-1", h)').split('\n;')[1];let got;new Function('e','k','h',bundle)({put:(u,v)=>got=v},'x',raw);
  assert.strictEqual(got,P.html(raw));for(const [,to] of P.HTML)assert.ok(got.includes(to));
  const b={};new Function('b','e',P.JS[2][1].slice(P.JS[2][1].indexOf('b.rsNeed='))+'0;')(b,{rsNeed:true});
  const cap=require('../lib/caption');for(const t of ['', 'سلام', 'نقشه طبقه دوم ساختمان','a b','<div>عکس دیوار غربی</div>','😀😀 😀😀']){b.caption=t;assert.strictEqual(b.rsMissing(),!cap.ok(t.replace(/<[^>]*>/g,'')),t)}
});
