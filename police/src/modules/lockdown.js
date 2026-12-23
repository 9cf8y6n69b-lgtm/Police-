const db = require('../db');
const { UserError, usage, getMember, idOf, findRole, parseDuration, fmtDur, checkHierarchy, applyOverwrite, dm, send, log, isHigh } = require('../utils');
const { PermissionFlagsBits: P } = require('discord.js');

const BL_DENY = { ViewChannel: false, Connect: false, SendMessages: false };
const roleOf = (guild, id) => guild.roles.cache.get(id);

const commands = [
  // ---------- البلاك ليست ----------
  { name: 'setblacklist', aliases: ['تجهيز-بلاك-ليست'], category: 'settings', async run({ msg, args, g }) {
    let role = findRole(msg.guild, args.join(' ')) || roleOf(msg.guild, g.blacklist.role);
    if (!role) role = await msg.guild.roles.create({ name: 'Blacklist', permissions: [], reason: 'نظام البلاك ليست' });
    g.blacklist.role = role.id; db.save();
    await applyOverwrite(msg.guild, role, BL_DENY);
  } },
  { name: 'blacklist', aliases: ['بلاك-ليست', 'بلاك'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); const role = roleOf(msg.guild, g.blacklist.role);
    if (!id) throw usage(g, 'blacklist <@العضو> [السبب]');
    if (!role) throw new UserError(`جهز الرتبة أول بالأمر ${g.prefix}setblacklist`);
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    if (g.blacklist.exemptUsers.includes(id) || m.roles.cache.some(r => g.blacklist.exemptRoles.includes(r.id))) throw new UserError('العضو معفي من البلاك ليست.');
    checkHierarchy(msg, m);
    if (!g.blacklist.list.includes(id)) g.blacklist.list.push(id); db.save();
    await m.roles.add(role).catch(() => { throw new UserError('ما قدرت أعطيه رتبة البلاك ليست.'); });
    if (m.voice.channelId) m.voice.disconnect().catch(() => {});
    dm(m.user, `تم إضافتك للبلاك ليست في **${msg.guild.name}**${args[1] ? `\nالسبب: ${args.slice(1).join(' ')}` : ''}`);
    log(msg, 'blacklist', id, args.slice(1).join(' '));
  } },
  { name: 'unblacklist', aliases: ['فك-بلاك-ليست', 'فك-بلاك'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, 'unblacklist <@العضو>');
    if (!g.blacklist.list.includes(id)) throw new UserError('العضو مو في البلاك ليست.');
    g.blacklist.list = g.blacklist.list.filter(x => x !== id); db.save();
    const m = await getMember(msg.guild, id); if (m && g.blacklist.role) await m.roles.remove(g.blacklist.role).catch(() => {});
  } },
  { name: 'blexempt', aliases: ['اعفاء-بلاك-ليست'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]), r = findRole(msg.guild, args.join(' '));
    const tog = (a, v) => { const i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); };
    if (id) tog(g.blacklist.exemptUsers, id); else if (r) tog(g.blacklist.exemptRoles, r.id); else throw usage(g, 'blexempt <@عضو | رتبة>   (مرة تضيف ومرة تحذف)');
    db.save();
  } },
  // ---------- السجن ----------
  { name: 'setprison', aliases: ['تجهيز-السجن'], category: 'settings', async run({ msg, args, g }) {
    const vc = msg.guild.channels.cache.get((args[0] || '').replace(/[<#>]/g, ''));
    if (!vc?.isVoiceBased()) throw usage(g, 'setprison <#روم صوتي للسجن>');
    let role = roleOf(msg.guild, g.prison.role) || await msg.guild.roles.create({ name: 'Prison', permissions: [], reason: 'نظام السجن' });
    g.prison.role = role.id; g.prison.voice = vc.id; db.save();
    await applyOverwrite(msg.guild, role, { ViewChannel: false, Connect: false, SendMessages: false }, [vc.id]);
    await vc.permissionOverwrites.edit(role, { ViewChannel: true, Connect: true, Speak: false, Stream: false });
  } },
  { name: 'prison', aliases: ['سجن'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]), ms = parseDuration(args[1]), reason = args.slice(2).join(' ') || 'بدون سبب';
    const role = roleOf(msg.guild, g.prison.role), vc = msg.guild.channels.cache.get(g.prison.voice);
    if (!id || !ms) throw usage(g, 'prison <@العضو> <المدة 30m/2h/1d> [السبب]');
    if (!role || !vc) throw new UserError(`جهز السجن أول بالأمر ${g.prefix}setprison`);
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    checkHierarchy(msg, m);
    g.prison.jailed[id] = { left: ms, reason, last: Date.now() }; db.save();
    await m.roles.add(role).catch(() => { throw new UserError('ما قدرت أعطيه رتبة السجن.'); });
    if (m.voice.channelId) m.voice.setChannel(vc).catch(() => {});
    dm(m.user, `تم سجنك في **${msg.guild.name}** لمدة ${fmtDur(ms)}\nالسبب: ${reason}\nادخل الروم الصوتي للسجن، والمدة تنحسب فقط وأنت فيه.`);
    log(msg, 'prison', id, reason);
  } },
  { name: 'unprison', aliases: ['فك-سجن'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id || !g.prison.jailed[id]) throw new UserError('العضو مو مسجون.');
    await release(msg.guild, g, id);
  } },
  { name: 'prisoners', aliases: ['المسجونين'], category: 'admin', async run({ msg, g }) {
    const e = Object.entries(g.prison.jailed); if (!e.length) throw new UserError('ما فيه مسجونين.');
    await send(msg, '### المسجونين\n' + e.map(([u, j]) => `<@${u}> — باقي ${fmtDur(j.left)} — ${j.reason}`).join('\n')); return { silent: true };
  } },
];

