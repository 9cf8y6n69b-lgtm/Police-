const { ChannelType, PermissionFlagsBits: P, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const { cmd, category, o } = require('../framework');
const { embed, list, ts, rel, fmtDur, COLORS, clip } = require('../util');
const { dm } = require('../actions');
const setup = require('./setup');

const PRI = { low: '🟢 منخفضة', normal: '🟡 عادية', high: '🟠 عالية', urgent: '🔴 عاجلة' };
const ticketButtons = (claimed) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('tk:claim').setLabel(claimed ? 'مُستلمة' : 'استلام التذكرة').setEmoji('🙋').setStyle(ButtonStyle.Primary).setDisabled(!!claimed),
  new ButtonBuilder().setCustomId('tk:close').setLabel('إغلاق التذكرة').setEmoji('🔒').setStyle(ButtonStyle.Danger),
);
const byChannel = (g, chId) => Object.values(g.records.tickets).find((t) => t.channelId === chId && t.status === 'open');
const staffOnly = async (c) => { if (c.isStaff()) return true; await c.err('هذا الأمر لفريق الدعم الفني.'); return false; };
const cur = async (c) => { const t = byChannel(c.g, c.i.channelId); if (!t) await c.err('استخدم هذا الأمر داخل روم تذكرة مفتوحة.'); return t; };

async function ensureCategory(guild, g) {
  let cat = guild.channels.cache.get(g.config.ticket.categoryId);
  if (cat) return cat;
  const ow = [{ id: guild.roles.everyone.id, deny: [P.ViewChannel] }, ...g.config.staffRoles.map((id) => ({ id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.ManageMessages, P.AttachFiles] }))];
  cat = await guild.channels.create({ name: '✦ ❰ التذاكر ❱ ✦', type: ChannelType.GuildCategory, permissionOverwrites: ow }).catch(() => null);
  if (cat) g.config.ticket.categoryId = cat.id;
  return cat;
}

async function openTicket({ guild, g, user, cat }) {
  const mine = Object.values(g.records.tickets).filter((t) => t.user === user.id && t.status === 'open');
  if (mine.length >= 2) return { ok: false, text: `لديك تذكرتان مفتوحتان بالفعل: <#${mine[0].channelId}>` };
  const id = ++g.counters.ticket || (g.counters.ticket = 1);
  const parent = await ensureCategory(guild, g);
  const ow = [
    { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
    { id: user.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks] },
    ...g.config.staffRoles.map((r) => ({ id: r, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.ManageMessages, P.AttachFiles] })),
  ];
  const ch = await guild.channels.create({ name: `ticket-${String(id).padStart(4, '0')}`, type: ChannelType.GuildText, parent: parent?.id, topic: `تذكرة #${id} — ${cat} — ${user.username}`, permissionOverwrites: ow }).catch((e) => ({ error: e.message }));
  if (ch.error) return { ok: false, text: `تعذّر إنشاء التذكرة: ${ch.error}` };
  const t = { id, channelId: ch.id, user: user.id, cat, status: 'open', priority: 'normal', claimedBy: null, created: Date.now(), notes: [] };
  g.records.tickets[id] = t;
  const staffPing = g.config.staffRoles.length ? '' : '';
  await ch.send({ content: `${user}${staffPing}`, embeds: [embed({ title: `🎫 تذكرة #${id} — ${cat}`, color: COLORS.main, desc: 'أهلاً بك في مركز الدعم الفني.\nاشرح مشكلتك بالتفصيل وسيرد عليك أحد فريق الدعم قريباً.\n\n*الدعم الفني واحد لكل القطاعات.*', fields: [['صاحب التذكرة', `${user}`, true], ['النوع', cat, true], ['الأولوية', PRI.normal, true]] })], components: [ticketButtons(false)] });
  return { ok: true, text: `تم فتح تذكرتك: ${ch}`, channel: ch, ticket: t };
}

async function transcript(ch) {
  let all = []; let before;
  for (let i = 0; i < 5; i++) {
    const batch = await ch.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
    if (!batch?.size) break; all = all.concat([...batch.values()]); before = batch.last().id; if (batch.size < 100) break;
  }
  all.reverse();
  return all.map((m) => `[${new Date(m.createdTimestamp).toISOString().replace('T', ' ').slice(0, 19)}] ${m.author.tag}: ${m.content || ''}${m.attachments.size ? ' ' + m.attachments.map((a) => a.url).join(' ') : ''}${m.embeds.length && !m.content ? ' [embed]' : ''}`).join('\n') || '(لا توجد رسائل)';
}

