// أوامر السلاش الجديدة: كل أوامر الإدارة، /صلاحيات، /اختصار، /نقاط، /توب، و /help
const {
  SlashCommandBuilder: S, PermissionFlagsBits: P, ChannelType, MessageFlags,
  ActionRowBuilder, StringSelectMenuBuilder,
} = require('discord.js');
const db = require('./core')('db');

const EPH = MessageFlags.Ephemeral;
const ui = () => require('./core')('ui');
const E = n => require('./core')('icons').E(n);
const BRAND = () => require('./core')('config').BRAND;
const box = (body, title) => ui().msg(ui().box({ title, body, footer: BRAND() }), { eph: true });

/* ================= صلاحيات الرتب ================= */
// data.json ← { grants: { 'اسم الأمر': [رتب] } }  (إضافة على صلاحيات ديسكورد، ما تسحب من أحد)
const G = gid => (db.guild(gid).grants ||= {});

const GRANT_GROUPS = [
  ['إدارة الأعضاء', {
    ban: 'باند', unban: 'فك باند', kick: 'طرد', timeout: 'تايم أوت', untimeout: 'فك تايم أوت', warn: 'تحذير', warns: 'عرض التحذيرات',
    jail: 'سجن وإفراج', tempban: 'منع من الرومات المؤقتة', blacklist: 'بلاك ليست', unblacklist: 'فك بلاك ليست', nick: 'تغيير اسم',
    blockimg: 'منع الصور', blockvoice: 'منع الفويس', mute: 'ميوت', unmute: 'فك ميوت',
  }],
  ['الرتب والرومات', {
    addrole: 'إعطاء رتبة', removerole: 'سحب رتبة', images: 'رتبة الصور', here: 'رتبة الهير', live: 'رتبة اللايف',
    lock: 'قفل روم', ochat: 'فتح روم', hide: 'إخفاء شات', show: 'إظهار شات', rename: 'تغيير اسم روم', slowmode: 'سلومود',
    clear: 'مسح رسائل', say: 'كلام بلسان البوت', embed: 'إرسال إمبد',
  }],
  ['الصوت والنقاط', {
    vkick: 'فصل من الفويس', vmute: 'ميوت صوتي', vdeafen: 'دفن', vpull: 'سحب للروم', points: 'إدارة النقاط', top: 'نشر التوب',
    sticky: 'تعليمات الروم', 'خط': 'الخط التلقائي', 'رياكشن': 'الرياكشن التلقائي',
  }],
];
const LABEL = Object.assign({}, ...GRANT_GROUPS.map(g => g[1]));

const granted = (member, key) => !!member && !!G(member.guild.id)[key]?.some(r => member.roles.cache.has(r));

async function outranks(guild, actor, targetId) {
  if (actor.id === guild.ownerId) return true;
  if (targetId === guild.ownerId) return false;
  const t = await guild.members.fetch(targetId).catch(() => null);
  return !t || actor.roles.highest.position > t.roles.highest.position;
}

// أوامر سلاش قديمة تقدر تنعطى لرتبة: الأمر -> صلاحية ديسكورد الأصلية
const NATIVE = {
  ban: P.BanMembers, unban: P.BanMembers, kick: P.KickMembers, timeout: P.ModerateMembers, untimeout: P.ModerateMembers,
  warn: P.ModerateMembers, warns: P.ModerateMembers, jail: P.ModerateMembers, tempban: P.ManageGuild, points: P.ManageGuild,
  top: P.ManageGuild, sticky: P.ManageGuild, 'خط': P.ManageChannels, 'رياكشن': P.ManageChannels,
};
const JAIL_OPEN = ['add', 'release', 'list', 'history'];   // باقي أوامر السجن إعدادات

async function gate(i) {
  const name = i.commandName, need = NATIVE[name];
  if (!need || i.memberPermissions?.has(need)) return true;
  const deny = async t => { await i.reply({ content: t, flags: EPH }); return false; };
  const sub = i.options.getSubcommand(false);
  if (!granted(i.member, name) || (name === 'jail' && !JAIL_OPEN.includes(sub))) return deny('ما عندك صلاحية لهذا الأمر.');
  const target = name === 'unban' ? null : i.options.getUser('user');
  if (target && !(await outranks(i.guild, i.member, target.id))) return deny('ما تقدر على عضو رتبته أعلى منك أو مثلك.');
  return true;
}

