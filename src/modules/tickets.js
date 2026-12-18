const { ChannelType, PermissionFlagsBits: P, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, AttachmentBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { card, row, btn, eph, imgFile, UserError, usage, findChannel, isHigh, send, v2, dm } = require('../utils');

const pad = n => String(n).padStart(4, '0');
const staffOf = (member, g, t) => {
  const cat = findCat(g.tickets, t.cat);
  return isHigh(member, g) || member.permissions.has('Administrator') || t.claimer === member.id || staffRoles(g, cat).some(r => member.roles.cache.has(r));
};
// القسم ممكن يكون قسم فتح أو قسم تحويل
const findCat = (T, id) => [...T.cats, ...(T.transfers || [])].find(c => c.id === id);
// رتب الإدارة العامة + رتب القسم
const staffRoles = (g, c) => [...new Set([...(g.tickets.staffRoles || []), ...(c?.roles || [])])];
const VIEW = { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true };
const catRoles = c => c.roles.map(r => `<@&${r}>`).join(' ');
// كل الصور تنرسل كصورة عادية مرفقة بدون ايمبيد
const tkImg = (g, key, def, name) => imgFile(g.tickets[key] || def, name);

function channelRows(claimed = false) {
  return [row(btn('tk:claimin', 'قبول', 'claim', claimed)), row(btn('tk:rename', 'اسم', 'rename'), btn('tk:summon', 'استدعاء', 'summon'), btn('tk:transfer', 'تحويل', 'transfer'),
    btn('tk:transcript', 'نسخة', 'transcript'), btn('tk:close', 'اغلاق', 'close'))];
}
// رسالة الطلبات: رسالة فوق + صورة تحتها (عادية)
function requestMsg(g, t, cat, ch, claimedBy, withFile = true) {
  const content = `**صاحب التكت :** <@${t.owner}>\n**اسم التكت :** ${cat.name}\n**رقم التكت :** ${pad(t.num)}\n**متى فتح التكت :** <t:${Math.floor(t.at / 1e3)}:F>\n**الروم :** <#${ch}>\n\n${claimedBy ? `تم الاستلام بواسطة <@${claimedBy}>` : staffRoles(g, cat).map(r => `<@&${r}>`).join(' ')}`;
  const m = { content, components: [row(btn(`tk:claim:${ch}`, 'قبول', 'claim', !!claimedBy))], allowedMentions: { roles: staffRoles(g, cat), users: [] } };
  if (withFile) m.files = [tkImg(g, 'requestImage', 'ticket-cover.png', 'ticket.png')];
  return m;
}

async function transcript(channel) {
  let all = [], before;
  for (let n = 0; n < 5; n++) {
    const b = await channel.messages.fetch({ limit: 100, before }); if (!b.size) break;
    all.push(...b.values()); before = b.last().id;
  }
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const body = all.reverse().map(m => `<div class="m"><b>${esc(m.author.tag)}</b> <small>${m.createdAt.toISOString()}</small><div>${esc(m.content || '').replace(/\n/g, '<br>')}</div>${[...m.attachments.values()].map(a => `<div><a href="${a.url}">${esc(a.name)}</a></div>`).join('')}</div>`).join('');
  const html = `<!doctype html><meta charset="utf-8"><title>${esc(channel.name)}</title><style>body{background:#111;color:#eee;font-family:sans-serif;direction:rtl;padding:20px}.m{padding:8px;border-bottom:1px solid #333}small{color:#888}a{color:#9cf}</style><h2>${esc(channel.name)}</h2>${body}`;
  return new AttachmentBuilder(Buffer.from(html), { name: `${channel.name}.html` });
}

async function openTicket(i, catId) {
  const g = db.guild(i.guildId), T = g.tickets, cat = T.cats.find(c => c.id === catId);
  if (!cat) return i.reply(eph('هذا القسم ما عاد موجود.'));
  if (!T.requests || !i.guild.channels.cache.get(T.requests)) return i.reply(eph('روم طلبات التكت ما انحدد.'));
  const ex = Object.entries(T.open).find(([, t]) => t.owner === i.user.id);
  if (ex && i.guild.channels.cache.get(ex[0])) return i.reply(eph(`عندك تكت مفتوح: <#${ex[0]}>`));
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const num = ++T.seq;
  const ch = await i.guild.channels.create({
    name: `ticket-${pad(num)}`, type: ChannelType.GuildText, parent: T.category && i.guild.channels.cache.get(T.category) ? T.category : null,
    permissionOverwrites: [
      { id: i.guild.id, deny: [P.ViewChannel] },
      { id: i.user.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] },
      { id: i.client.user.id, allow: [P.ViewChannel, P.SendMessages, P.ManageChannels, P.ManageMessages, P.ReadMessageHistory, P.EmbedLinks, P.AttachFiles] },
    ],
  }).catch(() => null);
  if (!ch) { T.seq--; return i.editReply(v2('ما قدرت أفتح التكت، تأكد من صلاحياتي.')); }
  const t = { owner: i.user.id, num, cat: cat.id, at: Date.now(), claimer: null, req: null };
  await ch.send({ files: [tkImg(g, 'insideImage', 'help.png', 'help.png')], components: channelRows() });
  const reqCh = i.guild.channels.cache.get(T.requests);
  const m = await reqCh.send(requestMsg(g, t, cat, ch.id)).catch(e => { console.error('[ticket] request', e.message); return null; });
  if (m) t.req = { ch: reqCh.id, msg: m.id };
  T.open[ch.id] = t; db.save();
  await i.editReply(v2(`تم فتح تكتك: <#${ch.id}>`));
}

