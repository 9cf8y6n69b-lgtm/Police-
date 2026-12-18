const { UserError, idOf, getMember, checkHierarchy, parseDuration, dm, usage, log, send } = require('../utils');
const db = require('../db');
const A = 'admin';

async function target(msg, g, args, u, needReason = true) {
  const id = idOf(args[0]); const reason = args.slice(1).join(' ');
  if (!id) throw usage(g, u);
  return { id, reason: reason || 'بدون سبب', m: await getMember(msg.guild, id) };
}
const listWarns = (g, uid) => g.warns.filter(w => w.user === uid);
async function syncWarnRole(g, guild, uid) {
  if (!g.warnRole || listWarns(g, uid).length) return;
  const m = await getMember(guild, uid); if (m) m.roles.remove(g.warnRole).catch(() => {});
}

module.exports = [
  { name: 'ban', aliases: ['باند', 'حظر'], category: A, async run({ msg, args, g }) {
    const { id, reason, m } = await target(msg, g, args, 'ban <@العضو/ID> [السبب]');
    if (m) checkHierarchy(msg, m);
    else if (!(await msg.client.users.fetch(id).catch(() => null))) throw new UserError('ما لقيت العضو.');
    if (m) await dm(m.user, `تم حظرك من **${msg.guild.name}**\nالسبب: ${reason}`);
    await msg.guild.members.ban(id, { reason: `${msg.author.tag} | ${reason}` }).catch(() => { throw new UserError('ما قدرت أحظره، تأكد من صلاحياتي.'); });
    log(msg, 'ban', id, reason);
  } },
  { name: 'unban', aliases: ['فك-باند', 'فكباند'], category: A, async run({ msg, args, g }) {
    const { id, reason } = await target(msg, g, args, 'unban <ID> [السبب]');
    if (!(await msg.guild.bans.fetch(id).catch(() => null))) throw new UserError('العضو مو محظور.');
    await msg.guild.members.unban(id, `${msg.author.tag} | ${reason}`);
    log(msg, 'unban', id, reason);
  } },
  { name: 'timeout', aliases: ['تايم', 'تايمأوت', 'تايم-اوت'], category: A, async run({ msg, args, g }) {
    const id = idOf(args[0]), ms = parseDuration(args[1]), reason = args.slice(2).join(' ') || 'بدون سبب';
    if (!id || !ms) throw usage(g, 'timeout <@العضو> <المدة 10m/2h/1d> [السبب]');
    if (ms > 28 * 864e5) throw new UserError('أقصى مدة تايم أوت ٢٨ يوم.');
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    checkHierarchy(msg, m);
    await m.timeout(ms, `${msg.author.tag} | ${reason}`).catch(() => { throw new UserError('ما قدرت أعطيه تايم أوت.'); });
    await dm(m.user, `أخذت تايم أوت في **${msg.guild.name}** لمدة ${args[1]}\nالسبب: ${reason}`);
    log(msg, 'timeout', id, reason, { duration: args[1] });
  } },
  { name: 'untimeout', aliases: ['فك-تايم', 'فكتايم'], category: A, async run({ msg, args, g }) {
    const { id, reason, m } = await target(msg, g, args, 'untimeout <@العضو> [السبب]');
    if (!m) throw new UserError('ما لقيت العضو.');
    await m.timeout(null, `${msg.author.tag} | ${reason}`).catch(() => { throw new UserError('ما قدرت أفك التايم أوت.'); });
    log(msg, 'untimeout', id, reason);
  } },
  { name: 'kick', aliases: ['طرد', 'كيك'], category: A, async run({ msg, args, g }) {
    const { id, reason, m } = await target(msg, g, args, 'kick <@العضو> [السبب]');
    if (!m) throw new UserError('ما لقيت العضو.');
    checkHierarchy(msg, m);
    await dm(m.user, `تم طردك من **${msg.guild.name}**\nالسبب: ${reason}`);
    await m.kick(`${msg.author.tag} | ${reason}`).catch(() => { throw new UserError('ما قدرت أطرده.'); });
    log(msg, 'kick', id, reason);
  } },
  { name: 'warn', aliases: ['تحذير', 'انذار'], category: A, async run({ msg, args, g }) {
    const { id, reason, m } = await target(msg, g, args, 'warn <@العضو> [السبب]');
    if (!m) throw new UserError('ما لقيت العضو.');
    checkHierarchy(msg, m);
    g.warns.push({ n: ++g.warnSeq, user: id, mod: msg.author.id, reason, at: Date.now() });
    if (g.warnRole) await m.roles.add(g.warnRole).catch(() => {});
    db.save();
    await dm(m.user, `وصلك تحذير في **${msg.guild.name}**\nالسبب: ${reason}\nعدد تحذيراتك: ${listWarns(g, id).length}`);
    log(msg, 'warn', id, reason);
  } },
  { name: 'warnings', aliases: ['تحذيرات'], category: A, async run({ msg, args, g }) {
    const id = idOf(args[0]);
    if (id) {
      const w = listWarns(g, id);
      if (!w.length) throw new UserError('العضو ما عنده تحذيرات.');
      await send(msg, `### تحذيرات <@${id}> (${w.length})\n` + w.map(x => `**#${x.n}** — ${x.reason}\nبواسطة <@${x.mod}> • <t:${Math.floor(x.at / 1e3)}:R>`).join('\n\n'));
    } else {
      if (!g.warns.length) throw new UserError('ما فيه تحذيرات في السيرفر.');
      const c = {}; g.warns.forEach(w => c[w.user] = (c[w.user] || 0) + 1);
      await send(msg, `### تحذيرات السيرفر (${g.warns.length})\n` + Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([u, n]) => `<@${u}> — **${n}**`).join('\n'));
    }
    return { silent: true };
  } },
  { name: 'clearwarns', aliases: ['مسح-تحذيرات'], category: A, async run({ msg, args, g }) {
    const id = idOf(args[0]);
    if (args[0] === 'all' || args[0] === 'الكل') { g.warns = []; db.save(); return; }
    if (!id) throw usage(g, 'clearwarns <@العضو | all>');
    if (!listWarns(g, id).length) throw new UserError('العضو ما عنده تحذيرات.');
    g.warns = g.warns.filter(w => w.user !== id); db.save();
    await syncWarnRole(g, msg.guild, id);
  } },
  { name: 'delwarn', aliases: ['مسح-تحذير'], category: A, async run({ msg, args, g }) {
    const n = +args[0]; if (!n) throw usage(g, 'delwarn <رقم التحذير>');
    const w = g.warns.find(x => x.n === n); if (!w) throw new UserError('ما لقيت التحذير.');
    g.warns = g.warns.filter(x => x.n !== n); db.save();
    await syncWarnRole(g, msg.guild, w.user);
  } },
  { name: 'nick', aliases: ['لقب', 'تعديل-اسم'], category: A, async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, 'nick <@العضو> [الاسم الجديد]');
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    checkHierarchy(msg, m);
    await m.setNickname(args.slice(1).join(' ') || null).catch(() => { throw new UserError('ما قدرت أغير الاسم.'); });
  } },
  { name: 'slowmode', aliases: ['سلومود'], category: A, async run({ msg, args, g }) {
    const ms = args[0] === 'off' ? 0 : parseDuration(args[0]);
    if (ms === null || ms > 21600000) throw usage(g, 'slowmode <5s/1m/off>   (الحد الأقصى 6 ساعات)');
    const s = ms / 1000;
    await msg.channel.setRateLimitPerUser(s);
  } },
];
