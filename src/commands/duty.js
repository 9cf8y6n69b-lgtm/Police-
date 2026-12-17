const { cmd, category, o } = require('../framework');
const { startDutyFlow, endDutyFlow, breakFlow, resumeFlow, dutyEnd, dutyElapsed } = require('../actions');
const { addHistory } = require('../core');
const { embed, list, fmtDur, weekKey, ts, rel, COLORS } = require('../util');
const { RANKS } = require('../ranks');
const setup = require('./setup');

const flow = (c, r) => (r.ok ? c.ok(r.text) : c.err(r.text));

module.exports = category('duty', 'نظام الدوام: دخول وخروج وساعات وتقارير', [
  cmd('start', 'تسجيل دخول للخدمة', [], 'member', async (c) => { await c.defer(); const r = await startDutyFlow({ guild: c.guild, g: c.g, rec: c.me() }); c.save(); return flow(c, r); }),
  cmd('end', 'تسجيل خروج من الخدمة', [], 'member', async (c) => { await c.defer(); const r = await endDutyFlow({ guild: c.guild, g: c.g, rec: c.me() }); c.save(); return flow(c, r); }),
  cmd('break', 'أخذ استراحة (لا تُحتسب من الدوام)', [], 'member', async (c) => { const r = breakFlow(c.g, c.me()); c.save(); return flow(c, r); }),
  cmd('resume', 'العودة من الاستراحة', [], 'member', async (c) => { const r = resumeFlow(c.g, c.me()); c.save(); return flow(c, r); }),
  cmd('status', 'حالة الدوام الحالية', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'member', async (c) => {
    const id = c.user('member')?.id || c.uid; const d = c.g.duty[id];
    if (!d) return c.info('⏱️ الدوام', `<@${id}> ليس على رأس العمل.`);
    return c.info('⏱️ الدوام', null, [['المنسوب', `<@${id}>`, true], ['بدأ', rel(d.start), true], ['المدة الصافية', fmtDur(dutyElapsed(d)), true], ['الحالة', d.breakStart ? '☕ استراحة' : '🟢 في الخدمة', true]]);
  }),
  cmd('active', 'من على رأس العمل الآن', [o.sector()], 'viewer', async (c) => {
    const s = c.str('sector') ? c.sector() : null;
    const rows = Object.entries(c.g.duty).filter(([, d]) => !s || d.sector === s.id);
    return c.info(`🟢 على رأس العمل (${rows.length})`, list(rows, ([id, d]) => `<@${id}> — ${RANKS[c.g.members[id]?.rank ?? 17].name} — ${fmtDur(dutyElapsed(d))}${d.breakStart ? ' ☕' : ''}`, 25));
  }),
  cmd('mine', 'إحصائيات دوامك', [], 'member', async (c) => {
    const r = c.me(); const wk = r.weekly[weekKey()] || 0;
    return c.info('📊 دوامك', null, [['هذا الأسبوع', fmtDur(wk), true], ['الإجمالي', fmtDur(r.dutyMs), true], ['عدد الجلسات', String(r.sessions.length), true],
      ['الحد الأسبوعي', c.g.config.dutyMin ? `${c.g.config.dutyMin} ساعة ${wk / 36e5 >= c.g.config.dutyMin ? '✅' : '⏳'}` : 'غير محدد', true]]);
  }),
  cmd('stats', 'إحصائيات دوام منسوب', [o.user('member', 'العضو', true)], 'officer', async (c) => {
    const t = await c.target(); if (!t) return; const r = t.rec;
    return c.info(`📊 دوام ${t.user.username}`, null, [['هذا الأسبوع', fmtDur(r.weekly[weekKey()] || 0), true], ['الإجمالي', fmtDur(r.dutyMs), true], ['الجلسات', String(r.sessions.length), true]]);
  }),
  cmd('top', 'لوحة أكثر المنسوبين دواماً', [o.choice('period', 'الفترة', false, [['هذا الأسبوع', 'week'], ['الإجمالي', 'all']]), o.sector()], 'viewer', async (c) => {
    const s = c.str('sector') ? c.sector() : null; const wk = weekKey(); const week = c.str('period') !== 'all';
    const rows = Object.values(c.g.members).filter((m) => !s || m.sector === s.id).map((m) => ({ m, v: week ? m.weekly[wk] || 0 : m.dutyMs })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 10);
    const medal = ['🥇', '🥈', '🥉'];
    return c.info(`🏆 الأكثر دواماً — ${week ? 'هذا الأسبوع' : 'الإجمالي'}`, list(rows, (x, i) => `${medal[i] || `**${i + 1}.**`} <@${x.m.id}> — ${fmtDur(x.v)}`, 10), null, { color: COLORS.gold });
  }),
  cmd('history', 'آخر جلسات الدوام', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'member', async (c) => {
    const id = c.user('member')?.id || c.uid; const r = c.g.members[id];
    if (!r) return c.err('غير مسجل.');
    if (id !== c.uid && !c.isOfficer()) return c.err('للضباط فقط.');
    return c.info('🗓️ آخر الجلسات', list([...r.sessions].reverse(), (s) => `• ${ts(s.s, 'd')} ${ts(s.s, 't')} ← ${ts(s.e, 't')} — **${fmtDur(s.ms)}**`, 10));
  }),
  cmd('add', 'إضافة وقت دوام لعضو', [o.user('member', 'العضو', true), o.int('minutes', 'الدقائق', true, { min_value: 1, max_value: 10000 }), o.str('reason', 'السبب')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const ms = c.int('minutes') * 6e4; t.rec.dutyMs += ms; const wk = weekKey(); t.rec.weekly[wk] = (t.rec.weekly[wk] || 0) + ms;
    addHistory(t.rec, 'duty', `إضافة ${c.int('minutes')} دقيقة دوام${c.str('reason') ? ' — ' + c.str('reason') : ''}`, c.uid); c.save();
    return c.ok(`أُضيفت ${fmtDur(ms)} لـ ${t.user}.`);
  }),
  cmd('remove', 'خصم وقت دوام من عضو', [o.user('member', 'العضو', true), o.int('minutes', 'الدقائق', true, { min_value: 1, max_value: 10000 }), o.str('reason', 'السبب')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const ms = c.int('minutes') * 6e4; t.rec.dutyMs = Math.max(0, t.rec.dutyMs - ms); const wk = weekKey(); t.rec.weekly[wk] = Math.max(0, (t.rec.weekly[wk] || 0) - ms);
    addHistory(t.rec, 'duty', `خصم ${c.int('minutes')} دقيقة دوام${c.str('reason') ? ' — ' + c.str('reason') : ''}`, c.uid); c.save();
    return c.ok(`خُصمت ${fmtDur(ms)} من ${t.user}.`);
  }),
  cmd('force-end', 'إنهاء دوام عضو بالقوة', [o.user('member', 'العضو', true)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const r = dutyEnd(c.g, t.rec); c.save();
    return r ? c.ok(`تم إنهاء دوام ${t.user} (${fmtDur(r.ms)}).`) : c.err('العضو ليس على رأس العمل.');
  }),
  cmd('reset', 'تصفير ساعات الأسبوع لقطاع أو عضو', [o.sector(), o.user('member', 'عضو محدد'), o.str('confirm', 'اكتب: تأكيد', true)], 'command', async (c) => {
    if (c.str('confirm') !== 'تأكيد') return c.err('اكتب `تأكيد`.');
    const u = c.user('member'); const s = c.str('sector') ? c.sector() : null; const wk = weekKey(); let n = 0;
    for (const m of Object.values(c.g.members)) { if ((u && m.id !== u.id) || (s && m.sector !== s.id)) continue; if (!u && !s && false) continue; m.weekly[wk] = 0; n++; }
    c.save(); return c.ok(`تم تصفير أسبوع ${n} منسوب.`);
  }),
  cmd('weekly', 'التقرير الأسبوعي للقطاع', [o.sector()], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return; const wk = weekKey();
    const rows = Object.values(c.g.members).filter((m) => m.sector === s.id && m.status !== 'discharged').map((m) => ({ m, v: m.weekly[wk] || 0 })).sort((a, b) => b.v - a.v);
    const total = rows.reduce((n, x) => n + x.v, 0); const min = (c.g.config.dutyMin || 0) * 36e5;
    return c.info(`📑 التقرير الأسبوعي — ${s.name}`, list(rows, (x) => `<@${x.m.id}> — ${fmtDur(x.v)}${min ? (x.v >= min ? ' ✅' : ' ❌') : ''}`, 25), [['الإجمالي', fmtDur(total), true], ['المنسوبون', String(rows.length), true], ['الحد الأدنى', min ? `${c.g.config.dutyMin} ساعة` : '—', true]], { color: s.color });
  }),
  cmd('panel', 'نشر لوحة الدوام في هذا الروم', [o.sector()], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('هذا ليس قطاعك.');
    const { dutyPanel, dutyButtons } = setup.helpers; const { asset } = require('../util');
    await c.i.channel.send({ files: [asset('duty.png')], embeds: [dutyPanel(s)], components: [dutyButtons(s.id)] });
    return c.ok('تم نشر لوحة الدوام.');
  }),
  cmd('min', 'ضبط الحد الأدنى الأسبوعي لساعات الدوام', [o.int('hours', 'الساعات (0 لإلغائه)', true, { min_value: 0, max_value: 100 })], 'command', async (c) => {
    c.g.config.dutyMin = c.int('hours'); c.save(); return c.ok(`الحد الأدنى الأسبوعي: **${c.int('hours')} ساعة**.`);
  }),
  cmd('check', 'المقصّرون عن الحد الأدنى هذا الأسبوع', [o.sector()], 'leader', async (c) => {
    const min = (c.g.config.dutyMin || 0) * 36e5; if (!min) return c.err('لم يُضبط حد أدنى. استخدم `/duty min`.');
    const s = c.str('sector') ? c.sector() : null; const wk = weekKey();
    const rows = Object.values(c.g.members).filter((m) => m.status === 'active' && (!s || m.sector === s.id) && (m.weekly[wk] || 0) < min);
    return c.info(`⚠️ دون الحد الأدنى (${rows.length})`, list(rows, (m) => `<@${m.id}> — ${fmtDur(m.weekly[wk] || 0)} / ${c.g.config.dutyMin}س`, 25), null, { color: COLORS.orange });
  }),
]);
