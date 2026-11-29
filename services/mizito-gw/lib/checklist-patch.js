// Client patch for the served a_.js: the checklist tick was allowed only for the assignee. Admin, manager and the task creator may tick too (gateway sets checklist_can; OCE still enforces).
const FROM='n.completed||n.deleted||!v(n))return t.checked=!t.checked';
const TO='n.completed||n.deleted||!(v(n)||n.checklist_can))return t.checked=!t.checked';
function patch(s){return typeof s==='string'&&s.includes(FROM)?s.split(FROM).join(TO):s}
module.exports={patch};
