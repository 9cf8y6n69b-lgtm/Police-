const path = require('path');
const db = require('../db');
const { usage, UserError, findChannel, send, imgFile } = require('../utils');

const norm = s => s.toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();
const cool = new Map();
const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');
const tog = (a, v) => { const i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); return i < 0; };
const lineFile = g => {
  const a = g.autoline;
  if (a.preset === 'custom' && a.image) return imgFile(a.image, 'line.png');
  return imgFile(a.preset === 'wavy' ? 'wavy-divider.png' : 'divider.png', 'line.png');
};

const commands = [
  { name: 'autoreply', aliases: ['رد-تلقائي', 'ردود'], category: 'auto', async run({ msg, args, g }) {
    const op = args[0], rest = args.slice(1).join(' ');
    if (op === 'list') {
      if (!g.autoreplies.length) throw new UserError('ما فيه ردود.');
      await send(msg, '### الردود التلقائية\n' + g.autoreplies.map((a, i) => `**${i + 1}.** \`${a.t}\` ${a.w ? '(داخل الرسالة)' : '(تطابق كامل)'} ← ${a.k === 'react' ? (a.e || []).join(' ') : a.r.slice(0, 60)}`).join('\n'));
      return { silent: true };
    }
    const find = t => g.autoreplies.findIndex(a => norm(a.t) === norm(t));
    if (op === 'remove') { const i = find(rest); if (i < 0) throw new UserError('الرد غير موجود.'); g.autoreplies.splice(i, 1); db.save(); return; }
    if (op === 'wildcard') { const i = find(rest); if (i < 0) throw new UserError('الرد غير موجود.'); g.autoreplies[i].w = !g.autoreplies[i].w; db.save(); return; }
    const [t, ...r] = rest.split('|'), body = r.join('|').trim();
    if (!['add', 'addreact'].includes(op) || !t?.trim() || !body) throw usage(g, 'autoreply add <الكلمة> | <الرد>\nأو: autoreply addreact <الكلمة> | <ايموجي ايموجي>\nأو: autoreply wildcard|remove <الكلمة> ، autoreply list');
    if (find(t) >= 0) throw new UserError('هذي الكلمة لها رد من قبل.');
    g.autoreplies.push(op === 'add' ? { t: t.trim(), r: body, w: false, k: 'msg', e: [] } : { t: t.trim(), r: '', w: false, k: 'react', e: body.split(/\s+/) });
    db.save();
  } },
  { name: 'autoline', aliases: ['خط-تلقائي'], category: 'auto', async run({ msg, args, g }) {
    const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'autoline <#روم>   (مرة تفعل ومرة تعطل)');
    tog(g.autoline.channels, c.id); db.save();
  } },
  { name: 'setline', aliases: ['صورة-الخط'], category: 'auto', async run({ args, g }) {
    if (args[0] === 'default') { g.autoline.preset = 'divider'; g.autoline.image = ''; }
    else if (/^https?:\/\//.test(args[0] || '')) { g.autoline.image = args[0]; g.autoline.preset = 'custom'; }
    else throw usage(g, 'setline <رابط الصورة|default>');
    db.save();
  } },
  { name: 'autoreact', aliases: ['رياكشن-تلقائي'], category: 'auto', async run({ msg, args, g }) {
    const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'autoreact <#روم> <text|image|all> <الايموجيات...>   — أو autoreact <#روم> off');
    if (args[1] === 'off') { delete g.autoreact[c.id]; db.save(); return; }
    const type = args[1], emojis = args.slice(2);
    if (!['text', 'image', 'all'].includes(type) || !emojis.length) throw usage(g, 'autoreact <#روم> <text|image|all> <الايموجيات...>');
    g.autoreact[c.id] = { type, emojis }; db.save();
  } },
];

function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.id === client.user.id) return;
    const g = db.guild(msg.guildId), hasImg = msg.attachments.some(isImg);
    // خط تلقائي (صورة عادية بدون ايمبيد)
    if (g.autoline.channels.includes(msg.channelId) && !(g.rooms.feel.includes(msg.channelId))) msg.channel.send({ files: [lineFile(g)] }).catch(() => {});
    // رياكشن تلقائي
    const ar = g.autoreact[msg.channelId];  // المفاتيح المؤقتة من الداشبورد (_new..) تتجاهل تلقائياً
    if (ar && !msg.author.bot) {
      const hit = ar.type === 'all' || (ar.type === 'image' ? hasImg : (!hasImg && msg.content));
      if (hit) for (const e of ar.emojis) await msg.react(e).catch(() => {});
    }
    // ردود تلقائية: اول تطابق فقط، wildcard = الكلمة داخل الرسالة
    if (msg.author.bot || !msg.content || msg.content.startsWith(g.prefix)) return;
    const text = norm(msg.content);
    if (g.rooms.rchat.length && !g.rooms.rchat.includes(msg.channelId)) return;
    const hit = g.autoreplies.find(a => a.t && (a.w ? text.includes(norm(a.t)) : text === norm(a.t)));
    if (!hit) return;
    const k = msg.channelId + hit.t; if (Date.now() - (cool.get(k) || 0) < 3000) return; cool.set(k, Date.now());
    if (hit.k === 'react') { for (const e of hit.e || []) await msg.react(e).catch(() => {}); return; }
    const out = hit.r.replace(/\{user\}|\[user\]/gi, `<@${msg.author.id}>`).replace(/\{server\}|\[server\]/gi, msg.guild.name);
    msg.reply({ content: out, allowedMentions: { users: [msg.author.id], repliedUser: false } }).catch(() => {});
  });
}
module.exports = { commands, init, lineFile };
