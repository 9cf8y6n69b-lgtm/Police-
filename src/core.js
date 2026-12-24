// core: db, events, config, ui, icons, textutil, logsend, owner, cards, pdb, utils, meta, easy, exec, handler, protection
// الاستخدام: require('./core')('اسم القسم')
const $c = {}, $f = {};
function $load(n) {
  if (!$c[n]) { const module = $c[n] = { exports: {} }; $f[n](module); }
  return $c[n].exports;
}
module.exports = $load;

/* ================= db ================= */
$f.db = module => {
const fs = require('fs');
const path = require('path');
const events = $load('events');
const FILE = path.join(__dirname, '..', 'data.json');
let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
let t;
function save() { clearTimeout(t); t = setTimeout(() => fs.writeFileSync(FILE, JSON.stringify(data, null, 1)), 300); events.emit('change', 'db'); }
// استبدال كل البيانات (للاسترجاع) مع الحفاظ على نفس المرجع
function replace(obj) {
  for (const k of Object.keys(data)) delete data[k];
  Object.assign(data, obj);
  clearTimeout(t); fs.writeFileSync(FILE, JSON.stringify(data, null, 1));
}
function guild(id) {
  const g = (data[id] ||= {});
  g.voice ||= {}; g.voice.rooms ||= {}; g.voice.bans ||= {};
  g.logs ||= {}; g.logs.threads ||= {};
  g.social ||= [];
  g.apply ||= {}; g.apply.forms ||= {};
  g.settings ||= {};
  g.reports ||= {};
  g.sticky ||= {};
  g.map ||= {}; g.map.entries ||= {}; g.map.msgs ||= [];
  const t = (g.tickets ||= {}); t.seq ||= 0; t.cats ||= []; t.staffRoles ||= []; t.open ||= {}; t.stats ||= {}; if (t.ratingOn == null) t.ratingOn = true;
  const pr = (g.promo ||= {}); pr.ladder ||= []; if (pr.replace == null) pr.replace = true;
  return g;
}
module.exports = { guild, save, replace, all: () => data };
};

/* ================= events ================= */
$f.events = module => {
// ناقل أحداث بسيط: أي تغيير في الإعدادات/البوتات المستضافة ينبه نظام النسخ الاحتياطي
const { EventEmitter } = require('events');
module.exports = new EventEmitter();
};

/* ================= config ================= */
$f.config = module => {
module.exports = {
  BRAND: 'Teem Leo',
  COLOR: 0x2b2d31,
};
};

/* ================= ui ================= */
$f.ui = module => {
// كل الواجهات: Components V2 + لون رمادي + أزرار Secondary فقط
const {
  ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder,
  SectionBuilder, ThumbnailBuilder, MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const { X } = $load('icons');

const GRAY = 0x6b7280;
const V2 = MessageFlags.IsComponentsV2;
const EPH = MessageFlags.Ephemeral;
const text = t => new TextDisplayBuilder().setContent(t);

function box({ title, body, thumb, image, images = [], rows = [], footer }) {
  const c = new ContainerBuilder().setAccentColor(GRAY);
  const head = [title && `## ${title}`, body].filter(Boolean).join('\n');
  if (head && thumb) c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(head)).setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb)));
  else if (head) c.addTextDisplayComponents(text(head));
  const imgs = [...(image ? [image] : []), ...images];
  if (imgs.length) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(...imgs.map(u => new MediaGalleryItemBuilder().setURL(u))));
  if (rows.length) {
    c.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    rows.forEach(r => c.addActionRowComponents(r));
  }
  if (footer) c.addTextDisplayComponents(text(`-# ${footer}`));
  return c;
}

// pre = نص خارج الكونتينر (مثلاً منشن). eph = رسالة مخفية (للرد الأول فقط)
const msg = (c, { eph = false, files, pre } = {}) => ({
  components: [...(pre ? [text(pre)] : []), c],
  flags: V2 | (eph ? EPH : 0),
  ...(files ? { files } : {}),
});

const btn = (id, label, icon) => {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Secondary);
  if (icon && X(icon)) b.setEmoji(X(icon));
  return b;
};
const linkBtn = (url, label, icon) => {
  const b = new ButtonBuilder().setURL(url).setLabel(label).setStyle(ButtonStyle.Link);
  if (icon && X(icon)) b.setEmoji(X(icon));
  return b;
};
const row = (...c) => new ActionRowBuilder().addComponents(...c);

module.exports = { GRAY, V2, EPH, text, box, msg, btn, linkBtn, row };
};

