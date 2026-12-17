const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { cmd, category, o } = require('../framework');
const { sendTo, addHistory } = require('../core');
const { changeStatus, dm } = require('../actions');
const { embed, list, ts, COLORS } = require('../util');

const buttons = (id) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`lv:ok:${id}`).setLabel('موافقة').setEmoji('✅').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`lv:no:${id}`).setLabel('رفض').setEmoji('❌').setStyle(ButtonStyle.Danger),
);

// قرار الإجازة (يُستخدم من الأمر ومن الأزرار)
async function decide({ guild, g, leave, approved, by, note }) {
  if (leave.status !== 'pending') return { ok: false, text: 'تم البت في هذا الطلب مسبقاً.' };
  const rec = g.members[leave.user];
  leave.status = approved ? 'approved' : 'denied'; leave.by = by; leave.note = note || ''; leave.decidedAt = Date.now();
  if (approved && rec) {
    leave.until = Date.now() + leave.days * 864e5; rec.leaveUntil = leave.until;
    delete g.duty[rec.id];
    const gm = await guild.members.fetch(rec.id).catch(() => null);
    await changeStatus({ guild, g, gm, rec, status: 'leave', reason: `${leave.days} يوم`, by, title: 'إجازة معتمدة' });
  }
  const u = await guild.client.users.fetch(leave.user).catch(() => null);
  const e = embed({ title: `🏖️ طلب الإجازة #${leave.id}`, color: approved ? COLORS.green : COLORS.red, fields: [['القرار', approved ? 'تمت الموافقة ✅' : 'تم الرفض ❌', true], ['المدة', `${leave.days} يوم`, true], ['بواسطة', `<@${by}>`, true], ['ملاحظة', note || '—']] });
  if (u) await dm(u, { embeds: [e] });
  return { ok: true, text: approved ? 'تمت الموافقة على الإجازة.' : 'تم رفض الإجازة.', embed: e };
}

const cat = category('leave', 'نظام الإجازات: طلب وموافقة ومتابعة', [
  cmd('request', 'تقديم طلب إجازة', [o.int('days', 'عدد الأيام', true, { min_value: 1, max_value: 30 }), o.str('reason', 'السبب', true)], 'member', async (c) => {
    const rec = c.me();
    if (rec.status !== 'active') return c.err('يمكن طلب الإجازة للنشطين فقط.');
    if (c.g.records.leaves.some((l) => l.user === c.uid && l.status === 'pending')) return c.err('لديك طلب معلّق بالفعل.');
    const l = { id: c.nextId('leave'), user: c.uid, sector: rec.sector, days: c.int('days'), reason: c.str('reason').slice(0, 300), status: 'pending', at: Date.now() };
    c.g.records.leaves.push(l); c.save();
    const msg = await sendTo(c.guild, c.g, rec.sector, 'leave', { embeds: [embed({ title: `🏖️ طلب إجازة #${l.id}`, color: COLORS.blue, fields: [['المنسوب', `<@${c.uid}>`, true], ['المدة', `${l.days} يوم`, true], ['السبب', l.reason]] })], components: [buttons(l.id)] });
    return c.ok(`تم رفع طلبك برقم **#${l.id}**${msg ? '' : ' (لا يوجد روم طلبات إجازة مربوط، أبلغ قائدك)'}.`);
  }),
  cmd('approve', 'الموافقة على طلب إجازة', [o.int('id', 'رقم الطلب', true), o.str('note', 'ملاحظة')], 'leader', async (c) => {
    const l = c.g.records.leaves.find((x) => x.id === c.int('id')); if (!l) return c.err('طلب غير موجود.');
    if (!c.isLeader(l.sector)) return c.err('هذا ليس قطاعك.');
    await c.defer(); const r = await decide({ guild: c.guild, g: c.g, leave: l, approved: true, by: c.uid, note: c.str('note') }); c.save();
    return r.ok ? c.ok(r.text) : c.err(r.text);
  }),
  cmd('deny', 'رفض طلب إجازة', [o.int('id', 'رقم الطلب', true), o.str('note', 'السبب')], 'leader', async (c) => {
    const l = c.g.records.leaves.find((x) => x.id === c.int('id')); if (!l) return c.err('طلب غير موجود.');
    if (!c.isLeader(l.sector)) return c.err('هذا ليس قطاعك.');
    await c.defer(); const r = await decide({ guild: c.guild, g: c.g, leave: l, approved: false, by: c.uid, note: c.str('note') }); c.save();
    return r.ok ? c.ok(r.text) : c.err(r.text);
  }),
  cmd('list', 'الطلبات المعلّقة', [o.sector()], 'leader', async (c) => {
    const s = c.str('sector') ? c.sector() : null;
    const rows = c.g.records.leaves.filter((l) => l.status === 'pending' && (!s || l.sector === s.id) && c.isLeader(l.sector));
    return c.info(`🏖️ طلبات معلّقة (${rows.length})`, list(rows, (l) => `**#${l.id}** <@${l.user}> — ${l.days} يوم — ${l.reason.slice(0, 60)}`, 15));
  }),
  cmd('active', 'من في إجازة الآن', [o.sector()], 'viewer', async (c) => {
    const s = c.str('sector') ? c.sector() : null;
    const rows = Object.values(c.g.members).filter((m) => m.status === 'leave' && (!s || m.sector === s.id));
    return c.info(`🏝️ في إجازة (${rows.length})`, list(rows, (m) => `<@${m.id}> — تنتهي ${m.leaveUntil ? ts(m.leaveUntil, 'R') : '—'}`, 20));
  }),
  cmd('cancel', 'إلغاء طلب إجازتك المعلّق', [], 'member', async (c) => {
    const l = c.g.records.leaves.find((x) => x.user === c.uid && x.status === 'pending');
    if (!l) return c.err('لا يوجد طلب معلّق.'); l.status = 'cancelled'; c.save(); return c.ok(`تم إلغاء الطلب #${l.id}.`);
  }),
  cmd('return', 'العودة من الإجازة مبكراً', [], 'member', async (c) => {
    const rec = c.me(); if (rec.status !== 'leave') return c.err('أنت لست في إجازة.');
    await c.defer(); rec.leaveUntil = null;
    await changeStatus({ guild: c.guild, g: c.g, gm: c.actor, rec, status: 'active', reason: 'عودة من الإجازة', by: c.uid, title: 'عودة من الإجازة' }); c.save();
    return c.ok('أهلاً بعودتك! يمكنك تسجيل الدخول للخدمة.');
  }),
  cmd('extend', 'تمديد إجازة منسوب', [o.user('member', 'العضو', true), o.int('days', 'أيام التمديد', true, { min_value: 1, max_value: 30 })], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    if (t.rec.status !== 'leave') return c.err('العضو ليس في إجازة.');
    t.rec.leaveUntil = (t.rec.leaveUntil || Date.now()) + c.int('days') * 864e5; addHistory(t.rec, 'leave', `تمديد الإجازة ${c.int('days')} يوم`, c.uid); c.save();
    return c.ok(`تم تمديد إجازة ${t.user} حتى ${ts(t.rec.leaveUntil, 'D')}.`);
  }),
]);
cat.decide = decide;
module.exports = cat;