async function claim(i, chId, inside = false) {
  const g = db.guild(i.guildId), t = g.tickets.open[chId], ch = i.guild.channels.cache.get(chId);
  if (!t || !ch) return i.reply(eph('التكت ما عاد موجود.'));
  if (t.claimer) return i.reply(eph(`التكت مستلم من <@${t.claimer}>`));
  if (!staffOf(i.member, g, t) || i.user.id === t.owner) return i.reply(eph('ما عندك صلاحية استلام هذا القسم.'));
  t.claimer = i.user.id; db.save();
  const cat = findCat(g.tickets, t.cat);
  if (inside) {
    await i.update({ components: channelRows(true) });
    const reqCh = t.req && i.guild.channels.cache.get(t.req.ch);
    const rm = reqCh && await reqCh.messages.fetch(t.req.msg).catch(() => null);
    if (rm) rm.edit(requestMsg(g, t, cat, chId, i.user.id, false)).catch(() => {});
  } else await i.update(requestMsg(g, t, cat, chId, i.user.id, false));
  await ch.permissionOverwrites.edit(i.user.id, VIEW).catch(() => {});
  ch.send({ content: `تم قبول التكت من قبل الاداري <@${i.user.id}>\n<@${t.owner}>`, allowedMentions: { users: [t.owner, i.user.id] } }).catch(() => {});
}

