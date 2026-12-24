// commands: commands, commands2, prefix, help, channels, moderation, settings, phelp
// الاستخدام: require('./commands')('اسم القسم')
const $c = {}, $f = {};
function $load(n) {
  if (!$c[n]) { const module = $c[n] = { exports: {} }; $f[n](module); }
  return $c[n].exports;
}
module.exports = $load;

/* ================= commands ================= */
$f.commands = module => {
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags, PermissionsBitField } = require('discord.js');
const ui = require('./core')('ui');
const host = require('./system')('host');
const status = require('./system')('status');
const bans = require('./moderation')('bans');
const sticky = require('./community')('sticky');
const servermap = require('./community')('servermap');
const backup = require('./system')('backup');
const extra = $load('commands2');
const db = require('./core')('db');
const voice = require('./community')('voice');
const apply = require('./community')('apply');
const { NAMES } = require('./community')('social');
const socialSys = require('./community')('social');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const EPH = MessageFlags.Ephemeral;
const say = (i, t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));
const LOGCH = [ChannelType.GuildText, ChannelType.GuildForum, ChannelType.GuildAnnouncement];
const ADMIN = PermissionFlagsBits.ManageGuild;

const setup = new SlashCommandBuilder().setName('setup').setDescription('إعدادات البوت').setDefaultMemberPermissions(ADMIN)
  .addSubcommand(s => s.setName('voice').setDescription('تفعيل نظام الرومات المؤقتة ونشر لوحة التحكم')
    .addChannelOption(o => o.setName('creator').setDescription('روم الفويس اللي يدخله العضو عشان ينشأ روم').addChannelTypes(ChannelType.GuildVoice).setRequired(true))
    .addChannelOption(o => o.setName('panel').setDescription('الروم اللي تنزل فيه لوحة التحكم').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addChannelOption(o => o.setName('category').setDescription('الكاتجوري اللي تنفتح فيه الرومات').addChannelTypes(ChannelType.GuildCategory)))
  .addSubcommand(s => s.setName('logs').setDescription('تحديد روم لوقات الفويس')
    .addStringOption(o => o.setName('type').setDescription('نوع اللوق').setRequired(true).addChoices(
      { name: 'الكل', value: 'all' }, { name: 'دخول', value: 'join' }, { name: 'خروج/فصل', value: 'leave' },
      { name: 'نقل', value: 'move' }, { name: 'ميوت', value: 'mute' }, { name: 'ديفن', value: 'deafen' },
      { name: 'إنشاء/حذف الرومات المؤقتة', value: 'room' }, { name: 'توثيق/حظر الرومات', value: 'trust' }, { name: 'الإدارة (باند/تايم/تحذير)', value: 'mod' },
      { name: 'العقوبات (كل الأنواع بروم واحد)', value: 'punish' }, { name: 'عقوبة: التحذيرات', value: 'punish_warn' }, { name: 'عقوبة: التايم أوت', value: 'punish_timeout' }, { name: 'عقوبة: الباند', value: 'punish_ban' }, { name: 'عقوبة: الطرد', value: 'punish_kick' }, { name: 'عقوبة: السجن', value: 'punish_jail' }, { name: 'السجن', value: 'jail' }, { name: 'المخالفات الصوتية', value: 'violation' }, { name: 'حذف رسائل', value: 'msgdelete' },
      { name: 'تعديل رسائل', value: 'msgedit' }, { name: 'حذف صور', value: 'msgimage' }))
    .addChannelOption(o => o.setName('channel').setDescription('الروم (يدعم المنتدى/threads only)').addChannelTypes(...LOGCH).setRequired(true)))
  .addSubcommand(s => s.setName('logs-auto').setDescription('إنشاء كاتجوري وقنوات اللوقات تلقائياً (مخفية عن الأعضاء)'))
  .addSubcommand(s => s.setName('image').setDescription('صورة لوحة التحكم')
    .addStringOption(o => o.setName('url').setDescription('رابط الصورة'))
    .addAttachmentOption(o => o.setName('file').setDescription('أو ارفع صورة')))
  .addSubcommand(s => s.setName('musicbot').setDescription('تحديد بوت الموسيقى لزر Music Bot')
    .addUserOption(o => o.setName('bot').setDescription('بوت الموسيقى').setRequired(true)))
  .addSubcommand(s => s.setName('report').setDescription('إعدادات زر Report Vandalism')
    .addChannelOption(o => o.setName('channel').setDescription('روم البلاغات').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addRoleOption(o => o.setName('role').setDescription('رتبة تنمنشن مع البلاغ')));

const social = new SlashCommandBuilder().setName('social').setDescription('ربط حسابات السوشل ميديا').setDefaultMemberPermissions(ADMIN)
  .addSubcommand(s => s.setName('add').setDescription('ربط حساب')
    .addStringOption(o => o.setName('platform').setDescription('المنصة').setRequired(true).addChoices(...Object.entries(NAMES).map(([v, n]) => ({ name: n, value: v }))))
    .addStringOption(o => o.setName('username').setDescription('اليوزر أو رابط الحساب (للـ RSS رابط الفيد)').setRequired(true))
    .addChannelOption(o => o.setName('channel').setDescription('روم الإشعارات').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addStringOption(o => o.setName('mode').setDescription('وش يرسل؟').setRequired(true).addChoices({ name: 'الكل (بث + مقاطع)', value: 'all' }, { name: 'البث فقط', value: 'live' }, { name: 'المقاطع/المنشورات فقط', value: 'posts' }))
    .addStringOption(o => o.setName('mention').setDescription('المنشن').addChoices({ name: 'بدون', value: 'none' }, { name: '@everyone', value: 'everyone' }, { name: '@here', value: 'here' }, { name: 'رتبة (حدد الرتبة تحت)', value: 'role' }))
    .addRoleOption(o => o.setName('role').setDescription('الرتبة لو اخترت منشن رتبة'))
    .addStringOption(o => o.setName('message').setDescription('رسالة مخصصة: {mention} {user} {title} {url} {platform}')))
  .addSubcommand(s => s.setName('list').setDescription('عرض الحسابات المربوطة'))
  .addSubcommand(s => s.setName('test').setDescription('إرسال إشعار تجريبي للتأكد من الربط').addStringOption(o => o.setName('id').setDescription('الآيدي من /social list').setRequired(true)))
  .addSubcommand(s => s.setName('remove').setDescription('حذف حساب').addStringOption(o => o.setName('id').setDescription('الآيدي من /social list').setRequired(true)));

const applyCmd = new SlashCommandBuilder().setName('apply').setDescription('نظام التقديمات').setDefaultMemberPermissions(ADMIN)
  .addSubcommand(s => s.setName('create').setDescription('إنشاء تقديم جديد')
    .addStringOption(o => o.setName('form').setDescription('اسم قصير بالإنجليزي').setRequired(true))
    .addStringOption(o => o.setName('title').setDescription('عنوان التقديم').setRequired(true))
    .addChannelOption(o => o.setName('results').setDescription('روم استقبال التقديمات').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addRoleOption(o => o.setName('accept_role').setDescription('الرتبة اللي تنعطى عند القبول'))
    .addRoleOption(o => o.setName('reviewer_role').setDescription('رتبة المراجعين'))
    .addStringOption(o => o.setName('description').setDescription('وصف اللوحة')))
  .addSubcommand(s => s.setName('question-add').setDescription('إضافة سؤال')
    .addStringOption(o => o.setName('form').setDescription('اسم التقديم').setRequired(true))
    .addStringOption(o => o.setName('question').setDescription('السؤال').setRequired(true))
    .addStringOption(o => o.setName('style').setDescription('نوع الإجابة').addChoices({ name: 'قصيرة', value: 'short' }, { name: 'طويلة', value: 'long' }))
    .addBooleanOption(o => o.setName('required').setDescription('إجباري؟')))
  .addSubcommand(s => s.setName('question-remove').setDescription('حذف سؤال')
    .addStringOption(o => o.setName('form').setDescription('اسم التقديم').setRequired(true))
    .addIntegerOption(o => o.setName('number').setDescription('رقم السؤال').setRequired(true).setMinValue(1)))
  .addSubcommand(s => s.setName('panel').setDescription('نشر لوحة التقديم')
    .addStringOption(o => o.setName('form').setDescription('اسم التقديم').setRequired(true))
    .addChannelOption(o => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName('image').setDescription('رابط صورة (اختياري)')))
  .addSubcommand(s => s.setName('toggle').setDescription('فتح/قفل التقديم').addStringOption(o => o.setName('form').setDescription('اسم التقديم').setRequired(true)))
  .addSubcommand(s => s.setName('delete').setDescription('حذف تقديم').addStringOption(o => o.setName('form').setDescription('اسم التقديم').setRequired(true)))
  .addSubcommand(s => s.setName('list').setDescription('عرض التقديمات'));

const OWN = PermissionFlagsBits.Administrator;
const runCmd = new SlashCommandBuilder().setName('تشغيل').setDescription('تشغيل بوت جديد على نفس استضافة Teem Leo').setDefaultMemberPermissions(OWN);
const statusCmd = new SlashCommandBuilder().setName('حالة').setDescription('التحكم بحالة Teem Leo والبوتات المستضافة').setDefaultMemberPermissions(OWN);
const nameOpt = o => o.setName('name').setDescription('اسم البوت (المجلد)').setAutocomplete(true).setRequired(true);
const hostCmd = new SlashCommandBuilder().setName('host').setDescription('إدارة البوتات المستضافة').setDefaultMemberPermissions(OWN)
  .addSubcommand(s => s.setName('upload').setDescription('رفع بوت كملف zip')
    .addAttachmentOption(o => o.setName('file').setDescription('ملف zip للبوت').setRequired(true))
    .addStringOption(o => o.setName('name').setDescription('اسم المجلد (اختياري)')))
  .addSubcommand(s => s.setName('list').setDescription('عرض البوتات'))
  .addSubcommand(s => s.setName('stop').setDescription('إيقاف بوت').addStringOption(nameOpt))
  .addSubcommand(s => s.setName('restart').setDescription('إعادة تشغيل بوت').addStringOption(nameOpt))
  .addSubcommand(s => s.setName('logs').setDescription('سجل البوت').addStringOption(nameOpt))
  .addSubcommand(s => s.setName('remove').setDescription('حذف بوت نهائياً').addStringOption(nameOpt));

const tempban = new SlashCommandBuilder().setName('tempban').setDescription('منع عضو من إنشاء رومات مؤقتة').setDefaultMemberPermissions(ADMIN)
  .addSubcommand(s => s.setName('add').setDescription('باند أو تايم أوت من الرومات المؤقتة')
    .addUserOption(o => o.setName('user').setDescription('العضو').setRequired(true))
    .addStringOption(o => o.setName('duration').setDescription('المدة: 30m / 2h / 7d (فاضي = دائم)'))
    .addStringOption(o => o.setName('reason').setDescription('السبب')))
  .addSubcommand(s => s.setName('remove').setDescription('فك المنع').addUserOption(o => o.setName('user').setDescription('العضو').setRequired(true)))
  .addSubcommand(s => s.setName('list').setDescription('قائمة الممنوعين'));

const stickyCmd = new SlashCommandBuilder().setName('sticky').setDescription('تعليمات ثابتة لكل روم (ترجع تحت كل رسالة)').setDefaultMemberPermissions(ADMIN)
  .addSubcommand(s => s.setName('set').setDescription('كتابة أو تعديل تعليمات روم')
    .addChannelOption(o => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true)))
  .addSubcommand(s => s.setName('remove').setDescription('حذف تعليمات روم')
    .addChannelOption(o => o.setName('channel').setDescription('الروم').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true)))
  .addSubcommand(s => s.setName('list').setDescription('عرض الرومات اللي فيها تعليمات'));

const MAPCH = [ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildStageVoice];
const mapCmd = new SlashCommandBuilder().setName('map').setDescription('خريطة السيرفر: شرح كل روم').setDefaultMemberPermissions(ADMIN)
  .addSubcommand(s => s.setName('add').setDescription('إضافة أو تعديل شرح روم')
    .addChannelOption(o => o.setName('channel').setDescription('الروم').addChannelTypes(...MAPCH).setRequired(true)))
  .addSubcommand(s => s.setName('remove').setDescription('حذف شرح روم من الخريطة')
    .addChannelOption(o => o.setName('channel').setDescription('الروم').addChannelTypes(...MAPCH).setRequired(true)))
  .addSubcommand(s => s.setName('list').setDescription('عرض الرومات المشروحة'))
  .addSubcommand(s => s.setName('publish').setDescription('نشر الخريطة (وتتحدث لحالها بعدها)')
    .addChannelOption(o => o.setName('channel').setDescription('الروم اللي تنزل فيه الخريطة').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addStringOption(o => o.setName('title').setDescription('عنوان الخريطة'))
    .addStringOption(o => o.setName('image').setDescription('رابط صورة للخريطة')));

const backupCmd = new SlashCommandBuilder().setName('backup').setDescription('إرسال نسخة احتياطية الحين على الخاص').setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
const restoreCmd = new SlashCommandBuilder().setName('restore').setDescription('استرجاع كل شي من ملف نسخة احتياطية').setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addAttachmentOption(o => o.setName('file').setDescription('ملف النسخة (zip). لو تركته فاضي يستخدم آخر نسخة محفوظة محلياً'));

async function register(client) {
  const body = [setup, social, applyCmd, runCmd, statusCmd, hostCmd, tempban, stickyCmd, mapCmd, backupCmd, restoreCmd, ...extra.builders].map(c => c.toJSON());
  if (process.env.GUILD_ID) await client.guilds.cache.get(process.env.GUILD_ID)?.commands.set(body);
  else await client.application.commands.set(body);
  console.log('[commands] registered');
}

async function run(i) {
  if (await extra.run(i)) return;
  const g = db.guild(i.guildId);
  if (i.commandName === 'apply') return apply.command(i);
  if (i.commandName === 'تشغيل') return host.panel(i);
  if (i.commandName === 'حالة') return status.panel(i);
  if (i.commandName === 'host') return host.command(i);
  if (i.commandName === 'backup') return backup.backupNow(i);
  if (i.commandName === 'restore') return backup.restore(i);
  if (i.commandName === 'sticky') return sticky.command(i);
  if (i.commandName === 'map') return servermap.command(i);
  if (i.commandName === 'tempban') {
    const sub = i.options.getSubcommand();
    if (sub === 'list') {
      const t = Object.entries(g.voice.bans).filter(([id]) => bans.active(g, id)).map(([id, b]) => `<@${id}> — ${bans.when(b)}${b.reason ? ` • ${b.reason}` : ''}`).join('\n') || 'ما فيه ممنوعين.';
      return i.reply(ui.msg(ui.box({ title: 'Temp room bans', body: t.slice(0, 3500), footer: BRAND }), { eph: true }));
    }
    const u = i.options.getUser('user');
    if (sub === 'remove') return say(i, bans.remove(g, u.id) ? `تم فك المنع عن <@${u.id}>.` : 'هذا العضو ما عليه منع.', true);
    const ms = bans.parse(i.options.getString('duration'));
    if (Number.isNaN(ms)) return say(i, 'مدة غير صحيحة. مثال: `30m` أو `2h` أو `7d`.', false);
    bans.add(g, u.id, { until: ms ? Date.now() + ms : null, reason: i.options.getString('reason') || '', by: i.user.id });
    const m = await i.guild.members.fetch(u.id).catch(() => null);
    if (m?.voice.channelId && g.voice.rooms[m.voice.channelId]) await m.voice.disconnect().catch(() => {});
    return say(i, `تم منع <@${u.id}> من إنشاء رومات مؤقتة (${bans.when({ until: ms ? Date.now() + ms : null })}).`);
  }

  if (i.commandName === 'social') {
    const sub = i.options.getSubcommand();
    if (sub === 'add') {
      await i.deferReply({ flags: EPH });
      const mention = i.options.getString('mention') || 'none', role = i.options.getRole('role');
      try {
        const { sub: item, found } = await socialSys.addSub(i.client, i.guildId, {
          platform: i.options.getString('platform'), username: i.options.getString('username'),
          channelId: i.options.getChannel('channel').id, mode: i.options.getString('mode'),
          mention: { type: mention, id: role?.id }, message: i.options.getString('message'),
        });
        const now = found.live ? `${E('live')} مباشر الحين: ${found.live}` : found.latest ? `آخر منشور: ${found.latest}` : 'ما لقيت بث ولا منشورات حالياً (لو المفروض فيه، تأكد من اليوزر أو استخدم RSSHUB).';
        return i.editReply(`${E('check')} تم ربط **${NAMES[item.platform]}** \`${item.username}\` (آيدي: \`${item.id}\`)\n${now}\nجرّب الإشعار بـ \`/social test id:${item.id}\``);
      } catch (e) { return i.editReply(`${E('cross')} فشل الربط: ${e.message}`); }
    }
    if (sub === 'test') {
      const item = g.social.find(s => s.id === i.options.getString('id'));
      if (!item) return say(i, 'ما لقيت هذا الآيدي.', false);
      await i.deferReply({ flags: EPH });
      try { const k = await socialSys.sendTest(i.client, i.guildId, item); return i.editReply(`${E('check')} تم إرسال إشعار تجريبي (${k === 'live' ? 'بث' : 'منشور'}) في <#${item.channelId}>.`); }
      catch (e) { return i.editReply(`${E('cross')} ${e.message}`); }
    }
    if (sub === 'list') {
      const t = g.social.map(s => `\`${s.id}\` ${E('p_' + s.platform)} **${NAMES[s.platform]}** ${s.username} → <#${s.channelId}> • ${s.mode}${s.err ? ` • ⚠ ${s.err}` : s.lastCheck ? ` • ✓ <t:${Math.floor(s.lastCheck / 1000)}:R>` : ' • لم يُفحص بعد'}`).join('\n') || 'ما فيه حسابات مربوطة.';
      return i.reply(ui.msg(ui.box({ title: 'Social accounts', body: t, footer: BRAND }), { eph: true }));
    }
    if (sub === 'remove') {
      const id = i.options.getString('id'), n = g.social.length;
      g.social = g.social.filter(s => s.id !== id); db.save();
      return say(i, n === g.social.length ? 'ما لقيت هذا الآيدي.' : 'تم الحذف.', n !== g.social.length);
    }
  }

  if (i.commandName === 'setup') {
    const sub = i.options.getSubcommand();
    if (sub === 'voice') {
      g.voice.creator = i.options.getChannel('creator').id;
      g.voice.category = i.options.getChannel('category')?.id || null;
      db.save();
      await i.options.getChannel('panel').send(voice.panelPayload(i.guild));
      return say(i, 'تم تفعيل نظام الرومات المؤقتة ونشر اللوحة.');
    }
    if (sub === 'logs') {
      const t = i.options.getString('type'), ch = i.options.getChannel('channel').id;
      for (const k of t === 'all' ? ['join', 'leave', 'move', 'mute', 'deafen'] : [t]) g.logs[k] = ch;
      db.save(); return say(i, 'تم تحديد روم اللوقات.');
    }
    if (sub === 'logs-auto') {
      await i.deferReply({ flags: EPH });
      const cat = await i.guild.channels.create({
        name: 'Voice Logs', type: ChannelType.GuildCategory,
        permissionOverwrites: [{ id: i.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] }],
      });
      for (const [k, n] of [['join', 'join-logs'], ['leave', 'disconnect-logs'], ['move', 'move-logs'], ['mute', 'mute-logs'], ['deafen', 'deafen-logs'], ['room', 'log-create'], ['trust', 'log-trust'], ['mod', 'log-mod'], ['punish_warn', 'warn-logs'], ['punish_timeout', 'timeout-logs'], ['punish_ban', 'ban-logs'], ['punish_kick', 'kick-logs'], ['punish_jail', 'jail-cards'], ['jail', 'log-jail'], ['violation', 'log-violation'], ['msgdelete', 'log-msg-delete'], ['msgedit', 'log-msg-edit'], ['msgimage', 'log-images']]) {
        g.logs[k] = (await i.guild.channels.create({ name: n, type: ChannelType.GuildText, parent: cat.id })).id;
      }
      db.save(); return i.editReply(`${E('check')} تم إنشاء قنوات اللوقات.`);
    }
    if (sub === 'image') {
      const url = i.options.getString('url') || i.options.getAttachment('file')?.url;
      if (!url) return say(i, 'حط رابط أو ارفع صورة.', false);
      g.settings.panelImage = url; db.save(); return say(i, 'تم حفظ الصورة. أعد نشر اللوحة بـ `/setup voice` عشان تظهر.');
    }
    if (sub === 'musicbot') { const id = i.options.getUser('bot').id; g.settings.musicBot = id; g.settings.musicBots = [...new Set([...(g.settings.musicBots || []), id])]; db.save(); return say(i, 'تمت إضافة بوت الموسيقى للمجموعة.'); }
    if (sub === 'report') { g.settings.reportChannel = i.options.getChannel('channel').id; g.settings.reportRole = i.options.getRole('role')?.id || null; db.save(); return say(i, 'تم.'); }
  }
}

module.exports = { register, run };
};

/* ================= commands2 ================= */
$f.commands2 = module => {
const { SlashCommandBuilder: S, PermissionFlagsBits: P, ChannelType } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const jail = require('./moderation')('jail');
const eco = require('./economy')('eco');
const top = require('./economy')('top');
const shop = require('./economy')('shop');
const mod = require('./moderation')('modactions');
const prefix = $load('prefix');
const autoreply = require('./community')('autoreply');
const archive = require('./community')('archive');
const rolecmd = require('./community')('rolecmd');
const help = $load('help');
const tickets = require('./community')('tickets');
const promo = require('./economy')('promo');
const ranks = require('./economy')('ranks');

const TXT = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const ch = (o, name = 'channel', desc = 'الروم', types = TXT) => o.setName(name).setDescription(desc).addChannelTypes(...types).setRequired(true);
const usr = (o, req = true) => o.setName('user').setDescription('العضو').setRequired(req);
const rsn = o => o.setName('reason').setDescription('السبب');
const dur = (req = true) => o => o.setName('duration').setDescription('المدة: 30m / 2h / 1d').setRequired(req);
const name = o => o.setName('name').setDescription('الاسم').setRequired(true);
const price = o => o.setName('price').setDescription('السعر بالنقاط').setRequired(true).setMinValue(1);
const desc = o => o.setName('desc').setDescription('وصف');
const rankChoice = o => o.setName('rank').setDescription('الرتبة').setRequired(true).addChoices(...ranks.NAMES.map(n => ({ name: n, value: n })));
const stock = o => o.setName('stock').setDescription('المخزون (فاضي = غير محدود)').setMinValue(1);
const limit = o => o.setName('limit').setDescription('الحد لكل عضو').setMinValue(1);

const arOpts = s => s
  .addStringOption(o => o.setName('match').setDescription('طريقة المطابقة').addChoices({ name: 'موجودة بجملة', value: 'contains' }, { name: 'نفس الكلمة فقط', value: 'exact' }))
  .addRoleOption(o => o.setName('role').setDescription('رتبة مطلوبة (فاضي = الجميع)'))
  .addChannelOption(o => o.setName('channel').setDescription('روم (فاضي = كل الرومات)').addChannelTypes(...TXT))
  .addChannelOption(o => o.setName('channel2').setDescription('روم ثاني').addChannelTypes(...TXT))
  .addChannelOption(o => o.setName('channel3').setDescription('روم ثالث').addChannelTypes(...TXT))
  .addIntegerOption(o => o.setName('cooldown').setDescription('ثواني انتظار بين الردود لنفس العضو (الافتراضي 30)').setMinValue(0).setMaxValue(3600));

/* ---------- سلاش الخط والرياكشن التلقائي (نفس إعدادات !autoline و !autoreact) ---------- */
const room = o => o.setName('الروم').setDescription('الروم').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true);
const lineCmd = new S().setName('خط').setDescription('الخط التلقائي').setDefaultMemberPermissions(P.ManageChannels).setDMPermission(false)
  .addSubcommand(c => c.setName('تشغيل').setDescription('تشغيل الخط التلقائي في روم').addChannelOption(room))
  .addSubcommand(c => c.setName('إيقاف').setDescription('إيقاف الخط التلقائي في روم').addChannelOption(room))
  .addSubcommand(c => c.setName('صورة').setDescription('تغيير صورة الخط').addStringOption(o => o.setName('الرابط').setDescription('رابط الصورة، أو اتركه فاضي للخط العادي')));
const reactCmd = new S().setName('رياكشن').setDescription('الرياكشن التلقائي').setDefaultMemberPermissions(P.ManageChannels).setDMPermission(false)
  .addSubcommand(c => c.setName('تشغيل').setDescription('رياكشن تلقائي في روم').addChannelOption(room)
    .addStringOption(o => o.setName('الايموجيات').setDescription('افصل بينها بمسافة').setRequired(true))
    .addStringOption(o => o.setName('النوع').setDescription('متى يتفاعل').addChoices({ name: 'الكل', value: 'all' }, { name: 'رسائل نصية', value: 'text' }, { name: 'صور وفيديو', value: 'image' })))
  .addSubcommand(c => c.setName('إيقاف').setDescription('إيقاف الرياكشن في روم').addChannelOption(room));

async function autoCommand(i) {
  const pdb = require('./core')('pdb'), g = pdb.guild(i.guildId), sub = i.options.getSubcommand();
  const done = content => i.reply({ content, flags: ui.EPH });
  if (i.commandName === 'خط') {
    if (sub === 'صورة') {
      const url = i.options.getString('الرابط');
      if (url && !/^https?:\/\//.test(url)) return done('الرابط لازم يبدأ بـ http');
      g.autoline.preset = url ? 'custom' : 'divider'; g.autoline.image = url || ''; pdb.save();
      return done('تم تغيير صورة الخط.');
    }
    const c = i.options.getChannel('الروم');
    g.autoline.channels = g.autoline.channels.filter(x => x !== c.id);
    if (sub === 'تشغيل') g.autoline.channels.push(c.id);
    pdb.save();
    return done(`الخط التلقائي ${sub === 'تشغيل' ? 'شغال' : 'متوقف'} في <#${c.id}>`);
  }
  const c = i.options.getChannel('الروم');
  if (sub === 'إيقاف') { delete g.autoreact[c.id]; pdb.save(); return done(`وقفت الرياكشن في <#${c.id}>`); }
  const emojis = i.options.getString('الايموجيات').trim().split(/\s+/).slice(0, 20);
  g.autoreact[c.id] = { type: i.options.getString('النوع') || 'all', emojis }; pdb.save();
  return done(`الرياكشن شغال في <#${c.id}> : ${emojis.join(' ')}`);
}

const builders = [lineCmd, reactCmd, 
  new S().setName('jail').setDescription('نظام السجن').setDefaultMemberPermissions(P.ModerateMembers)
    .addSubcommand(s => s.setName('setup').setDescription('تجهيز السجن (رتبة + روم صوتي + روم تعليمات + إخفاء الرومات)'))
    .addSubcommand(s => s.setName('add').setDescription('سجن عضو').addUserOption(usr).addStringOption(dur()).addStringOption(rsn))
    .addSubcommand(s => s.setName('release').setDescription('الإفراج عن عضو').addUserOption(usr).addStringOption(rsn))
    .addSubcommand(s => s.setName('list').setDescription('السجناء الحاليين'))
    .addSubcommand(s => s.setName('history').setDescription('سوابق عضو').addUserOption(usr))
    .addSubcommand(s => s.setName('immune').setDescription('رتبة مستثناة من السجن التلقائي واليدوي').addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true)).addBooleanOption(o => o.setName('remove').setDescription('حذفها من القائمة')))
    .addSubcommand(s => s.setName('keep').setDescription('رتبة يحتفظ فيها السجين (ما تنسحب)').addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true)).addBooleanOption(o => o.setName('remove').setDescription('حذفها من القائمة')))
    .addSubcommand(s => s.setName('quran').setDescription('مصدر القرآن (رابط مجلد mp3 بأسماء 001.mp3 ...)').addStringOption(o => o.setName('url').setDescription('الرابط').setRequired(true)))
    .addSubcommand(s => s.setName('durations').setDescription('مدد المخالفات المتصاعدة').addStringOption(o => o.setName('list').setDescription('مثال: 30m,2h,6h,1d').setRequired(true))),

  new S().setName('eco').setDescription('إعدادات النقاط والستريك والتوب').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('streak').setDescription('روم الستريك').addChannelOption(o => ch(o)))
    .addSubcommand(s => s.setName('streak-panel').setDescription('نشر لوحة الستريك').addChannelOption(o => ch(o)))
    .addSubcommand(s => s.setName('top').setDescription('نشر رسالة التوب المتحركة').addChannelOption(o => ch(o)))
    .addSubcommand(s => s.setName('config').setDescription('ضبط قيمة')
      .addStringOption(o => o.setName('option').setDescription('الخيار').setRequired(true).addChoices(
        { name: 'سعر الاسترجاع الأساسي', value: 'restoreBase' }, { name: 'زيادة السعر لكل يوم ستريك', value: 'restorePer' },
        { name: 'نقاط الرسالة', value: 'chatPts' }, { name: 'ثواني بين رسائل النقاط', value: 'chatCooldown' }, { name: 'حد نقاط الشات اليومي', value: 'chatCap' },
        { name: 'نقاط الفويس بالدقيقة', value: 'voicePts' }, { name: 'حد نقاط الفويس اليومي', value: 'voiceCap' },
        { name: 'نقاط الستريك اليومي', value: 'streakPts' }, { name: 'نقاط استلام التكت', value: 'ticketClaimPts' }, { name: 'نقاط لكل نجمة تقييم للإداري', value: 'ratingPts' }))
      .addIntegerOption(o => o.setName('value').setDescription('القيمة').setRequired(true).setMinValue(0)))
    .addSubcommand(s => s.setName('milestone').setDescription('جائزة لمرحلة ستريك')
      .addIntegerOption(o => o.setName('days').setDescription('عدد الأيام').setRequired(true).setMinValue(1))
      .addIntegerOption(o => o.setName('points').setDescription('النقاط'))
      .addRoleOption(o => o.setName('role').setDescription('رتبة')))
    .addSubcommand(s => s.setName('stats').setDescription('عرض الإعدادات')),

  new S().setName('top').setDescription('رسالة التوب: صورة + أزرار').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('send').setDescription('إرسال صورة التوب مع أزرار (ستريك / شات / فويس / تفاعلي / نقاط)، وتتحدث لحالها')
      .addChannelOption(o => o.setName('channel').setDescription('الروم (الافتراضي: هذا الروم)').addChannelTypes(...TXT))
      .addStringOption(o => o.setName('category').setDescription('القسم اللي يظهر أول').addChoices(
        { name: 'نقاط', value: 'points' }, { name: 'فويس', value: 'voice' }, { name: 'شات', value: 'chat' }, { name: 'ستريك', value: 'streak' }))),

  new S().setName('ticket').setDescription('نظام التكت').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('setup').setDescription('إعدادات التكت')
      .addChannelOption(o => o.setName('category').setDescription('كاتجوري التكتات').addChannelTypes(ChannelType.GuildCategory))
      .addChannelOption(o => o.setName('log').setDescription('روم لوق التكتات (النسخة + التقييم)').addChannelTypes(...TXT))
      .addRoleOption(o => o.setName('staff_role').setDescription('رتبة إدارة عامة تشوف كل الأقسام'))
      .addBooleanOption(o => o.setName('remove').setDescription('حذف رتبة الإدارة بدل إضافتها'))
      .addBooleanOption(o => o.setName('rating').setDescription('تقييم الإداري قبل الإغلاق (مفعل افتراضياً)')))
    .addSubcommand(s => s.setName('cat-add').setDescription('إضافة قسم تكت').addStringOption(name)
      .addRoleOption(o => o.setName('role').setDescription('رتبة إداريين القسم').setRequired(true))
      .addStringOption(desc).addStringOption(o => o.setName('emoji').setDescription('ايموجي للزر (اختياري)')))
    .addSubcommand(s => s.setName('cat-remove').setDescription('حذف قسم').addStringOption(name))
    .addSubcommand(s => s.setName('cat-list').setDescription('أقسام التكت'))
    .addSubcommand(s => s.setName('panel').setDescription('نشر لوحة فتح التكت').addChannelOption(o => ch(o))
      .addStringOption(o => o.setName('title').setDescription('عنوان اللوحة')).addStringOption(o => o.setName('text').setDescription('نص اللوحة'))
      .addStringOption(o => o.setName('image').setDescription('رابط صورة (اختياري)')))
    .addSubcommand(s => s.setName('points').setDescription('نقاط الإداريين من التكت')
      .addIntegerOption(o => o.setName('claim').setDescription('نقاط استلام التكت').setMinValue(0))
      .addIntegerOption(o => o.setName('per_star').setDescription('نقاط لكل نجمة يعطيها العضو (5 نجوم = ×5)').setMinValue(0)))
    .addSubcommand(s => s.setName('stats').setDescription('إحصائيات إداري').addUserOption(o => usr(o, false)))
    .addSubcommand(s => s.setName('staff-top').setDescription('أفضل الإداريين')),

  new S().setName('myrank').setDescription('بطاقة رتبتي: كم باقي لك للترقية'),

  new S().setName('rank').setDescription('رتب الإداريين (نقاط + تكت + أيام)').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('setup').setDescription('الإعدادات')
      .addChannelOption(o => o.setName('log').setDescription('روم لوق الترقيات والإنذارات').addChannelTypes(...TXT))
      .addChannelOption(o => o.setName('requests').setDescription('روم طلبات الترقية').addChannelTypes(...TXT))
      .addRoleOption(o => o.setName('review_role').setDescription('رتبة المراجعين (تقبل/ترفض الطلبات)'))
      .addRoleOption(o => o.setName('admin_role').setDescription('رتبة Admin'))
      .addIntegerOption(o => o.setName('warn_delay').setDescription('أيام تأخير الترقية لكل إنذار (افتراضي 7)').setMinValue(0).setMaxValue(60))
      .addBooleanOption(o => o.setName('inactivity').setDescription('تنزيل رتبة الغائب أسبوعين بدون عذر تلقائياً')))
    .addSubcommand(s => s.setName('role').setDescription('ربط رتبة ديسكورد باسم رتبة بالسلم')
      .addStringOption(o => rankChoice(o)).addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true)))
    .addSubcommand(s => s.setName('req').setDescription('تعديل شروط رتبة')
      .addStringOption(o => rankChoice(o))
      .addIntegerOption(o => o.setName('points').setDescription('النقاط').setMinValue(0)).addIntegerOption(o => o.setName('tickets').setDescription('التكتات').setMinValue(0)).addIntegerOption(o => o.setName('days').setDescription('الأيام').setMinValue(0)))
    .addSubcommand(s => s.setName('list').setDescription('السلم والإعدادات'))
    .addSubcommand(s => s.setName('panel').setDescription('نشر لوحة شرح النظام مع أزرار رتبتي وطلب الترقية').addChannelOption(o => ch(o))
      .addStringOption(o => o.setName('image').setDescription('رابط صورة (اختياري)')))
    .addSubcommand(s => s.setName('enroll').setDescription('تسجيل عضو برتبة (يبدأ عدّاده من الصفر)').addUserOption(o => usr(o)).addStringOption(o => rankChoice(o)))
    .addSubcommand(s => s.setName('check').setDescription('تقدم عضو').addUserOption(o => usr(o)))
    .addSubcommand(s => s.setName('promote').setDescription('ترقية عضو للرتبة التالية').addUserOption(o => usr(o)).addBooleanOption(o => o.setName('force').setDescription('تجاوز الشروط')))
    .addSubcommand(s => s.setName('demote').setDescription('تنزيل رتبة').addUserOption(o => usr(o)).addStringOption(o => o.setName('reason').setDescription('السبب')))
    .addSubcommand(s => s.setName('admin').setDescription('منح رتبة Admin (من Alpha فقط)').addUserOption(o => usr(o)))
    .addSubcommand(s => s.setName('warn').setDescription('إنذار (يأخر الترقية)').addUserOption(o => usr(o)).addStringOption(o => o.setName('reason').setDescription('السبب')))
    .addSubcommand(s => s.setName('unwarn').setDescription('سحب إنذار').addUserOption(o => usr(o)))
    .addSubcommand(s => s.setName('excuse').setDescription('عذر غياب (ما ينزل رتبته)').addUserOption(o => usr(o))
      .addIntegerOption(o => o.setName('days').setDescription('عدد الأيام').setRequired(true).setMinValue(1).setMaxValue(90))),

  new S().setName('promo').setDescription('نظام الترقيات بالنقاط').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('add').setDescription('إضافة درجة ترقية (نقاط ← رتبة)')
      .addIntegerOption(o => o.setName('points').setDescription('النقاط المطلوبة').setRequired(true).setMinValue(1))
      .addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true))
      .addStringOption(o => o.setName('source').setDescription('من وين تُحسب النقاط').addChoices(
        { name: 'كل النقاط المكتسبة (افتراضي)', value: 'all' }, { name: 'نقاط التكت فقط (للإداريين)', value: 'tickets' })))
    .addSubcommand(s => s.setName('remove').setDescription('حذف درجة').addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('سلم الترقيات'))
    .addSubcommand(s => s.setName('log').setDescription('روم إعلان الترقيات').addChannelOption(o => ch(o)))
    .addSubcommand(s => s.setName('mode').setDescription('هل تُسحب رتبة الدرجة السابقة عند الترقية؟').addBooleanOption(o => o.setName('replace').setDescription('نعم = تُسحب').setRequired(true)))
    .addSubcommand(s => s.setName('progress').setDescription('تقدّم عضو نحو الترقية القادمة').addUserOption(o => usr(o, false))),

  new S().setName('points').setDescription('إدارة النقاط').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('give').setDescription('إعطاء نقاط').addUserOption(usr).addIntegerOption(o => o.setName('amount').setDescription('العدد').setRequired(true).setMinValue(1)))
    .addSubcommand(s => s.setName('remove').setDescription('خصم نقاط').addUserOption(usr).addIntegerOption(o => o.setName('amount').setDescription('العدد').setRequired(true).setMinValue(1)))
    .addSubcommand(s => s.setName('set').setDescription('ضبط رصيد').addUserOption(usr).addIntegerOption(o => o.setName('amount').setDescription('العدد').setRequired(true).setMinValue(0))),
  new S().setName('balance').setDescription('رصيد النقاط').addUserOption(o => usr(o, false)),

  new S().setName('shop').setDescription('المتجر').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('add-role').setDescription('منتج: رتبة').addStringOption(name).addIntegerOption(price).addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true))
      .addIntegerOption(o => o.setName('hours').setDescription('مدة الرتبة بالساعات (فاضي = دائمة)').setMinValue(1)).addIntegerOption(stock).addIntegerOption(limit).addStringOption(desc))
    .addSubcommand(s => s.setName('add-shield').setDescription('منتج: درع ستريك').addStringOption(name).addIntegerOption(price).addIntegerOption(stock).addIntegerOption(limit).addStringOption(desc))
    .addSubcommand(s => s.setName('add-code').setDescription('منتج: أكواد تتسلّم تلقائياً').addStringOption(name).addIntegerOption(price).addStringOption(o => o.setName('codes').setDescription('الأكواد مفصولة بفاصلة').setRequired(true)).addIntegerOption(limit).addStringOption(desc))
    .addSubcommand(s => s.setName('add-manual').setDescription('منتج: يدوي (الإدارة تسلّمه)').addStringOption(name).addIntegerOption(price).addIntegerOption(stock).addIntegerOption(limit).addStringOption(desc))
    .addSubcommand(s => s.setName('remove').setDescription('حذف منتج').addStringOption(o => o.setName('id').setDescription('الآيدي').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('المنتجات'))
    .addSubcommand(s => s.setName('panel').setDescription('نشر المتجر').addChannelOption(o => ch(o)))
    .addSubcommand(s => s.setName('log').setDescription('روم لوق المشتريات').addChannelOption(o => ch(o))),

  new S().setName('task').setDescription('مهام تعطي نقاط').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('add').setDescription('إضافة مهمة').addStringOption(name).addStringOption(o => o.setName('url').setDescription('الرابط').setRequired(true))
      .addIntegerOption(o => o.setName('reward').setDescription('النقاط').setRequired(true).setMinValue(1)).addStringOption(desc)
      .addIntegerOption(o => o.setName('cooldown_hours').setDescription('كل كم ساعة تتكرر (فاضي = مرة وحدة)').setMinValue(1)))
    .addSubcommand(s => s.setName('remove').setDescription('حذف مهمة').addStringOption(o => o.setName('id').setDescription('الآيدي').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('المهام'))
    .addSubcommand(s => s.setName('panel').setDescription('نشر المهام').addChannelOption(o => ch(o))),

  new S().setName('ban').setDescription('باند عضو').setDefaultMemberPermissions(P.BanMembers).addUserOption(usr).addStringOption(rsn)
    .addIntegerOption(o => o.setName('delete_days').setDescription('حذف رسائله (أيام)').setMinValue(0).setMaxValue(7)),
  new S().setName('unban').setDescription('فك باند').setDefaultMemberPermissions(P.BanMembers).addStringOption(o => o.setName('user_id').setDescription('آيدي العضو').setRequired(true)).addStringOption(rsn),
  new S().setName('kick').setDescription('طرد عضو').setDefaultMemberPermissions(P.KickMembers).addUserOption(usr).addStringOption(rsn),
  new S().setName('timeout').setDescription('تايم أوت').setDefaultMemberPermissions(P.ModerateMembers).addUserOption(usr).addStringOption(dur()).addStringOption(rsn),
  new S().setName('untimeout').setDescription('فك تايم أوت').setDefaultMemberPermissions(P.ModerateMembers).addUserOption(usr).addStringOption(rsn),
  new S().setName('warn').setDescription('تحذير (مع رتبة حسب العدد)').setDefaultMemberPermissions(P.ModerateMembers).addUserOption(usr).addStringOption(rsn),
  new S().setName('warns').setDescription('تحذيرات عضو').setDefaultMemberPermissions(P.ModerateMembers).addUserOption(usr),
  new S().setName('mod').setDescription('إعدادات الإدارة').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('warn-roles').setDescription('رتب التحذيرات (1 ثم 2 ثم 3)')
      .addRoleOption(o => o.setName('level1').setDescription('رتبة التحذير الأول').setRequired(true))
      .addRoleOption(o => o.setName('level2').setDescription('رتبة التحذير الثاني')).addRoleOption(o => o.setName('level3').setDescription('رتبة التحذير الثالث وما بعده')))
    .addSubcommand(s => s.setName('clear-warns').setDescription('مسح تحذيرات عضو').addUserOption(usr)),

  new S().setName('prefix').setDescription('البريفكس والأوامر النصية').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('set').setDescription('تغيير البريفكس').addStringOption(o => o.setName('value').setDescription('مثال: - أو ! أو .').setRequired(true).setMaxLength(5)))
    .addSubcommand(s => s.setName('mode').setDescription('وضع الأوامر النصية').addStringOption(o => o.setName('mode').setDescription('الوضع').setRequired(true).addChoices(
      { name: 'بريفكس فقط', value: 'prefix' }, { name: 'بدون بريفكس فقط', value: 'none' }, { name: 'الاثنين', value: 'both' })))
    .addSubcommand(s => s.setName('show').setDescription('عرض الإعدادات')),

  new S().setName('music').setDescription('بوتات الموسيقى لزر الروم المؤقت').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('add').setDescription('إضافة بوت موسيقى').addUserOption(o => o.setName('bot').setDescription('البوت').setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('حذف بوت موسيقى').addUserOption(o => o.setName('bot').setDescription('البوت').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('بوتات الموسيقى')),

  new S().setName('help').setDescription('عرض كل الأوامر'),
  new S().setName('الاوامر').setDescription('عرض كل الأوامر'),

  new S().setName('autoreply').setDescription('الردود التلقائية').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => arOpts(s.setName('add').setDescription('رد تلقائي جديد (كلمة ← رد)')))
    .addSubcommand(s => arOpts(s.setName('edit').setDescription('تعديل رد').addStringOption(o => o.setName('id').setDescription('الآيدي من /autoreply list').setRequired(true))))
    .addSubcommand(s => s.setName('list').setDescription('عرض الردود'))
    .addSubcommand(s => s.setName('remove').setDescription('حذف رد').addStringOption(o => o.setName('id').setDescription('الآيدي').setRequired(true)))
    .addSubcommand(s => ['channel', 'channel2', 'channel3', 'channel4', 'channel5'].reduce((b, n) => b.addChannelOption(o => o.setName(n).setDescription('روم').addChannelTypes(...TXT)), s.setName('channels').setDescription('تحديد رومات رد (فاضي = كل الرومات)').addStringOption(o => o.setName('id').setDescription('الآيدي').setRequired(true))).addBooleanOption(o => o.setName('all').setDescription('كل الرومات'))),

  new S().setName('archive').setDescription('الأرشيف').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('channel').setDescription('روم الأرشيف').addChannelOption(o => ch(o)))
    .addSubcommand(s => s.setName('mode').setDescription('شكل الأرشيف').addStringOption(o => o.setName('mode').setDescription('الشكل').setRequired(true).addChoices({ name: 'رسالة', value: 'message' }, { name: 'ملف', value: 'file' }, { name: 'رسالة + ملف', value: 'both' })))
    .addSubcommand(s => s.setName('role').setDescription('رتبة مسموح لها بالأرشفة').addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true)).addBooleanOption(o => o.setName('remove').setDescription('حذفها من القائمة')))
    .addSubcommand(s => s.setName('save').setDescription('أرشفة رسالة بالآيدي').addStringOption(o => o.setName('message_id').setDescription('آيدي الرسالة').setRequired(true)).addChannelOption(o => o.setName('channel').setDescription('روم الرسالة (الافتراضي هذا الروم)').addChannelTypes(...TXT)))
    .addSubcommand(s => s.setName('show').setDescription('عرض الإعدادات')),

  new S().setName('rolecmd').setDescription('أوامر رتب مخصصة (مثل: صور @عضو)').setDefaultMemberPermissions(P.ManageGuild)
    .addSubcommand(s => s.setName('add').setDescription('إضافة أمر رتبة').addStringOption(o => o.setName('word').setDescription('الكلمة مثل: صور').setRequired(true)).addRoleOption(o => o.setName('role').setDescription('الرتبة اللي تنعطى').setRequired(true))
      .addStringOption(o => o.setName('reply').setDescription('رد بعد الإعطاء: {target} {role} {user}')).addStringOption(o => o.setName('remove_word').setDescription('كلمة سحب الرتبة (اختياري)'))
      .addRoleOption(o => o.setName('allowed_role').setDescription('رتبة تقدر تستخدم الأمر (غير إدارة الرتب)')))
    .addSubcommand(s => s.setName('list').setDescription('عرض الأوامر'))
    .addSubcommand(s => s.setName('remove').setDescription('حذف أمر').addStringOption(o => o.setName('id').setDescription('الآيدي').setRequired(true))),
];