/* ================= icons ================= */
$f.icons = module => {
// تصميم الايموجيات: كل أيقونة SVG مرسومة هنا، ويتم رفعها تلقائياً كـ Application Emojis للبوت.
// تبي تغير أيقونة؟ حط ملف PNG باسم الأيقونة داخل مجلد icons/ (مثال: icons/lock.png) وبيستخدمه البوت بدل التصميم.
const fs = require('fs');
const path = require('path');

const P = ['#a78bfa', '#6d28d9'], R = ['#f87171', '#b91c1c'], G = ['#4ade80', '#15803d'], B = ['#60a5fa', '#1d4ed8'];
const Y = ['#fbbf24', '#b45309'], K = ['#6b7280', '#1f2937'], T = ['#2dd4bf', '#0f766e'], PK = ['#f472b6', '#be185d'];

const MIC = '<rect x="24" y="10" width="16" height="28" rx="8"/><path d="M16 30a16 16 0 0 0 32 0M32 46v8"/>';
const EYE = '<path d="M8 32c6-10 14-15 24-15s18 5 24 15c-6 10-14 15-24 15S14 42 8 32z"/><circle cx="32" cy="32" r="7"/>';
const CHAT = '<path d="M10 14h44v30H30l-12 10V44h-8z"/>';
const HEAD = '<path d="M12 38V32a20 20 0 0 1 40 0v6"/><rect x="10" y="36" width="9" height="14" rx="3"/><rect x="45" y="36" width="9" height="14" rx="3"/>';
const SLASH = '<path d="M12 12l40 40"/>';
const USER = '<circle cx="24" cy="22" r="9"/><path d="M8 52c0-10 7-16 16-16"/>';
const NOTE = '<path d="M26 44V16l22-5v28"/><circle cx="20" cy="45" r="6"/><circle cx="42" cy="40" r="6"/>';

const GLYPHS = {
  lock: [R, '<rect x="17" y="29" width="30" height="21" rx="5"/><path d="M23 29v-6a9 9 0 0 1 18 0v6"/>'],
  unlock: [G, '<rect x="17" y="29" width="30" height="21" rx="5"/><path d="M23 29v-6a9 9 0 0 1 17-4"/>'],
  hide: [K, EYE + SLASH],
  show: [B, EYE],
  rename: [P, '<path d="M14 50l4-14L42 12l10 10-24 24z"/><path d="M36 18l10 10"/>'],
  limit: [B, '<circle cx="24" cy="24" r="8"/><path d="M8 50c0-9 7-15 16-15s16 6 16 15"/><circle cx="46" cy="26" r="6"/><path d="M46 36c6 1 10 5 10 11"/>'],
  region: [T, '<circle cx="32" cy="32" r="21"/><ellipse cx="32" cy="32" rx="9" ry="21"/><path d="M11 32h42"/>'],
  ptt: [Y, MIC],
  music: [PK, NOTE],
  trust: [G, '<circle cx="28" cy="22" r="9"/><path d="M10 52c0-10 8-16 18-16"/><path d="M38 44l6 6 12-13"/>'],
  untrust: [R, '<circle cx="28" cy="22" r="9"/><path d="M10 52c0-10 8-16 18-16"/><path d="M38 46h18"/>'],
  trusted: [B, '<circle cx="24" cy="24" r="8"/><path d="M8 50c0-9 7-15 16-15"/><circle cx="46" cy="26" r="6"/><path d="M40 46l5 5 10-11"/>'],
  block: [R, '<circle cx="32" cy="32" r="21"/><path d="M17 17l30 30"/>'],
  unblock: [G, '<circle cx="32" cy="32" r="21"/><path d="M22 33l7 7 14-15"/>'],
  kick: [Y, USER + '<path d="M36 44h20M48 36l8 8-8 8"/>'],
  crown: [Y, '<path d="M12 46l-2-26 14 12 8-16 8 16 14-12-2 26z"/>'],
  list: [K, '<path d="M24 18h30M24 32h30M24 46h30"/><path d="M12 18h2M12 32h2M12 46h2"/>'],
  mute: [R, MIC + SLASH],
  unmute: [G, MIC],
  deaf: [R, HEAD + SLASH],
  undeaf: [G, HEAD],
  move: [B, '<path d="M10 24h40M40 14l10 10-10 10M54 42H14M24 32l-10 10 10 10"/>'],
  join: [G, '<path d="M10 32h28M28 20l12 12-12 12"/><path d="M40 14h10a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H40"/>'],
  leave: [R, '<path d="M26 14H16a4 4 0 0 0-4 4v28a4 4 0 0 0 4 4h10"/><path d="M26 32h28M44 20l12 12-12 12"/>'],
  speaker: [K, '<path d="M10 26h10l14-12v36L20 38H10z"/><path d="M44 24a12 12 0 0 1 0 16M50 16a22 22 0 0 1 0 32"/>'],
  chat: [B, CHAT],
  chat_open: [G, CHAT + '<path d="M22 29h1M32 29h1M42 29h1"/>'],
  chat_lock: [R, CHAT + '<rect x="25" y="24" width="14" height="10" rx="2"/>'],
  chat_mute: [R, CHAT + SLASH],
  chat_unmute: [G, CHAT + '<path d="M22 29l6 6 14-12"/>'],
  clear: [P, '<path d="M32 8l6 18 18 6-18 6-6 18-6-18-18-6 18-6z"/>'],
  alert: [R, '<path d="M32 10L56 52H8z"/><path d="M32 26v12M32 45v1"/>'],
  bell: [Y, '<path d="M16 44V30a16 16 0 0 1 32 0v14l4 4H12z"/><path d="M27 54h10"/>'],
  live: [R, '<circle cx="32" cy="32" r="6"/><path d="M20 20a17 17 0 0 0 0 24M44 20a17 17 0 0 1 0 24"/>'],
  clip: [P, '<rect x="10" y="14" width="44" height="36" rx="6"/><path d="M27 24l14 8-14 8z"/>'],
  doc: [B, '<path d="M16 8h24l10 10v38H16z"/><path d="M40 8v10h10M24 32h18M24 42h18"/>'],
  check: [G, '<path d="M14 34l12 12 24-26"/>'],
  cross: [R, '<path d="M16 16l32 32M48 16L16 48"/>'],
  link: [B, '<path d="M27 37a9 9 0 0 0 13 0l9-9a9 9 0 0 0-13-13l-3 3"/><path d="M37 27a9 9 0 0 0-13 0l-9 9a9 9 0 0 0 13 13l3-3"/>'],
  shield: [P, '<path d="M32 8l20 8v16c0 12-8 20-20 24C20 52 12 44 12 32V16z"/>'],
  plus: [G, '<path d="M32 14v36M14 32h36"/>'],
  trash: [R, '<path d="M14 18h36M26 18v-6h12v6M18 18l3 36h22l3-36"/>'],
  flame: [Y, '<path d="M32 8c2 10 14 14 14 28a14 14 0 0 1-28 0c0-8 5-10 6-18 4 3 6 6 8 10 2-6 2-12 0-20z"/>'],
  coin: [Y, '<circle cx="32" cy="32" r="21"/><path d="M32 20v24M26 26h9a4 4 0 0 1 0 8h-9"/>'],
  cart: [G, '<path d="M8 12h8l6 28h24l6-20H18"/><circle cx="26" cy="50" r="3"/><circle cx="44" cy="50" r="3"/>'],
  trophy: [Y, '<path d="M20 10h24v14a12 12 0 0 1-24 0zM20 16h-8c0 8 4 12 10 12M44 16h8c0 8-4 12-10 12M32 36v10M22 54h20"/>'],
  gift: [PK, '<rect x="10" y="26" width="44" height="26" rx="4"/><path d="M8 18h48v8H8zM32 18v34M32 18c-6-10-16-6-12 0M32 18c6-10 16-6 12 0"/>'],
  clock: [K, '<circle cx="32" cy="32" r="21"/><path d="M32 18v14l9 6"/>'],
  hammer: [R, '<path d="M30 14l16 16M22 22l16-12 16 16-12 16M36 36L12 56"/>'],
  image: [B, '<rect x="10" y="12" width="44" height="40" rx="6"/><circle cx="24" cy="26" r="4"/><path d="M12 48l14-14 10 10 8-8 10 10"/>'],
  star: [Y, '<path d="M32 8l7 17 18 1-14 12 5 18-16-10-16 10 5-18L7 26l18-1z"/>'],
  ticket: [B, '<path d="M8 20h48v10a4 4 0 0 0 0 8v10H8V38a4 4 0 0 0 0-8z"/><path d="M26 20v28"/>'],
  up: [G, '<path d="M32 52V14M16 30l16-16 16 16"/>'],
  bolt: [Y, '<path d="M36 8L14 36h16l-4 20 24-30H34z"/>'],
  p_tiktok: [K, NOTE],
  p_youtube: [R, '<rect x="10" y="17" width="44" height="30" rx="9"/><path d="M28 25l11 7-11 7z"/>'],
  p_twitch: [P, '<path d="M14 12h38v26l-10 10H32l-8 8v-8H14z"/><path d="M28 22v10M38 22v10"/>'],
  p_kick: [G, '<path d="M20 14v36M20 32l22-18M28 28l18 22"/>'],
  p_instagram: [PK, '<rect x="12" y="12" width="40" height="40" rx="12"/><circle cx="32" cy="32" r="9"/><path d="M43 21h1"/>'],
  p_x: [K, '<path d="M16 14l32 36M48 14L16 50"/>'],
  p_rss: [Y, '<path d="M16 48h1M14 30a20 20 0 0 1 20 20M14 14a36 36 0 0 1 36 36"/>'],
};

// أيقونات بيضاء بخلفية شفافة (بدون مربع ملوّن)
function svg(name, bg, inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 4 56 56"><g fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>`;
}
const DEFS = Object.fromEntries(Object.entries(GLYPHS).map(([n, [bg, inner]]) => [n, svg(n, bg, inner)]));

// أيقونة بدون خلفية بلون محدد (تستخدم داخل صور الكروت)
function glyphSvg(name, color) {
  const g = GLYPHS[name];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${g[1]}</g></svg>`;
}

async function render(name) {
  const file = path.join(__dirname, '..', 'icons', name + '.png');
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const { createCanvas, loadImage } = require('@napi-rs/canvas');
  const img = await loadImage(Buffer.from(DEFS[name]));
  const c = createCanvas(128, 128);
  c.getContext('2d').drawImage(img, 0, 0, 128, 128);
  return c.toBuffer('image/png');
}

const map = {};
async function ensure(client) {
  let existing;
  try { existing = await client.application.emojis.fetch(); }
  catch (e) { console.error('[icons] تعذر جلب ايموجيات التطبيق:', e.message); return; }
  // حذف الايموجيات القديمة الملوّنة (au_) عشان تتبدل بالبيضاء الشفافة (aw_)
  for (const e of existing.values()) {
    if (e.name.startsWith('au_')) await client.application.emojis.delete(e.id).catch(() => {});
  }
  for (const name of Object.keys(DEFS)) {
    const full = 'aw_' + name;
    let e = existing.find(x => x.name === full);
    if (!e) {
      try { e = await client.application.emojis.create({ attachment: await render(name), name: full }); }
      catch (err) { console.error('[icons] فشل رفع', full, err.message); continue; }
    }
    map[name] = { id: e.id, name: full };
  }
  console.log(`[icons] جاهزة: ${Object.keys(map).length}/${Object.keys(DEFS).length}`);
}
const E = n => (map[n] ? `<:${map[n].name}:${map[n].id}>` : '');
const X = n => (map[n] ? { id: map[n].id, name: map[n].name } : undefined);
const withEmoji = (builder, n) => { if (map[n]) builder.setEmoji(X(n)); return builder; };

module.exports = { ensure, E, X, withEmoji, DEFS, glyphSvg, render };
};

/* ================= textutil ================= */
$f.textutil = module => {
// تطبيع النص العربي/الإنجليزي للمطابقة: يشيل التشكيل والتطويل ويوحّد الألف والياء ويشيل الرموز
const norm = s => String(s || '').normalize('NFKC').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

module.exports = { norm };
};

/* ================= logsend ================= */
$f.logsend = module => {
// إرسال اللوقات لأي روم (نصي أو منتدى threads-only)
const { ChannelType } = require('discord.js');
const db = $load('db');
const { BRAND } = $load('config');

async function target(guild, key) {
  const g = db.guild(guild.id);
  const id = g.logs[key]; if (!id) return null;
  const ch = await guild.channels.fetch(id).catch(() => null);
  if (!ch) return null;
  if (ch.type !== ChannelType.GuildForum) return ch;
  let th = g.logs.threads[key] && await guild.channels.fetch(g.logs.threads[key]).catch(() => null);
  if (!th) {
    th = await ch.threads.create({ name: `${key}-logs`, message: { content: `${BRAND} logs` } });
    g.logs.threads[key] = th.id; db.save();
  }
  if (th.archived) await th.setArchived(false).catch(() => {});
  return th;
}

async function sendLog(guild, key, payload) {
  const dest = await target(guild, key).catch(() => null);
  if (!dest) return null;
  return dest.send({ ...payload, allowedMentions: { parse: [] } }).catch(e => { console.error('[log]', key, e.message); return null; });
}

const isLogChannel = (guildId, channelId) => Object.entries(db.guild(guildId).logs).some(([k, v]) => k !== 'threads' && v === channelId) || Object.values(db.guild(guildId).logs.threads).includes(channelId);

module.exports = { target, sendLog, isLogChannel };
};

/* ================= owner ================= */
$f.owner = module => {
// أوامر الاستضافة تشغّل كود، فهي لمالك التطبيق (أو أعضاء الفريق) + OWNER_IDS فقط
let owners = new Set((process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean));

async function load(client) {
  try {
    const app = await client.application.fetch();
    const o = app.owner;
    if (o?.members) for (const id of o.members.keys()) owners.add(id);
    if (o?.ownerId) owners.add(o.ownerId);
    else if (o?.id) owners.add(o.id);
  } catch (e) { console.error('[owner]', e.message); }
  console.log('[owner] allowed:', [...owners].join(', ') || 'none');
}
const isOwner = u => owners.has(u.id);
module.exports = { load, isOwner };
};

/* ================= cards ================= */
$f.cards = module => {
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');
const { glyphSvg } = $load('icons');

// الخط: ضع ttf يدعم العربي في fonts/ (DejaVu Sans موجود افتراضياً)
const fdir = path.join(__dirname, '..', 'fonts');
let fontOk = false;
if (fs.existsSync(fdir)) {
  for (const f of fs.readdirSync(fdir)) {
    if (/\.(ttf|otf)$/i.test(f) && !/bold/i.test(f)) {
      try { GlobalFonts.registerFromPath(path.join(fdir, f), 'Main'); fontOk = true; } catch (e) { console.error('[font]', e.message); }
    }
  }
}
if (!fontOk) console.warn('[font] ما لقيت خط في fonts/ — الأسماء العربية ممكن ما تظهر');
const FONT = fontOk ? 'Main, sans-serif' : 'sans-serif';

function rr(x, px, py, w, h, r) {
  x.beginPath(); x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
}
const icon = (n, c) => loadImage(Buffer.from(glyphSvg(n, c)));
function fit(x, text, maxW) {
  text = String(text ?? '');
  if (x.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && x.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}
// يشيل الرموز اللي الخط ما يدعمها (الزخرفة/الايموجي) عشان ما تطلع مربعات، ويحوّل الحروف المزخرفة لعادية
const OK = /[^\u0020-\u007E\u00A0-\u00FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u2010-\u2027\u2030-\u205E]/g;
function clean(s, fallback = 'User') {
  const t = String(s ?? '').normalize('NFKC').replace(OK, '').replace(/\s+/g, ' ').trim();
  return t || fallback;
}
function fmt(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
  const p = n => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
}
async function avatarOf(url) { try { return url ? await loadImage(url) : null; } catch { return null; } }
function circleImg(x, img, cx, cy, r) {
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.clip();
  if (img) x.drawImage(img, cx - r, cy - r, r * 2, r * 2); else { x.fillStyle = '#4e5058'; x.fillRect(cx - r, cy - r, r * 2, r * 2); }
  x.restore();
}

/* ---------- كرت الروم (اللوقات) ---------- */
async function roomCard({ name, createdAt, status, statusIcon = 'leave', members }) {
  const W = 760, row = 64, shown = members.slice(0, 8);
  const H = 150 + Math.max(1, shown.length) * row + 36 + (members.length > 8 ? 34 : 0);
  const c = createCanvas(W, H), x = c.getContext('2d');
  rr(x, 0, 0, W, H, 28); x.fillStyle = '#0f1012'; x.fill();
  x.textBaseline = 'middle';

  // العداد في كبسولة (يمين) والاسم يتقصّ على المساحة المتبقية
  const timer = fmt(Date.now() - createdAt);
  x.font = `bold 30px ${FONT}`;
  const tw = x.measureText(timer).width + 40;
  rr(x, W - 36 - tw, 30, tw, 48, 24); x.fillStyle = '#1c2a20'; x.fill();
  x.fillStyle = '#23a55a'; x.textAlign = 'center'; x.fillText(timer, W - 36 - tw / 2, 55);

  x.drawImage(await icon('speaker', '#23a55a'), 36, 34, 40, 40);
  x.textAlign = 'left'; x.fillStyle = '#ffffff'; x.font = `bold 34px ${FONT}`;
  x.fillText(fit(x, clean(name, 'Room'), W - 36 - tw - 100 - 20), 92, 54);

  if (status) {
    x.drawImage(await icon(statusIcon, '#80848e'), 92, 88, 30, 30);
    x.fillStyle = '#80848e'; x.font = `27px ${FONT}`;
    x.fillText(fit(x, clean(status, ''), W - 170), 132, 103);
  }

  let y = 140;
  const mutedI = await icon('mute', '#f23f43'), deafI = await icon('deaf', '#f23f43');
  for (const m of shown) {
    circleImg(x, await avatarOf(m.avatar), 70, y + 26, 22);
    x.fillStyle = m.highlight ? '#ffffff' : '#b5bac1'; x.font = `30px ${FONT}`;
    const nm = fit(x, clean(m.name), W - 108 - 120);
    x.textAlign = 'left'; x.fillText(nm, 108, y + 27);
    let ix = 108 + x.measureText(nm).width + 14;
    if (m.muted) { x.drawImage(mutedI, ix, y + 11, 32, 32); ix += 40; }
    if (m.deafened) x.drawImage(deafI, ix, y + 11, 32, 32);
    y += row;
  }
  if (!shown.length) { x.fillStyle = '#80848e'; x.font = `26px ${FONT}`; x.fillText('—', 108, y + 20); }
  if (members.length > 8) { x.fillStyle = '#80848e'; x.font = `26px ${FONT}`; x.fillText(`+${members.length - 8} more`, 108, y + 14); }
  return c.toBuffer('image/png');
}

/* ---------- كرت التوب (متحرك GIF أو PNG) — تصميم المنصة + جدول ---------- */
// rows: [{ name, avatar, pct, live, stats: [{ value }, { value }, { value }] }]
// cols: ['VOICE TIME', 'MESSAGES', 'POINTS']  (عناوين الأعمدة الثلاثة)
const GOLD = '#f2d58b', MUTED = '#b9c6d8';
const PODIUM = [
  { pill: '#f5c242', ring: '#e7b73a', text: '#2b1d00' },
  { pill: '#d5dbe4', ring: '#cfd6e0', text: '#1d2633' },
  { pill: '#e58a3c', ring: '#d9792c', text: '#2b1500' },
];
function flake(x, cx, cy, r, a = 1, color = '#cfe3ff') {
  x.save(); x.globalAlpha = a; x.strokeStyle = color; x.lineWidth = Math.max(1.2, r / 14); x.lineCap = 'round'; x.translate(cx, cy);
  for (let k = 0; k < 6; k++) {
    x.rotate(Math.PI / 3); x.beginPath();
    x.moveTo(0, 0); x.lineTo(0, -r);
    x.moveTo(0, -r * 0.55); x.lineTo(r * 0.22, -r * 0.8); x.moveTo(0, -r * 0.55); x.lineTo(-r * 0.22, -r * 0.8);
    x.stroke();
  }
  x.restore();
}
const iconCache = new Map();
async function iconImg(name, color) {
  const k = name + color;
  if (!iconCache.has(k)) iconCache.set(k, await icon(name, color).catch(() => null));
  return iconCache.get(k);
}

async function topCard({ title, subtitle, rows, cols = [], season = '', note = '' }, { animated = false } = {}) {
  const W = 900, H = 700;
  const base = createCanvas(W, H), x = base.getContext('2d');

  // الخلفية
  const bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0c2644'); bg.addColorStop(0.62, '#10243a'); bg.addColorStop(1, '#2a2a26');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const glow = x.createRadialGradient(W * 0.85, H * 0.95, 10, W * 0.85, H * 0.95, 380);
  glow.addColorStop(0, 'rgba(214,170,80,0.22)'); glow.addColorStop(1, 'rgba(214,170,80,0)');
  x.fillStyle = glow; x.fillRect(0, 0, W, H);
  for (let k = 0; k < 70; k++) {
    x.globalAlpha = 0.15 + (k % 5) * 0.06; x.fillStyle = '#ffffff';
    x.beginPath(); x.arc((k * 173) % W, (k * 97 + 31) % H, 0.8 + (k % 3) * 0.5, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;
  flake(x, 40, 130, 34, 0.18); flake(x, W - 32, 124, 40, 0.18); flake(x, W - 40, H - 56, 36, 0.14); flake(x, 26, H - 86, 30, 0.14);

  // العنوان
  x.textBaseline = 'middle'; x.textAlign = 'center';
  x.fillStyle = GOLD; x.font = `bold 40px ${FONT}`; x.fillText(title, W / 2, 46);
  x.strokeStyle = 'rgba(242,213,139,0.35)'; x.lineWidth = 1.5; x.beginPath();
  x.moveTo(W / 2 - 250, 76); x.lineTo(W / 2 - 16, 76); x.moveTo(W / 2 + 16, 76); x.lineTo(W / 2 + 250, 76); x.stroke();
  flake(x, W / 2, 76, 9, 0.95);
  x.fillStyle = MUTED; x.font = `15px ${FONT}`; x.fillText(clean(subtitle, ''), W / 2, 98);
  x.textAlign = 'left'; if (season) { x.fillStyle = GOLD; x.font = `bold 12px ${FONT}`; x.fillText(season, 22, 24); }
  x.textAlign = 'right'; x.fillStyle = MUTED; x.font = `12px ${FONT}`; x.fillText(note, W - 22, 24);

  const imgs = await Promise.all(rows.slice(0, 10).map(r => avatarOf(r.avatar)));
  const crown = await iconImg('crown', GOLD);

  // منصة أول ثلاثة
  const cw = 272, gap = 16, x0 = 22, y0 = 116, ch = 228;
  for (let k = 0; k < 3; k++) {
    const r = rows[k], px = x0 + k * (cw + gap), pc = PODIUM[k];
    x.fillStyle = 'rgba(255,255,255,0.045)'; rr(x, px, y0, cw, ch, 18); x.fill();
    x.strokeStyle = k === 0 ? 'rgba(231,183,58,0.7)' : 'rgba(180,200,225,0.28)'; x.lineWidth = 1.5; rr(x, px, y0, cw, ch, 18); x.stroke();
    if (!r) continue;
    x.fillStyle = pc.pill; rr(x, px + 12, y0 + 12, 44, 24, 12); x.fill();
    x.fillStyle = pc.text; x.font = `bold 14px ${FONT}`; x.textAlign = 'center'; x.fillText('#' + (k + 1), px + 34, y0 + 24);
    if (k === 0) { if (crown) x.drawImage(crown, px + cw - 44, y0 + 9, 30, 30); }
    else { x.textAlign = 'right'; x.fillStyle = MUTED; x.font = `13px ${FONT}`; x.fillText(`${r.pct}% of #1`, px + cw - 14, y0 + 24); }
    const cx = px + cw / 2, cy = y0 + 82;
    circleImg(x, imgs[k], cx, cy, 42);
    x.strokeStyle = pc.ring; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, 44, 0, Math.PI * 2); x.stroke();
    x.textAlign = 'center'; x.fillStyle = '#ffffff'; x.font = `bold 20px ${FONT}`; x.fillText(fit(x, clean(r.name), cw - 30), cx, y0 + 146);
    if (r.live) {
      x.fillStyle = 'rgba(35,165,90,0.2)'; rr(x, cx - 50, y0 + 160, 100, 18, 9); x.fill();
      x.fillStyle = '#3ddc84'; x.beginPath(); x.arc(cx - 34, y0 + 169, 3.5, 0, Math.PI * 2); x.fill();
      x.font = `bold 10px ${FONT}`; x.textAlign = 'left'; x.fillText('IN VOICE', cx - 25, y0 + 169);
    }
    // شريط الإحصائيات
    const sy = y0 + ch - 48, sw = (cw - 24) / 3;
    x.fillStyle = 'rgba(255,255,255,0.06)'; rr(x, px + 12, sy, cw - 24, 38, 10); x.fill();
    for (let j = 0; j < 3; j++) {
      const s = r.stats?.[j], sx = px + 12 + sw * j + sw / 2;
      x.textAlign = 'center';
      x.fillStyle = j === 0 ? GOLD : '#e6eefb'; x.font = `bold 13px ${FONT}`; x.fillText(fit(x, String(s?.value ?? '—'), sw - 8), sx, sy + 14);
      x.fillStyle = '#8fa3bd'; x.font = `9px ${FONT}`; x.fillText(String(cols[j] || ''), sx, sy + 29);
    }
  }

  // الجدول (4 - 10)
  const CX = [400, 516, 624], BAR = 746, ty = y0 + ch + 14;
  x.fillStyle = 'rgba(255,255,255,0.06)'; rr(x, 22, ty, W - 44, 26, 10); x.fill();
  x.fillStyle = '#8fa3bd'; x.font = `bold 11px ${FONT}`; x.textAlign = 'left';
  x.fillText('RANK', 44, ty + 13); x.fillText('MEMBER', 100, ty + 13);
  CX.forEach((c, j) => x.fillText(String(cols[j] || ''), c, ty + 13));
  x.textAlign = 'right'; x.fillText('OF #1', W - 44, ty + 13);
  let y = ty + 34;
  for (let k = 3; k < 10; k++) {
    const r = rows[k];
    x.fillStyle = 'rgba(255,255,255,0.05)'; rr(x, 22, y, W - 44, 36, 12); x.fill();
    x.strokeStyle = 'rgba(180,200,225,0.14)'; x.lineWidth = 1; rr(x, 22, y, W - 44, 36, 12); x.stroke();
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.fillStyle = '#9fb3cc'; x.font = `bold 15px ${FONT}`; x.fillText(String(k + 1).padStart(2, '0'), 44, y + 18);
    if (r) {
      circleImg(x, imgs[k], 100, y + 18, 13);
      if (r.live) { x.fillStyle = '#3ddc84'; x.beginPath(); x.arc(110, y + 27, 4, 0, Math.PI * 2); x.fill(); }
      x.fillStyle = '#ffffff'; x.font = `bold 15px ${FONT}`; x.fillText(fit(x, clean(r.name), 250), 122, y + 18);
      CX.forEach((c, j) => {
        x.fillStyle = j === 0 ? GOLD : '#dbe6f5'; x.font = `${j === 0 ? 'bold ' : ''}14px ${FONT}`;
        x.fillText(fit(x, String(r.stats?.[j]?.value ?? '—'), 104), c, y + 18);
      });
      x.textAlign = 'right'; x.fillStyle = '#dbe6f5'; x.font = `bold 13px ${FONT}`; x.fillText(`${r.pct}%`, BAR + 100, y + 12);
      x.fillStyle = 'rgba(255,255,255,0.12)'; rr(x, BAR, y + 22, 100, 5, 2.5); x.fill();
      x.fillStyle = GOLD; rr(x, BAR, y + 22, Math.max(5, r.pct), 5, 2.5); x.fill();
    } else { x.fillStyle = '#4e5d73'; x.font = `15px ${FONT}`; x.fillText('—', 122, y + 18); }
    y += 42;
  }

  if (animated) {
    try {
      const GIF = require('gif-encoder-2');
      const enc = new GIF(W, H, 'neuquant', false);
      enc.setDelay(140); enc.setRepeat(0); enc.setQuality(25); enc.start();
      const c = createCanvas(W, H), cx = c.getContext('2d');
      const F = 10, ps = Array.from({ length: 26 }, (_, k) => ({ x: (k * 97) % W, y: (k * 131) % H, s: 1.4 + (k % 3), sp: 1 + (k % 2), a: 0.35 + (k % 4) * 0.1 }));
      for (let f = 0; f < F; f++) {
        cx.drawImage(base, 0, 0);
        for (const p of ps) {
          const py = (p.y + (f / F) * H * p.sp) % H, px = p.x + Math.sin((f / F) * Math.PI * 2 + p.x) * 9;
          cx.globalAlpha = p.a; cx.fillStyle = '#ffffff'; cx.beginPath(); cx.arc(px, py, p.s, 0, Math.PI * 2); cx.fill();
        }
        cx.globalAlpha = 1; enc.addFrame(cx);
      }
      enc.finish();
      return { buffer: enc.out.getData(), ext: 'gif' };
    } catch (e) { console.error('[gif]', e.message); }
  }
  return { buffer: base.toBuffer('image/png'), ext: 'png' };
}