async function interaction(i) {
  const id = i.customId; if (!id?.startsWith('tk:')) return false;
  const g = db.guild(i.guildId), T = g.tickets, t = T.open[i.channelId];
  const [, act, arg] = id.split(':');
  if (act === 'open') { await openTicket(i, i.isStringSelectMenu() ? i.values[0] : arg); return true; }
  if (act === 'claim') { await claim(i, arg); return true; }
  if (act === 'claimin') { await claim(i, i.channelId, true); return true; }
  if (!t) { await i.reply(eph('هذا مو روم تكت.')); return true; }
  const isStaff = staffOf(i.member, g, t);
  if (act === 'renamem') { // مودال
    if (!isStaff) return i.reply(eph('للإدارة فقط.')), true;
    await i.channel.setName(i.fields.getTextInputValue('name').slice(0, 100)).catch(() => {});
    await i.reply(eph('تم تغيير اسم التكت.')); return true;
  }
  if (act === 'transferto') {
    if (!isStaff) return i.reply(eph('للإدارة فقط.')), true;
    const cat = findCat(T, i.values[0]); if (!cat) return i.update(v2('القسم غير موجود.')), true;
    if (t.claimer) await i.channel.permissionOverwrites.delete(t.claimer).catch(() => {});
    // تنظيف تكتات انفتحت بالنسخة السابقة وكانت الرتب تشوفها
    for (const r of staffRoles(g, findCat(T, t.cat))) await i.channel.permissionOverwrites.delete(r).catch(() => {});
    t.cat = cat.id; t.claimer = null;
    const old = t.req && i.guild.channels.cache.get(t.req.ch)?.messages.fetch(t.req.msg).catch(() => null);
    const om = old && await old; if (om) om.edit({ content: `تم تحويل هذا التكت إلى قسم **${cat.name}**`, components: [], allowedMentions: { parse: [] } }).catch(() => {});
    const reqCh = i.guild.channels.cache.get(T.requests), m = await reqCh?.send(requestMsg(g, t, cat, i.channelId)).catch(() => null);
    if (m) t.req = { ch: reqCh.id, msg: m.id }; db.save();
    await i.update(v2(`تم تحويل التكت إلى **${cat.name}**`));
    i.channel.send({ content: `تم تحويل التكت إلى قسم **${cat.name}** بواسطة <@${i.user.id}>`, allowedMentions: { parse: [] } }).catch(() => {}); return true;
  }
  if (!isStaff) { await i.reply(eph('هذي الأزرار للإدارة فقط.')); return true; }
  if (act === 'rename') {
    await i.showModal(new ModalBuilder().setCustomId('tk:renamem').setTitle('تغيير اسم التكت').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('name').setLabel('الاسم الجديد').setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true)))); return true;
  }
  if (act === 'summon') {
    const u = await i.client.users.fetch(t.owner).catch(() => null);
    if (u) await dm(u, `تم استدعاؤك في تكتك: https://discord.com/channels/${i.guildId}/${i.channelId}\nبواسطة <@${i.user.id}>`);
    i.channel.send({ content: `<@${t.owner}> تم استدعاؤك من <@${i.user.id}>`, allowedMentions: { users: [t.owner] } }).catch(() => {});
    await i.reply(eph('تم استدعاء العضو.')); return true;
  }
  if (act === 'transfer') {
    const opts = [...(T.transfers || []), ...T.cats].filter(c => c.id !== t.cat).slice(0, 25); if (!opts.length) return i.reply(eph('ما فيه أقسام ثانية.')), true;
    const sel = new StringSelectMenuBuilder().setCustomId('tk:transferto').setPlaceholder('اختر القسم').addOptions(opts.map(c => ({ label: c.name.slice(0, 100), value: c.id })));
    await i.reply({ ...card('حول التكت إلى:', { rows: [row(sel)], flags: MessageFlags.Ephemeral }) }); return true;
  }
  if (act === 'transcript') { await i.deferReply({ flags: MessageFlags.Ephemeral }); await i.editReply({ files: [await transcript(i.channel)], content: 'نسخة المحادثة:' }).catch(() => i.editReply(v2('ما قدرت أجهز النسخة.'))); return true; }
  if (act === 'close') {
    await i.reply(eph('سيتم إغلاق التكت خلال ٥ ثواني...'));
    const file = await transcript(i.channel), log = i.guild.channels.cache.get(T.log), cat = findCat(T, t.cat);
    if (log) log.send({ content: `**تم إغلاق تكت ${pad(t.num)}**\nصاحب التكت: <@${t.owner}>\nالقسم: ${cat?.name || '-'}\nالمستلم: ${t.claimer ? `<@${t.claimer}>` : 'لا يوجد'}\nأغلقه: <@${i.user.id}>`, files: [file], allowedMentions: { parse: [] } }).catch(() => {});
    const req = t.req && i.guild.channels.cache.get(t.req.ch);
    const rm = req && await req.messages.fetch(t.req.msg).catch(() => null); if (rm) rm.edit({ content: `تم إغلاق التكت ${pad(t.num)} بواسطة <@${i.user.id}>`, components: [], allowedMentions: { parse: [] } }).catch(() => {});
    delete T.open[i.channelId]; db.save();
    setTimeout(() => i.channel.delete().catch(() => {}), 5000); return true;
  }
  return false;
}