const MOD = new Set(['ban', 'unban', 'kick', 'timeout', 'untimeout', 'warn', 'warns', 'mod']);

async function run(i) {
  const n = i.commandName;
  if (n === 'خط' || n === 'رياكشن') { await autoCommand(i); return true; }
  if (n === 'jail') { await jail.command(i); return true; }
  if (n === 'eco') {
    if (i.options.getSubcommand() === 'top') {
      await i.deferReply({ flags: ui.EPH });
      try { await top.publish(i.client, i.guild, i.options.getChannel('channel')); await i.editReply(`${E('check')} تم نشر التوب. يتحدث كل دقيقتين.`); }
      catch (e) { await i.editReply(`${E('cross')} ${e.message}`); }
      return true;
    }
    await eco.command(i); return true;
  }
  if (n === 'top') {
    await i.deferReply({ flags: ui.EPH });
    try { await top.publish(i.client, i.guild, i.options.getChannel('channel') || i.channel, i.options.getString('category') || 'points'); await i.editReply(`${E('check')} تم إرسال التوب. يتحدث كل دقيقتين.`); }
    catch (e) { await i.editReply(`${E('cross')} ${e.message}`); }
    return true;
  }
  if (n === 'myrank') { await i.deferReply({ flags: ui.EPH }); await i.editReply(await ranks.cardPayload(i.guild, i.member)); return true; }
  if (n === 'rank') { await ranks.command(i); return true; }
  if (n === 'ticket') { await tickets.command(i); return true; }
  if (n === 'promo') { await promo.command(i); return true; }
  if (n === 'points' || n === 'balance') { await eco.command(i); return true; }
  if (n === 'shop' || n === 'task') { await shop.command(i); return true; }
  if (MOD.has(n)) { await mod.slash(i); return true; }
  if (n === 'prefix') { await prefix.command(i); return true; }
  if (n === 'help' || n === 'الاوامر') { await help.command(i); return true; }
  if (n === 'autoreply') { await autoreply.command(i); return true; }
  if (n === 'archive') { await archive.command(i); return true; }
  if (n === 'rolecmd') { await rolecmd.command(i); return true; }
  if (n === 'music') {
    const s = db.guild(i.guildId).settings, sub = i.options.getSubcommand();
    s.musicBots ||= [];
    const say = t => i.reply(ui.msg(ui.box({ body: `${E('music')} ${t}`, footer: BRAND }), { eph: true }));
    if (sub === 'add') { const b = i.options.getUser('bot'); if (!s.musicBots.includes(b.id)) s.musicBots.push(b.id); db.save(); return say(`تمت إضافة <@${b.id}>. (${s.musicBots.length} بوت)`), true; }
    if (sub === 'remove') { const b = i.options.getUser('bot'); s.musicBots = s.musicBots.filter(x => x !== b.id); db.save(); return say(`تم حذف <@${b.id}>.`), true; }
    return say(s.musicBots.map(x => `<@${x}>`).join('\n') || 'ما فيه بوتات موسيقى. أضف بـ `/music add`.'), true;
  }
  return false;
}

