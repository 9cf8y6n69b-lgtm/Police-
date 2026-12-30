// امر الخريطه: ايمبيد + ازرار متداخلة + صفحات + رتب، وكله يتعدل من داخل ديسكورد
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, SlashCommandBuilder, ChannelType,
  MessageFlags, PermissionFlagsBits,
} = require('discord.js');
const db = require('./core')('db');

const EPH = MessageFlags.Ephemeral;
const MAX_CHILDREN = 15;
const DANGER = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'BanMembers', 'KickMembers', 'ModerateMembers', 'ManageMessages', 'MentionEveryone'];

const slash = new SlashCommandBuilder().setName('خريطه').setDescription('بناء خريطة السيرفر: ايمبيد وازرار ورتب')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setDMPermission(false);

function store(guildId) {
  const g = db.guild(guildId);
  g.guide ||= { seq: 0, posts: [], nodes: { root: { label: 'الرئيسية', title: 'خريطة السيرفر', pages: ['اكتب هنا اللي تبيه'], buttons: [] } } };
  return g.guide;
}

const row = (...c) => new ActionRowBuilder().addComponents(...c);
function button(id, label, { emoji, disabled, style = ButtonStyle.Secondary } = {}) {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(!!disabled);
  if (emoji) b.setEmoji(emoji);
  return b;
}
const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const clamp = (node, page) => Math.min(Math.max(Number(page) || 0, 0), node.pages.length - 1);

function embed(node, page) {
  const e = new EmbedBuilder().setColor(0x2b2d31).setDescription(node.pages[page] || '-');
  if (node.title) e.setTitle(node.title);
  if (node.image) e.setImage(node.image);
  return e;
}

/* ---------- العرض للأعضاء ---------- */
function view(g, id, page = 0, { back = true } = {}) {
  const node = g.nodes[id];
  page = clamp(node, page);
  const rows = [];
  const kids = node.buttons.filter(k => g.nodes[k]);
  if (kids.length && node.asList) {
    rows.push(row(new StringSelectMenuBuilder().setCustomId(`mp:s:${id}`).setPlaceholder('اختر القسم اللي تبيه')
      .addOptions(kids.map(k => ({ label: g.nodes[k].label, value: k, ...(g.nodes[k].emoji ? { emoji: g.nodes[k].emoji } : {}) })))));
  } else {
    for (const group of chunk(kids, 5)) rows.push(row(...group.map(k => button(`mp:v:${k}:0:open`, g.nodes[k].label, { emoji: g.nodes[k].emoji }))));
  }
  const extra = [];
  if (node.role) extra.push(button(`mp:r:${id}`, 'أخذ / إزالة الرتبة', { style: ButtonStyle.Success }));
  if (back && id !== 'root' && g.nodes[node.parent]) extra.push(button(`mp:v:${node.parent}:0:up`, 'رجوع'));
  if (extra.length) rows.push(row(...extra));
  if (node.pages.length > 1) {
    rows.push(row(
      button(`mp:v:${id}:${page - 1}:prev`, 'السابق', { disabled: page === 0 }),
      button('mp:noop', `${page + 1}/${node.pages.length}`, { disabled: true }),
      button(`mp:v:${id}:${page + 1}:next`, 'التالي', { disabled: page === node.pages.length - 1 }),
    ));
  }
  return { embeds: [embed(node, page)], components: rows };
}

/* ---------- المحرر ---------- */
function editor(g, id, page = 0, { note = '', confirm = false } = {}) {
  const node = g.nodes[id];
  page = clamp(node, page);
  const kids = node.buttons.filter(k => g.nodes[k]);
  const info = [
    `الأزرار: ${kids.map(k => g.nodes[k].label).join('، ') || 'ما فيه'}`,
    `الصفحة: ${page + 1}/${node.pages.length}`,
    node.role ? `الرتبة: <@&${node.role}>` : '',
  ].filter(Boolean).join('\n');
  const rows = [];
  if (kids.length) {
    rows.push(row(new StringSelectMenuBuilder().setCustomId(`mp:e:go:${id}`).setPlaceholder('ادخل على زر عشان تعدله')
      .addOptions(kids.map(k => ({ label: g.nodes[k].label, value: k })))));
  }
  const c = (action, label, opts) => button(`mp:e:${action}:${id}:${page}`, label, opts);
  rows.push(row(
    c('text', 'تعديل الكلام'), c('newpage', 'صفحة جديدة'), c('delpage', 'حذف الصفحة', { disabled: node.pages.length === 1 }),
    c('prev', '◀', { disabled: page === 0 }), c('next', '▶', { disabled: page === node.pages.length - 1 }),
  ));
  const tools = [c('add', 'إضافة زر', { disabled: kids.length >= MAX_CHILDREN, style: ButtonStyle.Success }), c('list', node.asList ? 'خلها أزرار' : 'خلها قائمة')];
  if (id !== 'root') tools.push(c('name', 'اسم الزر'), c('del', confirm ? 'تأكيد الحذف' : 'حذف الزر', { style: ButtonStyle.Danger }), c('up', 'رجوع'));
  rows.push(row(...tools));
  if (id === 'root') {
    rows.push(row(new ChannelSelectMenuBuilder().setCustomId('mp:e:publish:root').setPlaceholder('انشر الخريطة في روم')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)));
  } else {
    const sel = new RoleSelectMenuBuilder().setCustomId(`mp:e:role:${id}:${page}`).setPlaceholder('رتبة لهذا الزر (اختياري)').setMinValues(0).setMaxValues(1);
    if (node.role) sel.setDefaultRoles(node.role);
    rows.push(row(sel));
  }
  return {
    content: `**محرر الخريطة › ${node.label}**${note ? `\n${note}` : ''}\n${info}`,
    embeds: [embed(node, page)], components: rows, allowedMentions: { parse: [] },
  };
}

