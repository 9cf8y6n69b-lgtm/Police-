const { createCanvas, loadImage } = require('@napi-rs/canvas');
const fs = require('fs'), path = require('path');
const { AttachmentBuilder, StringSelectMenuBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { card, row, eph, UserError, findChannel, emo } = require('../utils');

const MAX = 15;
const colorRoles = guild => Array.from({ length: MAX }, (_, i) => guild.roles.cache.find(r => r.name === String(i + 1))).map((r, i) => r && { n: i + 1, role: r });

async function drawImage(list) {
  const cols = 5, cell = 200, gap = 24, pad = 44, rows = Math.ceil(MAX / cols);
  const W = pad * 2 + cols * cell + (cols - 1) * gap, H = pad * 2 + rows * cell + (rows - 1) * gap;
  const c = createCanvas(W, H), x = c.getContext('2d');
  // خلفية = بنر السيرفر (تغطية كاملة)
  const bg = await loadImage(fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'server-banner.png')));
  const k = Math.max(W / bg.width, H / bg.height), bw = bg.width * k, bh = bg.height * k;
  x.drawImage(bg, (W - bw) / 2, (H - bh) / 2, bw, bh);
  x.fillStyle = 'rgba(0,0,0,.22)'; x.beginPath(); x.roundRect(14, 14, W - 28, H - 28, 36); x.fill();
  const rr = (px, py, w, h, r) => { x.beginPath(); x.roundRect(px, py, w, h, r); };
  for (const e of list.filter(Boolean)) {
    const i = e.n - 1, px = pad + (i % cols) * (cell + gap), py = pad + Math.floor(i / cols) * (cell + gap);
    const hex = e.role.color ? `#${e.role.color.toString(16).padStart(6, '0')}` : '#99aab5';
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 20; x.shadowOffsetY = 6;
    rr(px, py, cell, cell, 34); x.fillStyle = hex; x.fill();
    x.shadowColor = 'transparent'; x.lineWidth = 4; x.strokeStyle = 'rgba(255,255,255,.55)'; rr(px, py, cell, cell, 34); x.stroke();
    const rgb = parseInt(hex.slice(1), 16), lum = ((rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114);
    x.fillStyle = lum > 150 ? '#111' : '#fff'; x.font = 'bold 96px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(e.n), px + cell / 2, py + cell / 2 + 4);
  }
  return new AttachmentBuilder(c.toBuffer('image/png'), { name: 'colors.png' });
}

const commands = [{
  name: 'colors', aliases: ['الوان', 'ألوان'], category: 'auto',
  async run({ msg }) {
    const list = colorRoles(msg.guild);
    if (!list.some(Boolean)) throw new UserError('ما لقيت رتب بأسماء من 1 إلى 15. سو الرتب وسمها بالأرقام وحط لكل وحدة لونها.');
    const sel = new StringSelectMenuBuilder().setCustomId('col:pick').setPlaceholder('اختر لونك')
      .addOptions(...list.filter(Boolean).map(e => ({ label: `اللون ${e.n}`, value: String(e.n) })), { label: 'إزالة لوني', value: 'none' });
    const e = emo('color'); if (e) sel.options.forEach(o => o.setEmoji(e));
    await msg.channel.send({ files: [await drawImage(list)], components: [row(sel)] });
    msg.delete().catch(() => {}); return { silent: true };
  },
}];

async function interaction(i) {
  if (!i.isStringSelectMenu() || i.customId !== 'col:pick') return false;
  const v = i.values[0], all = colorRoles(i.guild).filter(Boolean).map(e => e.role);
  const target = v === 'none' ? null : all.find(r => r.name === v);
  if (v !== 'none' && !target) return i.reply(eph('هذا اللون ما عاد موجود.')), true;
  try {
    const rem = i.member.roles.cache.filter(r => all.some(a => a.id === r.id) && r.id !== target?.id);
    if (rem.size) await i.member.roles.remove(rem);
    if (target && !i.member.roles.cache.has(target.id)) await i.member.roles.add(target);
    await i.reply(eph(target ? `تم تغيير لونك إلى <@&${target.id}>` : 'تم إزالة لونك.'));
  } catch { await i.reply(eph('ما قدرت أعدل رتبتك، تأكد أن رتبة البوت فوق رتب الألوان.')); }
  return true;
}
module.exports = { commands, interaction };