async function closeTicket({ guild, g, ticket, by, reason }) {
  const ch = guild.channels.cache.get(ticket.channelId);
  ticket.status = 'closed'; ticket.closed = Date.now(); ticket.closedBy = by; ticket.reason = reason || '';
  const text = ch ? await transcript(ch) : '';
  const mkFile = () => (ch ? new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `ticket-${ticket.id}.txt` }) : null);
  const e = embed({ title: `🔒 إغلاق التذكرة #${ticket.id}`, color: COLORS.gray, fields: [['صاحبها', `<@${ticket.user}>`, true], ['النوع', ticket.cat, true], ['استلمها', ticket.claimedBy ? `<@${ticket.claimedBy}>` : '—', true], ['أغلقها', `<@${by}>`, true], ['المدة', fmtDur(ticket.closed - ticket.created), true], ['السبب', reason || '—']] });
  const logId = g.config.channels.ticketLog || g.config.ticket.logChannelId; const log = logId && guild.channels.cache.get(logId);
  if (log) await log.send({ embeds: [e], files: ch ? [mkFile()] : [] }).catch(() => {});
  const u = await guild.client.users.fetch(ticket.user).catch(() => null);
  if (u) await dm(u, { embeds: [e], files: ch ? [mkFile()] : [] });
  if (ch) setTimeout(() => ch.delete('إغلاق تذكرة').catch(() => {}), 5000);
  return e;
}

