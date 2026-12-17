const { cmd, category, o } = require('../framework');
const { newRec, addHistory, sendTo, syncRoles } = require('../core');
const { changeStatus } = require('../actions');
const { profileEmbed, STATUS } = require('../views');
const { embed, list, ts, fmtDur, COLORS } = require('../util');
const { RANKS, CANDIDATE } = require('../ranks');

// يرجع العضو المقصود: المحدد أو المنفّذ نفسه
async function selfOrTarget(c, manageNeeded = true) {
  const u = c.user('member');
  if (!u || u.id === c.uid) {
    const rec = c.me();
    if (!rec) { await c.err('أنت غير مسجل في نظام القطاعات.'); return null; }
    return { user: c.i.user, gm: c.actor, rec, self: true };
  }
  const t = await c.target('member', { manage: manageNeeded });
  return t ? { ...t, self: false } : null;
}

module.exports = category('member', 'ملفات المنسوبين: تسجيل ونقل وبيانات وسجلات', [
  cmd('enlist', 'تسجيل عضو جديد في قطاع برتبة', [o.user('member', 'العضو', true), o.sector(true), o.rank('rank', 'الرتبة (الافتراضي مرشح)'), o.str('callsign', 'الاسم الكودي')], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('تستطيع التسجيل في قطاعك فقط.');
    const user = c.user('member');
    if (user.bot) return c.err('لا يمكن تسجيل بوت.');
    if (c.g.members[user.id] && c.g.members[user.id].status !== 'discharged') return c.err('العضو مسجل مسبقاً. استخدم `/member transfer` للنقل.');
    const rank = c.int('rank') ?? CANDIDATE;
    if (!c.isCommand() && rank < 4) return c.err('لا تملك صلاحية التعيين بهذه الرتبة العليا.');
    await c.defer();
    const rec = newRec(user.id, s.id, rank);
    rec.callsign = c.str('callsign') || '';
    addHistory(rec, 'enlist', `تعيين في ${s.name} برتبة ${RANKS[rank].name}`, c.uid);
    c.g.members[user.id] = rec;
    const gm = await c.guild.members.fetch(user.id).catch(() => null);
    const res = await syncRoles(c.guild, gm, rec, c.g);
    c.save();
    await sendTo(c.guild, c.g, s.id, 'promotions', { content: `${user}`, embeds: [embed({ title: '🪖 تعيين جديد', color: s.color, fields: [['المنسوب', `${user}`, true], ['القطاع', `${s.emoji} ${s.name}`, true], ['الرتبة', RANKS[rank].name, true], ['بواسطة', `<@${c.uid}>`, true]] })] });
    return c.ok(`تم تسجيل ${user} في **${s.name}** برتبة **${RANKS[rank].name}**.${res.errors.length ? `\n⚠️ تعذّر ضبط بعض الرولات (${res.errors[0]}). تأكد أن رول البوت أعلى الرولات.` : ''}`);
  }),
  cmd('transfer', 'نقل عضو إلى قطاع آخر', [o.user('member', 'العضو', true), o.sector(true, 'القطاع الجديد'), o.str('reason', 'السبب')], 'leader', async (c) => {
    const t = await c.target(); if (!t) return;
    const s = await c.needSector(); if (!s) return;
    if (!c.canManage(t.rec) && !c.isLeader(s.id)) return c.err('لا تملك صلاحية على القطاع الحالي ولا الجديد.');
    if (t.rec.sector === s.id) return c.err('العضو في هذا القطاع بالفعل.');
    await c.defer();
    const old = c.g.sectors[t.rec.sector];
    if (c.g.duty[t.rec.id]) delete c.g.duty[t.rec.id];
    t.rec.sector = s.id;
    addHistory(t.rec, 'transfer', `نقل من ${old?.name ?? '—'} إلى ${s.name}${c.str('reason') ? ' — ' + c.str('reason') : ''}`, c.uid);
    await syncRoles(c.guild, t.gm, t.rec, c.g); c.save();
    await sendTo(c.guild, c.g, s.id, 'promotions', { content: `${t.user}`, embeds: [embed({ title: '🔀 نقل', color: s.color, fields: [['المنسوب', `${t.user}`, true], ['من', old?.name ?? '—', true], ['إلى', s.name, true]] })] });
    return c.ok(`تم نقل ${t.user} إلى **${s.name}**.`);
  }),
  cmd('callsign', 'ضبط الاسم الكودي (لك أو لعضو)', [o.str('text', 'الاسم الكودي', true), o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'member', async (c) => {
    const t = await selfOrTarget(c); if (!t) return;
    t.rec.callsign = c.str('text').slice(0, 24); addHistory(t.rec, 'info', `ضبط الاسم الكودي: ${t.rec.callsign}`, c.uid); c.save();
    return c.ok(`تم ضبط الاسم الكودي: **${t.rec.callsign}**`);
  }),
  cmd('badge', 'ضبط الرقم العسكري', [o.str('number', 'الرقم', true), o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'member', async (c) => {
    const t = await selfOrTarget(c); if (!t) return;
    const n = c.str('number').slice(0, 12);
    if (Object.values(c.g.members).some((m) => m.badge === n && m.id !== t.rec.id)) return c.err('هذا الرقم مستخدم لعضو آخر.');
    t.rec.badge = n; addHistory(t.rec, 'info', `ضبط الرقم العسكري: ${n}`, c.uid); c.save();
    return c.ok(`تم ضبط الرقم العسكري: **${n}**`);
  }),
  cmd('bio', 'كتابة نبذة في ملفك الشخصي', [o.str('text', 'النبذة', true)], 'member', async (c) => {
    c.me().bio = c.str('text').slice(0, 300); c.save(); return c.ok('تم تحديث نبذتك.');
  }),
  cmd('note', 'إضافة ملاحظة سرية في ملف عضو', [o.user('member', 'العضو', true), o.str('text', 'الملاحظة', true)], 'officer', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    t.rec.notes.push({ text: c.str('text').slice(0, 500), by: c.uid, at: Date.now() }); c.save();
    return c.ok(`تمت إضافة الملاحظة لملف ${t.user}.`);
  }),
  cmd('notes', 'عرض ملاحظات ملف عضو', [o.user('member', 'العضو', true)], 'officer', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    return c.send({ embeds: [embed({ title: `🗒️ ملاحظات ${t.user.username}`, desc: list(t.rec.notes, (n, i) => `**${i + 1}.** ${n.text}\n└ <@${n.by}> • ${ts(n.at, 'd')}`, 10) })] }, true);
  }),
  cmd('history', 'سجل أحداث ملف عضو', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'viewer', async (c) => {
    const t = await selfOrTarget(c, false); if (!t) return;
    if (!t.self && !c.isOfficer()) return c.err('عرض سجل الآخرين للضباط فقط.');
    return c.info(`📜 سجل ${t.user.username}`, list([...t.rec.history].reverse(), (h) => `• ${ts(h.at, 'd')} — ${h.text}`, 12));
  }),
  cmd('roster', 'قائمة قطاع حسب رتبة أو حالة', [o.sector(), o.rank('rank', 'تصفية برتبة'), o.choice('status', 'تصفية بحالة', false, Object.entries(STATUS).map(([k, v]) => [v, k]))], 'viewer', async (c) => {
    const s = await c.needSector(); if (!s) return;
    let rows = Object.values(c.g.members).filter((m) => m.sector === s.id);
    if (c.int('rank') !== null) rows = rows.filter((m) => m.rank === c.int('rank'));
    if (c.str('status')) rows = rows.filter((m) => m.status === c.str('status'));
    else rows = rows.filter((m) => m.status !== 'discharged');
    rows.sort((a, b) => a.rank - b.rank);
    return c.info(`📋 كشف ${s.name} (${rows.length})`, list(rows, (m) => `${RANKS[m.rank].name} — <@${m.id}> ${STATUS[m.status]}`, 30), null, { color: s.color });
  }),
  cmd('search', 'بحث عن منسوب بالاسم الكودي أو الرقم أو الاسم', [o.str('query', 'كلمة البحث', true)], 'viewer', async (c) => {
    const q = c.str('query').toLowerCase();
    const hits = Object.values(c.g.members).filter((m) => m.callsign.toLowerCase().includes(q) || m.badge.toLowerCase() === q || m.id === q);
    if (!hits.length) {
      const found = await c.guild.members.search({ query: c.str('query'), limit: 10 }).catch(() => null);
      found?.forEach((m) => { if (c.g.members[m.id]) hits.push(c.g.members[m.id]); });
    }
    return c.info('🔎 نتائج البحث', list(hits, (m) => `<@${m.id}> — ${RANKS[m.rank].name} — ${c.g.sectors[m.sector]?.name ?? '—'}${m.callsign ? ` \`${m.callsign}\`` : ''}`, 15));
  }),
  cmd('inactive', 'المنسوبون الذين لم يداوموا منذ مدة', [o.int('days', 'عدد الأيام (الافتراضي 7)'), o.sector()], 'leader', async (c) => {
    const days = c.int('days') || 7; const s = c.sector(); const lim = Date.now() - days * 864e5;
    const rows = Object.values(c.g.members).filter((m) => m.status === 'active' && (!s || m.sector === s.id) && (m.joined < lim) && ((m.sessions.at(-1)?.e ?? 0) < lim));
    return c.info(`💤 غير نشطين منذ ${days} يوم (${rows.length})`, list(rows, (m) => `<@${m.id}> — ${RANKS[m.rank].name} — آخر دوام: ${m.sessions.length ? ts(m.sessions.at(-1).e, 'R') : 'لم يداوم'}`, 25));
  }),
  cmd('retire', 'إحالة عضو للتقاعد/الاستقالة', [o.user('member', 'العضو', true), o.str('reason', 'السبب')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    await c.defer(); delete c.g.duty[t.rec.id];
    await changeStatus({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, status: 'retired', reason: c.str('reason'), by: c.uid, title: 'تقاعد / استقالة' }); c.save();
    return c.ok(`تمت إحالة ${t.user} للتقاعد.`);
  }),
  cmd('reactivate', 'إعادة عضو متقاعد/موقوف للخدمة', [o.user('member', 'العضو', true)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    await c.defer();
    await changeStatus({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, status: 'active', reason: 'إعادة تفعيل', by: c.uid, title: 'إعادة تفعيل' }); c.save();
    return c.ok(`تمت إعادة ${t.user} للخدمة.`);
  }),
  cmd('whois', 'الملف الكامل لمنسوب', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'viewer', async (c) => {
    const t = await selfOrTarget(c, false); if (!t) return;
    return c.send({ embeds: [profileEmbed(c.g, t.rec, t.user, c.isOfficer())] });
  }),
  cmd('card', 'البطاقة العسكرية المختصرة', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'viewer', async (c) => {
    const t = await selfOrTarget(c, false); if (!t) return;
    const s = c.g.sectors[t.rec.sector];
    return c.send({ embeds: [embed({ title: '🪪 بطاقة هوية عسكرية', color: s?.color, thumb: t.user.displayAvatarURL(), fields: [
      ['الاسم', t.user.username, true], ['الرتبة', RANKS[t.rec.rank].name, true], ['القطاع', s ? `${s.emoji} ${s.name}` : '—', true],
      ['الرقم العسكري', t.rec.badge || '—', true], ['الاسم الكودي', t.rec.callsign || '—', true], ['الحالة', STATUS[t.rec.status], true]] })] });
  }),
  cmd('sync', 'إعادة مزامنة رولات عضو مع بياناته', [o.user('member', 'العضو', true)], 'admin', async (c) => {
    const t = await c.target(); if (!t) return;
    await c.defer(); const r = await syncRoles(c.guild, t.gm, t.rec, c.g);
    return c.ok(`أُضيف ${r.added} وأُزيل ${r.removed} رول.${r.errors.length ? '\n⚠️ ' + r.errors[0] : ''}`);
  }),
  cmd('remove', 'حذف ملف عضو نهائياً من النظام', [o.user('member', 'العضو', true), o.str('confirm', 'اكتب: تأكيد', true)], 'admin', async (c) => {
    const t = await c.target(); if (!t) return;
    if (c.str('confirm') !== 'تأكيد') return c.err('اكتب `تأكيد` لإتمام الحذف.');
    await c.defer(); t.rec.status = 'discharged'; await syncRoles(c.guild, t.gm, t.rec, c.g);
    delete c.g.members[t.rec.id]; delete c.g.duty[t.rec.id]; c.save();
    return c.ok(`تم حذف ملف ${t.user} نهائياً.`);
  }),
]);
