// أوامر الرومات
const db = require('../db');
const { UserError, usage, findChannel, parseDuration, card, send, react, icon } = require('../utils');

const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');
const toggle = (a, v) => { const i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); return i < 0; };
const chan = (msg, args) => findChannel(msg.guild, args[0]) || msg.channel;
const say = async (msg, t) => { await send(msg, t); return { silent: true }; };
const setting = key => async ({ msg, args, g }) => {
  const c = chan(msg, args), on = toggle(g.rooms[key], c.id); db.save();
  return say(msg, `${on ? 'تم التفعيل' : 'تم الإيقاف'} في <#${c.id}>`);
};
const view = async (ch, role, val) => ch.permissionOverwrites.edit(role, { ViewChannel: val });
const many = val => async ({ msg, args, g }) => {
  const list = args.map(a => findChannel(msg.guild, a)).filter(Boolean);
  if (!list.length) throw usage(g, `${val === false ? 'mhide' : 'mshow'} #شات #شات`);
  for (const c of list) await view(c, msg.guild.roles.everyone, val).catch(() => { throw new UserError('ما قدرت أعدل أحد الرومات.'); });
};
const delReply = (g, i) => {
  if (i < 0 || !g.autoreplies[i]) throw new UserError('الرد غير موجود. شوف القائمة بالأمر autoreply list');
  g.autoreplies.splice(i, 1); db.save();
};

const list = [
  ['hide', ['اخفاء'], async ({ msg, args }) => { await view(chan(msg, args), msg.guild.roles.everyone, false); }],
  ['show', ['اظهار'], async ({ msg, args }) => { await view(chan(msg, args), msg.guild.roles.everyone, null); }],
  ['hideall', ['اخفاء-الكل'], async ({ msg, g }) => {
    for (const c of msg.guild.channels.cache.filter(c => !c.isThread()).values()) await view(c, msg.guild.roles.everyone, false).catch(() => {});
  }],
  ['mhide', [], many(false)],
  ['mshow', [], many(null)],
  ['line', ['خط'], async ({ msg, g }) => { await msg.channel.send({ files: [require('./automation').lineFile(g)] }); msg.delete().catch(() => {}); return { silent: true }; }],
  ['cline', [], async ({ msg, args, g }) => {
    const c = chan(msg, args); g.autoline.channels = g.autoline.channels.filter(x => x !== c.id); db.save();
  }],
  ['dautoreply', [], async ({ args, g }) => delReply(g, g.autoreplies.findIndex(a => a.t === args.join(' ')))],
  ['dreply', [], async ({ args, g }) => delReply(g, Number(args[0]) - 1)],
  ['setrchat', [], setting('rchat')],
  ['dltrchat', [], async ({ msg, args, g }) => { const c = chan(msg, args); g.rooms.rchat = g.rooms.rchat.filter(x => x !== c.id); db.save(); }],
  ['setpic', [], setting('pic')],
  ['avtchats', [], setting('avt')],
  ['avtclear', [], async ({ g }) => { g.rooms.avt = []; db.save(); }],
  ['feedrate', [], setting('feed')],
  ['feel', [], setting('feel')],
  ['absrooms', [], setting('abs')],
  ['setclear', [], async ({ msg, args, g }) => {
    const c = chan(msg, args), v = args[findChannel(msg.guild, args[0]) ? 1 : 0], ms = parseDuration(v);
    if (v === 'off') delete g.rooms.clear[c.id];
    else if (ms && ms <= 864e5) g.rooms.clear[c.id] = ms;
    else throw usage(g, 'setclear [#شات] <10s / 5m / off>');
    db.save();
  }],
  ['setecolor', [], async ({ args, g }) => {
    if (!/^#?[0-9a-f]{6}$/i.test(args[0] || '')) throw usage(g, 'setecolor #ff0000');
    g.color = '#' + args[0].replace('#', ''); db.save();
  }],
  ['embed', ['امبيد'], async ({ msg, args, g }) => {
    const c = findChannel(msg.guild, args[0]), text = args.slice(c ? 1 : 0).join(' ');
    if (!text) throw usage(g, 'embed [#شات] <الكلام>');
    const p = card(text);
    if (g.color) p.components[0].setAccentColor(parseInt(g.color.slice(1), 16));
    await (c || msg.channel).send(p);
    return { silent: true };
  }],
];
const commands = list.map(([name, aliases, run]) => ({ name, aliases, run, category: 'channels', noSlash: true }));

function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.bot || !msg.member) return;
    const g = db.guild(msg.guildId), r = g.rooms, id = msg.channelId;
    if (msg.content.startsWith(g.prefix)) return;
    const img = msg.attachments.some(isImg);
    if ((r.pic.includes(id) || r.avt.includes(id)) && !img && !msg.member.permissions.has('Administrator')) return msg.delete().catch(() => {});
    if (r.avt.includes(id) && !g.autoline.channels.includes(id)) msg.channel.send({ files: [require('./automation').lineFile(g)] }).catch(() => {});
    if (r.feed.includes(id)) await react(msg, 'star');
    if (r.abs.includes(id)) for (const e of ['accept', 'decline']) await react(msg, e);
    // روم القصايد: البوت يعيد القصيدة ببطاقة مرتبة باسم كاتبها ثم الخط
    if (r.feel.includes(id) && msg.content && msg.content.length <= 3500 && !msg.attachments.size) {
      const p = card(`### ${icon('pen')} قصيدة\n${msg.content}\n\n-# بقلم <@${msg.author.id}>`);
      if (g.color) p.components[0].setAccentColor(parseInt(g.color.slice(1), 16));
      const sent = await msg.channel.send(p).catch(() => null);
      if (sent) {
        msg.delete().catch(() => {});
        await react(sent, 'heart');
        await msg.channel.send({ files: [require('./automation').lineFile(g)] }).catch(() => {});
      }
    }
    if (r.clear[id]) setTimeout(() => msg.delete().catch(() => {}), r.clear[id]);
  });
}
module.exports = { commands, init };