/* ---------- بطاقة الرتبة (نفس تصميم rank_card.py) ---------- */
// have/need: [نقاط، تكت، أيام] ؛ next: اسم الرتبة التالية أو null لو وصل آخر رتبة ؛ banner: مسار صورة اختياري
const BANNER_FILE = path.join(__dirname, '..', 'assets', 'rank-banner.png');
async function rankCard({ name, rank, next, have = [], need = [], final = '' }) {
  const W = 1100, H = 620, c = createCanvas(W, H), x = c.getContext('2d');
  // الخلفية: صورة البنر (لو موجودة) مقصوصة مثل البايثون، وإلا موجات رمادية بسيطة
  let drawn = false;
  if (fs.existsSync(BANNER_FILE)) {
    try {
      const img = await loadImage(BANNER_FILE), k = img.width / 1280, sy = 285 * k, sh = Math.min(208 * k, img.height - sy);
      const sw = Math.min(img.width, sh * (W / H)), sx = (img.width - sw) / 2;
      x.drawImage(img, sx, sy, sw, sh, 0, 0, W, H); drawn = true;
    } catch (e) { console.error('[rank banner]', e.message); }
  }
  if (!drawn) {
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#3a3a40'); g.addColorStop(1, '#1b1b1f');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.lineWidth = 46; x.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      x.strokeStyle = `rgba(255,255,255,${0.035 + k * 0.01})`; x.beginPath();
      x.moveTo(-40, 120 + k * 150); x.bezierCurveTo(W * 0.3, -40 + k * 130, W * 0.6, 330 + k * 120, W + 40, 90 + k * 140); x.stroke();
    }
  }
  x.fillStyle = 'rgba(14,14,16,0.8)'; x.fillRect(0, 0, W, H);

  const T = (px, py, t, size, al = 'center', col = '#f5f5f5') => {
    x.font = `bold ${size}px ${FONT}`; x.fillStyle = col; x.textAlign = al; x.textBaseline = 'middle'; x.fillText(String(t), px, py);
  };
  T(W - 60, 70, fit((x.font = `bold 44px ${FONT}`, x), clean(name), 560), 44, 'right');
  T(60, 70, 'TEEM LEO', 30, 'left', '#aaaaaa');
  if (!next) { T(550, 330, final || 'وصلت أعلى رتبة، وAdmin باختيار الإدارة', 36); return c.toBuffer('image/png'); }
  T(550, 145, `${rank}  ›  ${next}`, 40);
  ['النقاط', 'التكت', 'الأيام'].forEach((label, k) => {
    const y = 220 + k * 125, h = have[k] || 0, n = need[k] || 0, left = Math.max(n - h, 0);
    T(W - 60, y, label, 32, 'right');
    T(60, y, left ? `باقي ${left.toLocaleString('en')}` : 'مكتمل', 30, 'left');
    T(550, y, `${h.toLocaleString('en')} / ${n.toLocaleString('en')}`, 28, 'center', '#b4b4b4');
    x.fillStyle = '#3e3e42'; rr(x, 60, y + 32, 980, 28, 14); x.fill();
    const w = Math.floor(980 * (n > 0 ? Math.min(h / n, 1) : 1));
    if (w >= 28) { x.fillStyle = '#f5f5f5'; rr(x, 1040 - w, y + 32, w, 28, 14); x.fill(); }   // يتعبى من اليمين
  });
  return c.toBuffer('image/png');
}


