const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');
const { glyphSvg } = require('./icons');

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