const permCmd = new S().setName('صلاحيات').setDescription('تحديد صلاحيات الرتب').setDefaultMemberPermissions(P.Administrator)
  .addSubcommand(s => s.setName('تحديد').setDescription('اختر رتبة وحدد أوامرها').addRoleOption(o => o.setName('الرتبة').setDescription('الرتبة').setRequired(true)))
  .addSubcommand(s => s.setName('عرض').setDescription('عرض صلاحيات الرتب'))
  .addSubcommand(s => s.setName('مسح').setDescription('مسح صلاحيات رتبة').addRoleOption(o => o.setName('الرتبة').setDescription('الرتبة').setRequired(true)));

const rolePerms = (gid, rid) => Object.keys(G(gid)).filter(k => G(gid)[k].includes(rid));

// القوائم = الثابتة + باقي أوامر الإدارة (كل ٢٥ في قائمة). perm ما ينعطى عشان ما أحد يرفع صلاحياته بنفسه
const NO_GRANT = new Set(['perm', 'alias', 'unalias', 'aliases']);
const PAGE = 3;
function grantGroups(client) {
  const more = new Map();
  for (const c of client.commands.values()) {
    if (c.public || NO_GRANT.has(c.name) || LABEL[c.name]) continue;
    const [group, ar] = POLICE[c.name] || ['متفرقة', c.name];
    if (!more.has(group)) more.set(group, []);
    more.get(group).push([c.name, ar]);
  }
  const out = [...GRANT_GROUPS];
  for (const [group, list] of more) {
    for (let k = 0; k < list.length; k += 25) out.push([`${GROUP_DESC[group] || group}${k ? ` ${k / 25 + 1}` : ''}`, Object.fromEntries(list.slice(k, k + 25))]);
  }
  return out;
}
const labelsOf = client => Object.assign({}, ...grantGroups(client).map(g => g[1]));

function permPanel(client, gid, rid, page = 0) {
  const have = new Set(rolePerms(gid, rid)), groups = grantGroups(client), labels = labelsOf(client);
  const pages = Math.ceil(groups.length / PAGE);
  const rows = groups.slice(page * PAGE, page * PAGE + PAGE).map(([title, list], k) => new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId(`gr:${rid}:${page * PAGE + k}`).setPlaceholder(title)
      .setMinValues(0).setMaxValues(Object.keys(list).length)
      .addOptions(Object.entries(list).map(([value, label]) => ({ label, value, default: have.has(value) })))));
  if (pages > 1) rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`gr:${rid}:page`).setPlaceholder(`صفحة ${page + 1} من ${pages}`)
    .addOptions(Array.from({ length: pages }, (_, p) => ({ value: String(p), label: `صفحة ${p + 1}`, description: groups.slice(p * PAGE, p * PAGE + PAGE).map(g => g[0]).join('، ').slice(0, 100) })))));
  const list = [...have].map(k => labels[k] || k).join('، ') || 'ولا شي';
  const body = `الرتبة: <@&${rid}>\nالصلاحيات الحالية: ${list.length > 1500 ? `${list.slice(0, 1500)}…` : list}\n\nاختر من القوائم، وينحفظ على طول.`;
  return ui().msg(ui().box({ title: 'صلاحيات الرتبة', body, rows, footer: BRAND() }), { eph: true });
}

function setGroup(gid, rid, keys, values) {
  const grants = G(gid);
  for (const key of keys) {
    const list = (grants[key] || []).filter(x => x !== rid);
    if (values.includes(key)) list.push(rid);
    if (list.length) grants[key] = list; else delete grants[key];
  }
  db.save();
}

async function handle(i) {
  if (!i.memberPermissions?.has(P.Administrator)) return i.reply({ content: 'للأدمن فقط.', flags: EPH });
  const [, rid, n] = i.customId.split(':');
  let page = 0;
  if (n === 'page') page = +i.values[0];
  else {
    const group = grantGroups(i.client)[+n];
    if (group) setGroup(i.guildId, rid, Object.keys(group[1]), i.values);
    page = Math.floor(+n / PAGE);
  }
  const p = permPanel(i.client, i.guildId, rid, page);
  return i.update({ components: p.components, allowedMentions: { parse: [] } });
}

async function permRun(i) {
  if (!i.memberPermissions?.has(P.Administrator)) return i.reply({ content: 'للأدمن فقط.', flags: EPH });
  const sub = i.options.getSubcommand(), role = i.options.getRole('الرتبة');
  if (sub === 'عرض') {
    const roles = [...new Set(Object.values(G(i.guildId)).flat())];
    const labels = labelsOf(i.client);
    const body = roles.map(r => `<@&${r}>: ${rolePerms(i.guildId, r).map(k => labels[k] || k).join('، ')}`).join('\n') || 'ما فيه رتب محددة.';
    return i.reply({ ...box(body.slice(0, 3500), 'صلاحيات الرتب'), allowedMentions: { parse: [] } });
  }
  if (role.id === i.guildId || role.managed) return i.reply(box('ما تنفع @everyone ولا رتب البوتات.'));
  if (sub === 'مسح') {
    setGroup(i.guildId, role.id, Object.keys(G(i.guildId)), []);
    return i.reply({ ...box(`تم مسح صلاحيات <@&${role.id}>.`), allowedMentions: { parse: [] } });
  }
  return i.reply({ ...permPanel(i.client, i.guildId, role.id), allowedMentions: { parse: [] } });
}

