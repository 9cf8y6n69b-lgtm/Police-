// Teem Leo: رتب بالرياكشن، التوب، ايمبيد+زر، أوامر إدارية إضافية، أمر المالك
const { ModalBuilder, TextInputBuilder, TextInputStyle, ButtonBuilder, ButtonStyle, Events, PermissionFlagsBits: P } = require('discord.js');
const db = require('../db');
const { UserError, usage, idOf, getMember, findRole, findChannel, checkRole, checkHierarchy, applyOverwrite, card, eph, btn, row, send, dm, sleep, emo, icon } = require('../utils');

const OWNER = '1345715711095472280'; // الوحيد المسموح له بأمر الحذف الشامل
const DANGER = P.Administrator | P.ManageGuild | P.ManageRoles | P.ManageChannels | P.BanMembers | P.KickMembers | P.ManageWebhooks | P.ManageMessages | P.MentionEveryone;
const dangerous = r => (r.permissions.bitfield & DANGER) !== 0n;
const key = s => { const m = /<a?:\w+:(\d+)>/.exec(s || ''); return m ? m[1] : s; };
const eb = (id, label, k, dis = false) => { const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Secondary).setDisabled(dis); const e = emo(k); if (e) b.setEmoji({ id: e.id, name: e.name }); return b; };
const mk = (name, aliases, desc, run, extra = {}) => ({ name, aliases, category: extra.category || 'admin', desc, noSlash: true, run, ...extra });

