const test=require('node:test'),assert=require('node:assert');
const P=require('../lib/media-patch');
test('every caption patch changes its anchor and the dialog rule matches the gateway rule',()=>{
  const js=P.patch(P.JS.map(x=>x[0]).join('\n'));for(const [,to] of P.JS)assert.ok(js.includes(to));
  const html=P.patch('class="modal-file-uploader"\r\n'+P.HTML.map(x=>x[0].replace(/\n/g,'\r\n')).join('\r\n'));for(const [,to] of P.HTML)assert.ok(html.includes(to));
  const scope={};const b={};new Function('b','e',P.JS[2][1].slice(P.JS[2][1].indexOf('b.rsNeed='))+'0;')(b,{rsNeed:true});
  const cap=require('../lib/caption');for(const t of ['', 'سلام', 'نقشه طبقه دوم ساختمان','a b','<div>عکس دیوار غربی</div>','😀😀 😀😀']){b.caption=t;assert.strictEqual(b.rsMissing(),!cap.ok(t.replace(/<[^>]*>/g,'')),t)}
});
