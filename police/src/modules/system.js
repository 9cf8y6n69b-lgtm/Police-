const fs = require('fs'), path = require('path');
const AdmZip = require('adm-zip');
const { AttachmentBuilder, ActivityType } = require('discord.js');
const db = require('../db');
const { StringSelectMenuBuilder } = require('discord.js');
const { card, row, eph, imgFile, emo, UserError, usage, findChannel, send } = require('../utils');
const { CATS } = require('../meta');

const ROOT = path.join(__dirname, '..', '..');
const TYPES = { playing: ActivityType.Playing, streaming: ActivityType.Streaming, watching: ActivityType.Watching, listening: ActivityType.Listening, competing: ActivityType.Competing };
const AR = { لعب: 'playing', بث: 'streaming', مشاهدة: 'watching', استماع: 'listening', منافسة: 'competing' };

function applyStatus(client) {
  if (require('../../../src/host').getTeem()) return; // حالة /حالة لها الأولوية
  const s = db.global().status;
  const activities = s ? [{ name: s.text, type: TYPES[s.type], ...(s.type === 'streaming' && s.url ? { url: s.url } : {}) }] : [{ name: 'Teem Leo', type: ActivityType.Playing }];
  client.user?.setPresence({ status: 'online', activities });
}
async function backupCh(client) { const id = process.env.BACKUP_CHANNEL_ID; return id ? client.channels.fetch(id).catch(() => null) : null; }
async function pushDb(client) {
  const ch = await backupCh(client); if (!ch || !fs.existsSync(db.FILE)) return;
  await ch.send({ content: `نسخة إعدادات • <t:${Math.floor(Date.now() / 1e3)}:F>`, files: [new AttachmentBuilder(db.FILE, { name: 'db-backup.json' })] }).catch(() => {});
  const old = (await ch.messages.fetch({ limit: 50 }).catch(() => null))?.filter(m => m.author.id === client.user.id && m.attachments.some(a => a.name === 'db-backup.json'));
  if (old) for (const m of [...old.values()].slice(10)) m.delete().catch(() => {});
}
async function pullDb(client) {
  const ch = await backupCh(client); if (!ch) return false;
  const ms = await ch.messages.fetch({ limit: 50 }).catch(() => null);
  const m = ms?.find(x => x.attachments.some(a => a.name === 'db-backup.json')); if (!m) return false;
  const txt = await (await fetch(m.attachments.find(a => a.name === 'db-backup.json').url)).text();
  JSON.parse(txt); fs.mkdirSync(path.dirname(db.FILE), { recursive: true }); fs.writeFileSync(db.FILE, txt); db.reload(); return true;
}