const cat = category('ticket', 'الدعم الفني العام (واحد لكل السيرفر): تذاكر ومتابعة', [
  cmd('panel', 'نشر لوحة فتح التذاكر', [o.chan('channel', 'الروم (الافتراضي الحالي)', false, [0])], 'admin', async (c) => {
    const ch = c.chan('channel') || c.i.channel; await ch.send(setup.helpers.ticketPanel()); return c.ok(`نُشرت لوحة الدعم في ${ch}.`);
  }),
  cmd('close', 'إغلاق التذكرة الحالية', [o.str('reason', 'سبب الإغلاق')], 'any', async (c) => {
    const t = await cur(c); if (!t) return;
    if (t.user !== c.uid && !c.isStaff()) return c.err('لا تملك صلاحية إغلاق هذه التذكرة.');
    await c.ok('سيتم إغلاق التذكرة وحفظ النسخة خلال ثوانٍ…'); await closeTicket({ guild: c.guild, g: c.g, ticket: t, by: c.uid, reason: c.str('reason') }); c.save();
  }),
  cmd('claim', 'استلام التذكرة', [], 'any', async (c) => {
    if (!(await staffOnly(c))) return; const t = await cur(c); if (!t) return;
    if (t.claimedBy) return c.err(`مستلمة من <@${t.claimedBy}>.`); t.claimedBy = c.uid; c.save(); return c.ok(`استلم ${c.i.user} التذكرة.`);
  }),
  cmd('unclaim', 'التخلي عن التذكرة', [], 'any', async (c) => {
    if (!(await staffOnly(c))) return; const t = await cur(c); if (!t) return;
    if (t.claimedBy !== c.uid && !c.isAdmin()) return c.err('لست مستلمها.'); t.claimedBy = null; c.save(); return c.ok('أُعيدت التذكرة للمجموعة.');
  }),
  cmd('add', 'إضافة عضو للتذكرة', [o.user('member', 'العضو', true)], 'any', async (c) => {
    if (!(await staffOnly(c))) return; const t = await cur(c); if (!t) return;
    await c.i.channel.permissionOverwrites.edit(c.user('member').id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }); return c.ok(`أُضيف ${c.user('member')} للتذكرة.`);
  }),
  cmd('remove', 'إزالة عضو من التذكرة', [o.user('member', 'العضو', true)], 'any', async (c) => {
    if (!(await staffOnly(c))) return; const t = await cur(c); if (!t) return;
    if (c.user('member').id === t.user) return c.err('لا يمكن إزالة صاحب التذكرة.');
    await c.i.channel.permissionOverwrites.delete(c.user('member').id); return c.ok(`أُزيل ${c.user('member')} من التذكرة.`);
  }),
  cmd('rename', 'تغيير اسم روم التذكرة', [o.str('name', 'الاسم الجديد', true)], 'any', async (c) => {
    if (!(await staffOnly(c))) return; const t = await cur(c); if (!t) return;
    await c.i.channel.setName(clip(c.str('name'), 90)).catch(() => {}); return c.ok('تم تغيير الاسم.');
  }),
  cmd('priority', 'ضبط أولوية التذكرة', [o.choice('level', 'الأولوية', true, Object.entries(PRI).map(([k, v]) => [v, k]))], 'any', async (c) => {
    if (!(await staffOnly(c))) return; const t = await cur(c); if (!t) return; t.priority = c.str('level'); c.save(); return c.ok(`الأولوية: ${PRI[t.priority]}`);
  }),
  cmd('transcript', 'إرسال نسخة نصية من التذكرة', [], 'any', async (c) => {
    if (!(await staffOnly(c))) return; const t = await cur(c); if (!t) return; await c.defer(true);
    const text = await transcript(c.i.channel); return c.send({ files: [new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `ticket-${t.id}.txt` })] });
  }),
  cmd('list', 'التذاكر المفتوحة', [], 'staff', async (c) => {
    const rows = Object.values(c.g.records.tickets).filter((t) => t.status === 'open');
    return c.info(`🎫 تذاكر مفتوحة (${rows.length})`, list(rows, (t) => `<#${t.channelId}> — ${t.cat} — <@${t.user}> — ${PRI[t.priority]} — ${rel(t.created)}${t.claimedBy ? ` — 🙋<@${t.claimedBy}>` : ' — ⚪ غير مستلمة'}`, 20));
  }),
  cmd('stats', 'إحصائيات الدعم الفني', [], 'staff', async (c) => {
    const rows = Object.values(c.g.records.tickets); const by = {}; rows.forEach((t) => { by[t.cat] = (by[t.cat] || 0) + 1; }); const claimers = {}; rows.forEach((t) => { if (t.claimedBy) claimers[t.claimedBy] = (claimers[t.claimedBy] || 0) + 1; });
    const top = Object.entries(claimers).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return c.info('📊 إحصائيات الدعم', null, [['الإجمالي', String(rows.length), true], ['مفتوحة', String(rows.filter((t) => t.status === 'open').length), true], ['مغلقة', String(rows.filter((t) => t.status !== 'open').length), true],
      ['حسب النوع', Object.entries(by).map(([k, v]) => `${k}: ${v}`).join('\n') || '—', true], ['أفضل المستلمين', top.map(([id, n]) => `<@${id}> — ${n}`).join('\n') || '—', true]]);
  }),
  cmd('settings', 'ضبط إعدادات الدعم (قسم التذاكر، روم السجل، رول الدعم)', [o.chan('category', 'قسم التذاكر', false, [4]), o.chan('log', 'روم سجل التذاكر', false, [0]), o.role('staff', 'إضافة رول للدعم')], 'admin', async (c) => {
    if (c.chan('category')) c.g.config.ticket.categoryId = c.chan('category').id;
    if (c.chan('log')) { c.g.config.ticket.logChannelId = c.chan('log').id; c.g.config.channels.ticketLog = c.chan('log').id; }
    if (c.role('staff') && !c.g.config.staffRoles.includes(c.role('staff').id)) c.g.config.staffRoles.push(c.role('staff').id);
    c.save(); return c.ok('تم تحديث إعدادات الدعم الفني.');
  }),
  cmd('note', 'ملاحظة داخلية على التذكرة', [o.str('text', 'الملاحظة', true)], 'any', async (c) => {
    if (!(await staffOnly(c))) return; const t = await cur(c); if (!t) return;
    t.notes.push({ text: clip(c.str('text'), 300), by: c.uid, at: Date.now() }); c.save(); return c.send({ embeds: [embed({ desc: `🗒️ **ملاحظة داخلية** من <@${c.uid}>:\n${clip(c.str('text'), 300)}`, color: COLORS.orange })] });
  }),
]);
Object.assign(cat, { openTicket, closeTicket, ticketButtons, byChannel });
module.exports = cat;