/* ================= الاختصارات ================= */
// جاهزة للأوامر النصية، وتقدر تضيف غيرها بـ /اختصار (تنحفظ مع اختصارات أوامر الإدارة)
const DEFAULT_SHORT = {
  'ن': 'points', 'س': 'streak', 'ت': 'top', 'ر': 'myrank', 'م': 'help', 'ب': 'ban', 'فب': 'unban', 'ط': 'kick',
  'تا': 'timeout', 'فتا': 'untimeout', 'تح': 'warn', 'تحس': 'warns', 'سج': 'jail', 'اف': 'release',
};
const TEXT_CMDS = {
  points: 'النقاط', streak: 'الستريك', top: 'التوب', myrank: 'رتبتي', help: 'المساعدة', ban: 'باند', unban: 'فك باند', kick: 'طرد',
  timeout: 'تايم أوت', untimeout: 'فك تايم أوت', warn: 'تحذير', warns: 'التحذيرات', jail: 'سجن', release: 'إفراج',
};
const pdb = () => require('./core')('pdb');
const aliasesOf = gid => pdb().guild(gid).aliases;
const shortcut = (gid, word) => {
  const k = aliasesOf(gid)[word] || DEFAULT_SHORT[word];
  return k && Object.hasOwn(TEXT_CMDS, k) ? k : undefined;
};

const shortCmd = new S().setName('اختصار').setDescription('اختصارات الأوامر').setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand(s => s.setName('إضافة').setDescription('إضافة اختصار')
    .addStringOption(o => o.setName('الاختصار').setDescription('كلمة وحدة').setRequired(true).setMaxLength(20))
    .addStringOption(o => o.setName('الأمر').setDescription('الأمر').setRequired(true).setAutocomplete(true)))
  .addSubcommand(s => s.setName('حذف').setDescription('حذف اختصار').addStringOption(o => o.setName('الاختصار').setDescription('الاختصار').setRequired(true)))
  .addSubcommand(s => s.setName('عرض').setDescription('عرض الاختصارات'));

function allTextCommands(client) {
  const out = Object.entries(TEXT_CMDS).map(([value, label]) => ({ value, label: `${label} (${value})` }));
  for (const c of client.commands.values()) if (!TEXT_CMDS[c.name]) out.push({ value: c.name, label: `${POLICE[c.name]?.[1] || c.name} (${c.name})` });
  return out;
}

async function autocomplete(i) {
  if (i.commandName !== 'اختصار') return i.respond([]);
  const q = i.options.getFocused().toLowerCase();
  return i.respond(allTextCommands(i.client).filter(c => c.label.toLowerCase().includes(q)).slice(0, 25).map(c => ({ name: c.label.slice(0, 100), value: c.value })));
}

async function shortRun(i) {
  if (!i.memberPermissions?.has(P.ManageGuild)) return i.reply({ content: 'ما عندك صلاحية.', flags: EPH });
  const sub = i.options.getSubcommand(), own = aliasesOf(i.guildId), pre = require('./commands')('prefix').prefixOf(i.guildId);
  if (sub === 'عرض') {
    const line = ([k, c]) => `\`${pre}${k}\` ← ${TEXT_CMDS[c] || POLICE[c]?.[1] || c}`;
    const mine = Object.entries(own).map(line);
    const body = `**الجاهزة**\n${Object.entries(DEFAULT_SHORT).filter(([k]) => !own[k]).map(line).join('\n')}${mine.length ? `\n\n**اختصاراتك**\n${mine.join('\n')}` : ''}`;
    return i.reply(box(body.slice(0, 3500), 'الاختصارات'));
  }
  const short = i.options.getString('الاختصار').trim().toLowerCase();
  if (sub === 'حذف') {
    if (!own[short]) return i.reply(box('ما لقيت هذا الاختصار (الجاهزة ما تنحذف، تقدر تغيّرها).'));
    delete own[short]; pdb().save();
    return i.reply(box(`${E('check')} تم حذف \`${short}\``));
  }
  const cmd = i.options.getString('الأمر');
  if (!allTextCommands(i.client).some(c => c.value === cmd)) return i.reply(box('اختر الأمر من القائمة.'));
  const taken = i.client.commands.has(short) || i.client.aliasMap.has(short) || require('./commands')('prefix').words.includes(short);
  if (/\s/.test(short) || taken) return i.reply(box('الاختصار لازم كلمة وحدة وما تكون اسم أمر.'));
  own[short] = cmd; pdb().save();
  return i.reply(box(`${E('check')} صار \`${pre}${short}\` يشغل **${TEXT_CMDS[cmd] || POLICE[cmd]?.[1] || cmd}**`));
}

