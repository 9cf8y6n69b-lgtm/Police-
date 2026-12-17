const { cmd, category, o } = require('../framework');
const { addHistory, sendTo } = require('../core');
const { applyRank } = require('../actions');
const { embed, list, ts, rel, COLORS, clip, asset } = require('../util');
const { RANKS, CANDIDATE, ENTRY_RANK } = require('../ranks');

const find = (c) => c.g.records.courses.find((x) => x.id === c.int('id'));
const PASS = 60;

module.exports = category('academy', 'الأكاديمية العسكرية: دورات واختبارات وتخريج', [
  cmd('course-create', 'إنشاء دورة تدريبية', [o.str('title', 'اسم الدورة', true), o.int('minutes', 'تبدأ بعد كم دقيقة', true, { min_value: 1, max_value: 20160 }), o.int('seats', 'عدد المقاعد', false, { min_value: 1, max_value: 100 }), o.str('desc', 'الوصف'), o.sector()], 'leader', async (c) => {
    const s = c.str('sector') ? c.sector() : null;
    const co = { id: c.nextId('course'), title: clip(c.str('title'), 80), desc: clip(c.str('desc') || '', 300), sector: s?.id || 'all', by: c.uid, at: Date.now() + c.int('minutes') * 6e4, seats: c.int('seats') || 20, enrolled: [], attended: [], status: 'open' };
    c.g.records.courses.push(co); c.save();
    const ch = c.guild.channels.cache.get(c.g.config.channels.courses); if (ch) await ch.send({ embeds: [courseEmbed(co)] }).catch(() => {});
    return c.ok(`أُنشئت الدورة **#${co.id}** — تبدأ ${rel(co.at)}.\nللتسجيل: \`/academy enroll id:${co.id}\``);
  }),
  cmd('course-list', 'الدورات المتاحة', [], 'any', async (c) => {
    const rows = c.g.records.courses.filter((x) => x.status === 'open');
    return c.info(`📚 دورات مفتوحة (${rows.length})`, list(rows, (x) => `**#${x.id}** ${x.title} — ${rel(x.at)} — ${x.enrolled.length}/${x.seats} مقعد`, 15));
  }),
  cmd('course-close', 'إغلاق دورة', [o.int('id', 'رقم الدورة', true)], 'leader', async (c) => {
    const co = find(c); if (!co) return c.err('دورة غير موجودة.'); co.status = 'closed'; c.save(); return c.ok(`أُغلقت الدورة #${co.id}.`);
  }),
  cmd('enroll', 'التسجيل في دورة', [o.int('id', 'رقم الدورة', true)], 'member', async (c) => {
    const co = find(c); if (!co || co.status !== 'open') return c.err('دورة غير متاحة.');
    if (co.sector !== 'all' && co.sector !== c.me().sector) return c.err('الدورة لقطاع آخر.');
    if (co.enrolled.includes(c.uid)) return c.err('أنت مسجل بالفعل.');
    if (co.enrolled.length >= co.seats) return c.err('اكتملت المقاعد.');
    co.enrolled.push(c.uid); c.save(); return c.ok(`تم تسجيلك في **${co.title}** (${co.enrolled.length}/${co.seats}).`);
  }),
  cmd('drop', 'الانسحاب من دورة', [o.int('id', 'رقم الدورة', true)], 'member', async (c) => {
    const co = find(c); if (!co) return c.err('دورة غير موجودة.'); co.enrolled = co.enrolled.filter((x) => x !== c.uid); c.save(); return c.ok('تم الانسحاب.');
  }),
  cmd('roster', 'قائمة المسجلين في دورة', [o.int('id', 'رقم الدورة', true)], 'officer', async (c) => {
    const co = find(c); if (!co) return c.err('دورة غير موجودة.');
    return c.info(`👥 ${co.title}`, list(co.enrolled, (id) => `${co.attended.includes(id) ? '✅' : '⬜'} <@${id}>`, 30), [['المقاعد', `${co.enrolled.length}/${co.seats}`, true], ['الموعد', ts(co.at, 'f'), true]]);
  }),
  cmd('attend', 'تسجيل حضور متدرب', [o.int('id', 'رقم الدورة', true), o.user('member', 'المتدرب', true)], 'officer', async (c) => {
    const co = find(c); if (!co) return c.err('دورة غير موجودة.'); const id = c.user('member').id;
    if (!co.enrolled.includes(id)) return c.err('غير مسجل في الدورة.'); if (!co.attended.includes(id)) co.attended.push(id); c.save(); return c.ok('تم تسجيل الحضور.');
  }),
  cmd('exam-grade', 'رصد درجة اختبار لمتدرب', [o.int('id', 'رقم الدورة', true), o.user('member', 'المتدرب', true), o.int('score', 'الدرجة من 100', true, { min_value: 0, max_value: 100 }), o.str('note', 'ملاحظة')], 'officer', async (c) => {
    const co = find(c); if (!co) return c.err('دورة غير موجودة.'); const t = await c.target(); if (!t) return;
    const ex = { id: c.nextId('exam'), course: co.id, courseTitle: co.title, user: t.rec.id, score: c.int('score'), passed: c.int('score') >= PASS, by: c.uid, note: c.str('note') || '', at: Date.now() };
    c.g.records.exams.push(ex); c.save();
    await sendTo(c.guild, c.g, t.rec.sector, 'interviewResults', { embeds: [embed({ title: `🧪 نتيجة اختبار #${ex.id}`, color: ex.passed ? COLORS.green : COLORS.red, fields: [['المتدرب', `${t.user}`, true], ['الدورة', co.title, true], ['الدرجة', `${ex.score}/100`, true], ['النتيجة', ex.passed ? 'ناجح ✅' : 'راسب ❌', true]] })] });
    return c.ok(`رُصدت درجة ${t.user}: **${ex.score}** — ${ex.passed ? 'ناجح ✅' : 'راسب ❌'} (حد النجاح ${PASS}).`);
  }),
  cmd('exams', 'سجل اختبارات منسوب', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'viewer', async (c) => {
    const id = c.user('member')?.id || c.uid; const rows = c.g.records.exams.filter((e) => e.user === id);
    return c.info(`🧪 اختبارات <@${id}>`, list([...rows].reverse(), (e) => `${e.passed ? '✅' : '❌'} ${e.courseTitle} — **${e.score}** — ${ts(e.at, 'd')}`, 12));
  }),
  cmd('graduate', 'تخريج متدرب (يُرقّى من مرشح لجندي)', [o.user('member', 'المتدرب', true), o.str('note', 'ملاحظة')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    await c.defer();
    const role = c.guild.roles.cache.get(c.g.config.roles.medal_0); if (role && t.gm) await t.gm.roles.add(role).catch(() => {});
    t.rec.graduated = Date.now(); addHistory(t.rec, 'academy', `تخرّج من الأكاديمية${c.str('note') ? ' — ' + c.str('note') : ''}`, c.uid);
    if (t.rec.rank === CANDIDATE) await applyRank({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, newRank: ENTRY_RANK, reason: 'التخرج من الأكاديمية', by: c.uid, kind: 'promote' });
    c.save();
    const gr = c.guild.channels.cache.get(c.g.config.channels.graduates); if (gr) await gr.send({ embeds: [embed({ title: '🎓 تخريج', desc: `تخرّج ${t.user} من الأكاديمية العسكرية.`, color: COLORS.gold })] }).catch(() => {});
    return c.ok(`🎓 تخرّج ${t.user}${t.rec.rank === ENTRY_RANK ? ' وتمت ترقيته إلى **جندي**' : ''}.`);
  }),
  cmd('certificate', 'شهادة تخرج رسمية', [o.user('member', 'الخريج (اتركه فارغاً لنفسك)')], 'viewer', async (c) => {
    const id = c.user('member')?.id || c.uid; const r = c.g.members[id]; if (!r) return c.err('غير مسجل.');
    if (!r.graduated) return c.err('لم يتخرج من الأكاديمية بعد.');
    return c.send({ files: [asset('logo_light.png')], embeds: [embed({ title: '🎓 شهادة تخرج', color: COLORS.gold, thumb: 'attachment://logo_light.png', desc: `تشهد **الأكاديمية العسكرية — قطاع الشعلة الأمني**\nبأن <@${id}>\nقد أتمّ برنامج التأهيل العسكري بنجاح\nبتاريخ ${ts(r.graduated, 'D')}\n\nالقطاع: **${c.g.sectors[r.sector]?.name ?? '—'}** • الرتبة: **${RANKS[r.rank].name}**` })] });
  }),
  cmd('schedule', 'جدول الدورات القادمة مرتباً بالوقت', [], 'any', async (c) => {
    const rows = c.g.records.courses.filter((x) => x.status === 'open' && x.at > Date.now()).sort((a, b) => a.at - b.at);
    return c.info('📅 جدول الدورات', list(rows, (x) => `${ts(x.at, 'f')} — **${x.title}** (#${x.id})`, 12));
  }),
]);
function courseEmbed(co) {
  return embed({ title: `📚 دورة جديدة: ${co.title}`, desc: co.desc || undefined, color: COLORS.gold, fields: [['الموعد', ts(co.at, 'F'), true], ['المقاعد', String(co.seats), true], ['رقم الدورة', `#${co.id}`, true], ['للتسجيل', `\`/academy enroll id:${co.id}\``]] });
}
