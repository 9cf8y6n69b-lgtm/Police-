const { cmd, category, o } = require('../framework');
const { addHistory, sendTo, syncRoles } = require('../core');
const { changeStatus, dm } = require('../actions');
const { embed, list, ts, COLORS } = require('../util');
const { RANKS, ENTRY_RANK, CANDIDATE } = require('../ranks');

const AUTO_WARN = 3;

module.exports = category('discipline', 'الانضباط العسكري: إنذارات وإيقاف وفصل وتظلمات', [
  cmd('warn', 'توجيه إنذار لمنسوب', [o.user('member', 'العضو', true), o.str('reason', 'السبب', true)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const w = { id: c.nextId('warn'), reason: c.str('reason').slice(0, 300), by: c.uid, at: Date.now() };
    t.rec.warnings.push(w); addHistory(t.rec, 'warn', `إنذار #${w.id}: ${w.reason}`, c.uid); c.save();
    const e = embed({ title: '⚠️ إنذار', color: COLORS.orange, fields: [['المنسوب', `${t.user}`, true], ['رقم الإنذار', `#${w.id}`, true], ['عدد الإنذارات', `${t.rec.warnings.length}/${AUTO_WARN}`, true], ['السبب', w.reason], ['بواسطة', `<@${c.uid}>`, true]] });
    await sendTo(c.guild, c.g, t.rec.sector, 'discipline', { content: `${t.user}`, embeds: [e] });
    await dm(t.user, { embeds: [e] });
    const extra = t.rec.warnings.length >= AUTO_WARN ? `\n🚨 وصل العضو **${AUTO_WARN} إنذارات** — يُنصح بالإيقاف أو الفصل (\`/discipline suspend\`).` : '';
    return c.ok(`تم إنذار ${t.user} (#${w.id}).${extra}`);
  }),
  cmd('warns', 'عرض إنذارات منسوب', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'viewer', async (c) => {
    const id = c.user('member')?.id || c.uid; const r = c.g.members[id];
    if (!r) return c.err('غير مسجل.');
    if (id !== c.uid && !c.isOfficer()) return c.err('للضباط فقط.');
    return c.info(`⚠️ إنذارات <@${id}> (${r.warnings.length})`, list(r.warnings, (w) => `**#${w.id}** ${w.reason}\n└ <@${w.by}> • ${ts(w.at, 'd')}`, 10), null, { color: COLORS.orange });
  }),
  cmd('unwarn', 'إلغاء إنذار برقمه', [o.user('member', 'العضو', true), o.int('id', 'رقم الإنذار', true)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const i = t.rec.warnings.findIndex((w) => w.id === c.int('id'));
    if (i < 0) return c.err('لا يوجد إنذار بهذا الرقم.');
    t.rec.warnings.splice(i, 1); addHistory(t.rec, 'warn', `إلغاء الإنذار #${c.int('id')}`, c.uid); c.save();
    return c.ok(`تم إلغاء الإنذار #${c.int('id')} عن ${t.user}.`);
  }),
  cmd('clearwarns', 'مسح كل إنذارات منسوب', [o.user('member', 'العضو', true)], 'command', async (c) => {
    const t = await c.target(); if (!t) return;
    const n = t.rec.warnings.length; t.rec.warnings = []; addHistory(t.rec, 'warn', `مسح ${n} إنذار`, c.uid); c.save();
    return c.ok(`تم مسح ${n} إنذار عن ${t.user}.`);
  }),
  cmd('suspend', 'إيقاف منسوب عن الخدمة', [o.user('member', 'العضو', true), o.str('reason', 'السبب', true), o.int('days', 'المدة بالأيام (فارغ = حتى إشعار آخر)', false, { min_value: 1, max_value: 90 })], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    await c.defer(); delete c.g.duty[t.rec.id];
    t.rec.suspendUntil = c.int('days') ? Date.now() + c.int('days') * 864e5 : null;
    await changeStatus({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, status: 'suspended', reason: c.str('reason') + (c.int('days') ? ` (${c.int('days')} يوم)` : ''), by: c.uid, title: 'إيقاف عن الخدمة' }); c.save();
    return c.ok(`تم إيقاف ${t.user}${c.int('days') ? ` لمدة ${c.int('days')} يوم` : ''}.`);
  }),
  cmd('unsuspend', 'رفع الإيقاف عن منسوب', [o.user('member', 'العضو', true)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    await c.defer(); t.rec.suspendUntil = null;
    await changeStatus({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, status: 'active', reason: 'رفع الإيقاف', by: c.uid, title: 'رفع الإيقاف' }); c.save();
    return c.ok(`تم رفع الإيقاف عن ${t.user}.`);
  }),
  cmd('probation', 'وضع منسوب تحت التجربة', [o.user('member', 'العضو', true), o.int('days', 'عدد الأيام', true, { min_value: 1, max_value: 60 }), o.str('reason', 'السبب')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    await c.defer(); t.rec.probationUntil = Date.now() + c.int('days') * 864e5;
    await changeStatus({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, status: 'probation', reason: `${c.int('days')} يوم${c.str('reason') ? ' — ' + c.str('reason') : ''}`, by: c.uid, title: 'وضع تحت التجربة' }); c.save();
    return c.ok(`${t.user} تحت التجربة لمدة ${c.int('days')} يوم.`);
  }),
  cmd('endprobation', 'إنهاء فترة التجربة', [o.user('member', 'العضو', true)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    await c.defer(); t.rec.probationUntil = null;
    await changeStatus({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, status: 'active', reason: 'انتهاء التجربة', by: c.uid, title: 'انتهاء التجربة' }); c.save();
    return c.ok(`تم إنهاء تجربة ${t.user}.`);
  }),
  cmd('discharge', 'فصل منسوب نهائياً من القطاع', [o.user('member', 'العضو', true), o.str('reason', 'السبب', true), o.bool('blacklist', 'منعه من التقديم مستقبلاً')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    await c.defer(); delete c.g.duty[t.rec.id];
    await changeStatus({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, status: 'discharged', reason: c.str('reason'), by: c.uid, title: 'فصل من الخدمة' });
    if (c.bool('blacklist')) c.g.records.blacklist[t.rec.id] = { reason: c.str('reason'), by: c.uid, at: Date.now() };
    c.save();
    return c.ok(`تم فصل ${t.user} من الخدمة.${c.bool('blacklist') ? ' وأُضيف للقائمة السوداء.' : ''}`);
  }),
  cmd('reinstate', 'إعادة تعيين منسوب مفصول', [o.user('member', 'العضو', true), o.sector(true), o.rank('rank', 'الرتبة (الافتراضي مرشح)')], 'command', async (c) => {
    const t = await c.target(); if (!t) return;
    const s = await c.needSector(); if (!s) return;
    await c.defer();
    t.rec.sector = s.id; t.rec.rank = c.int('rank') ?? CANDIDATE; t.rec.rankSince = Date.now(); t.rec.warnings = [];
    delete c.g.records.blacklist[t.rec.id];
    await changeStatus({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, status: 'active', reason: `إعادة تعيين في ${s.name} برتبة ${RANKS[t.rec.rank].name}`, by: c.uid, title: 'إعادة تعيين' }); c.save();
    return c.ok(`تمت إعادة تعيين ${t.user} في **${s.name}** برتبة **${RANKS[t.rec.rank].name}**.`);
  }),
  cmd('deduct', 'خصم نقاط من منسوب كعقوبة', [o.user('member', 'العضو', true), o.int('points', 'عدد النقاط', true, { min_value: 1, max_value: 1000 }), o.str('reason', 'السبب', true)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    t.rec.points -= c.int('points'); addHistory(t.rec, 'points', `خصم ${c.int('points')} نقطة — ${c.str('reason')}`, c.uid); c.save();
    await sendTo(c.guild, c.g, t.rec.sector, 'discipline', { embeds: [embed({ title: '➖ خصم نقاط', color: COLORS.orange, fields: [['المنسوب', `${t.user}`, true], ['النقاط', `-${c.int('points')}`, true], ['السبب', c.str('reason')]] })] });
    return c.ok(`تم خصم ${c.int('points')} نقطة من ${t.user} (الرصيد: ${t.rec.points}).`);
  }),
  cmd('record', 'السجل الانضباطي الكامل لمنسوب', [o.user('member', 'العضو', true)], 'officer', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const rows = t.rec.history.filter((h) => ['warn', 'status', 'points'].includes(h.type));
    return c.info(`📁 السجل الانضباطي — ${t.user.username}`, list([...rows].reverse(), (h) => `• ${ts(h.at, 'd')} — ${h.text}`, 15), [['الإنذارات الحالية', String(t.rec.warnings.length), true], ['النقاط', String(t.rec.points), true]], { color: COLORS.orange });
  }),
  cmd('appeal', 'تقديم تظلم على إنذار أو عقوبة', [o.str('text', 'نص التظلم', true), o.int('warn_id', 'رقم الإنذار المعترض عليه')], 'member', async (c) => {
    const rec = c.me();
    const a = { id: c.nextId('appeal'), user: c.uid, sector: rec.sector, text: c.str('text').slice(0, 800), warnId: c.int('warn_id'), status: 'pending', at: Date.now() };
    c.g.records.appeals.push(a); c.save();
    await sendTo(c.guild, c.g, rec.sector, 'appeals', { embeds: [embed({ title: `⚖️ تظلم #${a.id}`, color: COLORS.blue, fields: [['مقدم التظلم', `<@${c.uid}>`, true], ['الإنذار', a.warnId ? `#${a.warnId}` : '—', true], ['النص', a.text]] })] });
    return c.ok(`تم رفع تظلمك برقم **#${a.id}** وسيراجعه القائد.`);
  }),
  cmd('appeals', 'التظلمات المعلّقة', [o.sector()], 'leader', async (c) => {
    const s = c.str('sector') ? c.sector() : null;
    const rows = c.g.records.appeals.filter((a) => a.status === 'pending' && (!s || a.sector === s.id) && (c.isLeader(a.sector)));
    return c.info(`⚖️ تظلمات معلّقة (${rows.length})`, list(rows, (a) => `**#${a.id}** <@${a.user}> — ${a.text.slice(0, 80)}`, 15));
  }),
  cmd('appeal-review', 'البت في تظلم', [o.int('id', 'رقم التظلم', true), o.choice('decision', 'القرار', true, [['قبول', 'accepted'], ['رفض', 'rejected']]), o.str('note', 'ملاحظة')], 'leader', async (c) => {
    const a = c.g.records.appeals.find((x) => x.id === c.int('id'));
    if (!a) return c.err('تظلم غير موجود.');
    if (a.status !== 'pending') return c.err('تم البت فيه مسبقاً.');
    if (!c.isLeader(a.sector)) return c.err('هذا ليس قطاعك.');
    a.status = c.str('decision'); a.by = c.uid; a.note = c.str('note') || ''; a.decidedAt = Date.now();
    const rec = c.g.members[a.user];
    if (a.status === 'accepted' && a.warnId && rec) rec.warnings = rec.warnings.filter((w) => w.id !== a.warnId);
    c.save();
    const e = embed({ title: `⚖️ قرار التظلم #${a.id}`, color: a.status === 'accepted' ? COLORS.green : COLORS.red, fields: [['القرار', a.status === 'accepted' ? 'مقبول ✅' : 'مرفوض ❌', true], ['بواسطة', `<@${c.uid}>`, true], ['ملاحظة', a.note || '—']] });
    const u = await c.client.users.fetch(a.user).catch(() => null); if (u) await dm(u, { embeds: [e] });
    await sendTo(c.guild, c.g, a.sector, 'appeals', { content: `<@${a.user}>`, embeds: [e] });
    return c.ok(`تم ${a.status === 'accepted' ? 'قبول' : 'رفض'} التظلم #${a.id}.`);
  }),
  cmd('blacklist', 'إضافة/إزالة مستخدم من القائمة السوداء للتقديم', [o.user('user', 'المستخدم', true), o.choice('action', 'الإجراء', true, [['إضافة', 'add'], ['إزالة', 'remove']]), o.str('reason', 'السبب')], 'command', async (c) => {
    const id = c.user('user').id;
    if (c.str('action') === 'add') c.g.records.blacklist[id] = { reason: c.str('reason') || '—', by: c.uid, at: Date.now() }; else delete c.g.records.blacklist[id];
    c.save(); return c.ok(`تم ${c.str('action') === 'add' ? 'إضافة' : 'إزالة'} <@${id}> ${c.str('action') === 'add' ? 'إلى' : 'من'} القائمة السوداء.`);
  }),
  cmd('blacklisted', 'عرض القائمة السوداء', [], 'leader', async (c) => {
    const rows = Object.entries(c.g.records.blacklist);
    return c.info(`⛔ القائمة السوداء (${rows.length})`, list(rows, ([id, b]) => `<@${id}> — ${b.reason} • ${ts(b.at, 'd')}`, 20));
  }),
]);