module.exports = { builders: builders.map(b => b), run };
};

/* ================= prefix ================= */
$f.prefix = module => {
// أوامر نصية: بريفكس / بدون بريفكس / الاثنين (يحتاج Message Content Intent)
const { PermissionFlagsBits: P } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const mod = require('./moderation')('modactions');
const bans = require('./moderation')('bans');
const jail = require('./moderation')('jail');
const eco = require('./economy')('eco');
const help = $load('help');

const CMDS = {
  ban: ['ban', 'باند'], unban: ['unban', 'فك_باند'], kick: ['kick', 'طرد'],
  timeout: ['timeout', 'mute', 'تايم', 'ميوت'], untimeout: ['untimeout', 'unmute', 'فك_تايم'],
  warn: ['warn', 'تحذير'], warns: ['warns', 'تحذيرات'], jail: ['jail', 'سجن'], release: ['release', 'افراج', 'إفراج'],
  points: ['points', 'نقاط', 'رصيد'], streak: ['streak', 'ستريك'], top: ['top', 'توب', 'ارسل_توب'], myrank: ['myrank', 'رتبتي'], help: ['help', 'اوامر', 'الاوامر', 'مساعدة'],
};
const LOOKUP = Object.fromEntries(Object.entries(CMDS).flatMap(([k, arr]) => arr.map(a => [a, k])));
const NEED = { top: P.ManageGuild, ban: P.BanMembers, unban: P.BanMembers, kick: P.KickMembers, timeout: P.ModerateMembers, untimeout: P.ModerateMembers, warn: P.ModerateMembers, warns: P.ModerateMembers, jail: P.ModerateMembers, release: P.ModerateMembers };
const S = gid => { const s = db.guild(gid).settings; s.prefix ??= '-'; s.prefixMode ||= 'prefix'; return s; };
const idOf = t => (t || '').replace(/[<@!>]/g, '').match(/^\d{15,22}$/)?.[0] || null;

async function onMessage(client, m) {
  if (!m.guildId || m.author.bot || !m.content) return;
  const s = S(m.guildId);
  let text = m.content.trim(), viaPrefix = false;
  if (s.prefixMode !== 'none' && s.prefix && text.startsWith(s.prefix)) { text = text.slice(s.prefix.length); viaPrefix = true; }
  else if (s.prefixMode === 'prefix') return;
  const parts = text.split(/\s+/); const cmd = LOOKUP[(parts[0] || '').toLowerCase()];
  if (!cmd) return;
  if ((cmd === 'points' || cmd === 'streak' || cmd === 'help' || cmd === 'top' || cmd === 'myrank') && !viaPrefix) return;          // العامة تحتاج بريفكس عشان ما تزعج الشات
  if (NEED[cmd] && !m.member.permissions.has(NEED[cmd])) return;               // بدون صلاحية: تجاهل صامت

  const reply = (t, good = true) => m.channel.send({
    ...ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` })), reply: { messageReference: m.id, failIfNotExists: false }, allowedMentions: { repliedUser: false },
  }).catch(() => {});
  const uid = idOf(parts[1]);
  const rest = a => parts.slice(a).join(' ') || undefined;
  try {
    if (cmd === 'top') { await require('./economy')('top').publish(client, m.guild, m.channel); return m.delete().catch(() => {}); }
    if (cmd === 'myrank') return m.channel.send({ ...(await require('./economy')('ranks').cardPayload(m.guild, m.member)), reply: { messageReference: m.id, failIfNotExists: false }, allowedMentions: { repliedUser: false } }).catch(() => {});
    if (cmd === 'help') return m.channel.send({ ...help.payload(null), reply: { messageReference: m.id, failIfNotExists: false }, allowedMentions: { repliedUser: false } }).catch(() => {});
    if (cmd === 'points') { const id = uid || m.author.id; return reply(`${E('coin')} رصيد <@${id}>: **${eco.U(m.guildId, id).points}** نقطة • ستريك **${eco.U(m.guildId, id).streak}**`); }
    if (cmd === 'streak') { const u = eco.U(m.guildId, m.author.id); return reply(`${E('flame')} ستريكك **${u.streak}** يوم (أطول: ${u.best})`); }
    if (!uid) return reply(`اكتب العضو: \`${viaPrefix ? s.prefix : ''}${parts[0]} @عضو\``, false);
    if (cmd === 'ban') return reply(await mod.ban(m.guild, m.member, uid, rest(2), 0, m.url));
    if (cmd === 'unban') return reply(await mod.unban(m.guild, m.member, uid, rest(2), m.url));
    if (cmd === 'warns') return reply(`تحذيرات <@${uid}>:\n${mod.warns(m.guild, uid)}`);
    const tm = await m.guild.members.fetch(uid).catch(() => null);
    if (!tm) return reply('العضو مو موجود بالسيرفر.', false);
    if (cmd === 'kick') return reply(await mod.kick(m.guild, m.member, tm, rest(2), m.url));
    if (cmd === 'warn') return reply(await mod.warn(m.guild, m.member, tm, rest(2), m.url));
    if (cmd === 'untimeout') return reply(await mod.untimeout(m.guild, m.member, tm, rest(2), m.url));
    if (cmd === 'timeout' || cmd === 'jail') {
      const ms = bans.parse(parts[2]);
      if (!ms || Number.isNaN(ms)) return reply(`اكتب المدة: \`${parts[0]} @عضو 30m السبب\` (m / h / d / w)`, false);
      if (cmd === 'timeout') return reply(await mod.timeout(m.guild, m.member, tm, ms, rest(3), m.url));
      await jail.jail(m.guild, tm, { ms, reason: rest(3) || 'بدون سبب', by: m.author.id });
      return reply(`تم سجن <@${uid}>.`);
    }
    if (cmd === 'release') { await jail.release(m.guild, uid, { by: m.author.id, reason: rest(2) || 'إفراج يدوي' }); return reply(`تم الإفراج عن <@${uid}>.`); }
  } catch (e) { reply(e.message, false); }
}

async function command(i) {
  const s = S(i.guildId), sub = i.options.getSubcommand();
  const say = t => i.reply(ui.msg(ui.box({ body: `${E('check')} ${t}` }), { eph: true }));
  if (sub === 'set') { s.prefix = i.options.getString('value').trim().slice(0, 5); if (s.prefixMode === 'none') s.prefixMode = 'both'; db.save(); return say(`البريفكس الحين: \`${s.prefix}\` (الوضع: ${s.prefixMode})`); }
  if (sub === 'mode') { s.prefixMode = i.options.getString('mode'); db.save(); return say(`وضع الأوامر: **${{ prefix: 'بريفكس فقط', none: 'بدون بريفكس فقط', both: 'الاثنين' }[s.prefixMode]}**`); }
  return i.reply(ui.msg(ui.box({
    title: 'الأوامر النصية',
    body: `البريفكس: \`${s.prefix}\`\nالوضع: **${{ prefix: 'بريفكس فقط', none: 'بدون بريفكس فقط', both: 'الاثنين' }[s.prefixMode]}**\n\nالأوامر: ban/باند • unban/فك_باند • kick/طرد • timeout/تايم • untimeout/فك_تايم • warn/تحذير • warns/تحذيرات • jail/سجن • release/افراج • points/نقاط • streak/ستريك`,
    footer: BRAND,
  }), { eph: true }));
}

module.exports = { onMessage, command };
};