// أيقونة العقوبة (للصورة المصغرة في كارد العقوبات). تتولد مرة وحدة وتتخزن
const PUNISH = {
  warn: '#d9a21b', timeout: '#4f5bd5', untimeout: '#3ba776', ban: '#d64545', unban: '#3ba776', kick: '#e0782b', jail: '#8a5bd6', release: '#3ba776',
};
const _pi = {};
function punishIcon(kind) {
  if (_pi[kind]) return _pi[kind];
  const S = 256, c = createCanvas(S, S), x = c.getContext('2d'), col = PUNISH[kind] || '#4f5bd5';
  x.strokeStyle = col; x.fillStyle = col; x.lineWidth = 16; x.lineCap = 'round'; x.lineJoin = 'round'; x.globalAlpha = 0.85;
  const circle = () => { x.beginPath(); x.arc(128, 128, 96, 0, Math.PI * 2); x.stroke(); };
  if (kind === 'warn') {
    x.beginPath(); x.moveTo(128, 34); x.lineTo(224, 206); x.lineTo(32, 206); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(128, 90); x.lineTo(128, 148); x.stroke(); x.beginPath(); x.arc(128, 178, 5, 0, 7); x.fill();
  } else if (kind === 'timeout' || kind === 'untimeout') {
    circle(); x.beginPath(); x.moveTo(128, 70); x.lineTo(128, 128); x.lineTo(170, 152); x.stroke();
    if (kind === 'untimeout') { x.beginPath(); x.moveTo(60, 196); x.lineTo(196, 60); x.stroke(); }
  } else if (kind === 'ban') {
    circle(); x.beginPath(); x.moveTo(60, 60); x.lineTo(196, 196); x.stroke();
  } else if (kind === 'kick') {
    x.strokeRect(50, 40, 96, 176); x.beginPath(); x.moveTo(110, 128); x.lineTo(226, 128); x.moveTo(190, 92); x.lineTo(226, 128); x.lineTo(190, 164); x.stroke();
  } else if (kind === 'jail') {
    x.strokeRect(44, 44, 168, 168); x.lineWidth = 10; for (const px of [86, 128, 170]) { x.beginPath(); x.moveTo(px, 44); x.lineTo(px, 212); x.stroke(); }
  } else {
    circle(); x.beginPath(); x.moveTo(84, 130); x.lineTo(116, 162); x.lineTo(176, 96); x.stroke();
  }
  return (_pi[kind] = c.toBuffer('image/png'));
}

module.exports = { roomCard, topCard, rankCard, punishIcon, fmt, clean };
};

