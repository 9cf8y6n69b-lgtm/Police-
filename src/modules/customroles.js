const { StringSelectMenuBuilder, UserSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { card, row, btn, eph, emo, UserError, usage, idOf, getMember, findRole, findChannel, v2, send } = require('../utils');

const ownerRole = (g, uid) => g.custom.map[uid];
function panel(role) {
  const sel = new StringSelectMenuBuilder().setCustomId(`cr:menu:${role.id}`).setPlaceholder('تحكم في رتبتك').addOptions(
    { label: 'تعديل اسم الرتبة', value: 'name' }, { label: 'لون الرتبة', value: 'color' }, { label: 'إضافة ايموجي للرتبة', value: 'emoji' },
    { label: 'إعطاء الرتبة لشخص', value: 'give' }, { label: 'سحب الرتبة من شخص', value: 'take' }, { label: 'عرض الأشخاص', value: 'list' });
  const e = emo('role'); if (e) sel.options.forEach(o => o.setEmoji(e));
  return card(`### لوحة رتبتك\nالرتبة: <@&${role.id}>`, { rows: [row(sel)] });
}
const modal = (id, title, label, ph) => new ModalBuilder().setCustomId(id).setTitle(title).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('v').setLabel(label).setPlaceholder(ph || '').setStyle(TextInputStyle.Short).setRequired(true)));

async function createFor(guild, g, member, name) {
  const role = await guild.roles.create({ name: name.slice(0, 100), reason: 'رتبة مخصصة' });
  const anchor = g.custom.anchor && guild.roles.cache.get(g.custom.anchor);
  if (anchor) await role.setPosition(Math.max(1, anchor.position - 1)).catch(() => {});
  await member.roles.add(role); g.custom.map[member.id] = role.id; db.save(); return role;
}

const commands = [
  { name: 'customrole', aliases: ['رول-مخصص', 'رتبة-مخصصة'], category: 'roles', async run({ msg, args, g }) {
    const id = idOf(args[0]), name = args.slice(1).join(' ');
    if (!id || !name) throw usage(g, 'customrole <@العضو> <اسم الرتبة>');
    if (g.custom.map[id] && msg.guild.roles.cache.has(g.custom.map[id])) throw new UserError('العضو عنده رتبة مخصصة.');
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    await createFor(msg.guild, g, m, name).catch(() => { throw new UserError('ما قدرت أنشئ الرتبة.'); });
  } },
  { name: 'delcustomrole', aliases: ['حذف-رول-مخصص'], category: 'roles', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id || !g.custom.map[id]) throw new UserError('العضو ما عنده رتبة مخصصة.');
    await msg.guild.roles.cache.get(g.custom.map[id])?.delete().catch(() => {}); delete g.custom.map[id]; db.save();
  } },
  { name: 'setcustomroom', aliases: ['روم-رولي'], category: 'settings', async run({ msg, args, g }) {
    if (args[0] === 'off') g.custom.room = null; else { const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'setcustomroom <#روم|off>   (العضو يكتب "رولي" فيه)'); g.custom.room = c.id; }
    db.save();
  } },
  { name: 'setcustomanchor', aliases: ['موضع-الرتب-المخصصة'], category: 'settings', async run({ msg, args, g }) {
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'setcustomanchor <رتبة>   (الرتب الجديدة تنحط تحتها مباشرة)');
    g.custom.anchor = r.id; db.save();
  } },
];

function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.bot) return; const g = db.guild(msg.guildId);
    if (!g.custom.room || msg.channelId !== g.custom.room || msg.content.trim() !== 'رولي') return;
    const role = msg.guild.roles.cache.get(ownerRole(g, msg.author.id));
    const r = await msg.reply({ ...(role ? panel(role) : v2('ما عندك رتبة مخصصة.')), allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
    if (r) setTimeout(() => { r.delete().catch(() => {}); msg.delete().catch(() => {}); }, 120000);
  });
}