/* ================= النقاط والتوب للجميع ================= */
const rCmd = new S().setName('r').setDescription('مستواك وترتيبك').addUserOption(o => o.setName('العضو').setDescription('العضو'));
const pointsCmd = new S().setName('نقاط').setDescription('رصيد نقاطك').addUserOption(o => o.setName('العضو').setDescription('العضو'));
const topCmd = new S().setName('توب').setDescription('أعلى 10 أعضاء').addStringOption(o => o.setName('القسم').setDescription('القسم')
  .addChoices({ name: 'نقاط', value: 'points' }, { name: 'فويس', value: 'voice' }, { name: 'شات', value: 'chat' }, { name: 'ستريك', value: 'streak' }));

async function pointsRun(i) {
  const u = i.options.getUser('العضو') || i.user, d = require('./economy')('eco').U(i.guildId, u.id);
  return i.reply(box(`${E('coin')} رصيد <@${u.id}>: **${d.points.toLocaleString('en')}** نقطة • ستريك **${d.streak}**`));
}
async function topRun(i) {
  const cat = i.options.getString('القسم') || 'points';
  // نفس صورة أزرار التوب (تنرسل لك أنت بس)
  return require('./economy')('top').handle({
    customId: `t:${cat}`, guild: i.guild, guildId: i.guildId, user: i.user, member: i.member,
    reply: o => i.reply(o), editReply: o => i.editReply(o),
  }, i.client);
}