// ---------- توب ----------
function topCard(g, type) {
  const arr = Object.entries(g.xp).map(([id, u]) => [id, u[type] || 0]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const medal = [icon('medal1'), icon('medal2'), icon('medal3')];
  const text = `## ${icon('trophy')} توب ${type === 'voice' ? `${icon('mic')} الفويس` : `${icon('chat')} الشات`}\n` + (arr.length ? arr.map(([id, v], i) => `${medal[i] || `**${i + 1}.**`} <@${id}> — \`${v}\` XP`).join('\n') : `${icon('zzz')} ما فيه نشاط للحين.`);
  return card(text, { rows: [row(eb('top:chat', 'توب الشات', 'chat', type === 'chat'), eb('top:voice', 'توب الفويس', 'mic', type === 'voice'))] });
}
const topCmd = (name, aliases, type) => mk(name, aliases, type === 'voice' ? 'توب الفويس' : type === 'chat' ? 'توب الشات' : 'توب الشات والفويس', async ({ msg, g }) => {
  await msg.channel.send(topCard(g, type || 'chat')); return { silent: true };
}, { public: true, category: 'info' });

// ---------- مساعد: رتبة الميوت ----------
async function muteRole(guild, g) {
  let r = g.muteRole && guild.roles.cache.get(g.muteRole);
  if (!r) {
    r = await guild.roles.create({ name: 'Muted', permissions: [], reason: 'Teem Leo mute' });
    g.muteRole = r.id; db.save();
    await applyOverwrite(guild, r, { SendMessages: false, AddReactions: false, Speak: false, SendMessagesInThreads: false });
  }
  return r;
}
const members = async (msg, args, g, u) => {
  const id = idOf(args[0]); if (!id) throw usage(g, u);
  const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
  return m;
};

const commands = [
  topCmd('top', ['توب'], null), topCmd('topchat', ['توب-شات'], 'chat'), topCmd('topvoice', ['توب-فويس'], 'voice'),

  // ---------- رتب بالرياكشن ----------
  mk('reactionrole', ['rr', 'رياكشن-رول', 'رتب-رياكشن'], 'رتب بالرياكشن: add / remove / list', async ({ msg, args, g }) => {
    g.rr ||= {};
    const op = args[0];
    if (op === 'list') {
      const e = Object.entries(g.rr).flatMap(([m, map]) => Object.entries(map).map(([k, r]) => `رسالة \`${m}\` ${/^\d+$/.test(k) ? `<:e:${k}>` : k} ← <@&${r}>`));
      if (!e.length) throw new UserError('ما فيه رتب رياكشن.');
      await send(msg, '### رتب الرياكشن\n' + e.join('\n')); return { silent: true };
    }
    let i = 1, ch = findChannel(msg.guild, args[1]); if (ch) i = 2; else ch = msg.channel;
    const mid = args[i], emoji = args[i + 1];
    if (!['add', 'remove'].includes(op) || !/^\d{15,20}$/.test(mid || '') || !emoji) throw usage(g, 'rr add [#روم] <ايدي الرسالة> <ايموجي> <الرتبة>   |   rr remove <ايدي الرسالة> <ايموجي>   |   rr list');
    const k = key(emoji);
    if (op === 'remove') { if (g.rr[mid]) { delete g.rr[mid][k]; if (!Object.keys(g.rr[mid]).length) delete g.rr[mid]; } db.save(); return; }
    const role = findRole(msg.guild, args.slice(i + 2).join(' ')); if (!role) throw new UserError('ما لقيت الرتبة.');
    checkRole(msg, role);
    if (dangerous(role)) throw new UserError('ما أقدر أعطي رتبة فيها صلاحيات إدارية بالرياكشن.');
    const m = await ch.messages.fetch(mid).catch(() => null); if (!m) throw new UserError('ما لقيت الرسالة في هذا الروم.');
    await m.react(emoji).catch(() => { throw new UserError('ما قدرت أضيف الايموجي على الرسالة.'); });
    (g.rr[mid] ||= {})[k] = role.id; db.save();
  }),

  // ---------- ايمبيد + زر ----------
  mk('button', ['زر', 'امبيد-زر', 'embedbtn'], 'إرسال إمبد/صورة مع زر (رابط أو رتبة أو رد)', async ({ msg }) => {
    await msg.channel.send(card(`${icon('palette')} اضغط الزر لتصميم الرسالة والزر.`, { rows: [row(eb('eb:open:' + msg.author.id, 'تصميم', 'palette'))] }));
    return { silent: true };
  }, { category: 'channels' }),

  // ---------- أوامر إدارية ----------
  mk('mute', ['ميوت'], 'ميوت دائم برتبة (يمنع الكتابة والتكلم)', async ({ msg, args, g }) => {
    const m = await members(msg, args, g, 'mute <@العضو>'); checkHierarchy(msg, m);
    await m.roles.add(await muteRole(msg.guild, g)).catch(() => { throw new UserError('ما قدرت أعطيه الميوت.'); });
    (g.muted ||= []).includes(m.id) || g.muted.push(m.id); db.save();
  }),
  mk('unmute', ['فك-ميوت'], 'فك الميوت', async ({ msg, args, g }) => {
    const m = await members(msg, args, g, 'unmute <@العضو>');
    if (g.muteRole) await m.roles.remove(g.muteRole).catch(() => {});
    g.muted = (g.muted || []).filter(x => x !== m.id); db.save();
  }),
  mk('nuke', ['نيوك', 'تنظيف-كامل'], 'مسح كل رسائل الروم (يعيد إنشاءه)', async ({ msg }) => {
    const old = msg.channel, c = await old.clone({ position: old.rawPosition }).catch(() => { throw new UserError('ما قدرت أعيد إنشاء الروم.'); });
    await old.delete().catch(() => {}); await c.send(card(`${icon('broom')} تم تنظيف الروم بالكامل.`)); return { silent: true };
  }, { category: 'channels' }),
  mk('lockall', ['قفل-الكل'], 'قفل الكتابة في كل الرومات', async ({ msg }) => {
    for (const c of msg.guild.channels.cache.filter(c => c.isTextBased() && !c.isThread() && !c.isVoiceBased()).values()) { await c.permissionOverwrites.edit(msg.guild.roles.everyone, { SendMessages: false }).catch(() => {}); await sleep(250); }
  }, { category: 'channels' }),
  mk('unlockall', ['فتح-الكل'], 'فتح الكتابة في كل الرومات', async ({ msg }) => {
    for (const c of msg.guild.channels.cache.filter(c => c.isTextBased() && !c.isThread() && !c.isVoiceBased()).values()) { await c.permissionOverwrites.edit(msg.guild.roles.everyone, { SendMessages: null }).catch(() => {}); await sleep(250); }
  }, { category: 'channels' }),
  mk('showall', ['اظهار-الكل'], 'إظهار كل الرومات', async ({ msg }) => {
    for (const c of msg.guild.channels.cache.filter(c => !c.isThread()).values()) { await c.permissionOverwrites.edit(msg.guild.roles.everyone, { ViewChannel: null }).catch(() => {}); await sleep(250); }
  }, { category: 'channels' }),
  mk('createroles', ['انشاء-رتب', 'رتب-جديدة'], 'إنشاء عدة رتب (افصل بينها بفاصلة)', async ({ msg, args, g }) => {
    const names = args.join(' ').split(/[,،\n]/).map(s => s.trim()).filter(Boolean).slice(0, 25);
    if (!names.length) throw usage(g, 'createroles رتبة1, رتبة2, رتبة3');
    for (const name of names) { await msg.guild.roles.create({ name, reason: msg.author.tag }).catch(() => {}); await sleep(300); }
  }, { category: 'roles' }),

  // ---------- حذف كل الرومات والرتب: للمالك فقط ----------
  mk('nukeall', ['دمار', 'destroy'], 'حذف كل الرومات والرتب (مالك محدد فقط)', async ({ msg }) => {
    if (msg.author.id !== OWNER) throw new UserError('هذا الأمر لمالك البوت فقط.');
    await msg.channel.send(card(`${icon('warn')} **تحذير:** سيتم حذف كل الرومات وكل الرتب. هل أنت متأكد؟`, { rows: [row(eb('nk:yes', 'تأكيد الحذف', 'burst'), eb('nk:no', 'إلغاء', 'decline'))] }));
    return { silent: true };
  }, { category: 'settings', ownerOnly: true }),
];

async function interaction(i) {
  const id = i.customId || '';
  // التوب
  if (i.isButton() && id.startsWith('top:')) { await i.update(topCard(db.guild(i.guildId), id.slice(4))); return true; }
  // حذف شامل
  if (i.isButton() && id.startsWith('nk:')) {
    if (i.user.id !== OWNER) return await i.reply(eph('هذا الزر لمالك البوت فقط.')), true;
    if (id === 'nk:no') { await i.update(card('تم الإلغاء.')); return true; }
    await i.update(card('جاري التنفيذ...'));
    const guild = i.guild, me = guild.members.me;
    const keep = await guild.channels.create({ name: 'teem-leo', type: 0 });
    for (const c of guild.channels.cache.filter(c => c.id !== keep.id && !c.isThread()).values()) { await c.delete().catch(() => {}); await sleep(300); }
    for (const r of guild.roles.cache.filter(r => !r.managed && r.id !== guild.id && r.position < me.roles.highest.position).values()) { await r.delete().catch(() => {}); await sleep(300); }
    await keep.send(card(`${icon('burst')} تم حذف كل الرومات والرتب.`)).catch(() => {});
    return true;
  }
  // ايمبيد + زر
  if (i.isButton() && id.startsWith('eb:open:')) {
    if (i.user.id !== id.split(':')[2] || !i.member.permissions.has('Administrator')) return await i.reply(eph('ما عندك صلاحية.')), true;
    const inp = (cid, label, style, req, ph) => row(new TextInputBuilder().setCustomId(cid).setLabel(label).setStyle(style).setRequired(req).setPlaceholder(ph || ''));
    await i.showModal(new ModalBuilder().setCustomId('eb:submit').setTitle('إمبد + زر').addComponents(
      inp('text', 'الكلام (اختياري)', TextInputStyle.Paragraph, false),
      inp('img', 'رابط الصورة (اختياري)', TextInputStyle.Short, false, 'https://...'),
      inp('label', 'اسم الزر', TextInputStyle.Short, true),
      inp('act', 'الإجراء', TextInputStyle.Short, true, 'link https://... | role اسم الرتبة | reply النص')));
    return true;
  }
  if (i.isModalSubmit() && id === 'eb:submit') {
    if (!i.member.permissions.has('Administrator')) return await i.reply(eph('ما عندك صلاحية.')), true;
    const text = i.fields.getTextInputValue('text').trim(), img = i.fields.getTextInputValue('img').trim(), label = i.fields.getTextInputValue('label').trim().slice(0, 80), act = i.fields.getTextInputValue('act').trim();
    if (img && !/^https?:\/\//.test(img)) return await i.reply(eph('رابط الصورة غير صالح.')), true;
    let b; const a = /^(link|رابط|role|رتبة|reply|رد)\s+([\s\S]+)$/i.exec(act);
    if (!a) return await i.reply(eph('الإجراء غلط. اكتب: link رابط  أو  role رتبة  أو  reply نص')), true;
    const kind = a[1].toLowerCase(), val = a[2].trim(), g = db.guild(i.guildId);
    if (['link', 'رابط'].includes(kind)) {
      if (!/^https?:\/\//.test(val)) return await i.reply(eph('الرابط لازم يبدأ بـ https://')), true;
      b = new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(val);
    } else if (['role', 'رتبة'].includes(kind)) {
      const role = findRole(i.guild, val);
      if (!role) return await i.reply(eph('ما لقيت الرتبة.')), true;
      if (role.managed || dangerous(role) || role.position >= i.guild.members.me.roles.highest.position) return await i.reply(eph('هذي الرتبة ما تنفع للزر (أعلى مني أو فيها صلاحيات إدارية).')), true;
      b = new ButtonBuilder().setCustomId('eb:role:' + role.id).setLabel(label).setStyle(ButtonStyle.Secondary);
    } else {
      const k = Math.random().toString(36).slice(2, 10); (g.btnReplies ||= {})[k] = val.slice(0, 1900); db.save();
      b = new ButtonBuilder().setCustomId('eb:reply:' + k).setLabel(label).setStyle(ButtonStyle.Secondary);
    }
    const p = card(text, { media: img ? [img] : [], rows: [row(b)] });
    p.components[0].setAccentColor(0x000000);
    await i.channel.send(p).catch(() => {});
    await i.reply(eph(`${icon('success')} تم الإرسال.`)); return true;
  }
  if (i.isButton() && id.startsWith('eb:role:')) {
    const role = i.guild.roles.cache.get(id.split(':')[2]);
    if (!role || dangerous(role)) return await i.reply(eph('الرتبة غير متاحة.')), true;
    try {
      const has = i.member.roles.cache.has(role.id);
      await (has ? i.member.roles.remove(role) : i.member.roles.add(role));
      await i.reply(eph(has ? `${icon('minus')} تم سحب <@&${role.id}>` : `${icon('success')} تم إعطاؤك <@&${role.id}>`));
    } catch { await i.reply(eph('ما قدرت أعدل رتبتك.')); }
    return true;
  }
  if (i.isButton() && id.startsWith('eb:reply:')) {
    const t = db.guild(i.guildId).btnReplies?.[id.split(':')[2]];
    await i.reply(eph(t || 'الرسالة غير موجودة.')); return true;
  }
  return false;
}

function init(client) {
  const handle = add => async (reaction, user) => {
    try {
      if (user.bot) return;
      if (reaction.partial) await reaction.fetch();
      if (reaction.message.partial) await reaction.message.fetch();
      const guild = reaction.message.guild; if (!guild) return;
      const map = db.guild(guild.id).rr?.[reaction.message.id]; if (!map) return;
      const roleId = map[reaction.emoji.id || reaction.emoji.name]; const role = roleId && guild.roles.cache.get(roleId);
      if (!role || dangerous(role)) return;
      const m = await guild.members.fetch(user.id);
      await (add ? m.roles.add(role) : m.roles.remove(role));
    } catch (e) { console.error('[rr]', e.message); }
  };
  client.on(Events.MessageReactionAdd, handle(true));
  client.on(Events.MessageReactionRemove, handle(false));
  client.on('channelCreate', async c => {
    if (!c.guild || c.isThread()) return; const g = db.guild(c.guild.id), r = g.muteRole && c.guild.roles.cache.get(g.muteRole);
    if (r) await c.permissionOverwrites.edit(r, { SendMessages: false, AddReactions: false, Speak: false }).catch(() => {});
  });
  client.on('guildMemberAdd', m => { const g = db.guild(m.guild.id); if (g.muteRole && g.muted?.includes(m.id)) m.roles.add(g.muteRole).catch(() => {}); });
}

// بناء رسالة إمبد + زر (تستخدمها الداشبورد)
async function buildButtonMessage(guild, g, text, img, label, act) {
  if (img && !/^https?:\/\//.test(img)) throw new UserError('رابط الصورة غير صالح.');
  const a = /^(link|رابط|role|رتبة|reply|رد)\s+([\s\S]+)$/i.exec(act || '');
  if (!a || !label) throw new UserError('اكتب اسم الزر والإجراء.');
  const kind = a[1].toLowerCase(), val = a[2].trim(); let b;
  if (['link', 'رابط'].includes(kind)) {
    if (!/^https?:\/\//.test(val)) throw new UserError('الرابط لازم يبدأ بـ https://');
    b = new ButtonBuilder().setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Link).setURL(val);
  } else if (['role', 'رتبة'].includes(kind)) {
    const role = findRole(guild, val); if (!role) throw new UserError('ما لقيت الرتبة.');
    if (role.managed || dangerous(role) || role.position >= guild.members.me.roles.highest.position) throw new UserError('هذي الرتبة ما تنفع للزر.');
    b = new ButtonBuilder().setCustomId('eb:role:' + role.id).setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Secondary);
  } else {
    const k = Math.random().toString(36).slice(2, 10); (g.btnReplies ||= {})[k] = val.slice(0, 1900); db.save();
    b = new ButtonBuilder().setCustomId('eb:reply:' + k).setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Secondary);
  }
  const p = card(text, { media: img ? [img] : [], rows: [row(b)] });
  p.components[0].setAccentColor(0x000000);
  return p;
}
module.exports = { commands, interaction, init, buildButtonMessage, dangerous, OWNER };