/* ================= help ================= */
$f.help = module => {
// /help أو /الاوامر: كل الأوامر مقسمة أقسام (قائمة اختيار)
const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const ui = require('./core')('ui');
const { E, X } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const SECTIONS = [
  { k: 'voice', t: 'الرومات المؤقتة', i: 'speaker', lines: [
    '`/setup voice` تفعيل النظام ونشر اللوحة', '`/setup image` صورة اللوحة', '`/setup report` روم البلاغات ورتبتها',
    '`/music add|remove|list` بوتات الموسيقى', '`/tempban add|remove|list` منع/تايم من إنشاء الرومات',
    'زر **إبلاغ عن تخريب** في اللوحة: السالفة ← قبول/رفض ← إجراءات (حذف الروم، باند، تايم أوت...)'] },
  { k: 'jail', t: 'السجن', i: 'lock', lines: [
    '`/jail setup` تجهيز السجن', '`/jail add` سجن عضو (مدة + سبب)', '`/jail release` إفراج', '`/jail list` السجناء', '`/jail history` سوابق عضو',
    '`/jail immune` رتبة مستثناة • `/jail keep` رتبة تبقى مع السجين', '`/jail quran` مصدر القرآن • `/jail durations` مدد المخالفات'] },
  { k: 'mod', t: 'الإدارة', i: 'hammer', lines: [
    '`/ban` `/unban` `/kick` `/timeout` `/untimeout` `/warn` `/warns`', '`/mod warn-roles` رتب التحذيرات • `/mod clear-warns`',
    'كلها بلوق الإدارة. نصياً: ban/باند • kick/طرد • timeout/تايم • warn/تحذير • jail/سجن • release/افراج'] },
  { k: 'eco', t: 'النقاط والستريك', i: 'flame', lines: [
    '`/eco streak` روم الستريك • `/eco streak-panel` لوحة الستريك', '`/top send` أو `-توب`: صورة التوب + أزرار (ستريك / شات / فويس / تفاعلي / نقاط) وتتحدث لحالها', '`/eco config` الأسعار والحدود، ونقاط الستريك اليومي والتكت والتقييم • `/eco milestone` جوائز المراحل • `/eco stats`',
    '`/points give|remove|set` • `/balance` رصيدك'] },
  { k: 'ticket', t: 'التكت وتقييم الإداريين', i: 'ticket', lines: [
    '`/ticket setup` الكاتجوري وروم اللوق ورتبة الإدارة وتفعيل التقييم', '`/ticket cat-add|cat-remove|cat-list` أقسام التكت (لكل قسم رتبة إداريين)', '`/ticket panel` نشر لوحة فتح التكت',
    '`/ticket points claim:20 per_star:5` نقاط الاستلام ونقاط كل نجمة', '`/ticket stats` إحصائيات إداري • `/ticket staff-top` أفضل الإداريين',
    'الإداري يستلم بزر **استلام** (ياخذ نقاط). عند **الإغلاق** صاحب التكت يقيّم الإداري من 1 إلى 5 (أو يتخطى) وينحفظ التقييم في اللوق.'] },
  { k: 'rank', t: 'رتب الإداريين', i: 'up', lines: [
    '`/myrank` أو `-رتبتي`: بطاقة تبين كم باقي للترقية (نقاط • تكت • أيام) + زر **طلب الترقية**',
    '`/rank setup` اللوق وروم الطلبات ورتبة المراجعين وAdmin • `/rank role` ربط رتب السلم • `/rank req` تعديل الشروط • `/rank panel` نشر لوحة الشرح',
    '`/rank enroll|check|promote|demote|admin|warn|unwarn|excuse` إدارة الأعضاء',
    'النقاط = تكت×10 + كل 100 رسالة×5 + كل ساعة فويس×3. العدّادات تبدأ من صفر بعد كل ترقية، وكل إنذار يأخر الترقية 7 أيام.'] },
  { k: 'promo', t: 'الترقيات بالنقاط', i: 'up', lines: [
    '`/promo add points:500 role:@رتبة source:` درجة بالسلم (كل النقاط المكتسبة، أو نقاط التكت فقط للإداريين)', '`/promo remove|list|log|mode|progress`',
    'الرتبة تنعطى تلقائياً أول ما توصل النقاط (فحص كل دقيقة)، والعضو يشوف ترقيته القادمة في `/balance`.'] },
  { k: 'shop', t: 'المتجر والمهام', i: 'cart', lines: [
    '`/shop add-role|add-shield|add-code|add-manual` إضافة منتج', '`/shop remove|list|panel|log`', '`/task add|remove|list|panel` مهام رابط تعطي نقاط'] },
  { k: 'auto', t: 'الردود والأرشيف والرتب', i: 'chat', lines: [
    '`/autoreply add|edit|list|remove|channels` ردود تلقائية (كلمة ← رد، بجملة أو نفس الكلمة، رومات وسماح برتبة)',
    '`/archive channel|mode|role|save|show` أرشيف: رد على رسالة واكتب **ارشيف** (أو آيدي/رابط الرسالة + ارشيف)',
    '`/rolecmd add|list|remove` أمر رتبة: مثل **صور @عضو** يعطيه الرتبة'] },
  { k: 'social', t: 'السوشل', i: 'link', lines: ['`/social add` ربط حساب (تيك توك/يوتيوب/تويتش/كيك/انستقرام/X/RSS)', '`/social list` • `/social test` إشعار تجريبي • `/social remove`'] },
  { k: 'apply', t: 'التقديمات', i: 'doc', lines: ['`/apply create` • `/apply question-add|question-remove`', '`/apply panel` نشر اللوحة • `/apply toggle` فتح/قفل • `/apply list|delete`'] },
  { k: 'content', t: 'التعليمات والخريطة', i: 'rename', lines: ['`/sticky set|remove|list` تعليمات ثابتة تنزل تحت كل رسالة', '`/map add|remove|list|publish` خريطة السيرفر'] },
  { k: 'setup', t: 'اللوقات والإعدادات', i: 'gear', lines: [
    '`/setup logs` تحديد روم لوق • `/setup logs-auto` ينشئ قنوات اللوقات', '`/prefix set|mode|show` البريفكس: بريفكس / بدون / الاثنين',
    '**الداشبورد** تقدر تضبط منه كل شي (تبويب الضبط).'] },
  { k: 'host', t: 'الاستضافة والنسخ', i: 'bot', lines: [
    '`/تشغيل` تشغيل بوت مستضاف • `/host upload|list|stop|restart|logs|remove`', '`/حالة` التحكم بالحالة (Teem Leo والمستضافة)',
    '`/backup` نسخة الحين • `/restore` استرجاع من ملف'] },
];

function payload(key) {
  const sec = SECTIONS.find(s => s.k === key);
  const body = sec ? sec.lines.map(l => `• ${l}`).join('\n')
    : SECTIONS.map(s => `${E(s.i)} **${s.t}** — ${s.lines.length}`).join('\n') + '\n\nاختر قسم من القائمة تحت عشان تشوف أوامره.';
  const menu = new StringSelectMenuBuilder().setCustomId('hp:sel').setPlaceholder('اختر قسم').addOptions([
    { label: 'كل الأقسام', value: 'all' },
    ...SECTIONS.map(s => ({ label: s.t, value: s.k, ...(X(s.i) ? { emoji: X(s.i) } : {}) })),
  ]);
  return ui.msg(ui.box({ title: sec ? `${E(sec.i)} ${sec.t}` : `${E('list')} الأوامر`, body, rows: [new ActionRowBuilder().addComponents(menu)], footer: `${BRAND} • /help` }));
}
const command = i => i.reply({ ...payload(null), flags: ui.V2 | ui.EPH });
const handle = i => i.isStringSelectMenu() && i.update(payload(i.values[0] === 'all' ? null : i.values[0]));

module.exports = { payload, command, handle };
};