async function release(guild, g, id) {
  delete g.prison.jailed[id]; db.save();
  const m = await getMember(guild, id);
  if (m && g.prison.role) { await m.roles.remove(g.prison.role).catch(() => {}); dm(m.user, `انتهت مدة سجنك في **${guild.name}**.`); }
}

function init(client) {
  // رومات جديدة تنخفي عن البلاك ليست والسجن
  client.on('channelCreate', async c => {
    if (!c.guild || c.isThread()) return; const g = db.guild(c.guild.id);
    for (const id of [g.blacklist.role, g.prison.role]) { const r = id && c.guild.roles.cache.get(id); if (r) await c.permissionOverwrites.edit(r, BL_DENY).catch(() => {}); }
  });
  // رجوع الرتبة اذا طلع ودخل او انسحبت بالغلط
  const reapply = async m => {
    const g = db.guild(m.guild.id);
    if (g.blacklist.list.includes(m.id) && g.blacklist.role && !m.roles.cache.has(g.blacklist.role)) await m.roles.add(g.blacklist.role).catch(() => {});
    if (g.prison.jailed[m.id] && g.prison.role && !m.roles.cache.has(g.prison.role)) await m.roles.add(g.prison.role).catch(() => {});
  };
  client.on('guildMemberAdd', reapply);
  client.on('guildMemberUpdate', (o, n) => reapply(n));
  client.on('voiceStateUpdate', (o, n) => {
    const g = db.guild(n.guild.id);
    if (n.channelId && g.blacklist.list.includes(n.id)) n.disconnect().catch(() => {});
    if (g.prison.jailed[n.id]) g.prison.jailed[n.id].last = Date.now(); // لا يحسب وقت خارج الروم
  });
  // مؤقت السجن: يحسب فقط وهو داخل روم السجن
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      const g = db.guild(guild.id); let dirty = false;
      for (const [id, j] of Object.entries(g.prison.jailed)) {
        const now = Date.now(), inside = guild.voiceStates.cache.get(id)?.channelId === g.prison.voice;
        if (inside) { j.left -= now - j.last; dirty = true; }
        j.last = now;
        if (j.left <= 0) await release(guild, g, id);
      }
      if (dirty) db.save();
    }
  }, 10000).unref();
}
module.exports = { commands, init };