function input(cid, label, { value, long, required = true, max }) {
  const t = new TextInputBuilder().setCustomId(cid).setLabel(label).setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(required).setMaxLength(max);
  if (value) t.setValue(value);
  return row(t);
}
const modal = (cid, title, ...rows) => new ModalBuilder().setCustomId(cid).setTitle(title).addComponents(...rows);

const validEmoji = s => /^<a?:\w+:\d{15,20}>$/.test(s) || /^(\p{Extended_Pictographic}(\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)$/u.test(s);

// يحدث الرسائل المنشورة بعد أي تعديل
async function refresh(guild, g) {
  const alive = [];
  for (const p of g.posts) {
    try {
      const ch = await guild.channels.fetch(p.channelId);
      const m = await ch.messages.fetch(p.messageId);
      await m.edit(view(g, 'root'));
      alive.push(p);
    } catch (e) {
      if (![10003, 10008].includes(e.code)) { alive.push(p); console.error('[guide]', e.message); }
    }
  }
  g.posts = alive; db.save();
}

function remove(g, id) {
  for (const k of g.nodes[id]?.buttons || []) remove(g, k);
  delete g.nodes[id];
}

function roleProblem(guild, member, role) {
  if (!role || role.id === guild.id || role.managed) return 'هذي الرتبة ما تنفع.';
  if (role.position >= guild.members.me.roles.highest.position) return 'رتبة البوت لازم تكون فوق هذي الرتبة.';
  if (DANGER.some(p => role.permissions.has(PermissionFlagsBits[p]))) return 'هذي رتبة فيها صلاحيات إدارية، ما تنفع بزر.';
  if (member && guild.ownerId !== member.id && role.position >= member.roles.highest.position) return 'ما تقدر تحط رتبة أعلى من رتبتك أو مثلها.';
  return null;
}

const say = (i, content) => i.reply({ content, flags: EPH, allowedMentions: { parse: [] } });
const isPrivate = i => !!i.message?.flags?.has(EPH);
const show = (i, payload) => (isPrivate(i) ? i.update(payload) : i.reply({ ...payload, flags: EPH }));

function open(i) {
  if (!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return say(i, 'ما عندك صلاحية.');
  return i.reply({ ...editor(store(i.guildId), 'root'), flags: EPH });
}

// -خريطه بالبريفكس: يطلع زر يفتح المحرر
async function onMessage(msg) {
  if (msg.author.bot || !msg.guild || !msg.member?.permissions.has(PermissionFlagsBits.ManageGuild)) return;
  const prefix = require('./commands')('prefix').prefixOf(msg.guildId);
  if (![`${prefix}خريطه`, `${prefix}خريطة`].includes(msg.content.trim())) return;
  await msg.reply({ components: [row(button('mp:open', 'فتح محرر الخريطة'))], allowedMentions: { repliedUser: false } });
}

async function handle(i) {
  const parts = i.customId.split(':');
  const [, kind] = parts;
  if (kind === 'open') return open(i);
  const g = store(i.guildId);

  if (kind === 'v' || kind === 's') {
    const id = kind === 's' ? i.values[0] : parts[2];
    if (!g.nodes[id]) return say(i, 'هذا الزر انحذف.');
    return show(i, view(g, id, kind === 's' ? 0 : parts[3]));
  }

  if (kind === 'r') {
    const node = g.nodes[parts[2]];
    const role = node?.role && i.guild.roles.cache.get(node.role);
    const problem = roleProblem(i.guild, null, role);
    if (problem) return say(i, problem);
    const has = i.member.roles.cache.has(role.id);
    try { await (has ? i.member.roles.remove(role) : i.member.roles.add(role)); } catch { return say(i, 'ما قدرت أعدل رتبتك، تأكد من صلاحيات البوت.'); }
    return say(i, has ? `انشالت منك رتبة <@&${role.id}>` : `أخذت رتبة <@&${role.id}>`);
  }

  // من هنا تعديل، للإدارة فقط
  if (!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)) return say(i, 'ما عندك صلاحية.');
  const [, , action, id] = parts;
  const node = g.nodes[id];
  if (!node) return say(i, 'هذا الزر انحذف، افتح المحرر من جديد.');
  let page = clamp(node, parts[4]);
  const done = async (nid, npage, opts) => {
    db.save();
    await i.update(editor(g, nid, npage, opts));
    await refresh(i.guild, g);
  };

  if (kind === 'm') {
    const get = f => i.fields.getTextInputValue(f).trim();
    if (action === 'text') {
      const image = get('image');
      if (image && !/^https:\/\/\S+$/.test(image)) return say(i, 'رابط الصورة لازم يبدأ بـ https://');
      node.title = get('title'); node.pages[page] = get('body'); node.image = image;
      return done(id, page);
    }
    const label = get('label'), emoji = get('emoji');
    if (!label) return say(i, 'اكتب اسم الزر.');
    if (emoji && !validEmoji(emoji)) return say(i, 'الإيموجي غير صحيح.');
    if (action === 'name') { node.label = label; node.emoji = emoji; return done(id, page); }
    if (node.buttons.length >= MAX_CHILDREN) return say(i, `أقصى عدد ${MAX_CHILDREN} زر.`);
    const nid = `n${++g.seq}`;
    g.nodes[nid] = { label, emoji, title: label, pages: [get('body')], buttons: [], parent: id };
    node.buttons.push(nid);
    return done(nid, 0, { note: 'انضاف الزر. تقدر تضيف تحته أزرار أو صفحات أو رتبة.' });
  }

  if (action === 'go') return i.update(editor(g, i.values[0]));
  if (action === 'up') return i.update(editor(g, node.parent));
  if (action === 'prev') return i.update(editor(g, id, page - 1));
  if (action === 'next') return i.update(editor(g, id, page + 1));
  if (action === 'text') {
    return i.showModal(modal(`mp:m:text:${id}:${page}`, 'تعديل الكلام',
      input('title', 'العنوان', { value: node.title, required: false, max: 256 }),
      input('body', 'الكلام', { value: node.pages[page], long: true, max: 4000 }),
      input('image', 'رابط صورة (اختياري)', { value: node.image, required: false, max: 500 })));
  }
  if (action === 'add' || action === 'name') {
    const own = action === 'name' ? node : {};
    const rows = [
      input('label', 'اسم الزر', { value: own.label, max: 80 }),
      input('emoji', 'إيموجي (اختياري)', { value: own.emoji, required: false, max: 80 }),
    ];
    if (action === 'add') rows.push(input('body', 'الشرح اللي يطلع لما ينضغط', { long: true, max: 4000 }));
    return i.showModal(modal(`mp:m:${action}:${id}:${page}`, action === 'add' ? 'زر جديد' : 'اسم الزر', ...rows));
  }
  if (action === 'newpage') {
    if (node.pages.length >= 25) return say(i, 'أقصى عدد 25 صفحة.');
    node.pages.splice(page + 1, 0, 'صفحة جديدة، اضغط "تعديل الكلام"');
    return done(id, page + 1);
  }
  if (action === 'delpage') {
    if (node.pages.length > 1) node.pages.splice(page, 1);
    return done(id, page);
  }
  if (action === 'list') { node.asList = !node.asList; return done(id, page); }
  if (action === 'del') {
    if (i.component.label !== 'تأكيد الحذف') return i.update(editor(g, id, page, { confirm: true, note: 'بينحذف الزر وكل اللي تحته. اضغط "تأكيد الحذف".' }));
    const parent = node.parent;
    g.nodes[parent].buttons = g.nodes[parent].buttons.filter(k => k !== id);
    remove(g, id);
    return done(parent, 0);
  }
  if (action === 'role') {
    const roleId = i.values[0];
    if (roleId) {
      const problem = roleProblem(i.guild, i.member, i.guild.roles.cache.get(roleId));
      if (problem) return i.update(editor(g, id, page, { note: problem }));
      node.role = roleId;
    } else delete node.role;
    return done(id, page);
  }
  if (action === 'publish') {
    const ch = await i.guild.channels.fetch(i.values[0]);
    let sent;
    try { sent = await ch.send(view(g, 'root')); } catch { return say(i, 'ما قدرت أرسل في هذا الروم.'); }
    g.posts = [...g.posts, { channelId: ch.id, messageId: sent.id }].slice(-10);
    db.save();
    return i.update(editor(g, 'root', 0, { note: `انتشرت في <#${ch.id}>` }));
  }
}

module.exports = { slash, open, handle, onMessage, store, view, editor };