/* ================= أوامر الإدارة (نفس الأوامر النصية) ================= */
// الأمر الداخلي: [مجموعة السلاش، الاسم العربي، الشرح]
const POLICE = {};
const add = (group, list) => list.forEach(([cmd, ar, desc]) => { POLICE[cmd] = [group, ar, desc]; });
add('اعضاء', [
  ['nick', 'لقب', 'تغيير اسم عضو'], ['slowmode', 'سلومود', 'بطء الكتابة في الروم'], ['blockimg', 'منع-صور', 'منع/سماح الصور لعضو'],
  ['blockvoice', 'منع-فويس', 'منع/سماح الفويس لعضو'], ['blacklist', 'بلاك', 'إضافة للبلاك ليست'], ['unblacklist', 'فك-بلاك', 'فك البلاك ليست'],
  ['blexempt', 'عفو', 'إعفاء من البلاك ليست'], ['setblacklist', 'تجهيز-البلاك', 'تجهيز البلاك ليست'],
]);
add('رتب', [
  ['addrole', 'إعطاء', 'إعطاء رتبة'], ['removerole', 'سحب', 'سحب رتبة'], ['createrole', 'إنشاء', 'إنشاء رتبة'], ['deleterole', 'حذف', 'حذف رتبة'],
  ['images', 'صور', 'رتبة إرسال الصور'], ['here', 'هير', 'رتبة المنشن'], ['live', 'لايف', 'رتبة البث'], ['customrole', 'خاصة', 'رتبة خاصة لعضو'],
  ['delcustomrole', 'حذف-خاصة', 'حذف رتبة خاصة'], ['setupranks', 'ربط', 'ربط رتب الإدارة'], ['setcustomroom', 'روم-رتب', 'روم الرتب الخاصة'],
  ['setgroupanchor', 'مرجع-قروب', 'مكان رتب القروب'], ['setcustomanchor', 'مرجع-خاصة', 'مكان الرتب الخاصة'], ['setspecial', 'مميزة', 'تحديد رتب الصور والهير واللايف'],
  ['highrole', 'عليا', 'الرتبة العليا'], ['colors', 'الوان', 'لوحة الألوان'],
]);
add('رومات', [
  ['lock', 'قفل', 'قفل الروم'], ['ochat', 'فتح', 'فتح الروم'], ['rename', 'تسمية', 'تغيير اسم روم'], ['hide', 'إخفاء', 'إخفاء شات'],
  ['show', 'إظهار', 'إظهار شات'], ['hideall', 'إخفاء-الكل', 'إخفاء كل الشاتات'], ['mhide', 'إخفاء-عدة', 'إخفاء عدة شاتات'],
  ['mshow', 'إظهار-عدة', 'إظهار عدة شاتات'], ['clear', 'مسح', 'مسح رسائل'], ['say', 'قل', 'رسالة بلسان البوت'], ['embed', 'امبد', 'إرسال إمبد'], ['line', 'فاصل', 'إرسال خط فاصل'],
]);
add('صوت', [
  ['vkick', 'فصل', 'فصل من الفويس'], ['vmute', 'ميوت', 'ميوت صوتي'], ['vdeafen', 'دفن', 'دفن صوتي'], ['vpull', 'سحب', 'سحب عضو لرومك'],
]);
add('تلقائي', [
  ['autoreply', 'رد', 'ردود تلقائية'], ['replyrole', 'رتبة-الرد', 'رتبة يرد عليها البوت'], ['dautoreply', 'حذف-رد', 'حذف رد بالكلمة'], ['dreply', 'حذف-برقم', 'حذف رد برقمه'],
  ['setrchat', 'شات-ردود', 'تحديد شات الردود'], ['dltrchat', 'حذف-شات-ردود', 'حذف شات الردود'], ['autoline', 'خط', 'خط تلقائي'],
  ['cline', 'بلا-خط', 'إلغاء الخط'], ['setline', 'صورة-خط', 'تغيير صورة الخط'], ['autoreact', 'رياكت', 'رياكشن تلقائي'],
  ['setpic', 'شات-صور', 'شات صور فقط'], ['avtchats', 'افتار', 'شات أفتارات'], ['avtclear', 'مسح-افتار', 'إلغاء شاتات الأفتار'],
  ['feedrate', 'تقييم', 'شات تقييم'], ['feel', 'قصايد', 'روم قصايد'], ['absrooms', 'غياب', 'روم غياب'], ['setclear', 'مسح-تلقائي', 'مسح رسائل تلقائي'],
]);
add('حماية', [['protect', 'تشغيل', 'تشغيل/إيقاف حماية'], ['badword', 'كلمات', 'الكلمات الممنوعة'], ['exempt', 'استثناء', 'استثناء من الحماية'], ['linkallow', 'روابط', 'استثناء رتبة أو رابط']]);
add('ترحيب', [
  ['setwelcome', 'روم', 'روم الترحيب'], ['welcomepos', 'مكان', 'مكان صورة العضو'], ['testwelcome', 'تجربة', 'تجربة الترحيب'],
  ['welcomedm', 'خاص', 'رسالة ترحيب بالخاص'], ['autorole', 'رتبة', 'رتبة تلقائية للجدد'],
]);
add('اعدادات', [
  ['setlog', 'لوق', 'روم اللوقات'], ['addemoji', 'ايموجي', 'إضافة ايموجي'], ['rules', 'قوانين', 'إرسال القوانين'],
  ['setecolor', 'لون', 'لون الإمبد'], ['dashboard', 'داشبورد', 'رابط اللوحة'], ['myperms', 'صلاحياتي', 'عرض صلاحياتك'],
]);
add('اعضاء', [['mute', 'ميوت', 'ميوت دائم'], ['unmute', 'فك-ميوت', 'فك الميوت']]);
add('رتب', [['reactionrole', 'رياكشن', 'رتب بالرياكشن'], ['createroles', 'انشاء-عدة', 'إنشاء عدة رتب']]);
add('رومات', [
  ['button', 'زر', 'رسالة مع زر'], ['nuke', 'نيوك', 'مسح كل رسائل الروم'], ['lockall', 'قفل-الكل', 'قفل كل الرومات'],
  ['unlockall', 'فتح-الكل', 'فتح كل الرومات'], ['showall', 'إظهار-الكل', 'إظهار كل الرومات'],
]);
add('متفرقة', [['topchat', 'توب-الشات', 'توب الشات'], ['topvoice', 'توب-الفويس', 'توب الفويس']]);
add('اعدادات', [['nukeall', 'دمار', 'حذف كل الرومات والرتب']]);

