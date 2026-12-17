// فحص تعريفات الأوامر مقابل حدود ديسكورد + عدّ الأوامر
require('./stub');
const fw = require('../src/framework');
const NAME = /^[a-z0-9_-]{1,32}$/;
let errors = 0; const bad = (m) => { errors++; console.log('❌', m); };
const cats = fw.all();
if (cats.length > 100) bad('أكثر من 100 أمر رئيسي');
let total = 0; const names = new Set();
for (const c of cats) {
  if (!NAME.test(c.name)) bad(`اسم قسم غير صالح: ${c.name}`);
  if (names.has(c.name)) bad(`قسم مكرر ${c.name}`); names.add(c.name);
  if (!c.description || c.description.length > 100) bad(`وصف القسم ${c.name}: ${c.description?.length}`);
  if (c.cmds.length > 25) bad(`القسم ${c.name} فيه ${c.cmds.length} أمر (الحد 25)`);
  const sub = new Set();
  for (const x of c.cmds) {
    total++;
    if (!NAME.test(x.name)) bad(`اسم أمر غير صالح: ${c.name}/${x.name}`);
    if (sub.has(x.name)) bad(`أمر مكرر ${c.name}/${x.name}`); sub.add(x.name);
    if (!x.description || x.description.length > 100) bad(`وصف ${c.name}/${x.name} طوله ${x.description?.length}`);
    if (typeof x.run !== 'function') bad(`لا يوجد تنفيذ ${c.name}/${x.name}`);
    if (x.options.length > 25) bad(`خيارات كثيرة ${c.name}/${x.name}`);
    let seenOpt = false; const on = new Set();
    for (const op of x.options) {
      if (!NAME.test(op.name)) bad(`اسم خيار غير صالح ${c.name}/${x.name}/${op.name}`);
      if (on.has(op.name)) bad(`خيار مكرر ${c.name}/${x.name}/${op.name}`); on.add(op.name);
      if (!op.description || op.description.length > 100) bad(`وصف خيار ${c.name}/${x.name}/${op.name}: ${op.description?.length}`);
      if (!op.required) seenOpt = true; else if (seenOpt) bad(`ترتيب الخيارات ${c.name}/${x.name}`);
      if (op.choices && op.choices.length > 25) bad(`خيارات الاختيار كثيرة ${c.name}/${x.name}/${op.name}`);
      for (const ch of op.choices || []) { if (String(ch.name).length > 100 || String(ch.value).length > 100) bad(`قيمة اختيار طويلة ${c.name}/${x.name}/${op.name}`); }
      if (op.autocomplete && op.choices) bad(`autocomplete مع choices ${c.name}/${x.name}/${op.name}`);
    }
    if (!['any', 'member', 'viewer', 'officer', 'leader', 'command', 'staff', 'admin'].includes(x.perm)) bad(`صلاحية غير معروفة ${c.name}/${x.name}: ${x.perm}`);
  }
}
// حد ديسكورد: مجموع أحرف الاسم والوصف والقيم لكل أمر رئيسي (مع فروعه وخياراته) ≤ 8000
const weigh = (n) => { let t = String(n.name || '').length + String(n.description || '').length; for (const ch of n.choices || []) t += String(ch.name).length + String(ch.value).length; for (const o of n.options || []) t += weigh(o); return t; };
for (const c of fw.payload()) { const w = weigh(c); console.log(`  وزن /${c.name}: ${w}`); if (w > 7600) bad(`وزن /${c.name} = ${w} (الحد 8000)`); }
const size = JSON.stringify(fw.payload()).length;
console.log(`الأقسام: ${cats.length} | الأوامر: ${total} | حجم الحمولة: ${(size / 1024).toFixed(1)}KB`);
cats.forEach((c) => console.log(`  /${c.name.padEnd(11)} ${String(c.cmds.length).padStart(2)}`));
if (total < 190) bad(`عدد الأوامر ${total} أقل من 190`);
console.log(errors ? `\n${errors} مشكلة` : '\n✅ كل التعريفات سليمة');
process.exit(errors ? 1 : 0);