/* ================= pdb ================= */
$f.pdb = module => {
const fs = require('fs'), path = require('path');
const FILE = process.env.POLICE_DB || path.join(__dirname, '..', 'police-data.json'); // بجانب data.json حق v3
let data = {};
const load = () => { try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { data = {}; } };
load();
let t; const hooks = [];
function save() {
  clearTimeout(t);
  t = setTimeout(() => {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE + '.tmp', JSON.stringify(data));
    fs.renameSync(FILE + '.tmp', FILE);
    hooks.forEach(f => f());
  }, 300);
}
const defaults = () => ({
  prefix: process.env.PREFIX || '#', perms: {}, aliases: {}, highRole: null, warnRole: null,
  warnSeq: 0, warns: [], special: { images: null, here: null, live: null },
  blockedImg: [], blockedVoice: [],
  protect: {
    badwords: { on: false, list: [] }, spam: { on: false, count: 5, secs: 5, timeoutMin: 5 },
    invites: { on: false }, links: { on: false, allow: [] }, repeat: { on: false, count: 3 },
    imgmulti: { on: false }, exemptRoles: [], exemptChannels: [],
  },
  logs: { all: null, types: {} },
  welcome: { channel: null, pos: { x: 196, y: 306, size: 292 }, dm: '', autoroles: [], restore: true },
  autoreplies: [],
  blacklist: { role: null, list: [], exemptUsers: [], exemptRoles: [] },
  tickets: { mode: 'select', category: null, requests: null, log: null, seq: 0, cats: [], transfers: [], staffRoles: [], open: {}, panelImage: '', insideImage: '', requestImage: '' },
  prison: { role: null, voice: null, jailed: {} },
  autoline: { channels: [], image: '', preset: 'divider' },
  autoreact: {},
  custom: { room: null, anchor: null, groupAnchor: null, map: {} },
  leftRoles: {},
  color: null, xp: {},
  rooms: { pic: [], avt: [], rchat: [], feed: [], feel: [], abs: [], clear: {} },
});
function guild(id) {
  if (!data[id]) data[id] = {};
  const d = defaults();
  for (const k in d) if (data[id][k] === undefined) data[id][k] = d[k];
  return data[id];
}
const global = () => (data.__global ||= { status: null });
module.exports = { guild, save, global, reload: load, FILE, onSave: f => hooks.push(f), all: () => data };
};

/* ================= utils ================= */
$f.utils = module => {
const path = require('path');
const { ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, MessageFlags } = require('discord.js');
class UserError extends Error {}
const ASSETS = path.join(__dirname, '..', 'assets');

// ---- ايموجيات البوت (Application Emojis) تنقرأ بالاسم ----
const emojis = new Map();
async function loadEmojis(client) {
  // الايموجيات البيضاء ترتفع تلقائياً من assets/emojis
  try {
    const have = await client.application.emojis.fetch(), dir = ASSETS;
    // حذف الايموجيات القديمة (w_) من التطبيق لاستبدالها بالجديدة (tl_)
    for (const old of have.filter(x => x.name.startsWith('w_')).values()) await client.application.emojis.delete(old.id).catch(() => {});
    for (const f of require('fs').readdirSync(dir).filter(f => /^tl_.*\.png$/.test(f))) {
      const name = f.replace('.png', '');
      const e = have.find(x => x.name === name) || await client.application.emojis.create({ attachment: path.join(dir, f), name })
        .catch(err => console.error('emoji', name, err.message));
      if (e) emojis.set(name, { id: e.id, name, animated: false });
    }
  } catch (err) { console.error('emojis', err.message); }
}
const emo = k => emojis.get('tl_' + k);
const react = (msg, k) => { const e = emo(k); return e ? msg.react(`${e.name}:${e.id}`).catch(() => {}) : Promise.resolve(); };
const icon = k => { const e = emo(k); return e ? `<:${e.name}:${e.id}>` : ''; };
function btn(id, label, key, disabled = false) {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Secondary).setDisabled(disabled);
  const e = emo(key); if (e) b.setEmoji(e);
  return b;
}
const row = (...c) => new ActionRowBuilder().addComponents(...c);
const asset = (name, as = name) => ({ file: new AttachmentBuilder(path.join(ASSETS, name), { name: as }), url: `attachment://${as}` });

// ---- بطاقات v2 ----
function card(text, { media = [], rows = [], files = [], mediaFirst = false, allow = { parse: [] }, flags = 0 } = {}) {
  const c = new ContainerBuilder();
  const addMedia = () => media.length && c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(media.map(u => new MediaGalleryItemBuilder().setURL(u))));
  if (mediaFirst) addMedia();
  if (text) c.addTextDisplayComponents(new TextDisplayBuilder().setContent(String(text).slice(0, 3800)));
  if (!mediaFirst) addMedia();
  rows.forEach(r => c.addActionRowComponents(r));
  return { flags: MessageFlags.IsComponentsV2 | flags, components: [c], files, allowedMentions: allow };
}
const v2 = t => card(t);
const eph = t => card(t, { flags: MessageFlags.Ephemeral });