/* ================= channels ================= */
$f.channels = module => {
const { placeBelow, UserError, idOf, getMember, findRole, findChannel, checkRole, checkHierarchy, usage, log } = require('./core')('utils');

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
    const role = await msg.guild.roles.create({ name, reason: msg.author.tag }).catch(() => { throw new UserError('ما قدرت أنشئ الرتبة.'); });
    await placeBelow(msg.guild, role, g.custom.groupAnchor);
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
};

/* ================= moderation ================= */
$f.moderation = module => {
const { UserError, idOf, getMember, checkHierarchy, parseDuration, dm, usage, log, send } = require('./core')('utils');
const db = require('./core')('pdb');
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
};

/* ================= settings ================= */
$f.settings = module => {
const { UserError, idOf, getMember, findRole, findChannel, checkRole, usage, send, icon } = require('./core')('utils');
const db = require('./core')('pdb');

const toggle = (arr, v) => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); return i < 0; };
const FEATURES = { badwords: 'فلتر الكلمات', spam: 'السبام', invites: 'الدعوات', links: 'الروابط', repeat: 'تكرار الكلام', imgmulti: 'الصور في أكثر من روم' };
const SPECIAL = { images: ['صور', 'صور'], here: ['هير', 'هير'], live: ['لايف', 'لايف'] };

