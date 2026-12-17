const { cmd, category, o } = require('../framework');
const { sendTo } = require('../core');
const { embed, list, ts, COLORS, clip } = require('../util');

const TYPES = [['جنائية', 'criminal'], ['مرورية', 'traffic'], ['مخدرات', 'narcotics'], ['أمن طرق', 'roads'], ['أخرى', 'other']];
const PRI = [['عادية', 'normal'], ['مهمة', 'high'], ['عاجلة', 'urgent']];
const PRI_L = { normal: 'عادية', high: 'مهمة 🟠', urgent: 'عاجلة 🔴' };
const TYPE_L = Object.fromEntries(TYPES.map(([a, b]) => [b, a]));

const find = (c) => c.g.records.cases.find((x) => x.id === c.int('id'));
const canSee = (c, cs) => c.isCommand() || c.homeSector() === cs.sector || c.isLeader(cs.sector);
const view = (c, cs) => embed({
  title: `🗂️ قضية #${cs.id} — ${cs.title}`, color: cs.status === 'open' ? COLORS.blue : COLORS.gray, desc: cs.details || undefined,
  fields: [
    ['الحالة', cs.status === 'open' ? '🟢 مفتوحة' : '🔒 مغلقة', true], ['النوع', TYPE_L[cs.type], true], ['الأولوية', PRI_L[cs.priority], true],
    ['القطاع', c.g.sectors[cs.sector]?.name ?? '—', true], ['فتحها', `<@${cs.by}>`, true], ['التاريخ', ts(cs.opened, 'd'), true],
    ['المحققون', cs.assignees.map((x) => `<@${x}>`).join(' ') || '—', false],
    ['المشتبه بهم', cs.suspects.join('، ') || '—', false],
    ['الأدلة', list(cs.evidence, (e, i) => `${i + 1}. ${e.text}`, 6), false],
    ['الملاحظات', list(cs.notes.slice(-4), (n) => `• ${n.text} — <@${n.by}>`, 4), false],
    ...(cs.result ? [['نتيجة الإغلاق', cs.result, false]] : []),
  ],
});
async function guard(c, cs, officerOnly = false) {
  if (!cs) { await c.err('قضية غير موجودة.'); return false; }
  if (!canSee(c, cs)) { await c.err('القضية خارج قطاعك.'); return false; }
  if (officerOnly && !c.isOfficer()) { await c.err('هذا الإجراء للضباط فقط.'); return false; }
  return true;
}