const ok = msg => react(msg, 'success');
async function fail(msg, text, secs = 8) {
  const m = await msg.reply({ ...v2(icon('decline') + ' ' + text), allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
  if (m) setTimeout(() => m.delete().catch(() => {}), secs * 1000);
}
const send = (msg, text) => msg.reply({ ...v2(text), allowedMentions: { parse: [], repliedUser: false } });
const usage = (g, u) => new UserError(`الأمر ناقص. الاستخدام الصحيح:\n\`${g.prefix}${u}\``);
const idOf = s => { const m = /^<@!?(\d{15,20})>$|^(\d{15,20})$/.exec(s || ''); return m ? (m[1] || m[2]) : null; };
const getMember = (guild, id) => guild.members.fetch(id).catch(() => null);
function findRole(guild, s) {
  if (!s) return null;
  const m = /^<@&(\d{15,20})>$|^(\d{15,20})$/.exec(s);
  if (m) return guild.roles.cache.get(m[1] || m[2]) || null;
  const n = s.replace(/^@/, '').toLowerCase();
  return guild.roles.cache.find(r => r.name.toLowerCase() === n) || null;
}
function findChannel(guild, s) {
  const m = /^<#(\d{15,20})>$|^(\d{15,20})$/.exec(s || '');
  return m ? guild.channels.cache.get(m[1] || m[2]) || null : null;
}
function parseDuration(s) {
  // 10 = عشر دقايق ، وتقبل 10m / 10M / 10د / 2س / 1يوم
  const m = /^(\d+)\s*(s|m|h|d|w|ث|د|دقيقة|دقيقه|س|ساعة|ساعه|ي|يوم)?$/i.exec(s || '');
  if (!m) return null;
  const k = (m[2] || 'm').toLowerCase();
  const unit = { s: 1e3, ث: 1e3, m: 6e4, د: 6e4, دقيقة: 6e4, دقيقه: 6e4, h: 36e5, س: 36e5, ساعة: 36e5, ساعه: 36e5, d: 864e5, ي: 864e5, يوم: 864e5, w: 6048e5 }[k];
  return +m[1] * unit;
}
const fmtDur = ms => { const m = Math.ceil(ms / 60000); return m >= 1440 ? `${Math.floor(m / 1440)} يوم` : m >= 60 ? `${Math.floor(m / 60)} ساعة` : `${m} دقيقة`; };
function checkHierarchy(msg, t) {
  const me = msg.guild.members.me;
  if (t.id === msg.guild.ownerId) throw new UserError('ما أقدر على مالك السيرفر.');
  if (t.id === msg.author.id) throw new UserError('ما تقدر تسويها على نفسك.');
  if (msg.author.id !== msg.guild.ownerId && t.roles.highest.position >= msg.member.roles.highest.position)
    throw new UserError('رتبة العضو أعلى منك أو مثلك.');
  if (t.roles.highest.position >= me.roles.highest.position) throw new UserError('رتبة العضو أعلى مني.');
}
function checkRole(msg, role) {
  if (role.managed || role.id === msg.guild.id) throw new UserError('هذي الرتبة ما تنعدل.');
  if (msg.author.id !== msg.guild.ownerId && role.position >= msg.member.roles.highest.position)
    throw new UserError('الرتبة أعلى منك أو مثلك.');
  if (role.position >= msg.guild.members.me.roles.highest.position) throw new UserError('الرتبة أعلى مني.');
}
const dm = (user, text) => user.send(v2(text)).catch(() => {});
const log = (msg, type, targetId, reason, extra = {}) =>
  msg.client.emit('modAction', { guild: msg.guild, type, modId: msg.author.id, targetId, reason, ...extra });
const owners = (process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
function isHigh(member, g) {
  if (owners.includes(member.id) || member.id === member.guild.ownerId) return true;
  const hr = g.highRole && member.guild.roles.cache.get(g.highRole);
  return !!(hr && member.roles.highest.position >= hr.position);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// يطبق صلاحيات رتبة على كل رومات السيرفر (مع مهلة بسيطة لتفادي الريت ليمت)
async function applyOverwrite(guild, role, perms, skip = []) {
  for (const ch of guild.channels.cache.values()) {
    if (skip.includes(ch.id) || ch.isThread()) continue;
    await ch.permissionOverwrites.edit(role, perms).catch(() => {});
    await sleep(250);
  }
}
// ينقل رتبة جديدة تحت رتبة مرجع (الرتب المخصصة أو رتب القروب)
async function placeBelow(guild, role, anchorId) {
  const a = anchorId && guild.roles.cache.get(anchorId);
  if (a && role) await role.setPosition(Math.max(1, a.position - 1)).catch(() => {});
}
module.exports = { placeBelow, UserError, v2, eph, card, btn, row, asset, emo, loadEmojis, ok, fail, react, icon, send, usage, idOf, getMember, findRole, findChannel,
  parseDuration, fmtDur, checkHierarchy, checkRole, dm, log, isHigh, sleep, applyOverwrite, owners };
// صورة (من ملف داخلي او رابط) تنرسل كمرفق عادي بدون ايمبيد
const { AttachmentBuilder: _AB } = require('discord.js');
module.exports.imgFile = (urlOrName, name) => new _AB(/^https?:/.test(urlOrName) ? urlOrName : path.join(ASSETS, urlOrName), { name });
module.exports.ASSETS = ASSETS;
};

/* ================= meta ================= */
$f.meta = module => {
// وصف كل أمر + تصنيفه + خياراته (تستخدم في help والداشبورد وأوامر السلاش)
const o = (n, t, d, r = false, x = {}) => ({ n, t, d, r, ...x });
const U = (n, d, r = true) => o(n, 'user', d, r), Ro = (n, d, r = true) => o(n, 'role', d, r), Ch = (n, d, r = false) => o(n, 'channel', d, r);
const S = (n, d, r = true, x) => o(n, 'string', d, r, x), I = (n, d, r = true, x) => o(n, 'int', d, r, x), B = (n, d) => o(n, 'bool', d), F = (n, d) => o(n, 'file', d);
const reason = S('reason', 'السبب', false);
const mt = { user: id => `<@${id}>`, role: id => `<@&${id}>`, channel: id => `<#${id}>` };

const CATS = {
  admin: 'الإدارة', roles: 'الرتب', channels: 'الرومات', voice: 'الصوتيات', messages: 'الرسائل', protection: 'الحماية',
  jail: 'السجن والبلاك ليست', welcome: 'الترحيب', tickets: 'التكت', auto: 'الأنظمة التلقائية', logs: 'اللوقات', settings: 'الإعدادات', info: 'عام',
};
const ST = ['badwords', 'spam', 'invites', 'links', 'repeat', 'imgmulti'].map(v => [v, v]);
const META = {
  // الإدارة
  ban: ['admin', 'حظر عضو من السيرفر', [U('user', 'العضو'), reason]],
  unban: ['admin', 'فك الحظر عن عضو', [S('id', 'ايدي العضو'), reason]],
  timeout: ['admin', 'إعطاء تايم أوت لعضو', [U('user', 'العضو'), S('duration', 'المدة مثل 10m أو 2h أو 1d'), reason]],
  untimeout: ['admin', 'فك التايم أوت', [U('user', 'العضو'), reason]],
  kick: ['admin', 'طرد عضو من السيرفر', [U('user', 'العضو'), reason]],
  warn: ['admin', 'تحذير عضو وإعطاؤه رتبة التحذير', [U('user', 'العضو'), reason]],
  warnings: ['admin', 'عرض تحذيرات عضو أو تحذيرات السيرفر', [U('user', 'العضو (فاضي = كل السيرفر)', false)]],
  clearwarns: ['admin', 'مسح كل تحذيرات عضو أو كل السيرفر', [U('user', 'العضو', false), B('all', 'مسح كل تحذيرات السيرفر')], o => o.all ? ['all'] : o.user ? [mt.user(o.user)] : []],
  delwarn: ['admin', 'مسح تحذير واحد برقمه', [I('number', 'رقم التحذير')]],
  nick: ['admin', 'تغيير اسم عضو (بدون اسم = يرجع الأصلي)', [U('user', 'العضو'), S('name', 'الاسم الجديد', false)]],
  slowmode: ['admin', 'تفعيل السلومود في الروم', [S('time', 'المدة مثل 5s أو 1m أو off')]],
  blockimg: ['admin', 'منع عضو من إرسال الصور نهائياً (مرة تفعل ومرة تفك)', [U('user', 'العضو')]],
  blockvoice: ['admin', 'منع عضو من دخول الفويسات نهائياً (مرة تفعل ومرة تفك)', [U('user', 'العضو')]],
  // الرتب
  addrole: ['roles', 'إعطاء رتبة لعضو', [U('user', 'العضو'), Ro('role', 'الرتبة')]],
  removerole: ['roles', 'سحب رتبة من عضو', [U('user', 'العضو'), Ro('role', 'الرتبة')]],
  createrole: ['roles', 'إنشاء رتبة جديدة', [S('name', 'اسم الرتبة')]],
  deleterole: ['roles', 'حذف رتبة', [Ro('role', 'الرتبة')]],
  images: ['roles', 'إعطاء/سحب رتبة الصور (تسمح بإرسال الصور)', [U('user', 'العضو')]],
  here: ['roles', 'إعطاء/سحب رتبة الهير (تسمح بالمنشن)', [U('user', 'العضو')]],
  live: ['roles', 'إعطاء/سحب رتبة اللايف (تسمح بالشير واللايف)', [U('user', 'العضو')]],
  customrole: ['roles', 'إنشاء رتبة مخصصة لعضو', [U('user', 'العضو'), S('name', 'اسم الرتبة')]],
  delcustomrole: ['roles', 'حذف الرتبة المخصصة لعضو', [U('user', 'العضو')]],
  // الرومات
  lock: ['channels', 'قفل الروم (يمنع الكتابة)', [Ch('channel', 'الروم (فاضي = الحالي)')]],
  ochat: ['channels', 'فتح الروم', [Ch('channel', 'الروم (فاضي = الحالي)')]],
  rename: ['channels', 'تغيير اسم روم', [S('name', 'الاسم الجديد'), Ch('channel', 'الروم (فاضي = الحالي)')], o => [...(o.channel ? [mt.channel(o.channel)] : []), ...o.name.split(/\s+/)]],
  // الصوتيات
  vkick: ['voice', 'طرد عضو من الروم الصوتي', [U('user', 'العضو')]],
  vmute: ['voice', 'ميوت صوتي لعضو (مرة تفعل ومرة تفك)', [U('user', 'العضو')]],
  vdeafen: ['voice', 'دفن عضو صوتياً (مرة تفعل ومرة تفك)', [U('user', 'العضو')]],
  vpull: ['voice', 'سحب عضو إلى الروم الصوتي اللي أنت فيه', [U('user', 'العضو')]],
  // الرسائل
  clear: ['messages', 'مسح رسائل من الروم', [I('count', 'العدد من 1 إلى 100', true, { min: 1, max: 100 }), U('user', 'مسح رسائل عضو فقط', false)]],
  say: ['messages', 'إرسال رسالة في روم بلسان البوت', [Ch('channel', 'الروم', true), S('text', 'الكلام')]],
  // الحماية
  protect: ['protection', 'تشغيل أو إيقاف نوع حماية', [S('feature', 'نوع الحماية', true, { ch: ST }), S('state', 'التشغيل', true, { ch: [['on', 'تشغيل'], ['off', 'إيقاف']] })]],
  badword: ['protection', 'إضافة/حذف/عرض الكلمات الممنوعة', [S('action', 'الإجراء', true, { ch: [['add', 'إضافة'], ['remove', 'حذف'], ['list', 'عرض']] }), S('word', 'الكلمة', false)]],
  exempt: ['protection', 'استثناء رتبة أو روم من الحماية (مرة تضيف ومرة تحذف)', [Ro('role', 'الرتبة', false), Ch('channel', 'الروم')]],
  // السجن والبلاك ليست
  setblacklist: ['jail', 'تجهيز رتبة البلاك ليست وإخفاء كل الرومات عنها', [Ro('role', 'رتبة موجودة (فاضي = ينشئ جديدة)', false)]],
  blacklist: ['jail', 'إضافة عضو للبلاك ليست (ما يشوف أي روم)', [U('user', 'العضو'), reason]],
  unblacklist: ['jail', 'فك عضو من البلاك ليست', [U('user', 'العضو')]],
  blexempt: ['jail', 'إعفاء عضو أو رتبة من البلاك ليست', [U('user', 'العضو', false), Ro('role', 'الرتبة', false)]],
  setprison: ['jail', 'تجهيز نظام السجن وتحديد الروم الصوتي', [Ch('channel', 'الروم الصوتي للسجن', true)]],
  prison: ['jail', 'سجن عضو لمدة (المدة تنحسب وهو داخل روم السجن)', [U('user', 'العضو'), S('duration', 'المدة مثل 30m أو 2h'), reason]],
  unprison: ['jail', 'إخراج عضو من السجن', [U('user', 'العضو')]],
  prisoners: ['jail', 'عرض المسجونين والمدة المتبقية', []],
  // الترحيب
  setwelcome: ['welcome', 'تحديد روم الترحيب (بدون روم = إيقاف)', [Ch('channel', 'الروم')], o => [o.channel ? mt.channel(o.channel) : 'off']],
  welcomepos: ['welcome', 'تحديد مكان صورة العضو داخل صورة الترحيب', [I('x', 'مركز الدائرة أفقي'), I('y', 'مركز الدائرة عمودي'), I('size', 'قطر الدائرة')]],
  testwelcome: ['welcome', 'تجربة رسالة الترحيب عليك', []],
  welcomedm: ['welcome', 'رسالة خاصة تنرسل للعضو عند دخوله ({user} {server})', [S('text', 'النص أو off')]],
  autorole: ['welcome', 'رتبة تلقائية عند الدخول (مرة تضيف ومرة تحذف)', [Ro('role', 'الرتبة')]],
  // التكت
  ticketpanel: ['tickets', 'إرسال لوحة فتح التكت', [Ch('channel', 'الروم (فاضي = الحالي)')]],
  ticketcat: ['tickets', 'إدارة أقسام التكت (الأسهل من الداشبورد)', [S('action', 'الإجراء', true, { ch: [['add', 'إضافة'], ['remove', 'حذف'], ['list', 'عرض']] }), S('name', 'اسم القسم', false), Ro('role', 'رتبة القسم', false), S('desc', 'الوصف', false), S('emoji', 'الايموجي', false)],
    o => o.action === 'add' ? ['add', o.name || '', '|', o.desc || '', '|', o.emoji || '', '|', o.role ? mt.role(o.role) : ''].join(' ').split(/\s+/) : [o.action, ...(o.name || '').split(/\s+/)].filter(Boolean)],
  ticketset: ['tickets', 'إعدادات التكت (روم الطلبات/اللوق/الكاتيجوري/النوع)', [S('key', 'الإعداد', true, { ch: [['requests', 'روم الطلبات'], ['log', 'روم النسخ'], ['category', 'ايدي الكاتيجوري'], ['mode', 'النوع select/button'], ['panelimage', 'صورة اللوحة'], ['insideimage', 'صورة داخل التكت'], ['requestimage', 'صورة الطلبات']] }), S('value', 'القيمة (روم أو رابط أو ايدي)')],
    o => [o.key, /^\d{15,20}$/.test(o.value) && ['requests', 'log'].includes(o.key) ? mt.channel(o.value) : o.value]],
  // الأنظمة التلقائية
  autoreply: ['channels', 'الردود التلقائية (مثل بروبوت)', [S('action', 'الإجراء', true, { ch: [['add', 'إضافة رد نصي'], ['addreact', 'إضافة رياكشن'], ['wildcard', 'تبديل: يرد لو الكلمة داخل الرسالة'], ['remove', 'حذف'], ['list', 'عرض']] }), S('trigger', 'الكلمة', false), S('response', 'الرد أو الايموجيات', false)],
    o => [o.action, ...[o.trigger, o.response].filter(Boolean).join(' | ').split(/\s+/)]],
  autoline: ['channels', 'تفعيل الخط التلقائي في روم (مرة تفعل ومرة تعطل)', [Ch('channel', 'الروم', true)]],
  setline: ['channels', 'تغيير صورة الخط (رابط أو default)', [S('url', 'الرابط أو default')]],
  autoreact: ['channels', 'رياكشن تلقائي في روم', [Ch('channel', 'الروم', true), S('type', 'متى يتفاعل', true, { ch: [['text', 'رسائل نصية'], ['image', 'صور وفيديو'], ['all', 'الكل'], ['off', 'إيقاف']] }), S('emojis', 'الايموجيات', false)],
    o => o.type === 'off' ? [mt.channel(o.channel), 'off'] : [mt.channel(o.channel), o.type, ...(o.emojis || '').split(/\s+/).filter(Boolean)]],
  colors: ['auto', 'إرسال لوحة اختيار الألوان (الرتب 1-15)', []],
  setcustomroom: ['auto', 'روم الرتب المخصصة (العضو يكتب "رولي")', [Ch('channel', 'الروم')], o => [o.channel ? mt.channel(o.channel) : 'off']],
  setgroupanchor: ['auto', 'رتبة المرجع: رتب القروب (createrole/createroles) تنحط تحتها', [Ro('role', 'الرتبة')], o => [o.role ? mt.role(o.role) : 'off']],
  setcustomanchor: ['auto', 'رتبة المرجع: الرتب المخصصة تنحط تحتها', [Ro('role', 'الرتبة')]],
  // اللوقات
  setlog: ['logs', 'تحديد روم لنوع لوق أو لكل اللوقات (بدون روم = إيقاف)', [S('type', 'النوع أو all', true, { ac: 'logs' }), Ch('channel', 'الروم')], o => [o.type, o.channel ? mt.channel(o.channel) : 'off']],
  // الإعدادات
  setprefix: ['settings', 'تغيير بادئة الأوامر', [S('prefix', 'البادئة')]],
  myperms: ['info', 'عرض صلاحياتك', []],
  setupranks: ['roles', 'ربط رتب الإدارة وصلاحياتها بأسمائها', []],
  highrole: ['settings', 'الرتبة العليا: كل من فيها أو أعلى يستخدم كل الأوامر', [Ro('role', 'الرتبة')]],
  setwarnrole: ['settings', 'رتبة تنعطى تلقائياً عند التحذير', [Ro('role', 'الرتبة')]],
  setspecial: ['settings', 'تحديد رتب الصور والهير واللايف', [S('type', 'النوع', true, { ch: [['images', 'صور'], ['here', 'هير'], ['live', 'لايف']] }), Ro('role', 'الرتبة')]],
  perm: ['settings', 'تحديد الرتبة اللي تستخدم أمر (مرة تضيف ومرة تحذف)', [S('command', 'الأمر', true, { ac: 'cmds' }), Ro('role', 'الرتبة', false), B('clear', 'مسح كل رتب هذا الأمر')],
    o => [o.command, o.clear ? 'clear' : o.role ? mt.role(o.role) : ''].filter(Boolean)],
  alias: ['settings', 'إضافة اختصار لأمر', [S('short', 'الاختصار'), S('command', 'الأمر', true, { ac: 'cmds' })]],
  unalias: ['settings', 'حذف اختصار', [S('short', 'الاختصار')]],
  aliases: ['settings', 'عرض كل الاختصارات', []],
  setstatus: ['settings', 'تغيير حالة البوت (يلعب/بث/..)', [S('type', 'النوع', true, { ch: [['playing', 'يلعب'], ['streaming', 'بث'], ['watching', 'يشاهد'], ['listening', 'يستمع'], ['competing', 'يتنافس'], ['off', 'إزالة']] }), S('text', 'النص', false), S('url', 'رابط البث', false)],
    o => [o.type, ...(o.text || '').split(/\s+/).filter(Boolean), ...(o.url ? [o.url] : [])]],
  backup: ['settings', 'إرسال نسخة كاملة من نظام البوت والإعدادات', []],
  restore: ['settings', 'استرجاع الإعدادات من آخر نسخة', []],
  addemoji: ['settings', 'إضافة ايموجي للسيرفر من أي مكان', [S('emoji', 'الايموجي أو رابط', false), S('name', 'الاسم', false), F('file', 'صورة')]],
  rules: ['settings', 'إرسال القوانين بصورها', [Ch('channel', 'الروم (فاضي = الحالي)')]],
  id: ['info', 'بطاقة الـ XP حقتك أو حقت عضو', [U('user', 'العضو', false)]],
  hide: ['channels', 'إخفاء شات', [Ch('channel', 'الشات')]],
  show: ['channels', 'إظهار شات', [Ch('channel', 'الشات')]],
  hideall: ['channels', 'إخفاء كل الشاتات', []],
  mhide: ['channels', 'إخفاء عدة شاتات', [S('list', '#شات #شات')]],
  mshow: ['channels', 'إظهار عدة شاتات', [S('list', '#شات #شات')]],
  line: ['channels', 'إرسال خط الفاصل', []],
  cline: ['channels', 'مسح الخط التلقائي من شات', [Ch('channel', 'الشات')]],
  dautoreply: ['channels', 'حذف رد تلقائي بالكلمة', [S('word', 'الكلمة')]],
  dreply: ['channels', 'حذف رد برقمه', [I('number', 'رقم الرد')]],
  setrchat: ['channels', 'تعيين شات الردود (مرة تضيف ومرة تحذف)', [Ch('channel', 'الشات')]],
  dltrchat: ['channels', 'حذف شات الردود', [Ch('channel', 'الشات')]],
  setpic: ['channels', 'شات صور فقط (مرة تفعل ومرة تعطل)', [Ch('channel', 'الشات')]],
  avtchats: ['channels', 'شات أفتارات: صور فقط مع خط', [Ch('channel', 'الشات')]],
  avtclear: ['channels', 'مسح كل شاتات الأفتارات', []],
  feedrate: ['channels', 'شات التقييم: نجمة على كل رسالة', [Ch('channel', 'الشات')]],
  feel: ['channels', 'روم القصايد: بطاقة باسم الشاعر مع خط (مرة تفعل ومرة تعطل)', [Ch('channel', 'الشات')]],
  absrooms: ['channels', 'روم الغياب: قبول ورفض على كل طلب', [Ch('channel', 'الشات')]],
  setclear: ['channels', 'مسح تلقائي للرسائل بعد مدة', [Ch('channel', 'الشات'), S('time', '10s أو 5m أو off')]],
  setecolor: ['channels', 'لون الإمبد وبطاقة XP', [S('color', '#ff0000')]],
  embed: ['channels', 'إرسال إمبد', [Ch('channel', 'الشات'), S('text', 'الكلام')]],
  dashboard: ['settings', 'يرسل لك رابط دخول اللوحة بالخاص', []],
  // عام
  help: ['info', 'قائمة الأوامر مصنفة مع الشرح', []],
};
// الاختصارات الجاهزة: الاختصار -> الأمر الحقيقي
const SHORT_GROUPS = [["عقوبات", [["باند", "ban"], ["فك-باند", "unban"], ["تايم", "timeout"], ["فك", "untimeout"], ["طرد", "kick"], ["تحذير", "warn"], ["تحذيرات", "warnings"], ["شيل", "delwarn"], ["صفر", "clearwarns"], ["نك", "nick"], ["بطيء", "slowmode"], ["منع-صور", "blockimg"], ["منع-فويس", "blockvoice"]]], ["رتب", [["رول", "addrole"], ["خذ", "removerole"], ["انشاء-رتبة", "createrole"], ["حذف-رتبة", "deleterole"], ["صور", "images"], ["هير", "here"], ["لايف", "live"], ["رتبة", "customrole"], ["حذف-خاصة", "delcustomrole"], ["ربط", "setupranks"]]], ["الشات", [["قفل", "lock"], ["فتح", "ochat"], ["سم", "rename"], ["خف", "hide"], ["ظهر", "show"], ["خف-الكل", "hideall"], ["خف-عدة", "mhide"], ["ظهر-عدة", "mshow"], ["مسح", "clear"], ["قل", "say"], ["امبد", "embed"]]], ["فويس", [["ميوت", "vmute"], ["دفن", "vdeafen"], ["فصل", "vkick"], ["سحب", "vpull"]]], ["خط وردود", [["خط", "line"], ["بلا-خط", "cline"], ["خط-تلقائي", "autoline"], ["صورة-خط", "setline"], ["رد", "autoreply"], ["حذف-رد", "dautoreply"], ["حذف-برقم", "dreply"], ["شات-ردود", "setrchat"], ["حذف-شات-ردود", "dltrchat"], ["رياكت", "autoreact"]]], ["رومات خاصة", [["شات-صور", "setpic"], ["افتار", "avtchats"], ["مسح-افتار", "avtclear"], ["تقييم", "feedrate"], ["قصايد", "feel"], ["غياب", "absrooms"], ["مسح-تلقائي", "setclear"]]], ["سجن وحماية", [["سجن", "prison"], ["افراج", "unprison"], ["مساجين", "prisoners"], ["تجهيز-سجن", "setprison"], ["بلاك", "blacklist"], ["فك-بلاك", "unblacklist"], ["عفو", "blexempt"], ["تجهيز-بلاك", "setblacklist"], ["حماية", "protect"], ["كلمة", "badword"], ["استثناء", "exempt"]]], ["ترحيب وتكت", [["ترحيب", "setwelcome"], ["مكان", "welcomepos"], ["جرب", "testwelcome"], ["خاص", "welcomedm"], ["تلقائية", "autorole"], ["تكت", "ticketpanel"], ["اقسام", "ticketcat"], ["ضبط-تكت", "ticketset"]]], ["إعدادات", [["بادئة", "setprefix"], ["صلاحية", "perm"], ["عليا", "highrole"], ["رتبة-تحذير", "setwarnrole"], ["مميزة", "setspecial"], ["اختصار", "alias"], ["حذف-اختصار", "unalias"], ["اختصارات", "aliases"], ["حالة", "setstatus"], ["نسخة", "backup"], ["استرجاع", "restore"], ["ايموجي", "addemoji"], ["قوانين", "rules"], ["داش", "dashboard"], ["لوق", "setlog"], ["لون", "setecolor"]]], ["متفرقة", [["الوان", "colors"], ["روم-رتب", "setcustomroom"], ["مرجع-قروب", "setgroupanchor"], ["مرجع-خاصة", "setcustomanchor"], ["صلاحياتي", "myperms"], ["مساعدة", "help"], ["بطاقة", "id"]]]];
const SHORT = Object.fromEntries(SHORT_GROUPS.flatMap(([, list]) => list));
const optsUsage = (name, prefix = '!') => { const m = META[name]; return `${prefix}${name} ` + (m?.[2] || []).filter(x => x.t !== 'file').map(x => x.r ? `<${x.d}>` : `[${x.d}]`).join(' '); };
module.exports = { META, CATS, optsUsage, SHORT, SHORT_GROUPS };

// بناء مصفوفة args من الخيارات (يستخدمها السلاش والداشبورد)
function buildArgs(name, o) {
  const m = META[name]; if (!m) return [];
  if (m[3]) return m[3](o).filter(x => x !== undefined && x !== '');
  const a = [];
  for (const x of m[2]) {
    const v = o[x.n]; if (v === undefined || v === null || v === '' || x.t === 'file' || x.t === 'bool') continue;
    if (mt[x.t]) a.push(mt[x.t](v)); else a.push(...String(v).split(/\s+/).filter(Boolean));
  }
  return a;
}
module.exports.buildArgs = buildArgs;
};

/* ================= easy ================= */
$f.easy = module => {
// تسهيل كتابة الأوامر: بدون حساسية لحالة الحروف، بالاسم بدل المنشن، أو بالرد على الشخص
const { idOf } = $load('utils');

const WORDS = { تشغيل: 'on', شغل: 'on', ايقاف: 'off', إيقاف: 'off', وقف: 'off', اضافة: 'add', إضافة: 'add', اضف: 'add', حذف: 'remove', عرض: 'list', الكل: 'all', صور: 'images', هير: 'here', لايف: 'live' };
const clean = s => String(s || '').replace(/^[@#]/, '').toLowerCase();

async function easy(msg, cmd, args) {
  const opts = cmd.opts || [], out = [...args], first = opts[0];
  // رد على رسالة العضو بدل المنشن
  if (first?.t === 'user' && msg.reference && !idOf(out[0])) {
    const r = await msg.fetchReference().catch(() => null);
    if (r) out.unshift(`<@${r.author.id}>`);
  }
  // اسم بدل المنشن (لازم الاسم كامل عشان ما ينفذ على الشخص الغلط)
  if (first && out[0] && !idOf(out[0])) {
    const n = clean(out[0]);
    if (first.t === 'user') {
      const found = await msg.guild.members.search({ query: n, limit: 10 }).catch(() => null);
      const hit = [...(found?.values() || [])].filter(m => [m.user.username, m.displayName].some(x => x.toLowerCase() === n));
      if (hit.length === 1) out[0] = `<@${hit[0].id}>`;
    } else if (first.t === 'channel') {
      const c = msg.guild.channels.cache.find(c => c.name.toLowerCase() === n);
      if (c) out[0] = `<#${c.id}>`;
    }
  }
  // الخيارات الثابتة: ON / On / تشغيل كلها تمشي
  opts.forEach((o, i) => {
    if (!o.ch || !out[i]) return;
    const v = WORDS[out[i]] || out[i].toLowerCase();
    if (o.ch.some(([x]) => x === v)) out[i] = v;
  });
  return out;
}
module.exports = { easy };
};

/* ================= exec ================= */
$f.exec = module => {
const db = $load('pdb');
const { UserError, ok, fail, isHigh } = $load('utils');

function allowed(member, cmd, g) {
  if (isHigh(member, g)) return true;
  const roles = g.perms[cmd.name];
  if (roles && roles.length) return roles.some(r => member.roles.cache.has(r));
  return member.permissions.has('Administrator');
}
const LOGGED = ['admin', 'roles', 'channels', 'voice', 'messages', 'jail', 'protection'];

// تنفيذ موحد: يستخدمه امر البادئة وامر السلاش
async function exec(client, cmd, msg, args, g) {
  if (!cmd.public && !allowed(msg.member, cmd, g)) return fail(msg, 'ما عندك صلاحية لاستخدام هذا الأمر.');
  try {
    if (!msg.isSlash) args = await $load('easy').easy(msg, cmd, args);
    // أي أمر ينكتب ناقص تماماً يطلع له المثال
    if (!args.length && !msg.isSlash && (cmd.opts || []).some(o => o.r)) throw new UserError('الأمر ناقص');
    const r = await cmd.run({ msg, args, client, g, db });
    if (LOGGED.includes(cmd.category)) client.emit('cmdUsed', { guild: msg.guild, user: msg.author, cmd: cmd.name, channel: msg.channel, args: args.join(' ') });
    if (!r?.silent) await ok(msg);
  } catch (e) {
    if (e instanceof UserError) await fail(msg, e.message.startsWith('الأمر ناقص')
      ? `ناقص شي، اكتب كذا:\n\`${require('./commands')('phelp').exampleOf(cmd, g)}\`` : e.message, 12);
    else { console.error(e); await fail(msg, 'صار خطأ غير متوقع.'); }
  }
}
module.exports = { exec, allowed };
};

/* ================= handler ================= */
$f.handler = module => {
const db = $load('pdb');
const { exec } = $load('exec');

module.exports = client => client.on('messageCreate', async msg => {
  if (msg.author.bot || !msg.guild || !msg.member) return;
  const g = db.guild(msg.guildId);
  if (!g.prefixMoved) { if (g.prefix === '!') g.prefix = '#'; g.prefixMoved = true; db.save(); }   // نقل البادئة مرة وحدة
  if (!msg.content.startsWith(g.prefix)) return;
  if (g.prefix === '#' && /^#+\s/.test(msg.content)) return;   // عنوان ماركداون مو أمر
  const [first, ...args] = msg.content.slice(g.prefix.length).trim().split(/\s+/);
  if (!first) return;
  let n = first.toLowerCase();
  n = g.aliases[n] || $load('meta').SHORT[n] || n;
  const cmd = client.commands.get(n) || client.aliasMap.get(n);
  if (cmd) exec(client, cmd, msg, args, g);
});
};

/* ================= protection ================= */
$f.protection = module => {
const db = $load('pdb');
const { v2 } = $load('utils');

const norm = s => s.toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/(.)\1{2,}/g, '$1');
const INVITE = /(discord\.gg|discord(app)?\.com\/invite)\/[\w-]+/i, LINK = /https?:\/\/[^\s]+/gi;
const spam = new Map(), last = new Map(), imgs = new Map();
const owners = (process.env.OWNER_IDS || '').split(',').map(s => s.trim());
setInterval(() => { const n = Date.now(); for (const [k, v] of imgs) if (n - v.t > 60000) imgs.delete(k); }, 30000).unref();

async function punish(msg, why, timeoutMin = 0) {
  msg.delete().catch(() => {});
  msg.author.send(v2(`تمت مخالفة في **${msg.guild.name}**\nالسبب: ${why}`)).catch(() => {});
  const n = await msg.channel.send(v2(`${msg.author} ${why}`)).catch(() => null);
  if (n) setTimeout(() => n.delete().catch(() => {}), 5000);
  if (timeoutMin) msg.member.timeout(timeoutMin * 60000, 'حماية السبام').catch(() => {});
  msg.client.emit('modAction', { guild: msg.guild, type: 'automod', modId: msg.client.user.id, targetId: msg.author.id, reason: why });
}
const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');

module.exports = client => {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.bot || !msg.member) return;
    const g = db.guild(msg.guildId), p = g.protect;
    if (g.blockedImg.includes(msg.author.id) && msg.attachments.some(isImg)) return punish(msg, 'ممنوع عليك إرسال الصور.');
    if (msg.member.permissions.has('Administrator') || owners.includes(msg.author.id)) return;
    if (p.exemptChannels.includes(msg.channelId) || msg.member.roles.cache.some(r => p.exemptRoles.includes(r.id))) return;
    const text = msg.content || '', key = msg.guildId + msg.author.id, now = Date.now();

    if (p.invites.on && INVITE.test(text)) return punish(msg, 'ممنوع نشر روابط الدعوات.');
    if (p.links.on) {
      const ls = text.match(LINK) || [];
      if (ls.some(l => !p.links.allow.some(d => l.includes(d)))) return punish(msg, 'ممنوع إرسال الروابط الخارجية.');
    }
    if (p.badwords.on && p.badwords.list.length) {
      const t = norm(text);
      if (p.badwords.list.some(w => t.includes(norm(w)))) return punish(msg, 'ممنوع استخدام الألفاظ المسيئة.');
    }
    if (p.imgmulti.on) {
      for (const a of [...msg.attachments.values()].filter(isImg)) {
        const k = `${key}:${a.size}:${a.name}`, e = imgs.get(k);
        if (e && e.ch !== msg.channelId && now - e.t < 60000) return punish(msg, 'ممنوع نشر نفس الصورة في أكثر من روم.');
        imgs.set(k, { ch: msg.channelId, t: now });
      }
    }
    if (p.repeat.on && text) {
      const t = norm(text), e = last.get(key);
      if (e && e.t === t && now - e.at < 60000) { e.c++; e.at = now; if (e.c >= p.repeat.count) { last.delete(key); return punish(msg, 'ممنوع تكرار نفس الكلام.'); } }
      else last.set(key, { t, c: 1, at: now });
    }
    if (p.spam.on) {
      const arr = (spam.get(key) || []).filter(x => now - x < p.spam.secs * 1000); arr.push(now); spam.set(key, arr);
      if (arr.length >= p.spam.count) { spam.delete(key); return punish(msg, 'ممنوع السبام.', p.spam.timeoutMin); }
    }
  });

  client.on('voiceStateUpdate', (_, s) => {
    if (s.channelId && db.guild(s.guild.id).blockedVoice.includes(s.id)) s.disconnect().catch(() => {});
  });
};
};