// أوامر ما كان لها خيارات معرفة: نعرف خياراتها هنا
const user = { n: 'user', t: 'user', d: 'العضو', r: true };
const EXTRA = {
  mute: { opts: [user], args: v => [`<@${v.user}>`] },
  unmute: { opts: [user], args: v => [`<@${v.user}>`] },
  createroles: { opts: [{ n: 'names', t: 'string', d: 'الأسماء، بينها فاصلة', r: true }], args: v => v.names.split(/\s+/) },
  nuke: { opts: [{ n: 'confirm', t: 'bool', d: 'اختر True للتأكيد', r: true }], args: () => [], confirm: true },
  reactionrole: {
    opts: [
      { n: 'action', t: 'string', d: 'الإجراء', r: true, ch: [['add', 'إضافة'], ['remove', 'حذف'], ['list', 'عرض']] },
      { n: 'message', t: 'string', d: 'آيدي الرسالة' }, { n: 'emoji', t: 'string', d: 'الايموجي' },
      { n: 'role', t: 'role', d: 'الرتبة' }, { n: 'channel', t: 'channel', d: 'روم الرسالة' },
    ],
    args: v => v.action === 'list' ? ['list']
      : [v.action, v.channel && `<#${v.channel}>`, v.message || '-', v.emoji || '', v.role && `<@&${v.role}>`].filter(Boolean),
  },
};
const optsOf = c => EXTRA[c.name]?.opts || c.opts || [];
add('مستويات', [
  ['levelinfo', 'تعليمات', 'إرسال تعليمات Teem N6l'], ['levelsetup', 'تجهيز', 'إنشاء رتب المستويات'],
  ['levelrole', 'رتبة', 'ربط رتبة بمستوى'], ['levelchannel', 'روم', 'روم شوف المستوى'],
]);
add('تكت-police', [
  ['ticketpanel', 'لوحة', 'إرسال لوحة فتح تكت Police'],
  ['ticketupdate', 'تحديث', 'تحديث لوحة التكت المرسلة'],
  ['ticketcat', 'قسم', 'إضافة وحذف أقسام تكت Police'],
  ['ticketstats', 'تقييمات', 'تقييمات الإداريين من التكت'],
  ['ticketset', 'إعداد', 'إعدادات تكت Police'],
]);

const GROUP_DESC = {
  'اعضاء': 'إدارة الأعضاء', 'رتب': 'الرتب', 'رومات': 'الرومات والرسائل', 'صوت': 'أوامر الفويس', 'تلقائي': 'الأنظمة التلقائية',
  'حماية': 'الحماية', 'ترحيب': 'الترحيب', 'اعدادات': 'الإعدادات', 'مستويات': 'رتب المستويات', 'تكت-police': 'تكت Police', 'متفرقة': 'أوامر متفرقة',
};
// مغطاة بأوامر سلاش ثانية (/اختصار و /صلاحيات)
const COVERED = new Set(['alias', 'unalias', 'aliases', 'perm', 'r']);

const short = (t, n = 100) => String(t || '-').slice(0, n);
const routes = new Map();   // "رتب إعطاء" -> addrole

function addOption(sc, o) {
  const set = x => x.setName(o.n).setDescription(short(o.d)).setRequired(!!o.r);
  if (o.t === 'user') sc.addUserOption(set);
  else if (o.t === 'role') sc.addRoleOption(set);
  else if (o.t === 'channel') sc.addChannelOption(set);
  else if (o.t === 'bool') sc.addBooleanOption(set);
  else if (o.t === 'file') sc.addAttachmentOption(set);
  else if (o.t === 'int') sc.addIntegerOption(x => { set(x); if (o.min != null) x.setMinValue(o.min); if (o.max != null) x.setMaxValue(o.max); return x; });
  else sc.addStringOption(x => { set(x); if (o.ch) x.addChoices(...o.ch.map(([value, name]) => ({ name, value }))); return x; });
}

function policeBuilders(client) {
  const groups = new Map();
  for (const c of client.commands.values()) {
    if (COVERED.has(c.name)) continue;
    const [group, ar, desc] = POLICE[c.name] || ['متفرقة', c.name, c.desc];
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push({ c, ar, desc });
  }
  routes.clear();
  const out = [];
  for (const [group, list] of groups) {
    for (let n = 0; n * 25 < list.length; n++) {
      const name = n ? `${group}-${n + 1}` : group;
      // بدون صلاحية ديسكورد افتراضية عشان الرتب المحددة تشوف الأوامر؛ الفحص يصير داخل البوت
      const b = new S().setName(name).setDescription(GROUP_DESC[group] || group).setDMPermission(false);
      for (const { c, ar, desc } of list.slice(n * 25, n * 25 + 25)) {
        routes.set(`${name} ${ar}`, c.name);
        b.addSubcommand(sc => {
          sc.setName(ar).setDescription(short(desc));
          // ديسكورد يشترط الخيارات الإجبارية أول
          [...optsOf(c)].sort((a, z) => (z.r ? 1 : 0) - (a.r ? 1 : 0)).forEach(o => addOption(sc, o));
          return sc;
        });
      }
      out.push(b);
    }
  }
  return out;
}

