const { UserError, idOf, getMember, findRole, findChannel, checkRole, checkHierarchy, usage, log } = require('../utils');

const chanArg = (msg, args) => { const c = findChannel(msg.guild, args[0]); return c ? [c, args.slice(1)] : [msg.channel, args]; };
const setSend = async (msg, args, val, type) => {
  const [c, rest] = chanArg(msg, args);
  await c.permissionOverwrites.edit(msg.guild.roles.everyone, { SendMessages: val }, { reason: `${msg.author.tag}${rest.length ? ' | ' + rest.join(' ') : ''}` })
    .catch(() => { throw new UserError('ما قدرت أعدل الروم، تأكد من صلاحياتي.'); });
  log(msg, type, c.id, rest.join(' '));
};

module.exports = [
  { name: 'lock', aliases: ['قفل'], category: 'channels', run: ({ msg, args }) => setSend(msg, args, false, 'lock') },
  { name: 'ochat', aliases: ['unlock', 'فتح'], category: 'channels', run: ({ msg, args }) => setSend(msg, args, null, 'unlock') },
  { name: 'rename', aliases: ['اسم-روم', 'تغيير-اسم-روم'], category: 'channels', async run({ msg, args, g }) {
    const [c, rest] = chanArg(msg, args);
    if (!rest.length) throw usage(g, 'rename [#الروم] <الاسم الجديد>');
    await c.setName(rest.join(' ')).catch(() => { throw new UserError('ما قدرت أغير اسم الروم.'); });
  } },
  { name: 'addrole', aliases: ['اعطاء-رتبة', 'رتبة'], category: 'roles', async run({ msg, args, g }) {
    const id = idOf(args[0]), role = findRole(msg.guild, args.slice(1).join(' '));
    if (!id || !role) throw usage(g, 'addrole <@العضو> <الرتبة>');
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    checkRole(msg, role);
    await m.roles.add(role).catch(() => { throw new UserError('ما قدرت أعطيه الرتبة.'); });
    log(msg, 'roleAdd', id, role.name, { roleId: role.id });
  } },
  { name: 'removerole', aliases: ['سحب-رتبة', 'سحب'], category: 'roles', async run({ msg, args, g }) {
    const id = idOf(args[0]), role = findRole(msg.guild, args.slice(1).join(' '));
    if (!id || !role) throw usage(g, 'removerole <@العضو> <الرتبة>');
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    checkRole(msg, role);
    await m.roles.remove(role).catch(() => { throw new UserError('ما قدرت أسحب الرتبة.'); });
    log(msg, 'roleRemove', id, role.name, { roleId: role.id });
  } },
  { name: 'createrole', aliases: ['انشاء-رتبة'], category: 'roles', async run({ msg, args, g }) {
    const name = args.join(' '); if (!name) throw usage(g, 'createrole <اسم الرتبة>');
    await msg.guild.roles.create({ name, reason: msg.author.tag }).catch(() => { throw new UserError('ما قدرت أنشئ الرتبة.'); });
  } },
  { name: 'deleterole', aliases: ['حذف-رتبة'], category: 'roles', async run({ msg, args, g }) {
    const role = findRole(msg.guild, args.join(' ')); if (!role) throw usage(g, 'deleterole <الرتبة>');
    checkRole(msg, role);
    await role.delete(msg.author.tag).catch(() => { throw new UserError('ما قدرت أحذف الرتبة.'); });
  } },
  { name: 'clear', aliases: ['مسح', 'مسح-رسايل', 'clean'], category: 'messages', async run({ msg, args, g }) {
    const n = Math.min(+args[0], 100); if (!n || n < 1) throw usage(g, 'clear <العدد 1-100> [@العضو]');
    const uid = idOf(args[1]);
    let list = (await msg.channel.messages.fetch({ limit: 100 })).filter(m => m.id !== msg.id);
    if (uid) list = list.filter(m => m.author.id === uid);
    const del = await msg.channel.bulkDelete([...list.values()].slice(0, n), true).catch(() => { throw new UserError('ما قدرت أمسح الرسائل.'); });
    if (!del.size) throw new UserError('ما لقيت رسائل أقدر أمسحها (الأقدم من ١٤ يوم ما تنمسح).');
  } },
  { name: 'vkick', aliases: ['طرد-فويس'], category: 'voice', async run({ msg, args, g }) {
    const m = await vmember(msg, args, g, 'vkick <@العضو>');
    await m.voice.disconnect(msg.author.tag).catch(() => { throw new UserError('ما قدرت أطرده من الفويس.'); });
  } },
  { name: 'vmute', aliases: ['ميوت-فويس'], category: 'voice', async run({ msg, args, g }) {
    const m = await vmember(msg, args, g, 'vmute <@العضو>');
    await m.voice.setMute(!m.voice.serverMute, msg.author.tag).catch(() => { throw new UserError('ما قدرت أعدل الميوت.'); });
  } },
  { name: 'vdeafen', aliases: ['دفن-فويس', 'دفن'], category: 'voice', async run({ msg, args, g }) {
    const m = await vmember(msg, args, g, 'vdeafen <@العضو>');
    await m.voice.setDeaf(!m.voice.serverDeaf, msg.author.tag).catch(() => { throw new UserError('ما قدرت أعدل الدفن.'); });
  } },
  { name: 'vpull', aliases: ['سحب-فويس'], category: 'voice', async run({ msg, args, g }) {
    const m = await vmember(msg, args, g, 'vpull <@العضو>');
    const ch = msg.member.voice.channel; if (!ch) throw new UserError('لازم تكون داخل روم صوتي.');
    await m.voice.setChannel(ch, msg.author.tag).catch(() => { throw new UserError('ما قدرت أسحبه.'); });
  } },
];

async function vmember(msg, args, g, u) {
  const id = idOf(args[0]); if (!id) throw usage(g, u);
  const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
  if (!m.voice.channelId) throw new UserError('العضو مو داخل روم صوتي.');
  checkHierarchy(msg, m);
  return m;
}