module.exports = category('case', 'إدارة القضايا والتحقيقات', [
  cmd('open', 'فتح قضية جديدة', [o.str('title', 'عنوان القضية', true), o.choice('type', 'النوع', true, TYPES), o.str('details', 'التفاصيل'), o.choice('priority', 'الأولوية', false, PRI)], 'member', async (c) => {
    const rec = c.me();
    const cs = { id: c.nextId('case'), title: clip(c.str('title'), 100), type: c.str('type'), details: clip(c.str('details') || '', 1000), priority: c.str('priority') || 'normal', sector: rec.sector, by: c.uid, status: 'open', opened: Date.now(), assignees: [c.uid], suspects: [], evidence: [], notes: [] };
    c.g.records.cases.push(cs); c.save();
    await sendTo(c.guild, c.g, cs.sector, 'cases', { embeds: [view(c, cs)] });
    return c.ok(`تم فتح القضية **#${cs.id}** وإسنادها لك.`);
  }),
  cmd('close', 'إغلاق قضية بنتيجة', [o.int('id', 'رقم القضية', true), o.str('result', 'نتيجة القضية', true)], 'officer', async (c) => {
    const cs = find(c); if (!(await guard(c, cs, true))) return;
    if (cs.status !== 'open') return c.err('القضية مغلقة بالفعل.');
    cs.status = 'closed'; cs.result = clip(c.str('result'), 500); cs.closedBy = c.uid; cs.closed = Date.now(); c.save();
    await sendTo(c.guild, c.g, cs.sector, 'cases', { embeds: [view(c, cs)] });
    return c.ok(`تم إغلاق القضية #${cs.id}.`);
  }),
  cmd('reopen', 'إعادة فتح قضية مغلقة', [o.int('id', 'رقم القضية', true)], 'officer', async (c) => {
    const cs = find(c); if (!(await guard(c, cs, true))) return;
    cs.status = 'open'; cs.result = ''; c.save(); return c.ok(`أُعيد فتح القضية #${cs.id}.`);
  }),
  cmd('view', 'عرض ملف قضية', [o.int('id', 'رقم القضية', true)], 'member', async (c) => {
    const cs = find(c); if (!(await guard(c, cs))) return; return c.send({ embeds: [view(c, cs)] });
  }),
  cmd('list', 'قائمة القضايا', [o.choice('status', 'الحالة', false, [['مفتوحة', 'open'], ['مغلقة', 'closed']]), o.sector()], 'member', async (c) => {
    const sid = c.str('sector') || c.homeSector();
    let rows = c.g.records.cases.filter((x) => (c.isCommand() ? (!c.str('sector') || x.sector === sid) : x.sector === c.homeSector()));
    if (c.str('status')) rows = rows.filter((x) => x.status === c.str('status'));
    return c.info(`🗂️ القضايا (${rows.length})`, list([...rows].reverse(), (x) => `**#${x.id}** ${x.status === 'open' ? '🟢' : '🔒'} ${x.title} — ${TYPE_L[x.type]} — ${PRI_L[x.priority]}`, 15));
  }),
  cmd('assign', 'إسناد قضية لمحقق', [o.int('id', 'رقم القضية', true), o.user('member', 'المحقق', true)], 'officer', async (c) => {
    const cs = find(c); if (!(await guard(c, cs, true))) return;
    const u = c.user('member'); if (!cs.assignees.includes(u.id)) cs.assignees.push(u.id); c.save();
    return c.ok(`أُسندت القضية #${cs.id} إلى ${u}.`);
  }),
  cmd('unassign', 'إزالة محقق من قضية', [o.int('id', 'رقم القضية', true), o.user('member', 'المحقق', true)], 'officer', async (c) => {
    const cs = find(c); if (!(await guard(c, cs, true))) return;
    cs.assignees = cs.assignees.filter((x) => x !== c.user('member').id); c.save(); return c.ok('تمت الإزالة.');
  }),
  cmd('note', 'إضافة ملاحظة تحقيق', [o.int('id', 'رقم القضية', true), o.str('text', 'الملاحظة', true)], 'member', async (c) => {
    const cs = find(c); if (!(await guard(c, cs))) return;
    cs.notes.push({ text: clip(c.str('text'), 400), by: c.uid, at: Date.now() }); c.save(); return c.ok('تمت إضافة الملاحظة.');
  }),
  cmd('evidence', 'إضافة دليل للقضية', [o.int('id', 'رقم القضية', true), o.str('text', 'وصف الدليل', true), o.file('file', 'صورة/ملف الدليل')], 'member', async (c) => {
    const cs = find(c); if (!(await guard(c, cs))) return;
    const f = c.file('file'); cs.evidence.push({ text: clip(c.str('text'), 300), url: f?.url || null, by: c.uid, at: Date.now() }); c.save();
    return c.ok(`تمت إضافة الدليل رقم ${cs.evidence.length}.`);
  }),
  cmd('suspect', 'إضافة مشتبه به للقضية', [o.int('id', 'رقم القضية', true), o.str('name', 'اسم/وصف المشتبه', true)], 'member', async (c) => {
    const cs = find(c); if (!(await guard(c, cs))) return;
    cs.suspects.push(clip(c.str('name'), 80)); c.save(); return c.ok('تمت إضافة المشتبه به.');
  }),
  cmd('search', 'بحث في القضايا', [o.str('query', 'كلمة البحث', true)], 'member', async (c) => {
    const q = c.str('query').toLowerCase();
    const rows = c.g.records.cases.filter((x) => canSee(c, x) && (x.title.toLowerCase().includes(q) || x.details.toLowerCase().includes(q) || x.suspects.some((s) => s.toLowerCase().includes(q))));
    return c.info(`🔎 نتائج (${rows.length})`, list(rows, (x) => `**#${x.id}** ${x.title} — ${x.status === 'open' ? '🟢' : '🔒'}`, 15));
  }),
  cmd('stats', 'إحصائيات القضايا', [o.sector()], 'officer', async (c) => {
    const s = c.str('sector') ? c.sector() : (c.isCommand() ? null : c.sector());
    const rows = c.g.records.cases.filter((x) => !s || x.sector === s.id);
    const by = {}; rows.forEach((x) => { by[x.type] = (by[x.type] || 0) + 1; });
    return c.info('📊 إحصائيات القضايا', null, [['الإجمالي', String(rows.length), true], ['مفتوحة', String(rows.filter((x) => x.status === 'open').length), true], ['مغلقة', String(rows.filter((x) => x.status !== 'open').length), true], ['حسب النوع', Object.entries(by).map(([k, v]) => `${TYPE_L[k]}: ${v}`).join('\n') || '—', false]]);
  }),
  cmd('delete', 'حذف قضية نهائياً', [o.int('id', 'رقم القضية', true)], 'leader', async (c) => {
    const cs = find(c); if (!(await guard(c, cs))) return;
    if (!c.isLeader(cs.sector)) return c.err('هذا ليس قطاعك.');
    c.g.records.cases = c.g.records.cases.filter((x) => x.id !== cs.id); c.save(); return c.ok(`تم حذف القضية #${cs.id}.`);
  }),
]);
