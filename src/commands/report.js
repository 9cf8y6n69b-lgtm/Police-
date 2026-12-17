const { cmd, category, o } = require('../framework');
const { addHistory, sendTo } = require('../core');
const { embed, list, ts, COLORS, clip } = require('../util');

const REPORT_POINTS = 1;

// ينشئ تقريراً: يحفظه ويرسله لروم القطاع المناسب
async function file(c, type, title, key, fields, color = COLORS.blue) {
  const rec = c.me();
  const r = { id: c.nextId('report'), type, sector: rec.sector, by: c.uid, at: Date.now(), fields };
  c.g.records.reports.push(r);
  rec.points += REPORT_POINTS; c.save();
  const e = embed({ title: `${title} #${r.id}`, color, fields: [['المنسوب', `<@${c.uid}>`, true], ['القطاع', c.g.sectors[rec.sector]?.name ?? '—', true], ...fields] });
  const m = await sendTo(c.guild, c.g, rec.sector, key, { embeds: [e] });
  return c.ok(`تم رفع التقرير **#${r.id}**${m ? '' : ' (لا يوجد روم مربوط، حُفظ في النظام فقط)'}. (+${REPORT_POINTS} نقطة)`);
}
const lab = { patrol: 'دورية', arrest: 'قبض', incident: 'حادثة', seizure: 'ضبطية', accident: 'حادث مروري', violation: 'مخالفة مرورية' };

module.exports = category('report', 'التقارير الميدانية: دوريات وقبض وضبطيات ومخالفات', [
  cmd('patrol', 'رفع تقرير دورية', [o.str('area', 'منطقة الدورية', true), o.str('summary', 'ملخص الدورية', true), o.str('partner', 'الزميل المرافق')], 'member', (c) =>
    file(c, 'patrol', '📝 تقرير دورية', 'patrols', [['المنطقة', c.str('area'), true], ['المرافق', c.str('partner') || '—', true], ['الملخص', clip(c.str('summary'), 900)]])),
  cmd('arrest', 'تقرير قبض', [o.str('suspect', 'اسم/وصف الموقوف', true), o.str('charge', 'التهمة', true), o.str('location', 'الموقع', true), o.str('details', 'التفاصيل')], 'member', (c) =>
    file(c, 'arrest', '🚔 تقرير قبض', 'arrests', [['الموقوف', c.str('suspect'), true], ['التهمة', c.str('charge'), true], ['الموقع', c.str('location'), true], ['التفاصيل', clip(c.str('details') || '—', 900)]], COLORS.red)),
  cmd('incident', 'تقرير حادثة أو بلاغ ميداني', [o.str('type', 'نوع الحادثة', true), o.str('location', 'الموقع', true), o.str('details', 'التفاصيل', true), o.choice('severity', 'الخطورة', false, [['منخفضة', 'منخفضة'], ['متوسطة', 'متوسطة'], ['عالية', 'عالية']])], 'member', (c) =>
    file(c, 'incident', '🚨 تقرير حادثة', 'ops', [['النوع', c.str('type'), true], ['الموقع', c.str('location'), true], ['الخطورة', c.str('severity') || '—', true], ['التفاصيل', clip(c.str('details'), 900)]], COLORS.orange)),
  cmd('seizure', 'تقرير ضبطية', [o.str('item', 'المضبوطات', true), o.str('quantity', 'الكمية', true), o.str('location', 'الموقع', true), o.str('suspect', 'صاحب الضبطية')], 'member', (c) =>
    file(c, 'seizure', '📦 تقرير ضبطية', 'seizures', [['المضبوطات', c.str('item'), true], ['الكمية', c.str('quantity'), true], ['الموقع', c.str('location'), true], ['صاحب الضبطية', c.str('suspect') || '—', true]], COLORS.gold)),
  cmd('accident', 'تقرير حادث مروري', [o.str('location', 'الموقع', true), o.str('parties', 'الأطراف والمركبات', true), o.choice('injuries', 'الإصابات', true, [['لا يوجد', 'لا يوجد'], ['طفيفة', 'طفيفة'], ['بليغة', 'بليغة'], ['وفاة', 'وفاة']]), o.str('details', 'التفاصيل')], 'member', (c) =>
    file(c, 'accident', '🚗 تقرير حادث', 'accidents', [['الموقع', c.str('location'), true], ['الإصابات', c.str('injuries'), true], ['الأطراف', c.str('parties')], ['التفاصيل', clip(c.str('details') || '—', 900)]], COLORS.orange)),
  cmd('violation', 'تحرير مخالفة مرورية', [o.str('plate', 'رقم اللوحة', true), o.str('type', 'نوع المخالفة', true), o.int('fine', 'قيمة الغرامة', true, { min_value: 0, max_value: 1000000 }), o.str('driver', 'اسم السائق')], 'member', (c) =>
    file(c, 'violation', '🧾 مخالفة مرورية', 'fines', [['اللوحة', c.str('plate'), true], ['المخالفة', c.str('type'), true], ['الغرامة', `${c.int('fine').toLocaleString('en')} ريال`, true], ['السائق', c.str('driver') || '—', true]], COLORS.orange)),
  cmd('list', 'آخر التقارير', [o.choice('type', 'النوع', false, Object.entries(lab).map(([k, v]) => [v, k])), o.sector()], 'officer', async (c) => {
    const sid = c.isCommand() ? (c.str('sector') || null) : c.homeSector();
    let rows = c.g.records.reports.filter((r) => !sid || r.sector === sid);
    if (c.str('type')) rows = rows.filter((r) => r.type === c.str('type'));
    return c.info(`🗒️ التقارير (${rows.length})`, list([...rows].reverse(), (r) => `**#${r.id}** ${lab[r.type]} — <@${r.by}> — ${ts(r.at, 'd')}`, 15));
  }),
  cmd('mine', 'تقاريرك الأخيرة', [], 'member', async (c) => {
    const rows = c.g.records.reports.filter((r) => r.by === c.uid);
    return c.info(`🗒️ تقاريرك (${rows.length})`, list([...rows].reverse(), (r) => `**#${r.id}** ${lab[r.type]} — ${ts(r.at, 'd')}`, 12));
  }),
]);