const cmds = [
  { name: 'setprefix', aliases: ['بادئة', 'تغيير-البادئة'], category: 'settings', async run({ args, g }) {
    if (!args[0] || args[0].length > 3) throw new UserError('اكتب بادئة من ١ إلى ٣ رموز.');
    g.prefix = args[0]; db.save();
  } },
  { name: 'perm', aliases: ['صلاحية', 'صلاحيات'], category: 'settings', async run({ msg, args, g, client }) {
    const key = (args[0] || '').toLowerCase(), cmd = client.commands.get(g.aliases[key] || key) || client.aliasMap.get(key);
    if (!cmd) throw usage(g, 'perm <الأمر> <@الرتبة | clear>   (الرتبة مرة تضيف ومرة تحذف)');
    if (!args[1]) {
      const r = g.perms[cmd.name] || [];
      await send(msg, `**${cmd.name}** يستخدمه: ${r.length ? r.map(x => `<@&${x}>`).join(' ') : 'الأدمن فقط (افتراضي)'}`);
      return { silent: true };
    }
    if (args[1] === 'clear' || args[1] === 'مسح') { delete g.perms[cmd.name]; db.save(); return; }
    const role = findRole(msg.guild, args.slice(1).join(' ')); if (!role) throw new UserError('ما لقيت الرتبة.');
    const list = g.perms[cmd.name] ||= []; toggle(list, role.id);
    if (!list.length) delete g.perms[cmd.name];
    db.save();
  } },
  { name: 'setupranks', aliases: ['ربط-الرتب'], category: 'roles', async run({ msg, g, client }) {
    if (msg.author.id !== msg.guild.ownerId) throw new UserError('هذا الأمر لمالك السيرفر فقط.');
    const ranks = require('./economy')('ranks'), { found, missing } = ranks.linkRoles(msg.guild);
    const from = {
      Newbie: ['warn', 'warnings', 'clear'],
      Skilled: ['timeout', 'untimeout', 'vmute', 'vkick'],
      Supreme: ['kick', 'lock', 'vpull', 'prison', 'unprison'],
      Alpha: ['ban', 'unban'],
    };
    for (const [min, cmds] of Object.entries(from)) {
      const ids = ranks.NAMES.slice(ranks.NAMES.indexOf(min)).filter(n => found[n]).map(n => found[n].id);
      if (ids.length) for (const c of cmds) g.perms[c] = [...ids];
    }
    // الرتبة العليا تاخذ كل الأوامر، فلازم Admin تكون فوق كل رتب السلم
    const top = found.Admin && ranks.NAMES.every(n => !found[n] || found[n].position < found.Admin.position);
    if (top) g.highRole = found.Admin.id;
    db.save();
    await send(msg, [
      `**انربطت:** ${Object.entries(found).map(([n, x]) => `${n} ← <@&${x.id}>`).join('، ') || 'ولا رتبة'}`,
      missing.length ? `**ما لقيتها أو مكررة:** ${missing.join('، ')}` : '',
      found.Admin && !top ? 'رتبة Admin لازم تكون فوق رتب السلم، ما خليتها رتبة عليا.' : '',
    ].filter(Boolean).join('\n'));
    return { silent: true };
  } },
  { name: 'myperms', aliases: ['صلاحياتي'], category: 'info', public: true, async run({ msg, g, client }) {
    const { allowed } = require('./core')('exec');
    const short = Object.fromEntries(Object.entries(require('./core')('meta').SHORT).map(([k, v]) => [v, k]));
    const mine = [...client.commands.values()].filter(c => !c.public && allowed(msg.member, c, g));
    await send(msg, mine.length
      ? `**صلاحياتك (${mine.length} أمر)**\n` + mine.map(c => `${g.prefix}${short[c.name] || c.name}`).join(' • ')
      : 'ما عندك صلاحيات إدارية، تقدر تستخدم الأوامر العامة بس.');
    return { silent: true };
  } },
  { name: 'highrole', aliases: ['رتبة-عليا', 'الرتبة-العليا'], category: 'settings', async run({ msg, args, g }) {
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'highrole <الرتبة>');
    g.highRole = r.id; db.save();
  } },
  { name: 'setwarnrole', aliases: ['رتبة-التحذير'], category: 'settings', async run({ msg, args, g }) {
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'setwarnrole <الرتبة>');
    g.warnRole = r.id; db.save();
  } },
  { name: 'alias', aliases: ['اختصار'], category: 'settings', async run({ args, g, client }) {
    const short = (args[0] || '').toLowerCase(), key = (args[1] || '').toLowerCase();
    const cmd = client.commands.get(key) || client.aliasMap.get(key);
    if (!short || !cmd) throw usage(g, 'alias <الاختصار> <الأمر>');
    if (client.commands.has(short) || client.aliasMap.has(short)) throw new UserError('هذا الاسم مستخدم لأمر ثاني.');
    g.aliases[short] = cmd.name; db.save();
  } },
  { name: 'unalias', aliases: ['حذف-اختصار'], category: 'settings', async run({ args, g }) {
    const k = (args[0] || '').toLowerCase(); if (!g.aliases[k]) throw new UserError('الاختصار غير موجود.');
    delete g.aliases[k]; db.save();
  } },
  { name: 'aliases', aliases: ['الاختصارات'], category: 'settings', public: true, async run({ msg, g }) {
    const { SHORT_GROUPS } = require('./core')('meta');
    const lines = SHORT_GROUPS.map(([title, list]) => `**${title}**\n` + list.map(([k, c]) => `${g.prefix}${k} \`${c}\``).join(' • '));
    const own = Object.entries(g.aliases).map(([k, c]) => `${g.prefix}${k} \`${c}\``);
    if (own.length) lines.push(`**اختصاراتك**\n${own.join(' • ')}`);
    await send(msg, lines.join('\n'));
    return { silent: true };
  } },
  { name: 'setspecial', aliases: ['تحديد-رتبة-خاصة'], category: 'settings', async run({ msg, args, g }) {
    const k = args[0], r = findRole(msg.guild, args.slice(1).join(' '));
    if (!SPECIAL[k] || !r) throw usage(g, 'setspecial <images|here|live> <الرتبة>');
    g.special[k] = r.id; db.save();
  } },
  { name: 'blockimg', aliases: ['بلوك-صور'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, 'blockimg <@العضو>');
    toggle(g.blockedImg, id); db.save();
  } },
  { name: 'blockvoice', aliases: ['بلوك-فويس'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, 'blockvoice <@العضو>');
    toggle(g.blockedVoice, id); db.save();
    const m = await getMember(msg.guild, id); if (m?.voice.channelId && g.blockedVoice.includes(id)) m.voice.disconnect().catch(() => {});
  } },
  { name: 'protect', aliases: ['حماية'], category: 'protection', async run({ msg, args, g }) {
    const [f, s, n] = args;
    if (!f) {
      await send(msg, '### الحماية\n' + Object.entries(FEATURES).map(([k, v]) => `${icon(g.protect[k].on ? 'on' : 'off')} **${v}** — \`${k}\``).join('\n')
        + `\n\nالتشغيل: \`${g.prefix}protect <الاسم> on|off\``); return { silent: true };
    }
    if (!FEATURES[f]) throw new UserError('اسم الحماية غير صحيح: ' + Object.keys(FEATURES).join(' / '));
    if (s === 'on' || s === 'off') g.protect[f].on = s === 'on';
    else if (f === 'spam' && s === 'set' && +n) g.protect.spam.count = +n;
    else if (f === 'repeat' && s === 'set' && +n) g.protect.repeat.count = +n;
    else throw usage(g, `protect ${f} on|off`);
    db.save();
  } },
  { name: 'badword', aliases: ['كلمة-ممنوعة', 'كلمات'], category: 'protection', async run({ msg, args, g }) {
    const [op, ...w] = args, word = w.join(' ').toLowerCase(), l = g.protect.badwords.list;
    if (op === 'list' || op === 'عرض') {
      if (!l.length) throw new UserError('القائمة فاضية.');
      await send(msg, '### الكلمات الممنوعة\n||' + l.join('، ') + '||'); return { silent: true };
    }
    if (!word) throw usage(g, 'badword add|remove|list <الكلمة>');
    if (op === 'add' || op === 'اضافة') { if (l.includes(word)) throw new UserError('الكلمة موجودة.'); l.push(word); }
    else if (op === 'remove' || op === 'حذف') { if (!l.includes(word)) throw new UserError('الكلمة مو موجودة.'); l.splice(l.indexOf(word), 1); }
    else throw usage(g, 'badword add|remove|list <الكلمة>');
    db.save(); msg.delete().catch(() => {});
    return { silent: true };
  } },
  { name: 'exempt', aliases: ['استثناء', 'اعفاء'], category: 'protection', async run({ msg, args, g }) {
    const p = g.protect;
    const r = findRole(msg.guild, args.join(' ')), c = findChannel(msg.guild, args[0]);
    if (c) toggle(p.exemptChannels, c.id);
    else if (r) toggle(p.exemptRoles, r.id);
    else throw usage(g, 'exempt <#روم | رتبة>');
    db.save();
  } },
];