async function interaction(i) {
  const id = i.customId; if (!id?.startsWith('cr:')) return false;
  const [, act, a, b] = id.split(':');
  if (act === 'acc' || act === 'dec') { // دعوة وصلت بالخاص: cr:acc:guildId:roleId
    const guild = i.client.guilds.cache.get(a), role = guild?.roles.cache.get(b);
    if (act === 'acc' && role) { const m = await getMember(guild, i.user.id); await m?.roles.add(role).catch(() => {}); }
    await i.update(v2(act === 'acc' ? 'تم قبول الدعوة.' : 'تم رفض الدعوة.')); return true;
  }
  const g = db.guild(i.guildId);
  const roleId = act === 'm' ? b : a, role = i.guild.roles.cache.get(roleId);
  if (!role || ownerRole(g, i.user.id) !== roleId) { await i.reply(eph('هذي مو رتبتك.')); return true; }
  if (i.isStringSelectMenu() && act === 'menu') {
    const v = i.values[0];
    if (v === 'name') return await i.showModal(modal(`cr:m:name:${roleId}`, 'اسم الرتبة', 'الاسم الجديد')), true;
    if (v === 'color') return await i.showModal(modal(`cr:m:color:${roleId}`, 'لون الرتبة', 'الكود HEX', '#ff0000')), true;
    if (v === 'emoji') return await i.showModal(modal(`cr:m:emoji:${roleId}`, 'ايموجي الرتبة', 'الايموجي', 'يحتاج بوست لفل 2')), true;
    if (v === 'list') { const ms = role.members.map(m => `<@${m.id}>`); await i.reply(eph(`### أصحاب الرتبة (${ms.length})\n${ms.join(' ') || 'لا أحد'}`)); return true; }
    const sel = new UserSelectMenuBuilder().setCustomId(`cr:${v}:${roleId}`).setPlaceholder(v === 'give' ? 'اختر الشخص' : 'اختر من تسحب منه');
    await i.reply(card(v === 'give' ? 'اختر الشخص وبنرسل له دعوة:' : 'اختر الشخص:', { rows: [row(sel)], flags: MessageFlags.Ephemeral })); return true;
  }
  if (i.isModalSubmit()) {
    const v = i.fields.getTextInputValue('v').trim();
    try {
      if (a === 'name') await role.setName(v.slice(0, 100));
      else if (a === 'color') { if (!/^#?[0-9a-f]{6}$/i.test(v)) return await i.reply(eph('اكتب كود لون صحيح مثل #ff0000')), true; await role.setColor(v.startsWith('#') ? v : '#' + v); }
      else if (a === 'emoji') { const m = /<a?:\w+:(\d+)>/.exec(v); await role.setIcon(m ? `https://cdn.discordapp.com/emojis/${m[1]}.png` : v); }
      await i.reply(eph('تم التعديل.'));
    } catch { await i.reply(eph('ما قدرت أعدل (الايموجي يحتاج بوست لفل 2).')); }
    return true;
  }
  if (i.isUserSelectMenu() && act === 'give') {
    const uid = i.values[0], u = await i.client.users.fetch(uid).catch(() => null);
    if (!u || u.bot || uid === i.user.id) return await i.update(v2('اختيار غير صالح.')), true;
    const ok = await u.send(card(`**${i.user.tag}** يدعوك لرتبته **${role.name}** في ${i.guild.name}`, { rows: [row(btn(`cr:acc:${i.guildId}:${roleId}`, 'قبول', 'accept'), btn(`cr:dec:${i.guildId}:${roleId}`, 'رفض', 'decline'))] })).then(() => true).catch(() => false);
    await i.update(v2(ok ? `تم إرسال الدعوة إلى <@${uid}>` : 'ما قدرت أرسل له خاص.')); return true;
  }
  if (i.isUserSelectMenu() && act === 'take') {
    const m = await getMember(i.guild, i.values[0]);
    if (!m || m.id === i.user.id || !m.roles.cache.has(roleId)) return await i.update(v2('الشخص ما عنده الرتبة.')), true;
    await m.roles.remove(role).catch(() => {}); await i.update(v2(`تم سحب الرتبة من <@${m.id}>`)); return true;
  }
  return false;
}
module.exports = { commands, init, interaction };
