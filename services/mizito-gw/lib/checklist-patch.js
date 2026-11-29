// Client patch for the served a_.js: the checklist tick was allowed only for the assignee. Admin, manager and the task creator may tick too (gateway sets checklist_can; OCE still enforces).
// Second pair: the tick call had no error handler, so a refused tick (gateway {error}) kept the box ticked silently. Revert the box and show the server message with the client's own showToastError.
const FROM='n.completed||n.deleted||!v(n))return t.checked=!t.checked';
const TO='n.completed||n.deleted||!(v(n)||n.checklist_can))return t.checked=!t.checked';
const FROM2='r.invokeApi("tasks.setChecklistCheckedValue",{token:n.access_token,checklistId:t._id,checked:o})';
const TO2=FROM2+'.then(function(s){s&&s.error&&(t.checked=!t.checked,r.showToastError(s.error))})';
// each pair applies only while its target is present and not yet patched (idempotent, no-op otherwise)
function patch(s){if(typeof s!=='string')return s;for(const [a,b] of [[FROM,TO],[FROM2,TO2]])if(s.includes(a)&&!s.includes(b))s=s.split(a).join(b);return s}
module.exports={patch};
