const { PermissionFlagsBits: P } = require('discord.js');
const { cmd, category, o } = require('../framework');
const { sendTo } = require('../core');
const { embed, COLORS, parseColor, clip } = require('../util');
const { dm } = require('../actions');

const staff = 'staff';
async function logMod(c, title, fields, color = COLORS.orange) {
  const id = c.g.config.channels.adminBans || c.g.config.logChannel; const ch = id && c.guild.channels.cache.get(id);
  if (ch) await ch.send({ embeds: [embed({ title, color, fields: [['بواسطة', `<@${c.uid}>`, true], ...fields] })] }).catch(() => {});
}
async function hierarchy(c, gm) {
  if (!gm) { await c.err('العضو غير موجود في السيرفر.'); return false; }
  if (gm.id === c.uid) { await c.err('لا يمكنك تنفيذ هذا على نفسك.'); return false; }
  if (c.guild.ownerId !== c.uid && gm.roles.highest.position >= c.actor.roles.highest.position) { await c.err('رتبة العضو أعلى منك أو تساويك.'); return false; }
  return true;
}
const botCan = async (c, flag, text) => { if (!c.guild.members.me.permissions.has(flag)) { await c.err(`البوت يحتاج صلاحية **${text}**.`); return false; } return true; };

module.exports = category('mod', 'أدوات الإدارة والإشراف على السيرفر', [
  cmd('ban', 'حظر عضو', [o.user('member', 'العضو', true), o.str('reason', 'السبب', true), o.int('delete_days', 'حذف رسائل آخر أيام', false, { min_value: 0, max_value: 7 })], staff, async (c) => {
    if (!c.actor.permissions.has(P.BanMembers) && !c.isAdmin()) return c.err('تحتاج صلاحية الحظر.'); if (!(await botCan(c, P.BanMembers, 'حظر الأعضاء'))) return;
    const gm = await c.gm('member'); if (gm && !(await hierarchy(c, gm))) return;
    await c.guild.members.ban(c.user('member').id, { reason: `${c.str('reason')} — ${c.i.user.tag}`, deleteMessageSeconds: (c.int('delete_days') || 0) * 86400 });
    await logMod(c, '🔨 حظر', [['العضو', `${c.user('member')}`, true], ['السبب', c.str('reason')]], COLORS.red); return c.ok(`تم حظر ${c.user('member')}.`);
  }),
  cmd('unban', 'فك حظر عضو بالآيدي', [o.str('user_id', 'آيدي المستخدم', true), o.str('reason', 'السبب')], staff, async (c) => {
    if (!c.actor.permissions.has(P.BanMembers) && !c.isAdmin()) return c.err('تحتاج صلاحية الحظر.');
    await c.guild.members.unban(c.str('user_id'), c.str('reason') || undefined).catch(() => null) === null ? await c.err('لم أجد حظراً بهذا الآيدي.') : await c.ok('تم فك الحظر.');
    await logMod(c, '♻️ فك حظر', [['الآيدي', c.str('user_id'), true]], COLORS.green);
  }),
  cmd('kick', 'طرد عضو', [o.user('member', 'العضو', true), o.str('reason', 'السبب', true)], staff, async (c) => {
    if (!c.actor.permissions.has(P.KickMembers) && !c.isAdmin()) return c.err('تحتاج صلاحية الطرد.'); if (!(await botCan(c, P.KickMembers, 'طرد الأعضاء'))) return;
    const gm = await c.gm('member'); if (!(await hierarchy(c, gm))) return;
    await dm(gm.user, { embeds: [embed({ title: '👢 تم طردك', desc: c.str('reason'), color: COLORS.red })] }); await gm.kick(c.str('reason'));
    await logMod(c, '👢 طرد', [['العضو', `${gm.user}`, true], ['السبب', c.str('reason')]], COLORS.red); return c.ok(`تم طرد ${gm.user}.`);
  }),
  cmd('timeout', 'كتم عضو مؤقتاً', [o.user('member', 'العضو', true), o.int('minutes', 'المدة بالدقائق', true, { min_value: 1, max_value: 40320 }), o.str('reason', 'السبب')], staff, async (c) => {
    if (!c.actor.permissions.has(P.ModerateMembers) && !c.isAdmin()) return c.err('تحتاج صلاحية الإشراف.'); if (!(await botCan(c, P.ModerateMembers, 'الإشراف على الأعضاء'))) return;
    const gm = await c.gm('member'); if (!(await hierarchy(c, gm))) return;
    await gm.timeout(c.int('minutes') * 6e4, c.str('reason') || undefined); await logMod(c, '🔇 كتم', [['العضو', `${gm.user}`, true], ['المدة', `${c.int('minutes')} دقيقة`, true], ['السبب', c.str('reason') || '—']]);
    return c.ok(`تم كتم ${gm.user} لمدة ${c.int('minutes')} دقيقة.`);
  }),
  cmd('untimeout', 'رفع الكتم عن عضو', [o.user('member', 'العضو', true)], staff, async (c) => {
    if (!c.actor.permissions.has(P.ModerateMembers) && !c.isAdmin()) return c.err('تحتاج صلاحية الإشراف.');
    const gm = await c.gm('member'); if (!gm) return c.err('العضو غير موجود.'); await gm.timeout(null).catch(() => {}); return c.ok(`رُفع الكتم عن ${gm.user}.`);
  }),
  cmd('clear', 'حذف رسائل من الروم', [o.int('amount', 'العدد (1-100)', true, { min_value: 1, max_value: 100 }), o.user('member', 'رسائل عضو محدد فقط')], staff, async (c) => {
    if (!c.actor.permissions.has(P.ManageMessages) && !c.isAdmin()) return c.err('تحتاج صلاحية إدارة الرسائل.'); if (!(await botCan(c, P.ManageMessages, 'إدارة الرسائل'))) return;
    await c.defer(true); let msgs = await c.i.channel.messages.fetch({ limit: 100 }); if (c.user('member')) msgs = msgs.filter((m) => m.author.id === c.user('member').id);
    const del = await c.i.channel.bulkDelete([...msgs.values()].slice(0, c.int('amount')), true); return c.ok(`تم حذف ${del.size} رسالة.`);
  }),
  cmd('slowmode', 'ضبط الوضع البطيء للروم', [o.int('seconds', 'الثواني (0 للإلغاء)', true, { min_value: 0, max_value: 21600 })], staff, async (c) => {
    if (!c.actor.permissions.has(P.ManageChannels) && !c.isAdmin()) return c.err('تحتاج صلاحية إدارة القنوات.'); await c.i.channel.setRateLimitPerUser(c.int('seconds')); return c.ok(c.int('seconds') ? `الوضع البطيء: ${c.int('seconds')} ثانية.` : 'أُلغي الوضع البطيء.');
  }),
  cmd('lock', 'قفل الروم عن الجميع', [o.str('reason', 'السبب')], staff, async (c) => {
    if (!c.actor.permissions.has(P.ManageChannels) && !c.isAdmin()) return c.err('تحتاج صلاحية إدارة القنوات.');
    await c.i.channel.permissionOverwrites.edit(c.guild.roles.everyone, { SendMessages: false }); return c.ok(`🔒 تم قفل الروم${c.str('reason') ? ` — ${c.str('reason')}` : ''}.`);
  }),
  cmd('unlock', 'فتح الروم', [], staff, async (c) => {
    if (!c.actor.permissions.has(P.ManageChannels) && !c.isAdmin()) return c.err('تحتاج صلاحية إدارة القنوات.');
    await c.i.channel.permissionOverwrites.edit(c.guild.roles.everyone, { SendMessages: null }); return c.ok('🔓 تم فتح الروم.');
  }),
  cmd('nick', 'تغيير نك نيم عضو', [o.user('member', 'العضو', true), o.str('name', 'الاسم الجديد (فارغ للإزالة)')], staff, async (c) => {
    if (!c.actor.permissions.has(P.ManageNicknames) && !c.isAdmin()) return c.err('تحتاج صلاحية إدارة الأسماء.');
    const gm = await c.gm('member'); if (!(await hierarchy(c, gm))) return; await gm.setNickname(c.str('name') ? clip(c.str('name'), 32) : null); return c.ok('تم تحديث الاسم.');
  }),
  cmd('role-add', 'إعطاء رول لعضو', [o.user('member', 'العضو', true), o.role('role', 'الرول', true)], staff, async (c) => {
    if (!c.actor.permissions.has(P.ManageRoles) && !c.isAdmin()) return c.err('تحتاج صلاحية إدارة الرولات.');
    const role = c.role('role'); if (c.guild.ownerId !== c.uid && role.position >= c.actor.roles.highest.position) return c.err('الرول أعلى من رتبتك.');
    const gm = await c.gm('member'); if (!gm) return c.err('العضو غير موجود.'); await gm.roles.add(role).catch((e) => { throw e; }); return c.ok(`أُعطي ${gm.user} الرول ${role}.`);
  }),
  cmd('role-remove', 'سحب رول من عضو', [o.user('member', 'العضو', true), o.role('role', 'الرول', true)], staff, async (c) => {
    if (!c.actor.permissions.has(P.ManageRoles) && !c.isAdmin()) return c.err('تحتاج صلاحية إدارة الرولات.');
    const role = c.role('role'); if (c.guild.ownerId !== c.uid && role.position >= c.actor.roles.highest.position) return c.err('الرول أعلى من رتبتك.');
    const gm = await c.gm('member'); if (!gm) return c.err('العضو غير موجود.'); await gm.roles.remove(role); return c.ok(`سُحب الرول ${role} من ${gm.user}.`);
  }),
  cmd('say', 'إرسال رسالة باسم البوت', [o.str('text', 'النص', true), o.chan('channel', 'الروم (الافتراضي الحالي)', false, [0])], staff, async (c) => {
    const ch = c.chan('channel') || c.i.channel; await ch.send({ content: c.str('text'), allowedMentions: { parse: [] } }); return c.ok(`أُرسلت الرسالة في ${ch}.`);
  }),
  cmd('embed', 'إرسال إمبد منسّق', [o.str('title', 'العنوان', true), o.str('desc', 'النص', true), o.str('color', 'لون HEX'), o.chan('channel', 'الروم', false, [0])], staff, async (c) => {
    const ch = c.chan('channel') || c.i.channel; await ch.send({ embeds: [embed({ title: c.str('title'), desc: c.str('desc').replace(/\\n/g, '\n'), color: parseColor(c.str('color')) ?? COLORS.main })] }); return c.ok(`أُرسل الإمبد في ${ch}.`);
  }),
]);
