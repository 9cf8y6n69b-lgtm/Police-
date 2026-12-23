// نظام XP: كتابي + فويس + بطاقة تنرسل لما تكتب id
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { AttachmentBuilder } = require('discord.js');
const db = require('../db');
const { UserError, idOf, getMember, ASSETS } = require('../utils');
GlobalFonts.registerFromPath(path.join(ASSETS, 'font.ttf'), 'TeemLeo');

const user = (g, id) => (g.xp[id] ||= { chat: 0, voice: 0 });
function level(total) {
  let lv = 0, need = 100;
  while (total >= need) { total -= need; lv++; need = 100 + lv * 50; }
  return { lv, cur: total, need };
}
const hex = (r, g, b) => '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const fetchImg = async url => loadImage(Buffer.from(await (await fetch(url)).arrayBuffer()));

// لون السيرفر: من setecolor، واذا ما تحدد ياخذه من ايقونة السيرفر
async function serverColor(guild, g) {
  if (g.color) return g.color;
  try {
    const c = createCanvas(32, 32), x = c.getContext('2d');
    x.drawImage(await fetchImg(guild.iconURL({ extension: 'png', size: 64 })), 0, 0, 32, 32);
    const d = x.getImageData(0, 0, 32, 32).data; let R = 0, G = 0, B = 0, W = 0;
    for (let i = 0; i < d.length; i += 4) {
      const w = (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) ** 2;
      R += d[i] * w; G += d[i + 1] * w; B += d[i + 2] * w; W += w;
    }
    if (W) return hex(R / W, G / W, B / W);
  } catch {}
  return '#ffffff';
}

async function drawCard(member, g) {
  const c = createCanvas(1000, 360), x = c.getContext('2d');
  const color = await serverColor(member.guild, g), u = user(g, member.id), l = level(u.chat + u.voice);
  const box = (bx, by, w, h, r, fill) => { x.beginPath(); x.roundRect(bx, by, w, h, r); x.fillStyle = fill; x.fill(); };
  const write = (t, tx, ty, size, fill = '#fff', align = 'left', max) => { x.font = `${size}px TeemLeo`; x.fillStyle = fill; x.textAlign = align; x.fillText(t, tx, ty, max); };

  box(0, 0, 1000, 360, 36, '#101013');
  const grad = x.createLinearGradient(0, 0, 1000, 360);
  grad.addColorStop(0, color + '66'); grad.addColorStop(0.65, color + '00');
  box(0, 0, 1000, 360, 36, grad);

  // الصورة
  x.save(); x.beginPath(); x.arc(170, 180, 120, 0, Math.PI * 2); x.clip();
  x.fillStyle = '#222'; x.fillRect(50, 60, 240, 240);
  try { x.drawImage(await fetchImg(member.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 })), 50, 60, 240, 240); } catch {}
  x.restore();
  x.beginPath(); x.arc(170, 180, 126, 0, Math.PI * 2); x.lineWidth = 8; x.strokeStyle = color; x.stroke();

  // شريط XP فوق الاسم
  write(`LEVEL ${l.lv}`, 330, 65, 30, color);
  write(`${l.cur} / ${l.need} XP`, 950, 65, 26, '#c9c9d0', 'right');
  box(330, 82, 620, 30, 15, '#2a2a31');
  if (l.cur) box(330, 82, Math.max(30, 620 * l.cur / l.need), 30, 15, color);
  // الاسم
  write(member.displayName, 330, 180, 48, '#fff', 'left', 620);
  // فويس وجنبه شات
  [['VOICE XP', u.voice, 330], ['CHAT XP', u.chat, 650]].forEach(([t, v, bx]) => {
    box(bx, 220, 300, 100, 22, '#1c1c22'); box(bx, 244, 7, 52, 4, color);
    write(t, bx + 28, 258, 22, '#9a9aa5'); write(String(v), bx + 28, 300, 38);
  });
  return new AttachmentBuilder(await c.encode('png'), { name: 'id.png' });
}

async function sendCard(msg, g, id) {
  const m = id ? await getMember(msg.guild, id) : msg.member;
  if (!m) throw new UserError('ما لقيت العضو.');
  await msg.channel.send({ files: [await drawCard(m, g)] });
}

const commands = [{ name: 'id', aliases: ['ايدي', 'rank', 'xp'], category: 'info', public: true, async run({ msg, args, g }) {
  await sendCard(msg, g, idOf(args[0]));
  return { silent: true };
} }];

const cool = new Map();
function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.bot || !msg.member) return;
    const g = db.guild(msg.guildId), key = msg.guildId + msg.author.id;
    if (Date.now() - (cool.get(key) || 0) > 60000) {
      cool.set(key, Date.now()); user(g, msg.author.id).chat += 15 + Math.floor(Math.random() * 11); db.save();
    }
    // بدون بادئة: id  أو  id @عضو
    const m = /^(?:id|ايدي)(?:\s+(\S+))?$/i.exec(msg.content.trim());
    if (m && (!m[1] || idOf(m[1]))) await sendCard(msg, g, idOf(m[1])).catch(e => console.error('[id]', e));
  });
  // XP الفويس: كل دقيقة، لازم شخصين على الأقل وما يكون دافن
  setInterval(() => client.guilds.cache.forEach(guild => {
    const g = db.guild(guild.id); let changed = false;
    guild.channels.cache.filter(c => c.isVoiceBased() && c.id !== guild.afkChannelId).forEach(ch => {
      const people = ch.members.filter(m => !m.user.bot);
      if (people.size < 2) return;
      people.filter(m => !m.voice.deaf).forEach(m => { user(g, m.id).voice += 10; changed = true; });
    });
    if (changed) db.save();
  }), 60000).unref();
}
module.exports = { commands, init };