function slashValues(i, opts) {
  const v = {};
  for (const o of opts || []) {
    if (o.t === 'user') v[o.n] = i.options.getUser(o.n)?.id;
    else if (o.t === 'role') v[o.n] = i.options.getRole(o.n)?.id;
    else if (o.t === 'channel') v[o.n] = i.options.getChannel(o.n)?.id;
    else if (o.t === 'int') v[o.n] = i.options.getInteger(o.n);
    else if (o.t === 'bool') v[o.n] = i.options.getBoolean(o.n);
    else if (o.t === 'file') v[o.n] = i.options.getAttachment(o.n);
    else v[o.n] = i.options.getString(o.n);
  }
  return v;
}

// يشغّل الأمر النصي نفسه من السلاش
async function policeRun(i, cmdName) {
  const cmd = i.client.commands.get(cmdName);
  await i.deferReply({ flags: EPH });
  const extra = EXTRA[cmd.name], values = slashValues(i, optsOf(cmd)), meta = require('./core')('meta');
  if (extra?.confirm && !values.confirm) return i.editReply('تم الإلغاء.');
  let args = extra ? extra.args(values) : meta.buildArgs(cmd.name, values);
  if (cmd.name === 'perm' && values.clear) args = [values.command, 'clear'];
  const files = new Map();
  for (const o of cmd.opts || []) if (o.t === 'file' && values[o.n]) files.set(values[o.n].id, values[o.n]);

  let answered = false;
  const reply = async payload => {
    const p = typeof payload === 'string' ? { content: payload } : payload;
    if (!answered) { answered = true; await i.editReply(p); }
    else await i.followUp({ ...p, flags: (p.flags || 0) | EPH });
    return { delete: async () => {}, edit: async () => {} };
  };
  const msg = {
    isSlash: true, id: i.id, guild: i.guild, guildId: i.guildId, member: i.member, author: i.user, client: i.client,
    channel: i.channel, channelId: i.channelId, content: args.join(' '), attachments: files,
    url: `https://discord.com/channels/${i.guildId}/${i.channelId}`, createdTimestamp: i.createdTimestamp,
    reply, react: async () => {}, delete: async () => {},
  };
  await require('./core')('exec').exec(i.client, cmd, msg, args, pdb().guild(i.guildId));
  if (!answered) await i.editReply(`${E('check') || '✅'} تم.`).catch(() => {});   // الروم ممكن انحذف (نيوك)
}

/* ================= التسجيل ================= */
let lastBody = null;
// نشيل إخفاء ديسكورد عن الأوامر اللي تنعطى لرتبة (الفحص يصير في gate)
function build(client, base = []) {
  for (const c of base) if (NATIVE[c.name]) delete c.default_member_permissions;
  return [permCmd, shortCmd, rCmd, pointsCmd, topCmd, ...policeBuilders(client)].map(c => c.toJSON());
}

const explain = e => e.code === 50001
  ? 'البوت ما عنده صلاحية applications.commands في السيرفر. أعد دعوته من Developer Portal ← OAuth2 ← URL Generator واختر bot و applications.commands.'
  : e.message;

async function onGuild(guild) {
  if (lastBody) await guild.commands.set(lastBody).catch(e => console.error(`[commands] ${guild.name}: ${explain(e)}`));
}

// نسجل لكل سيرفر مباشرة (تظهر فوراً وما تحتاج GUILD_ID)
async function deploy(client, body) {
  lastBody = body;
  setHelp(body);
  let done = 0, failed = 0;
  for (const guild of client.guilds.cache.values()) {
    try { await guild.commands.set(body); done++; }
    catch (e) { failed++; console.error(`[commands] ${guild.name}: ${explain(e)}`); }
  }
  // نمسح الأوامر العامة القديمة عشان ما تتكرر
  if (done && !failed) await client.application.commands.set([]).catch(e => console.error('[commands]', e.message));
  console.log(`[commands] تم تسجيل ${body.length} أمر في ${done} سيرفر${failed ? `، وفشل ${failed}` : ''}`);
}

/* ================= /help ================= */
const SECTIONS = [
  ['الأعضاء والعقوبات', 'hammer', ['ban', 'unban', 'kick', 'timeout', 'untimeout', 'warn', 'warns', 'mod', 'jail', 'اعضاء']],
  ['الرتب والصلاحيات', 'up', ['صلاحيات', 'رتب', 'rolecmd']],
  ['الرومات والرسائل', 'chat', ['رومات', 'صوت', 'sticky', 'map', 'خريطه']],
  ['الأنظمة التلقائية', 'gear', ['تلقائي', 'خط', 'رياكشن', 'autoreply', 'archive']],
  ['النقاط والتوب والمتجر', 'flame', ['نقاط', 'توب', 'balance', 'points', 'top', 'eco', 'shop', 'task', 'promo']],
  ['رتب الإداريين والتكت', 'ticket', ['ticketpanel', 'ticketcat', 'ticketset', 'ticketstats', 'rank', 'myrank', 'apply']],
  ['الرومات المؤقتة', 'speaker', ['setup', 'music', 'tempban']],
  ['الحماية والترحيب', 'shield', ['حماية', 'ترحيب']],
  ['الإعدادات', 'gear', ['اعدادات', 'اختصار', 'prefix', 'social', 'حالة', 'backup', 'restore', 'help', 'الاوامر']],
];
let pages = [];