for (const [k, [ar]] of Object.entries(SPECIAL)) cmds.push({
  name: k, aliases: [ar], category: 'roles',
  async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, `${k} <@العضو>`);
    const role = msg.guild.roles.cache.get(g.special[k]); if (!role) throw new UserError(`رتبة ${k} ما انحددت. استخدم setspecial.`);
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    checkRole(msg, role);
    await (m.roles.cache.has(role.id) ? m.roles.remove(role) : m.roles.add(role)).catch(() => { throw new UserError('ما قدرت أعدل الرتبة.'); });
  },
});
module.exports = cmds;
};

/* ================= phelp ================= */
$f.phelp = module => {
// قائمة المساعدة: قسم -> أمر -> شرح وطريقة وتعديل
const { StringSelectMenuBuilder, RoleSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const db = require('./core')('pdb');
const { card, row, eph, isHigh, icon } = require('./core')('utils');
const { CATS, optsUsage } = require('./core')('meta');
const SAMPLE = { user: '@عضو', role: '@رتبة', channel: '#شات', int: '5' };

function page(client, key, p) {
  const all = [...client.commands.values()].filter(c => c.category === key).sort((a, b) => a.name.localeCompare(b.name));
  const total = Math.max(1, Math.ceil(all.length / 25)), list = all.slice(p * 25, p * 25 + 25);
  const rows = [row(new StringSelectMenuBuilder().setCustomId('ph:cmd').setPlaceholder('اختر أمر')
    .addOptions(list.map(c => ({ label: c.name, value: c.name, description: (c.desc || '-').slice(0, 100) }))))];
  if (total > 1) rows.push(row(...[['السابق', p - 1], ['التالي', p + 1]].map(([t, n]) =>
    new ButtonBuilder().setCustomId(`ph:page:${key}:${n}`).setLabel(t).setStyle(ButtonStyle.Secondary).setDisabled(n < 0 || n >= total))));
  return card(`## ${icon('c_' + key)} ${CATS[key]}\n${list.map(c => `• \`${c.name}\` — ${c.desc || '-'}`).join('\n')}\n-# صفحة ${p + 1}/${total} • اختر أمر من القائمة لعرضه وتعديله`, { rows });
}
const EXAMPLES = {
  setstatus: 'streaming Norv', say: '#شات هلا والله', embed: '#شات هلا والله', timeout: '@عضو 10m', prison: '@عضو 30m',
  setclear: '#شات 10s', slowmode: '5s', setecolor: '#ff0000', setprefix: '?', rename: 'اسم-جديد', protect: 'spam on',
  badword: 'add كلمة', autoreply: 'add السلام | وعليكم السلام', autoreact: '#شات all <ايموجي>', alias: 'باند ban', perm: 'ban @رتبة',
  welcomepos: '196 306 292', setspecial: 'images @رتبة', ticketset: 'requests #شات', setlog: 'all #شات',
};
function exampleOf(c, g) {
  const rest = EXAMPLES[c.name] ?? (c.opts || []).filter(o => o.r).map(o => SAMPLE[o.t] || o.ch?.[0][0] || o.d.split(' ')[0]).join(' ');
  return `${g.prefix}${c.name} ${rest}`.trim();
}
function details(client, g, name, edit) {
  const c = client.commands.get(name), roles = g.perms[name] || [];
  const al = [...(c.aliases || []), ...Object.keys(g.aliases).filter(k => g.aliases[k] === name)];
  const text = `## ${name}\n${c.desc || ''}\n\n**الطريقة**\n\`${optsUsage(name, g.prefix).trim()}\`\n**مثال**\n\`${exampleOf(c, g)}\`\n**الاختصارات:** ${al.join('، ') || 'لا يوجد'}\n**يستخدمه:** ${c.public ? 'الكل' : roles.length ? roles.map(r => `<@&${r}>`).join(' ') : 'الأدمن فقط'}`;
  const rows = edit && !c.public ? [
    row(new RoleSelectMenuBuilder().setCustomId(`ph:roles:${name}`).setPlaceholder('حدد الرتب المسموح لها').setMinValues(0).setMaxValues(10)),
    row(new ButtonBuilder().setCustomId(`ph:alias:${name}`).setLabel('إضافة اختصار').setStyle(ButtonStyle.Secondary)),
  ] : [];
  return card(text, { rows });
}
async function interaction(i) {
  if (!i.customId?.startsWith('ph:') && i.customId !== 'help:cat') return false;
  const [, act, a, b] = i.customId.split(':'), g = db.guild(i.guildId), client = i.client;
  const edit = isHigh(i.member, g) || i.member.permissions.has('Administrator');
  const hidden = o => ({ ...o, flags: o.flags | 64 });
  if (i.customId === 'help:cat') await i.reply(hidden(page(client, i.values[0], 0)));
  else if (act === 'page') await i.update(page(client, a, +b));
  else if (act === 'cmd') await i.reply(hidden(details(client, g, i.values[0], edit)));
  else if (!edit) await i.reply(eph('ما عندك صلاحية للتعديل.'));
  else if (act === 'roles') { g.perms[a] = i.values; if (!i.values.length) delete g.perms[a]; db.save(); await i.update(details(client, g, a, edit)); }
  else if (act === 'alias') await i.showModal(new ModalBuilder().setCustomId(`ph:save:${a}`).setTitle(`اختصار لـ ${a}`)
    .addComponents(row(new TextInputBuilder().setCustomId('v').setLabel('الاختصار (كلمة وحدة)').setStyle(TextInputStyle.Short).setMaxLength(20))));
  else if (act === 'save') {
    const v = i.fields.getTextInputValue('v').trim().toLowerCase();
    if (!v || /\s/.test(v) || client.commands.has(v) || client.aliasMap.has(v)) await i.reply(eph('الاختصار غير صالح أو مستخدم.'));
    else { g.aliases[v] = a; db.save(); await i.reply(eph(`تم، الحين \`${g.prefix}${v}\` يشغل \`${a}\``)); }
  }
  return true;
}
module.exports = { interaction, exampleOf };
};
