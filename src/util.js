const path = require('path');
const { EmbedBuilder, AttachmentBuilder } = require('discord.js');

const COLORS = { main: 0x1f6b3d, gold: 0xc9a24b, red: 0xb3261e, orange: 0xd97706, blue: 0x1e4f9e, gray: 0x4b5563, green: 0x2e7d32 };
const FOOT = 'قطاع الشعلة الأمني  •  SECURITY SECTOR';
const ASSETS = path.join(__dirname, '..', 'assets');

const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// fields: [[الاسم, القيمة, inline?], ...]
function embed(o = {}) {
  const e = new EmbedBuilder().setColor(o.color ?? COLORS.main);
  if (o.title) e.setTitle(clip(o.title, 256));
  if (o.desc) e.setDescription(clip(o.desc, 4000));
  if (o.fields?.length) {
    e.addFields(o.fields.slice(0, 25).map((f) => ({
      name: clip(f[0], 256) || '—', value: clip(f[1], 1024) || '—', inline: !!f[2],
    })));
  }
  if (o.thumb) e.setThumbnail(o.thumb);
  if (o.image) e.setImage(o.image);
  if (o.author) e.setAuthor(o.author);
  e.setFooter({ text: o.footer || FOOT });
  if (o.ts !== false) e.setTimestamp();
  return e;
}

const asset = (name) => new AttachmentBuilder(path.join(ASSETS, name), { name });

const ts = (t, f = 'f') => `<t:${Math.floor(t / 1000)}:${f}>`;
const rel = (t) => ts(t, 'R');

function fmtDur(ms) {
  ms = Math.max(0, Math.floor(ms));
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h >= 24) { const d = Math.floor(h / 24); return `${d} يوم ${h % 24} ساعة`; }
  if (h > 0) return `${h} ساعة ${m} دقيقة`;
  if (m > 0) return `${m} دقيقة`;
  return `${s} ثانية`;
}

function weekKey(t = Date.now()) {
  const d = new Date(t);
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((d - start) / 86400000 + start.getUTCDay() + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
}

const mention = (id) => `<@${id}>`;
const list = (arr, fmt, max = 15) => {
  if (!arr.length) return '—';
  const out = arr.slice(0, max).map(fmt).join('\n');
  return arr.length > max ? `${out}\n… و${arr.length - max} آخرين` : out;
};
const chunkText = (s, n = 1900) => { const o = []; for (let i = 0; i < s.length; i += n) o.push(s.slice(i, i + n)); return o; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const parseColor = (s) => { s = String(s || '').replace('#', ''); return /^[0-9a-fA-F]{6}$/.test(s) ? parseInt(s, 16) : null; };

module.exports = { COLORS, FOOT, embed, asset, ts, rel, fmtDur, weekKey, mention, list, chunkText, sleep, clip, hex, parseColor };
