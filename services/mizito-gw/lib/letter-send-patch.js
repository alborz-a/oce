// Client patch for the served a_.js: a letter send answered with {error} (HTTP 200) closed the modal silently. Now the error text is a toast and the modal stays open.
const FROM='g.invokeApi("inbox.send",b).then(()=>{j&&j.hide()})';
const TO='g.invokeApi("inbox.send",b).then(r=>{r&&r.error?(a.processing=!1,g.showToast(r.error)):j&&j.hide()})';
function patch(s){return typeof s==='string'&&s.includes(FROM)?s.split(FROM).join(TO):s}
module.exports={patch};