const commands = [
  { name: 'help', aliases: ['مساعدة', 'اوامر'], category: 'info', async run({ msg, g, client }) {
    const counts = {}; client.commands.forEach(c => { counts[c.category] = (counts[c.category] || 0) + 1; });
    const sel = new StringSelectMenuBuilder().setCustomId('help:cat').setPlaceholder('اختر القسم لعرض أوامره')
      .addOptions(Object.entries(CATS).filter(([k]) => counts[k]).map(([k, v]) => ({ label: v, value: k, description: `${counts[k]} أمر`, ...(emo('c_' + k) ? { emoji: { id: emo('c_' + k).id, name: emo('c_' + k).name } } : {}) })));
    await msg.channel.send({ files: [imgFile('help.png', 'help.png')], components: [row(sel)] });
    return { silent: true };
  } },
  { name: 'rules', aliases: ['قوانين', 'القوانين'], category: 'settings', async run({ msg, args }) {
    const ch = findChannel(msg.guild, args[0]) || msg.channel;
    for (const f of ['rules-cover.png', 'rules-list.png', 'wavy-divider.png']) await ch.send({ files: [imgFile(f, f)] });
  } },
  { name: 'say', aliases: ['قل'], category: 'messages', async run({ msg, args, g }) {
    const ch = findChannel(msg.guild, args[0]); const text = args.slice(1).join(' ');
    if (!ch || !text) throw usage(g, 'say <#الروم> <الكلام>');
    await ch.send({ content: text, allowedMentions: { parse: [] } }).catch(() => { throw new UserError('ما قدرت أرسل في هذا الروم.'); });
  } },
  { name: 'setstatus', aliases: ['حالة-البوت', 'status'], category: 'settings', async run({ msg, args, g, client }) {
    // سطر واحد فقط، ولو ما كتبت النوع يعتبره "يلعب"
    const cut = args.findIndex((a, i) => i && a.startsWith(g.prefix));
    if (cut > 0) args = args.slice(0, cut);
    if (!args.length) throw usage(g, 'setstatus');
    const word = args[0].toLowerCase();
    if (['off', 'ايقاف', 'إيقاف'].includes(word)) { db.global().status = null; applyStatus(client); db.save(); return; }
    const known = AR[word] || (TYPES[word] !== undefined ? word : null);
    const type = known || 'playing';
    let rest = known ? args.slice(1) : args, url = rest.find(a => /^https?:\/\//i.test(a));
    rest = rest.filter(a => a !== url);
    if (type === 'streaming' && !/(twitch\.tv|youtube\.com|youtu\.be)/i.test(url || '')) url = 'https://www.twitch.tv/discord';
    db.global().status = { type, text: rest.join(' ') || msg.guild.name, url: type === 'streaming' ? url : '' };
    db.save(); applyStatus(client);
  } },
  { name: 'addemoji', aliases: ['ايموجي', 'اضافة-ايموجي'], category: 'settings', async run({ msg, args, g }) {
    const found = [...msg.content.matchAll(/<(a?):(\w+):(\d+)>/g)].map(m => ({ name: m[2], url: `https://cdn.discordapp.com/emojis/${m[3]}.${m[1] ? 'gif' : 'png'}?size=128` }));
    for (const a of msg.attachments.values()) found.push({ name: (args[0] || a.name.split('.')[0]).replace(/\W/g, '_').slice(0, 32), url: a.url });
    if (!found.length && /^https?:\/\//.test(args[0] || '')) found.push({ name: (args[1] || 'emoji').replace(/\W/g, '_'), url: args[0] });
    if (!found.length) throw usage(g, 'addemoji <ايموجي من أي سيرفر> [أكثر من وحد]  — أو رابط/صورة مع اسم');
    let n = 0; for (const e of found) { if (await msg.guild.emojis.create({ attachment: e.url, name: e.name.length < 2 ? e.name + '_' : e.name }).then(() => 1).catch(() => 0)) n++; }
    if (!n) throw new UserError('ما قدرت أضيف الايموجي (السيرفر ممتلئ أو الملف غير صالح).');
  } },
  { name: 'backup', aliases: ['نسخة-احتياطية'], category: 'settings', async run({ msg, client }) {
    const ch = (await backupCh(client)) || msg.channel; const z = new AdmZip();
    z.addLocalFolder(path.join(ROOT, 'src'), 'src'); z.addLocalFolder(path.join(ROOT, 'assets'), 'assets');
    for (const f of ['package.json', '.env.example', 'README.md']) if (fs.existsSync(path.join(ROOT, f))) z.addLocalFile(path.join(ROOT, f));
    if (fs.existsSync(db.FILE)) z.addLocalFile(db.FILE, 'data');
    await ch.send({ content: 'نسخة كاملة: نظام البوت + الإعدادات', files: [new AttachmentBuilder(z.toBuffer(), { name: `bot-backup-${new Date().toISOString().slice(0, 10)}.zip` })] });
    await pushDb(client);
  } },
  { name: 'restore', aliases: ['استرجاع'], category: 'settings', async run({ client }) {
    if (!(await pullDb(client).catch(() => false))) throw new UserError('ما لقيت نسخة في روم النسخ الاحتياطي (BACKUP_CHANNEL_ID).');
  } },
];

function init(client) {
  client.once(require('discord.js').Events.ClientReady, async () => {
    if (!fs.existsSync(db.FILE) && await pullDb(client).catch(() => false)) console.log('تم استرجاع الإعدادات من النسخة الاحتياطية');
    applyStatus(client);
    // الحالة تروح اذا انقطع الاتصال ورجع، فنعيدها
    client.on('shardResume', () => applyStatus(client)); client.on('shardReady', () => applyStatus(client));
    setInterval(() => applyStatus(client), 15 * 60000).unref();
    let last = 0, tm; // نسخة تلقائية بعد أي تعديل (حد أدنى ٥ دقايق)
    db.onSave(() => { if (tm) return; tm = setTimeout(() => { tm = null; last = Date.now(); pushDb(client); }, Math.max(60000, 300000 - (Date.now() - last))); tm.unref?.(); });
  });
}
module.exports = { commands, init, applyStatus };