const commands = [
  { name: 'ticketpanel', aliases: ['لوحة-التكت'], category: 'tickets', async run({ msg, args, g }) {
    const T = g.tickets; if (!T.cats.length) throw new UserError(`أضف قسم أول: ${g.prefix}ticketcat add اسم | وصف | ايموجي | @رتبة (أو من الداشبورد)`);
    const ch = findChannel(msg.guild, args[0]) || msg.channel;
    let comp;
    if (T.mode === 'button') {
      const rows = []; for (let k = 0; k < T.cats.length && k < 25; k += 5) rows.push(row(...T.cats.slice(k, k + 5).map(c => { const b = btn(`tk:open:${c.id}`, c.name.slice(0, 80), 'ticket'); if (c.emoji) b.setEmoji(c.emoji); return b; })));
      comp = rows;
    } else {
      const sel = new StringSelectMenuBuilder().setCustomId('tk:open').setPlaceholder('اختر القسم').addOptions(T.cats.slice(0, 25).map(c => {
        const o = { label: c.name.slice(0, 100), value: c.id }; if (c.desc) o.description = c.desc.slice(0, 100); const e = c.emoji || require('../utils').emo('ticket'); if (e) o.emoji = e; return o; }));
      comp = [row(sel)];
    }
    await ch.send({ files: [tkImg(g, 'panelImage', 'ticket-cover.png', 'ticket.png')], components: comp });
  } },
  { name: 'ticketcat', aliases: ['قسم-تكت'], category: 'tickets', async run({ msg, args, g }) {
    const T = g.tickets, op = args[0], rest = args.slice(1).join(' ');
    if (op === 'list') { if (!T.cats.length) throw new UserError('ما فيه أقسام.'); await send(msg, '### أقسام التكت\n' + T.cats.map(c => `${c.emoji || ''} **${c.name}** — ${c.desc || '-'} — ${catRoles(c) || '-'}`).join('\n')); return { silent: true }; }
    if (op === 'remove') { const i = T.cats.findIndex(c => c.name === rest); if (i < 0) throw new UserError('القسم غير موجود.'); T.cats.splice(i, 1); db.save(); return; }
    if (op !== 'add') throw usage(g, 'ticketcat add اسم | وصف (اختياري) | ايموجي (اختياري) | @رتب   — أو remove اسم — أو list');
    const parts = rest.split('|').map(s => s.trim()); const name = parts[0]; if (!name) throw usage(g, 'ticketcat add اسم | وصف | ايموجي | @رتب');
    const roles = [...rest.matchAll(/<@&(\d{15,20})>/g)].map(m => m[1]); if (!roles.length) throw new UserError('لازم تمنشن رتبة وحدة على الأقل للقسم.');
    const clean = s => s && !/<@&/.test(s) ? s : '';
    T.cats.push({ id: Date.now().toString(36), name, desc: clean(parts[1]), emoji: clean(parts[2]), roles }); db.save();
  } },
  { name: 'ticketset', aliases: ['اعداد-التكت'], category: 'tickets', async run({ msg, args, g }) {
    const [k, v] = args, T = g.tickets;
    if (['requests', 'log'].includes(k)) { const c = findChannel(msg.guild, v); if (!c) throw usage(g, `ticketset ${k} <#روم>`); T[k] = c.id; }
    else if (k === 'category') { const c = msg.guild.channels.cache.get(v); if (c?.type !== ChannelType.GuildCategory) throw usage(g, 'ticketset category <ايدي الكاتيجوري>'); T.category = c.id; }
    else if (k === 'mode') { if (!['select', 'button'].includes(v)) throw usage(g, 'ticketset mode select|button'); T.mode = v; }
    else if (['panelimage', 'insideimage', 'requestimage'].includes(k)) { T[k.replace('image', 'Image')] = v === 'default' ? '' : v; if (v !== 'default' && !/^https?:\/\//.test(v)) throw new UserError('اكتب رابط صورة أو default.'); }
    else throw usage(g, 'ticketset <requests|log|category|mode|panelimage|insideimage|requestimage> <القيمة>');
    db.save();
  } },
];
module.exports = { commands, interaction };
