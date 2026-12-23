const path = require('path'), fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { AttachmentBuilder } = require('discord.js');
const db = require('../db');
const { card, usage, UserError, findChannel, findRole, send } = require('../utils');

const invites = new Map(); // guildId -> Map(code -> uses)
async function cacheInvites(guild) {
  try { const i = await guild.invites.fetch(); invites.set(guild.id, new Map(i.map(x => [x.code, x.uses]))); } catch {}
}
async function findInviter(guild) {
  try {
    const old = invites.get(guild.id) || new Map(), cur = await guild.invites.fetch();
    const used = cur.find(i => i.uses > (old.get(i.code) || 0));
    invites.set(guild.id, new Map(cur.map(x => [x.code, x.uses])));
    return used?.inviter || null;
  } catch { return null; }
}
async function makeImage(user, pos) {
  const bg = await loadImage(fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'welcome.png')));
  const c = createCanvas(bg.width, bg.height), x = c.getContext('2d');
  x.drawImage(bg, 0, 0);
  const res = await fetch(user.displayAvatarURL({ extension: 'png', forceStatic: true, size: 512 }));
  if (!res.ok) throw new Error('avatar http ' + res.status);
  const av = await loadImage(Buffer.from(await res.arrayBuffer())), r = pos.size / 2;
  x.save(); x.beginPath(); x.arc(pos.x, pos.y, r, 0, Math.PI * 2); x.clip();
  x.drawImage(av, pos.x - r, pos.y - r, pos.size, pos.size); x.restore();
  return new AttachmentBuilder(c.toBuffer('image/png'), { name: 'welcome.png' });
}
// رسالة عادية: نص + صورة مرفقة (بدون ايمبيد)
async function sendWelcome(member, inviter, report = false) {
  const g = db.guild(member.guild.id), ch = member.guild.channels.cache.get(g.welcome.channel);
  if (!ch) { if (report) throw new UserError('روم الترحيب غير موجود.'); return; }
  let file = null;
  try { file = await makeImage(member.user, g.welcome.pos); }
  catch (e) { console.error('[welcome] فشل رسم الصورة:', e); if (report) throw new UserError('فشل رسم الصورة: ' + e.message); }
  const text = `**hey : <@${member.id}>\nby : ${inviter ? `<@${inviter.id}>` : 'غير معروف'}\nWelcome server ${member.guild.name}**`;
  await ch.send({ content: text, files: file ? [file] : [], allowedMentions: { users: [member.id, ...(inviter ? [inviter.id] : [])] } })
    .catch(e => { console.error('[welcome] فشل الإرسال:', e); if (report) throw new UserError('ما قدرت أرسل في روم الترحيب: ' + e.message); });
}
const roleOk = (guild, id) => { const r = guild.roles.cache.get(id); return r && !r.managed && r.position < guild.members.me.roles.highest.position; };

const commands = [
  { name: 'setwelcome', aliases: ['ترحيب'], category: 'settings', async run({ msg, args, g }) {
    if (args[0] === 'off') g.welcome.channel = null;
    else { const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'setwelcome <#روم|off>'); g.welcome.channel = c.id; }
    db.save();
  } },
  { name: 'welcomepos', aliases: ['مكان-الصورة'], category: 'settings', async run({ args, g }) {
    const [x, y, s] = args.map(Number);
    if (![x, y, s].every(n => n > 0)) throw usage(g, 'welcomepos <x المركز> <y المركز> <القطر>   (الصورة 1000×606)');
    g.welcome.pos = { x, y, size: s }; db.save();
  } },
  { name: 'testwelcome', aliases: ['تجربة-ترحيب'], category: 'settings', async run({ msg, g }) {
    if (!g.welcome.channel) throw new UserError('حدد روم الترحيب أول.');
    await sendWelcome(msg.member, msg.author, true);
  } },
  { name: 'welcomedm', aliases: ['خاص-الدخول'], category: 'settings', async run({ args, g }) {
    if (!args.length) throw usage(g, 'welcomedm <النص|off>   (المتغيرات: {user} {server})');
    g.welcome.dm = args[0] === 'off' ? '' : args.join(' '); db.save();
  } },
  { name: 'autorole', aliases: ['رتبة-تلقائية'], category: 'settings', async run({ msg, args, g }) {
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'autorole <الرتبة>   (مرة تضيف ومرة تحذف)');
    const a = g.welcome.autoroles, i = a.indexOf(r.id); i < 0 ? a.push(r.id) : a.splice(i, 1); db.save();
  } },
];

function init(client) {
  client.on(require('discord.js').Events.ClientReady, () => client.guilds.cache.forEach(cacheInvites));
  client.on('inviteCreate', i => i.guild && cacheInvites(i.guild));
  client.on('inviteDelete', i => i.guild && cacheInvites(i.guild));
  client.on('guildCreate', cacheInvites);

  client.on('guildMemberRemove', m => {
    if (m.user.bot) return;
    const g = db.guild(m.guild.id), r = m.roles?.cache?.filter(x => x.id !== m.guild.id && !x.managed).map(x => x.id);
    if (r?.length) { g.leftRoles[m.id] = r; db.save(); }
  });
  client.on('guildMemberAdd', async m => {
    const g = db.guild(m.guild.id); if (m.user.bot) return;
    const inviter = await findInviter(m.guild);
    // استرجاع الرتب القديمة + الرتب التلقائية
    const ids = new Set(g.welcome.autoroles);
    if (g.welcome.restore && g.leftRoles[m.id]) { g.leftRoles[m.id].forEach(r => ids.add(r)); delete g.leftRoles[m.id]; db.save(); }
    const add = [...ids].filter(id => roleOk(m.guild, id));
    if (add.length) await m.roles.add(add).catch(() => {});
    if (g.welcome.dm) m.send(card(g.welcome.dm.replace(/{user}/g, `<@${m.id}>`).replace(/{server}/g, m.guild.name))).catch(() => {});
    sendWelcome(m, inviter);
  });
}
module.exports = { commands, init };