function setHelp(body) {
  const lines = c => {
    const subs = (c.options || []).filter(o => o.type === 1);
    return subs.length ? subs.map(s => `\`/${c.name} ${s.name}\` ${s.description}`) : [`\`/${c.name}\` ${c.description}`];
  };
  const used = new Set(SECTIONS.flatMap(s => s[2]));
  const rest = body.filter(c => !used.has(c.name) && !used.has(c.name.replace(/-\d+$/, ''))).map(c => c.name);
  pages = [];
  for (const [title, icon, names] of [...SECTIONS, ['أخرى', 'list', rest]]) {
    const all = names.flatMap(n => body.filter(c => c.name === n || c.name.replace(/-\d+$/, '') === n)).flatMap(lines);
    const chunks = [];
    for (const l of all) {
      const last = chunks[chunks.length - 1];
      if (last && last.join('\n').length + l.length < 3000) last.push(l); else chunks.push([l]);
    }
    chunks.forEach((c, n) => pages.push({ title: chunks.length > 1 ? `${title} ${n + 1}` : title, icon, body: c.join('\n') }));
  }
}

// كل الأوامر مقسمة (للداشبورد): نفس أقسام /help، ومعها الأمر النصي إن وجد
function catalog(prefix = '!') {
  const body = lastBody || [], used = new Set(SECTIONS.flatMap(s => s[2]));
  const base = c => c.name.replace(/-\d+$/, '');
  const rest = body.filter(c => !used.has(c.name) && !used.has(base(c))).map(c => c.name);
  return [...SECTIONS, ['أخرى', 'list', rest]].map(([title, , names]) => ({
    title,
    list: names.flatMap(n => body.filter(c => c.name === n || base(c) === n)).flatMap(c => {
      const subs = (c.options || []).filter(o => o.type === 1 || o.type === 2).flatMap(o => (o.type === 2 ? o.options.map(x => ({ ...x, name: `${o.name} ${x.name}` })) : [o]));
      return (subs.length ? subs : [{ ...c, name: '' }]).map(x => {
        const cmd = routes.get(`${c.name} ${x.name}`);
        return { slash: `/${c.name}${x.name ? ` ${x.name}` : ''}`, desc: x.description || '', text: cmd ? `${prefix}${cmd}` : '' };
      });
    }),
  })).filter(s => s.list.length);
}

function payload(key) {
  const page = pages[+key];
  const body = key != null && page ? page.body : 'اختر قسم من القائمة عشان تشوف أوامره.';
  const { X } = require('./core')('icons');
  const rows = pages.length ? [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('hp:sel').setPlaceholder('اختر قسم')
    .addOptions(pages.slice(0, 25).map((p, n) => ({ label: p.title, value: String(n), ...(X(p.icon) ? { emoji: X(p.icon) } : {}) }))))] : [];
  return ui().msg(ui().box({ title: key != null && page ? page.title : 'الأوامر', body, rows, footer: `${BRAND()} • /help` }));
}

const help = {
  payload,
  command: i => i.reply({ ...payload(null), flags: ui().V2 | EPH }),
  handle: i => i.isStringSelectMenu() && i.update(payload(i.values[0])),
};

/* ================= التوجيه ================= */
async function run(i) {
  if (i.commandName === 'صلاحيات') { await permRun(i); return true; }
  if (i.commandName === 'اختصار') { await shortRun(i); return true; }
  if (i.commandName === 'نقاط') { await pointsRun(i); return true; }
  if (i.commandName === 'توب') { await topRun(i); return true; }
  if (i.commandName === 'r') { await require('./economy')('xp').slash(i); return true; }
  const sub = i.options.getSubcommand(false), cmd = sub && routes.get(`${i.commandName} ${sub}`);
  if (cmd) { await policeRun(i, cmd); return true; }
  return false;
}

module.exports = {
  build, deploy, catalog, onGuild, run, gate, handle, autocomplete, help, granted, outranks, shortcut,
  DEFAULT_SHORT, GRANT_GROUPS, POLICE,
};
