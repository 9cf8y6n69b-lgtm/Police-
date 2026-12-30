// system: backup, status, dashboard, psystem, pdashboard, mount
// الاستخدام: require('./system')('اسم القسم')
const $c = {}, $f = {};
function $load(n) {
  if (!$c[n]) { const module = $c[n] = { exports: {} }; $f[n](module); }
  return $c[n].exports;
}
module.exports = $load;

/* ================= backup ================= */
$f.backup = module => {
// نسخ احتياطي: ملف zip يوصل على الخاص مع كل تغيير، و /restore يرجّع كل شي منه
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const { AttachmentBuilder } = require('discord.js');
const events = require('./core')('events');
const db = require('./core')('db');
const status = $load('status');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { isOwner } = require('./core')('owner');
const eco = require('./economy')('eco');

const ROOT = path.join(__dirname, '..');
const BACKUPS = path.join(ROOT, 'backups');
const STATUS = path.join(ROOT, 'status.json');
const LAST = path.join(BACKUPS, '.last.json');
const TARGET = process.env.BACKUP_USER_ID || '1345715711095472280';
const LIMIT = 24 * 1024 * 1024;
fs.mkdirSync(BACKUPS, { recursive: true });

let client = null, timer = null, firstAt = 0, busy = false;
let last = { hash: null, sections: {} };
try { last = JSON.parse(fs.readFileSync(LAST, 'utf8')); } catch {}

/* ---------- بصمة التغييرات (نتجاهل الحقول اللي تتغير لحالها) ---------- */
const NOISE = new Set(['lastId', 'seen', 'liveId', 'init', 'err', 'state', 'meta', 'remaining', 'lastTick', 'running']);
let lastError = null;
const h = x => crypto.createHash('sha1').update(JSON.stringify(x, (k, v) => (NOISE.has(k) ? undefined : v))).digest('hex');
const LABELS = { voice: 'الرومات المؤقتة', logs: 'اللوقات', social: 'السوشل', apply: 'التقديمات', settings: 'الإعدادات', economy: 'النقاط', police: 'الإدارة والحماية', status: 'حالة البوت', reports: 'البلاغات', sticky: 'تعليمات الرومات', map: 'الخريطة' };

function sections() {
  const out = {};
  for (const [gid, g] of Object.entries(db.all())) {
    for (const k of Object.keys(g)) {
      if (k === 'voice') { const v = { ...g.voice }; delete v.rooms; out[`${gid}:voice`] = h(v); }
      else out[`${gid}:${k}`] = h(g[k]);
    }
  }
  out['all:economy'] = h(eco.all());
  out['all:police'] = h(require('./core')('pdb').all());
  try { out['all:status'] = h(fs.readFileSync(STATUS, 'utf8')); } catch { /* ما انحفظت حالة */ }
  return out;
}

function describe(prev, cur) {
  const keys = new Set([...Object.keys(prev), ...Object.keys(cur)]);
  const names = new Set();
  for (const k of keys) {
    if (prev[k] === cur[k]) continue;
    names.add(LABELS[k.split(':')[1]] || k.split(':')[1]);
  }
  return [...names];
}

/* ---------- بناء الملف ---------- */
// ملفات البوت كاملة تحت bot/ (بدون التوكن وكلمة السر وnode_modules والنسخ القديمة)
const SKIP = /^(node_modules|backups|leo|leo\.env|data\.json|economy\.json|police-data\.json|status\.json)$|^\.|\.(tmp|log)$/;
function addBotFiles(zip, dir = ROOT, rel = 'bot') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.test(e.name)) continue;
    const p = path.join(dir, e.name), to = `${rel}/${e.name}`;
    if (e.isDirectory()) addBotFiles(zip, p, to);
    else if (e.isFile()) zip.addFile(to, fs.readFileSync(p));
  }
}
function buildZip(reason) {
  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from(JSON.stringify({ type: 'teemleo-backup', version: 1, createdAt: new Date().toISOString(), reason }, null, 1)));
  zip.addFile('data.json', Buffer.from(JSON.stringify(db.all(), null, 1)));
  zip.addFile('economy.json', Buffer.from(JSON.stringify(eco.all())));
  try { const pdb = require('./core')('pdb'); zip.addFile('police.json', Buffer.from(JSON.stringify(pdb.all()))); } catch { /* Police اختياري */ }
  if (fs.existsSync(STATUS)) zip.addLocalFile(STATUS);
  addBotFiles(zip);
  // نسخة البيانات داخل bot/ عشان المجلد يشتغل لحاله
  for (const [from, to] of [['data.json', 'data.json'], ['economy.json', 'economy.json'], ['police.json', 'police-data.json'], ['status.json', 'status.json']]) {
    const e = zip.getEntry(from); if (e) zip.addFile(`bot/${to}`, e.getData());
  }
  return zip.toBuffer();
}
const stamp = () => new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
function prune() {
  const files = fs.readdirSync(BACKUPS).filter(f => /^teemleo-backup-.*\.zip$/.test(f)).sort();
  for (const f of files.slice(0, -10)) fs.rmSync(path.join(BACKUPS, f), { force: true });
}

/* ---------- الإرسال ---------- */
async function run(force, reasonText) {
  if (busy || !client?.isReady()) return false;
  busy = true;
  try {
    const sec = sections(), hash = h(sec);
    if (!force && hash === last.hash) return true;
    const changed = describe(last.sections || {}, sec);
    const reason = reasonText || (last.hash ? changed.join('، ') || 'تغيير' : 'أول نسخة');

    const buf = buildZip(reason);
    if (buf.length > LIMIT) throw new Error('النسخة أكبر من حد ديسكورد');

    const name = `teemleo-backup-${stamp()}.zip`;
    fs.writeFileSync(path.join(BACKUPS, name), buf);
    prune();

    // رسالة عادية + ملف (مو V2) عشان الملف يوصل مضمون
    const text = [
      '**نسخة احتياطية جديدة**',
      `**التغيير:** ${reason}`,
      `**الحجم:** ${(buf.length / 1048576).toFixed(2)}MB`,
      'للاسترجاع: استخدم `/restore` وارفق هذا الملف.',
      '-# الملف فيه بيانات السيرفر، لا تشاركه مع أحد.',
    ].filter(Boolean).join('\n');
    const payload = { content: text, files: [new AttachmentBuilder(buf, { name })] };
    let sent = false; lastError = null;
    try { const user = await client.users.fetch(TARGET); await user.send(payload); sent = true; }
    catch (e) { lastError = `الخاص: ${e.message}`; }
    if (!sent) throw new Error(lastError);
    last = { hash, sections: sec };
    fs.writeFileSync(LAST, JSON.stringify(last));
    return true;
  } catch (e) {
    lastError = lastError || e.message;
    console.error('[backup]', e.message);
    return false;
  } finally { busy = false; }
}

// تجميع التغييرات: ينتظر 30 ثانية بعد آخر تغيير (وأقصى انتظار 5 دقايق)
function schedule() {
  if (!firstAt) firstAt = Date.now();
  clearTimeout(timer);
  const delay = Math.max(1000, Math.min(30000, firstAt + 300000 - Date.now()));
  timer = setTimeout(() => { firstAt = 0; run(false); }, delay);
}

function start(c) {
  client = c;
  events.on('change', schedule);
  setInterval(() => run(false), 60 * 60 * 1000);   // النقاط وبيانات Police
  setTimeout(() => run(false), 15000);
  setInterval(() => run(true, 'نسخة يومية'), 24 * 60 * 60 * 1000);
}

/* ---------- الأوامر ---------- */
const deny = i => i.reply(ui.msg(ui.box({ body: `${E('cross')} هذا الأمر لمالك البوت فقط.` }), { eph: true }));

async function backupNow(i) {
  if (!isOwner(i.user)) return deny(i);
  await i.deferReply({ flags: ui.EPH });
  const ok = await run(true, 'نسخة يدوية');
  return i.editReply(ok ? `${E('check')} تم إرسال النسخة ${'على الخاص'}.` : `${E('cross')} تعذر الإرسال: ${lastError || 'خطأ غير معروف'}\nتأكد إن الخاص مفتوح وإن البوت يشارك صاحب الحساب سيرفر، أو حط BACKUP_CHANNEL_ID في ملف leo.`);
}

async function restore(i) {
  if (!isOwner(i.user)) return deny(i);
  await i.deferReply({ flags: ui.EPH });
  const fail = t => i.editReply(`${E('cross')} ${t}`);

  let buf;
  const att = i.options.getAttachment('file');
  if (att) {
    if (!/\.zip$/i.test(att.name)) return fail('لازم ملف zip.');
    buf = Buffer.from(await (await fetch(att.url)).arrayBuffer());
  } else {
    const f = fs.readdirSync(BACKUPS).filter(x => /^teemleo-backup-.*\.zip$/.test(x)).sort().pop();
    if (!f) return fail('ارفق ملف النسخة، ما فيه نسخة محفوظة محلياً.');
    buf = fs.readFileSync(path.join(BACKUPS, f));
  }

  let zip, man, data;
  try {
    zip = new AdmZip(buf);
    man = JSON.parse(zip.getEntry('manifest.json').getData().toString());
    data = JSON.parse(zip.getEntry('data.json').getData().toString());
  } catch { return fail('هذا مو ملف نسخة احتياطية صحيح.'); }
  if (man.type !== 'teemleo-backup') return fail('هذا مو ملف نسخة احتياطية صحيح.');

  // نسخة أمان قبل الاسترجاع
  fs.writeFileSync(path.join(BACKUPS, `pre-restore-${stamp()}.zip`), buildZip('قبل الاسترجاع'));

  db.replace(data);
  const ez = zip.getEntry('economy.json');
  if (ez) { try { eco.replace(JSON.parse(ez.getData().toString())); } catch { /* تجاهل */ } }
  for (const [gid, g] of Object.entries(db.all())) {   // رومات مؤقتة قديمة ما لها وجود
    const guild = client.guilds.cache.get(gid);
    for (const id of Object.keys(g.voice?.rooms || {})) if (!guild?.channels.cache.has(id)) delete g.voice.rooms[id];
  }
  db.save();

  const pz = zip.getEntry('police.json');
  if (pz) { try { const pdb = require('./core')('pdb'); JSON.parse(pz.getData().toString()); fs.writeFileSync(pdb.FILE, pz.getData()); pdb.reload(); } catch (e) { console.error('[backup] police', e.message); } }

  const sz = zip.getEntry('status.json');
  if (sz) fs.writeFileSync(STATUS, sz.getData());

  // الصور المعدلة (البنر والترحيب وغيرها)
  for (const e of zip.getEntries()) {
    const name = /^bot\/assets\/([^/\\]+\.(png|jpe?g|gif|webp))$/i.exec(e.entryName)?.[1];
    if (name) fs.writeFileSync(path.join(ROOT, 'assets', name), e.getData());
  }

  status.applySaved(client);
  return i.editReply([
    `${E('check')} تم الاسترجاع من نسخة **${man.createdAt?.slice(0, 16).replace('T', ' ') || '؟'}**.`,
    `• السيرفرات: ${Object.keys(data).length}`,
    `• نسخة أمان لحالتك قبل الاسترجاع محفوظة في مجلد backups/.`,
  ].join('\n'));
}

const list = () => fs.readdirSync(BACKUPS).filter(f => /^(teemleo-backup|pre-restore)-[\w-]+\.zip$/.test(f)).map(f => ({ name: f, size: fs.statSync(path.join(BACKUPS, f)).size, mtime: fs.statSync(path.join(BACKUPS, f)).mtimeMs })).sort((a, b) => b.mtime - a.mtime);
const filePath = name => (/^(teemleo-backup|pre-restore)-[\w-]+\.zip$/.test(name) && fs.existsSync(path.join(BACKUPS, name)) ? path.join(BACKUPS, name) : null);
const runNow = () => run(true, 'نسخة يدوية (من الداشبورد)');

module.exports = { start, backupNow, restore, list, filePath, runNow };
};

/* ================= status ================= */
$f.status = module => {
const { ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const ui = require('./core')('ui');
const fs = require('fs');
const path = require('path');
const events = require('./core')('events');
const FILE = path.join(__dirname, '..', 'status.json');
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
// الحالة الافتراضية: يبث N6l (ديسكورد يشترط رابط تويتش أو يوتيوب — غيره من /حالة)
const DEFAULT = { status: 'online', type: 1, text: 'N6l', url: 'https://www.twitch.tv/n6l' };
const getTeem = () => readJson(FILE) || readJson(path.join(__dirname, '..', 'hosted.json'))?._teem || DEFAULT;
const setTeem = p => { fs.writeFileSync(FILE, JSON.stringify(p)); events.emit('change', 'status'); };
const { E } = require('./core')('icons');
const { isOwner } = require('./core')('owner');
const { BRAND } = require('./core')('config');

const sess = new Map();
const STATUSES = [['online', 'Online'], ['idle', 'Idle'], ['dnd', 'Do Not Disturb'], ['invisible', 'Invisible']];
const TYPES = [[0, 'Playing'], [1, 'Streaming'], [3, 'Watching'], [2, 'Listening'], [5, 'Competing']];
const S = u => { if (!sess.has(u)) sess.set(u, { target: '_teem', status: 'online', type: 0, text: '', url: '' }); return sess.get(u); };
const toPresence = p => ({ status: p.status, activities: p.text ? [{ name: p.text, type: p.type, ...(p.type === 1 && p.url ? { url: p.url } : {}) }] : [] });

const select = (id, ph, opts) => new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(ph).addOptions(opts));

function render(userId, notice, bad = false) {
  const s = S(userId);
  const mark = (arr, cur) => arr.map(([v, l]) => ({ label: l, value: String(v), default: String(v) === String(cur) }));
  const c = ui.box({
    title: `${E('bell')} Bot Status`,
    body: [
      `**الحالة:** ${s.status}`,
      `**النشاط:** ${TYPES.find(t => t[0] === Number(s.type))[1]} ${s.text ? `\`${s.text}\`` : '(بدون نص)'}`,
      Number(s.type) === 1 ? `**رابط البث:** ${s.url || '(حط رابط تويتش أو يوتيوب من زر نص النشاط)'}` : '',
      notice ? `\n${E(bad ? 'cross' : 'check')} ${notice}` : '',
    ].filter(Boolean).join('\n'),
    rows: [
      select('s:status', 'الحالة', mark(STATUSES, s.status)),
      select('s:type', 'نوع النشاط', mark(TYPES, s.type)),
      ui.row(ui.btn('s:text', 'نص النشاط', 'rename'), ui.btn('s:apply', 'تطبيق', 'check'), ui.btn('s:clear', 'مسح النشاط', 'trash')),
    ],
    footer: BRAND,
  });
  return ui.msg(c);
}

async function panel(i) {
  if (!isOwner(i.user)) return i.reply(ui.msg(ui.box({ body: `${E('cross')} هذا الأمر لمالك البوت فقط.` }), { eph: true }));
  return i.reply({ ...render(i.user.id), flags: ui.V2 | ui.EPH });
}

async function handle(i, client) {
  if (!isOwner(i.user)) return;
  const [, kind] = i.customId.split(':');
  const s = S(i.user.id);

  if (i.isStringSelectMenu()) {
    s[kind === 'status' ? 'status' : 'type'] = i.values[0];
    return i.update(render(i.user.id));
  }
  if (kind === 'text' && i.isButton()) {
    return i.showModal(new ModalBuilder().setCustomId('s:modal').setTitle('نص النشاط').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t').setLabel('النص').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100).setValue(s.text || '')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('u').setLabel('رابط البث (تويتش/يوتيوب) — لحالة Streaming').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(200).setValue(s.url || '')),
    ));
  }
  if (kind === 'modal' && i.isModalSubmit()) {
    s.text = i.fields.getTextInputValue('t').trim();
    s.url = i.fields.getTextInputValue('u').trim();
    return i.update(render(i.user.id));
  }
  if (kind === 'clear') { s.text = ''; }
  if (kind === 'apply' || kind === 'clear') {
    const p = { status: s.status, type: Number(s.type), text: s.text, url: s.url };
    if (kind === 'apply' && p.type === 1 && p.text && !/^https?:\/\/(www\.|m\.)?(twitch\.tv|youtube\.com|youtu\.be)\//i.test(p.url || '')) {
      return i.update(render(i.user.id, 'حالة البث تحتاج رابط تويتش أو يوتيوب صحيح (من زر نص النشاط).', true));
    }
    client.user.setPresence(toPresence(p)); setTeem(p);
    return i.update(render(i.user.id, 'تم التطبيق.'));
  }
}

function applySaved(client) {
  const p = getTeem();
  if (p) client.user.setPresence(toPresence(p));
}

module.exports = { panel, handle, applySaved, toPresence, getTeem, setTeem };
};

/* ================= dashboard ================= */
$f.dashboard = module => {
// داشبورد ويب: يشتغل على نفس PORT، محمي بكلمة سر (DASHBOARD_PASSWORD)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ChannelType } = require('discord.js');
const db = require('./core')('db');
const social = require('./community')('social');
const backup = $load('backup');
const bans = require('./moderation')('bans');
const servermap = require('./community')('servermap');
const status = $load('status');
const shop = require('./economy')('shop');
const jail = require('./moderation')('jail');
const eco = require('./economy')('eco');
const modact = require('./moderation')('modactions');
const voiceSys = require('./community')('voice');
const top = require('./economy')('top');
const archive = require('./community')('archive');
const rolecmd = require('./community')('rolecmd');
const autoreply = require('./community')('autoreply');

const PAGE = path.join(__dirname, '..', 'dashboard', 'index.html');
// صفحة Police محفوظة داخل نفس ملف الداشبورد
const policePage = () => fs.readFileSync(PAGE, 'utf8').split('<template id="police-page">')[1].split('</template>')[0].trim();
const POLICE_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'self'";
const sessions = new Map();
const attempts = new Map();
const COOKIE = 'tl_sess';
const STREAM_URL = /^https?:\/\/(www\.|m\.)?(twitch\.tv|youtube\.com|youtu\.be)\//i;
const sha = s => crypto.createHash('sha256').update(String(s)).digest();

const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
const fail = (res, code, msg) => json(res, code, { error: msg });

function cookies(req) {
  const out = {};
  for (const c of (req.headers.cookie || '').split(';')) { const [k, ...v] = c.trim().split('='); if (k) out[k] = decodeURIComponent(v.join('=')); }
  return out;
}
function session(req) {
  const t = cookies(req)[COOKIE]; const s = t && sessions.get(t);
  if (!s || s.exp < Date.now()) { if (t) sessions.delete(t); return null; }
  return s;
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', c => { n += c.length; if (n > 100 * 1024) { reject(new Error('الطلب كبير')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new Error('JSON غير صحيح')); } });
  });
}

function start(client, port, boot) {
  const guildOf = id => { const g = client.guilds.cache.get(id); if (!g) throw new Error('السيرفر غير موجود'); return g; };
  const chName = (guild, id) => guild.channels.cache.get(id)?.name || id;
  const names = new Map();
  async function nameOf(g, uid) {
    const k = g.id + uid; if (names.has(k)) return names.get(k);
    let n = uid;
    try { n = (await g.members.fetch(uid)).displayName; } catch { try { n = (await client.users.fetch(uid)).username; } catch { /* مجهول */ } }
    names.set(k, n); return n;
  }

  async function api(req, res, url, p) {
    const PASS = process.env.DASHBOARD_PASSWORD;
    if (p === '/api/status') return json(res, 200, { enabled: !!PASS });
    if (!PASS) return fail(res, 503, 'الداشبورد غير مفعّل: حط DASHBOARD_PASSWORD في ملف leo');

    if (req.method === 'POST' && p === '/api/login') {
      const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
      const a = attempts.get(ip) || { n: 0, until: 0 };
      if (a.until > Date.now()) return fail(res, 429, 'محاولات كثيرة، انتظر شوي');
      const b = await readBody(req);
      if (!crypto.timingSafeEqual(sha(b.password || ''), sha(PASS))) {
        a.n++; if (a.n >= 5) { a.until = Date.now() + 10 * 60 * 1000; a.n = 0; }
        attempts.set(ip, a);
        return fail(res, 401, 'كلمة السر غلط');
      }
      attempts.delete(ip);
      const t = crypto.randomBytes(32).toString('hex');
      sessions.set(t, { exp: Date.now() + 12 * 3600 * 1000 });
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      res.setHeader('Set-Cookie', `${COOKIE}=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}`);
      return json(res, 200, { ok: true });
    }

    if (!session(req)) return fail(res, 401, 'unauthorized');
    if (req.method === 'POST' && (req.headers['x-tl'] !== '1' || !/json/.test(req.headers['content-type'] || ''))) return fail(res, 403, 'طلب غير مسموح');
    const q = Object.fromEntries(url.searchParams);
    const body = req.method === 'POST' ? await readBody(req) : {};

    if (p === '/api/logout') { sessions.delete(cookies(req)[COOKIE]); return json(res, 200, { ok: true }); }

    if (p === '/api/me') return json(res, 200, { guilds: client.guilds.cache.map(g => ({ id: g.id, name: g.name })) });

    if (p === '/api/overview') {
      const all = Object.values(db.all());
      const subs = all.flatMap(g => g.social || []);
      return json(res, 200, {
        tag: client.user?.tag, ping: client.ws.ping, uptime: Math.floor(process.uptime()),
        guilds: client.guilds.cache.size, members: client.guilds.cache.reduce((s, g) => s + g.memberCount, 0),
        jailed: all.reduce((s, g) => s + Object.keys(g.jail?.prisoners || {}).length, 0), ecoUsers: Object.keys(eco.G(client.guilds.cache.first()?.id || '0').users).length, social: subs.length, socialErrors: subs.filter(s => s.err).length,
        backups: backup.list().slice(0, 1),
      });
    }

    if (p === '/api/commands') return json(res, 200, require('./slash').catalog(require('./core')('pdb').guild(guildOf(q.guild).id).prefix));
    if (p === '/api/guild') {
      const g = guildOf(q.id), list = types => g.channels.cache.filter(c => types.includes(c.type)).map(c => ({ id: c.id, name: c.name }));
      return json(res, 200, {
        channels: list([ChannelType.GuildText, ChannelType.GuildAnnouncement]),
        voices: list([ChannelType.GuildVoice, ChannelType.GuildStageVoice]),
        categories: list([ChannelType.GuildCategory]),
        logChannels: list([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum]),
        roles: g.roles.cache.filter(r => !r.managed && r.id !== g.id).map(r => ({ id: r.id, name: r.name })),
        platforms: Object.entries(social.NAMES).map(([id, name]) => ({ id, name })),
      });
    }

    /* السوشل */
    if (p === '/api/social') {
      const g = guildOf(q.guild), d = db.guild(g.id);
      return json(res, 200, d.social.map(s => ({ id: s.id, platform: s.platform, username: s.username, channel: chName(g, s.channelId), mode: s.mode, mention: s.mention?.type || 'none', err: s.err || null, lastCheck: s.lastCheck || null })));
    }
    if (p === '/api/social/add') {
      guildOf(body.guild);
      const r = await social.addSub(client, body.guild, { platform: body.platform, username: body.username, channelId: body.channel, mode: body.mode, mention: { type: body.mention || 'none', id: body.role || undefined }, message: body.message || null });
      return json(res, 200, { id: r.sub.id, found: r.found });
    }
    if (p === '/api/social/remove') {
      const d = db.guild(guildOf(body.guild).id); d.social = d.social.filter(s => s.id !== body.id); db.save();
      return json(res, 200, { ok: true });
    }
    if (p === '/api/social/test') {
      const sub = db.guild(guildOf(body.guild).id).social.find(s => s.id === body.id);
      if (!sub) return fail(res, 404, 'الحساب غير موجود');
      return json(res, 200, { kind: await social.sendTest(client, body.guild, sub) });
    }

    /* الحالة */
    if (p === '/api/presence') {
      if (req.method === 'GET') return json(res, 200, { teem: status.getTeem(), targets: [{ id: '_teem', name: '𝖭𝟨𝖫 | نـطـل' }] });
      const pr = { status: ['online', 'idle', 'dnd', 'invisible'].includes(body.status) ? body.status : 'online', type: [0, 1, 2, 3, 5].includes(Number(body.type)) ? Number(body.type) : 0, text: String(body.text || '').slice(0, 100), url: String(body.url || '').trim() };
      if (pr.type === 1 && pr.text && !STREAM_URL.test(pr.url)) throw new Error('حالة البث تحتاج رابط تويتش أو يوتيوب صحيح');
      client.user.setPresence(status.toPresence(pr)); status.setTeem(pr);
      return json(res, 200, { ok: true });
    }

    /* النسخ الاحتياطي */
    if (p === '/api/backups') return json(res, 200, backup.list());
    if (p === '/api/backups/now') return json(res, 200, { ok: await backup.runNow() });
    if (p === '/api/backups/download') {
      const f = backup.filePath(q.name);
      if (!f) return fail(res, 404, 'الملف غير موجود');
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${path.basename(f)}"` });
      return fs.createReadStream(f).pipe(res);
    }

    /* الإعدادات: باندات / تعليمات / خريطة */
    if (p === '/api/settings') {
      const g = guildOf(q.guild), d = db.guild(g.id);
      return json(res, 200, {
        bans: Object.keys(d.voice.bans || {}).filter(id => bans.active(d, id)).map(id => ({ id, until: d.voice.bans[id].until, reason: d.voice.bans[id].reason })),
        sticky: Object.entries(d.sticky).map(([id, s]) => ({ id, channel: chName(g, id), title: s.title, text: s.text.slice(0, 120) })),
        map: Object.entries(d.map.entries).map(([id, t]) => ({ id, channel: chName(g, id), text: t.slice(0, 120) })),
        forms: Object.values(d.apply.forms).map(f => ({ name: f.name, title: f.title, open: f.open, questions: f.questions.length })),
        reports: Object.values(d.reports).filter(r => r.status === 'open').length,
      });
    }
    if (p === '/api/settings/unban') { bans.remove(db.guild(guildOf(body.guild).id), body.id); return json(res, 200, { ok: true }); }
    if (p === '/api/settings/sticky-remove') {
      const g = guildOf(body.guild), d = db.guild(g.id), st = d.sticky[body.id];
      if (st?.lastId) { const ch = g.channels.cache.get(body.id); await ch?.messages.delete(st.lastId).catch(() => {}); }
      delete d.sticky[body.id]; db.save(); return json(res, 200, { ok: true });
    }
    if (p === '/api/settings/map-remove') {
      const g = guildOf(body.guild), d = db.guild(g.id);
      delete d.map.entries[body.id]; db.save(); await servermap.refresh(g);
      return json(res, 200, { ok: true });
    }
    /* الضبط (بديل الأوامر) */
    const LOGKEYS = ['join', 'leave', 'move', 'mute', 'deafen', 'room', 'trust', 'mod', 'punish', 'punish_warn', 'punish_timeout', 'punish_ban', 'punish_kick', 'punish_jail', 'punish_blacklist', 'down', 'jail', 'violation', 'msgdelete', 'msgedit', 'msgimage'];
    if (p === '/api/config' && req.method === 'GET') {
      const g = guildOf(q.guild), d = db.guild(g.id), es = eco.G(g.id), ec = es.cfg, jj = d.jail || {}, md = modact.M(g.id), ar = d.archive || {};
      const music = await Promise.all((d.settings.musicBots || []).map(async id => ({ id, name: await nameOf(g, id) })));
      return json(res, 200, {
        voice: { creator: d.voice.creator || '', category: d.voice.category || '' },
        logs: Object.fromEntries(LOGKEYS.map(k => [k, d.logs[k] || ''])),
        report: { channel: d.settings.reportChannel || '', role: d.settings.reportRole || '' },
        prefix: { value: d.settings.prefix ?? '-', mode: d.settings.prefixMode || 'prefix' },
        eco: { streakChannel: ec.streakChannel || '', restoreBase: ec.restoreBase, restorePer: ec.restorePer, chatPts: ec.chatPts, chatCooldown: ec.chatCooldown, chatCap: ec.chatCap, voicePts: ec.voicePts, voiceCap: ec.voiceCap, streakPts: ec.streakPts, ticketClaimPts: ec.ticketClaimPts, ratingPts: ec.ratingPts },
        jail: { configured: !!(jj.roleId && jj.voiceId && jj.textId), quran: jj.quran || '', durations: (jj.durations || ['30m', '2h', '6h', '1d']).join(','), immune: jj.immune || [], keep: jj.keep || [] },
        mod: { warnRoles: md.warnRoles || [] }, music, shopLog: es.shop.logChannel || '',
        archive: { channel: ar.channel || '', mode: ar.mode || 'message', roles: ar.roles || [] },
        rolecmds: Object.values(d.rolecmd?.cmds || {}),
      });
    }
    if (p === '/api/config' && req.method === 'POST') {
      const g = guildOf(body.guild), d = db.guild(g.id);
      const chan = id => { if (!id) return null; if (!g.channels.cache.has(id)) throw new Error('الروم غير موجود'); return id; };
      const rl = id => { if (!id) return null; if (!g.roles.cache.has(id)) throw new Error('الرتبة غير موجودة'); return id; };
      const jj = (d.jail ||= {}); jj.immune ||= []; jj.keep ||= [];
      switch (body.section) {
        case 'voice':
          d.voice.creator = chan(body.creator); d.voice.category = chan(body.category); db.save();
          if (body.panel) await g.channels.cache.get(chan(body.panel)).send(voiceSys.panelPayload(g));
          break;
        case 'logs': {
          if (!LOGKEYS.includes(body.key)) throw new Error('نوع لوق غير صحيح');
          const c = chan(body.channel); if (c) d.logs[body.key] = c; else delete d.logs[body.key];
          delete d.logs.threads[body.key]; db.save(); break;
        }
        case 'report': d.settings.reportChannel = chan(body.channel); d.settings.reportRole = rl(body.role); db.save(); break;
        case 'prefix': {
          if (!['prefix', 'none', 'both'].includes(body.mode)) throw new Error('وضع غير صحيح');
          d.settings.prefix = String(body.value ?? '').trim().slice(0, 5); d.settings.prefixMode = body.mode; db.save(); break;
        }
        case 'eco': {
          const c = eco.G(g.id).cfg;
          for (const k of ['restoreBase', 'restorePer', 'chatPts', 'chatCooldown', 'chatCap', 'voicePts', 'voiceCap', 'streakPts', 'ticketClaimPts', 'ratingPts']) {
            if (body[k] === undefined || body[k] === '') continue;
            const n = parseInt(body[k]); if (!(n >= 0)) throw new Error('رقم غير صحيح: ' + k); c[k] = n;
          }
          if (body.streakChannel !== undefined) c.streakChannel = chan(body.streakChannel);
          eco.touch(); break;
        }
        case 'top': await top.publish(client, g, g.channels.cache.get(chan(body.channel))); break;
        case 'jail-setup': await jail.setup(g); break;
        case 'jail': {
          if (body.quran) jj.quran = String(body.quran).trim();
          if (body.durations) {
            const list = String(body.durations).split(/[,\s]+/).filter(Boolean);
            if (!list.length || list.some(x => !bans.parse(x) || Number.isNaN(bans.parse(x)))) throw new Error('صيغة المدد غير صحيحة (مثال: 30m,2h,6h,1d)');
            jj.durations = list;
          }
          for (const k of ['immune', 'keep']) {
            if (body[k + 'Add']) { const r = rl(body[k + 'Add']); if (!jj[k].includes(r)) jj[k].push(r); }
            if (body[k + 'Remove']) jj[k] = jj[k].filter(x => x !== body[k + 'Remove']);
          }
          db.save(); break;
        }
        case 'mod': modact.M(g.id).warnRoles = [body.l1, body.l2, body.l3].map(rl).filter(Boolean); db.save(); break;
        case 'music': {
          if (!/^\d{15,22}$/.test(body.id || '')) throw new Error('آيدي غير صحيح');
          const st = d.settings; st.musicBots ||= [];
          st.musicBots = body.action === 'remove' ? st.musicBots.filter(x => x !== body.id) : [...new Set([...st.musicBots, body.id])]; db.save(); break;
        }
        case 'shoplog': eco.G(g.id).shop.logChannel = chan(body.channel); eco.touch(); break;
        case 'archive': {
          const a = archive.AR(g.id);
          if (body.channel !== undefined) a.channel = chan(body.channel);
          if (body.mode) { if (!['message', 'file', 'both'].includes(body.mode)) throw new Error('شكل غير صحيح'); a.mode = body.mode; }
          if (body.roleAdd) a.roles = [...new Set([...a.roles, rl(body.roleAdd)])];
          if (body.roleRemove) a.roles = a.roles.filter(x => x !== body.roleRemove);
          db.save(); break;
        }
        case 'rolecmd-add': rolecmd.add(g.id, { word: body.word, roleId: rl(body.role), reply: body.reply, removeWord: body.removeWord, allowed: [rl(body.allowed)].filter(Boolean) }); break;
        case 'rolecmd-remove': rolecmd.remove(g.id, body.id); break;
        default: throw new Error('قسم غير معروف');
      }
      return json(res, 200, { ok: true });
    }
    if (p === '/api/autoreply') {
      const g = guildOf(req.method === 'GET' ? q.guild : body.guild);
      if (req.method === 'POST') {
        if (body.action === 'remove') { autoreply.remove(g.id, body.id); return json(res, 200, { ok: true }); }
        const r = body.rule || {};
        const saved = autoreply.upsert(g.id, { ...r, channels: (r.channels || []).filter(c => g.channels.cache.has(c)), roleId: r.roleId && g.roles.cache.has(r.roleId) ? r.roleId : null });
        return json(res, 200, { id: saved.id });
      }
      return json(res, 200, { rules: Object.values(autoreply.A(g.id).rules) });
    }

    /* السجن */
    if (p === '/api/jail') {
      const g = guildOf(q.guild), j = db.guild(g.id).jail || {};
      const list = await Promise.all(Object.entries(j.prisoners || {}).map(async ([id, pr]) => ({ id, name: await nameOf(g, id), remaining: pr.remaining, total: pr.total, running: !!pr.running, reason: pr.reason })));
      const off = await Promise.all(Object.entries(j.offenses || {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(async ([id, n]) => ({ id, name: await nameOf(g, id), n })));
      return json(res, 200, { configured: !!(j.roleId && j.voiceId && j.textId), prisoners: list, offenders: off });
    }
    if (p === '/api/jail/release') { await jail.release(guildOf(body.guild), body.id, { by: client.user.id, reason: 'من الداشبورد' }); return json(res, 200, { ok: true }); }

    /* النقاط */
    if (p === '/api/eco') {
      const g = guildOf(q.guild), cat = ['points', 'voice', 'chat', 'streak'].includes(q.cat) ? q.cat : 'points', s = eco.G(g.id);
      const rows = await Promise.all(eco.top(g.id, cat, 10).map(async r => ({ id: r.uid, name: await nameOf(g, r.uid), value: r.v })));
      return json(res, 200, { cat, rows, users: Object.keys(s.users).length, streakChannel: s.cfg.streakChannel ? chName(g, s.cfg.streakChannel) : null });
    }
    if (p === '/api/eco/give') {
      guildOf(body.guild); const n = parseInt(body.amount);
      if (!n) throw new Error('رقم غير صحيح');
      if (!/^\d{15,22}$/.test(body.id || '')) throw new Error('آيدي العضو غير صحيح');
      if (n > 0) eco.addPoints(body.guild, body.id, n); else { const u = eco.U(body.guild, body.id); u.points = Math.max(0, u.points + n); eco.touch(); }
      return json(res, 200, { points: eco.U(body.guild, body.id).points });
    }

    /* المتجر والمهام */
    if (p === '/api/shop') {
      const s = eco.G(guildOf(q.guild).id);
      return json(res, 200, {
        items: Object.values(s.shop.items).map(i => ({ id: i.id, name: i.name, price: i.price, type: i.type, sold: i.sold, stock: i.stock })),
        tasks: Object.values(s.tasks).map(t => ({ id: t.id, name: t.name, reward: t.reward, claims: Object.keys(t.claims || {}).length })),
      });
    }
    if (p === '/api/shop/remove') { delete eco.G(guildOf(body.guild).id).shop.items[body.id]; eco.touch(); return json(res, 200, { ok: true }); }
    if (p === '/api/task/remove') { delete eco.G(guildOf(body.guild).id).tasks[body.id]; eco.touch(); return json(res, 200, { ok: true }); }

    return fail(res, 404, 'غير موجود');
  }

  const handler = async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:");
    try {
      const url = new URL(req.url, 'http://x'), p = url.pathname;
      if (p === '/police') { res.writeHead(302, { Location: '/police/' }); return res.end(); }
      if (p.startsWith('/police/')) {                       // لوحة Police المدمجة (نفس جلسة الداشبورد)
        if (!session(req)) { res.writeHead(302, { Location: '/' }); return res.end(); }
        res.setHeader('Content-Security-Policy', POLICE_CSP);
        res.setHeader('X-Frame-Options', 'SAMEORIGIN');   // عشان تنفتح داخل تبويب الداشبورد
        if (p === '/police/') {
          const html = policePage().replace(/\/api\//g, '/police/api/').replace(/\/assets\//g, '/police/assets/')
            .replace('<head>', "<head><script>try{localStorage.t='v3'}catch(e){}</script>");
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html);
        }
        const app = client.pol?.app(); if (!app) return fail(res, 503, 'لوحة Police غير جاهزة');
        req.url = req.url.slice('/police'.length); return app(req, res);
      }
      if (p === '/health') return json(res, 200, { name: '𝖭𝟨𝖫 | نـطـل', status: 'ok', ready: client.isReady(), uptime: Math.floor(process.uptime()) });
      if (p.startsWith('/go/')) {
        const r = shop.redeem(decodeURIComponent(p.slice(4)));
        if (!r.ok) { res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end(r.error || 'رابط غير صالح'); }
        res.writeHead(302, { Location: r.url }); return res.end();
      }
      if (p.startsWith('/api/')) {
        try { return await api(req, res, url, p); }
        catch (e) { return fail(res, 400, e.message || 'خطأ'); }
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(PAGE));
    } catch (e) { console.error('[dash]', e); if (!res.headersSent) fail(res, 500, 'خطأ داخلي'); }
  };
  const ready = () => console.log(`[web] port ${port} • dashboard ${process.env.DASHBOARD_PASSWORD ? 'ON' : 'OFF (حط DASHBOARD_PASSWORD)'}`);
  if (boot) { boot.removeAllListeners('request'); boot.on('request', handler); return ready(); }   // البورت مفتوح من بداية التشغيل
  http.createServer(handler).listen(port, '0.0.0.0', ready).on('error', e => console.error('[web]', e.message));
}

const polAuth = req => !!session(req);
module.exports = { start, polAuth };
};

/* ================= psystem ================= */
$f.psystem = module => {
const fs = require('fs'), path = require('path');
const AdmZip = require('adm-zip');
const { AttachmentBuilder, ActivityType } = require('discord.js');
const db = require('./core')('pdb');
const { StringSelectMenuBuilder } = require('discord.js');
const { card, row, eph, imgFile, emo, UserError, usage, findChannel, send } = require('./core')('utils');
const { CATS } = require('./core')('meta');

const ROOT = path.join(__dirname, '..');
const TYPES = { playing: ActivityType.Playing, streaming: ActivityType.Streaming, watching: ActivityType.Watching, listening: ActivityType.Listening, competing: ActivityType.Competing };
const AR = { لعب: 'playing', بث: 'streaming', مشاهدة: 'watching', استماع: 'listening', منافسة: 'competing' };

function applyStatus(client) {
  const s = db.global().status;
  if (!s) return; // الحالة الافتراضية يتحكم فيها بوت v3 (status.js)
  const activities = s ? [{ name: s.text, type: TYPES[s.type], ...(s.type === 'streaming' && s.url ? { url: s.url } : {}) }] : [{ name: '𝖭𝟨𝖫 | نـطـل', type: ActivityType.Playing }];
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
    z.addLocalFolder(path.join(ROOT, 'src'), 'src'); z.addLocalFolder(path.join(ROOT, 'assets'), 'assets'); z.addLocalFile(path.join(ROOT, 'index.js'));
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
  // النسخ الاحتياطي التلقائي لإعدادات Police يتم عن طريق نظام النسخ حق v3 (backup.js)، فنعطل رسائل db-backup.json المتكررة
  client.once(require('discord.js').Events.ClientReady, () => {
  });
}
module.exports = { commands, init, applyStatus };
};

/* ================= pdashboard ================= */
$f.pdashboard = module => {
const path = require('path'), crypto = require('crypto');
const express = require('express');
const { Collection } = require('discord.js');
const db = require('./core')('pdb');
const { TYPES } = require('./moderation')('plogs');
const { CATS, META, buildArgs } = require('./core')('meta');
const { UserError, fmtDur, owners } = require('./core')('utils');

const ROOTS = ['prefix', 'perms', 'aliases', 'highRole', 'warnRole', 'special', 'protect', 'logs', 'welcome', 'autoreplies', 'blacklist', 'tickets', 'prison', 'autoline', 'autoreact', 'custom'];
const BLOCK = ['tickets.open', 'tickets.seq', 'tickets.panels', 'prison.jailed', 'blacklist.list', 'custom.map'];
const textOf = o => {
  const walk = x => x && typeof x === 'object' ? (x.content || '') + (x.components || []).map(walk).join('\n') : '';
  try { return ((o.components || []).map(c => walk(c.toJSON ? c.toJSON() : c)).join('\n') || o.content || '').trim(); } catch { return ''; }
};

const codes = new Map(); // رابط دخول لمرة وحدة -> وقت الانتهاء
const commands = [{ name: 'dashboard', aliases: ['لوحة', 'داشبورد'], category: 'settings', noSlash: true, async run({ msg }) {
  if (!owners.includes(msg.author.id) && msg.author.id !== msg.guild.ownerId) throw new UserError('هذا الأمر لمالك البوت فقط.');
  const base = (process.env.DASH_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  if (!base || !process.env.DASH_PASSWORD) throw new UserError('حط DASH_PASSWORD و DASH_URL (رابط اللوحة) في المتغيرات.');
  const code = crypto.randomUUID(); codes.set(code, Date.now() + 5 * 60000);
  await msg.author.send({ content: `رابط دخول اللوحة (مرة وحدة، ٥ دقايق، لا ترسله لأحد):\n<${base}/#login=${code}>` })
    .catch(() => { throw new UserError('افتح الخاص عشان أرسل لك الرابط.'); });
} }];

let mounted = null;
// mode المدمج: لا يفتح بورت جديد ولا يحتاج كلمة سر خاصة؛ دخول اللوحة يمر عبر جلسة داشبورد v3 (opts.auth)
function init(client, opts = client.polMount) {
  if (!opts && !process.env.DASH_PASSWORD) return console.log('لوحة التحكم معطلة (ضع DASH_PASSWORD في .env)');
  const app = express(), sessions = new Set();
  app.use(express.json({ limit: '1mb' }));
  app.get('/assets/server-banner.png', (_, r) => r.sendFile(path.join(__dirname, '..', 'assets', 'rank-banner.png')));
  app.use('/assets', express.static(path.join(__dirname, '..', 'assets')));
  app.post('/api/login', (q, r) => {
    const exp = codes.get(q.body?.code); codes.delete(q.body?.code);
    if (!(exp > Date.now()) && String(q.body?.password || '').trim() !== process.env.DASH_PASSWORD.trim()) return r.status(401).json({ error: 'كلمة المرور خطأ' });
    const t = crypto.randomUUID(); sessions.add(t); r.json({ token: t });
  });
  app.use('/api', (q, r, n) => (opts ? opts.auth(q) : sessions.has(q.headers['x-token'])) ? n() : r.status(401).json({ error: 'unauth' }));
  const guildOf = (q, r) => { const g = client.guilds.cache.get(q.params.id); if (!g) r.status(404).json({ error: 'not found' }); return g; };
  const av = u => u.displayAvatarURL({ extension: 'png', size: 64 });

  app.get('/api/guilds', (_, r) => r.json(client.guilds.cache.map(g => ({ id: g.id, name: g.name }))));
  app.get('/api/g/:id', (q, r) => {
    const guild = guildOf(q, r); if (!guild) return;
    const cfg = db.guild(guild.id), safe = {}; ROOTS.forEach(k => safe[k] = cfg[k]);
    r.json({
      config: safe,
      meta: {
        roles: guild.roles.cache.filter(x => x.id !== guild.id && !x.managed).sort((a, b) => b.position - a.position).map(x => ({ id: x.id, name: x.name })),
        channels: guild.channels.cache.filter(c => [0, 2, 4, 5, 13].includes(c.type)).map(c => ({ id: c.id, name: c.name, type: c.type })),
        emojis: guild.emojis.cache.map(e => ({ str: e.toString(), name: e.name, url: e.imageURL() })),
        commands: [...client.commands.values()].map(c => ({ name: c.name, category: c.category, desc: c.desc || '', aliases: c.aliases || [], opts: c.opts || [] })),
        cats: CATS, logTypes: TYPES,
      },
    });
  });
  app.put('/api/g/:id', (q, r) => {
    const guild = guildOf(q, r); if (!guild) return;
    const { path: p, value } = q.body, parts = String(p || '').split('.');
    if (!parts.every(x => /^[A-Za-z0-9_]+$/.test(x)) || !ROOTS.includes(parts[0]) || BLOCK.includes(p) || parts.some(x => ['__proto__', 'constructor', 'prototype'].includes(x))) return r.status(400).json({ error: 'مسار غير مسموح' });
    let o = db.guild(guild.id);
    for (const k of parts.slice(0, -1)) { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; }
    o[parts.at(-1)] = value; db.save(); r.json({ ok: true });
  });

  // ---- نظرة عامة ----
  app.get('/api/g/:id/overview', (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const T = g.tickets, P = g.protect;
    r.json({
      name: guild.name, icon: guild.iconURL({ extension: 'png', size: 128 }), members: guild.memberCount, channels: guild.channels.cache.size, roles: guild.roles.cache.size,
      boost: guild.premiumSubscriptionCount || 0, ping: client.ws.ping, uptime: Math.floor(process.uptime()), bot: client.user.tag, commands: client.commands.size,
      stats: { tickets: Object.keys(T.open).length, warns: g.warns.length, blacklist: g.blacklist.list.length, jailed: Object.keys(g.prison.jailed).length, replies: g.autoreplies.length, custom: Object.keys(g.custom.map).length },
      checks: [
        { ok: !!g.highRole, label: 'الرتبة العليا محددة', page: 'general' },
        { ok: !!(g.logs.all || Object.keys(g.logs.types).length), label: 'اللوقات مفعلة', page: 'logs' },
        { ok: !!g.welcome.channel, label: 'روم الترحيب محدد', page: 'welcome' },
        { ok: !!(T.requests && T.cats.length), label: 'التكت جاهز (روم الطلبات + قسم)', page: 'tickets' },
        { ok: ['badwords', 'spam', 'invites', 'links', 'repeat', 'imgmulti'].some(k => P[k].on), label: 'نوع حماية واحد على الأقل', page: 'protect' },
        { ok: !!g.blacklist.role, label: 'البلاك ليست مجهزة', page: 'send' },
        { ok: !!(g.prison.role && g.prison.voice), label: 'السجن مجهز', page: 'send' },
        { ok: !!process.env.BACKUP_CHANNEL_ID, label: 'النسخ الاحتياطي (BACKUP_CHANNEL_ID)', page: 'send' },
      ],
    });
  });
  // ---- بحث الأعضاء + بروفايل ----
  app.get('/api/g/:id/members', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const s = String(q.query.q || '').trim();
    try {
      let list = /^\d{15,20}$/.test(s) ? [await guild.members.fetch(s).catch(() => null)].filter(Boolean) : [...(await guild.members.search({ query: s, limit: 8 })).values()];
      r.json(list.map(m => ({ id: m.id, name: m.displayName, tag: m.user.tag, avatar: av(m.user) })));
    } catch { r.json([]); }
  });
  app.get('/api/g/:id/member/:uid', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const m = await guild.members.fetch(q.params.uid).catch(() => null); if (!m) return r.status(404).json({ error: 'not found' });
    r.json({ id: m.id, name: m.displayName, tag: m.user.tag, avatar: av(m.user), joined: m.joinedTimestamp, created: m.user.createdTimestamp,
      roles: m.roles.cache.filter(x => x.id !== guild.id).sort((a, b) => b.position - a.position).map(x => x.name),
      warns: g.warns.filter(w => w.user === m.id).length, blacklisted: g.blacklist.list.includes(m.id), jailed: !!g.prison.jailed[m.id],
      timeout: m.communicationDisabledUntilTimestamp > Date.now(), voice: m.voice.channel?.name || null, custom: g.custom.map[m.id] || null });
  });
  // ---- قوائم (تحذيرات / بلاك ليست / سجن / تكت) ----
  app.get('/api/g/:id/lists', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const names = {}; const ids = new Set([...g.warns.slice(-60).map(w => w.user), ...g.blacklist.list, ...Object.keys(g.prison.jailed), ...Object.values(g.tickets.open).map(t => t.owner)]);
    await Promise.all([...ids].slice(0, 80).map(async id => { names[id] = (await client.users.fetch(id).catch(() => null))?.tag || id; }));
    r.json({ names,
      warns: g.warns.slice(-60).reverse(), blacklist: g.blacklist.list,
      jailed: Object.entries(g.prison.jailed).map(([id, j]) => ({ id, left: fmtDur(j.left), reason: j.reason })),
      tickets: Object.entries(g.tickets.open).map(([ch, t]) => ({ ch, owner: t.owner, num: t.num, claimer: t.claimer, at: t.at, name: guild.channels.cache.get(ch)?.name || ch })) });
  });
  // ---- تنفيذ أي أمر من الداشبورد (يعمل باسم مالك السيرفر) ----
  app.post('/api/g/:id/run', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return;
    const { cmd: name, options = {}, channel } = q.body, cmd = client.commands.get(name);
    if (!cmd || !META[name]) return r.status(400).json({ ok: false, text: 'أمر غير معروف' });
    const owner = await guild.members.fetch(guild.ownerId).catch(() => null);
    const ch = guild.channels.cache.get(channel) || guild.channels.cache.find(c => c.isTextBased() && !c.isVoiceBased());
    if (!owner) return r.json({ ok: false, text: 'ما قدرت أجيب مالك السيرفر' });
    const out = [], args = buildArgs(name, options);
    const msg = { id: 'dash', guild, guildId: guild.id, member: owner, author: owner.user, client, channel: ch, channelId: ch?.id, content: args.join(' '), attachments: new Collection(),
      delete: async () => {}, react: async () => {}, reply: async o => { out.push(textOf(o)); return { delete: async () => {} }; } };
    try {
      await cmd.run({ msg, args, client, g: db.guild(guild.id), db });
      client.emit('cmdUsed', { guild, user: client.user, cmd: name, channel: ch, args: `[الداشبورد] ${args.join(' ')}` });
      r.json({ ok: true, text: out.filter(Boolean).join('\n') || 'تم التنفيذ بنجاح' });
    } catch (e) {
      if (!(e instanceof UserError)) console.error('[dash run]', e);
      r.json({ ok: false, text: e instanceof UserError ? e.message : 'صار خطأ غير متوقع' });
    }
  });

  // ---- 𝖭𝟨𝖫 | نـطـل: رتب الرياكشن + التوب + إمبد وزر ----
  const leo = () => require('./community')('teemleo');
  app.get('/api/g/:id/leo', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const top = t => Object.entries(g.xp).map(([id, u]) => [id, u[t] || 0]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const ids = new Set([...top('chat'), ...top('voice')].map(x => x[0])), names = {};
    await Promise.all([...ids].map(async id => { names[id] = (await client.users.fetch(id).catch(() => null))?.username || id; }));
    r.json({ rr: g.rr || {}, names, chat: top('chat'), voice: top('voice') });
  });
  app.post('/api/g/:id/leo/rr', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id); g.rr ||= {};
    const { op, channel, message, emoji, role } = q.body || {};
    try {
      const k = (/<a?:\w+:(\d+)>/.exec(emoji || '') || [])[1] || emoji;
      if (!/^\d{15,20}$/.test(message || '') || !emoji) throw new UserError('اكتب ايدي الرسالة والايموجي.');
      if (op === 'remove') { if (g.rr[message]) { delete g.rr[message][k]; if (!Object.keys(g.rr[message]).length) delete g.rr[message]; } db.save(); return r.json({ ok: true }); }
      const ro = guild.roles.cache.get(role), ch = guild.channels.cache.get(channel);
      if (!ro || !ch?.isTextBased()) throw new UserError('اختر الروم والرتبة.');
      if (ro.managed || leo().dangerous(ro) || ro.position >= guild.members.me.roles.highest.position) throw new UserError('هذي الرتبة ما تنفع (أعلى من البوت أو فيها صلاحيات إدارية).');
      const m = await ch.messages.fetch(message).catch(() => null); if (!m) throw new UserError('ما لقيت الرسالة في هذا الروم.');
      await m.react(emoji).catch(() => { throw new UserError('ما قدرت أضيف الايموجي.'); });
      (g.rr[message] ||= {})[k] = ro.id; db.save(); r.json({ ok: true });
    } catch (e) { r.json({ ok: false, text: e instanceof UserError ? e.message : 'صار خطأ' }); }
  });
  app.post('/api/g/:id/leo/button', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const { channel, text, img, label, act } = q.body || {};
    try {
      const ch = guild.channels.cache.get(channel); if (!ch?.isTextBased()) throw new UserError('اختر الروم.');
      await ch.send(await leo().buildButtonMessage(guild, g, text || '', img || '', label || '', act || '')).catch(e => { if (e instanceof UserError) throw e; throw new UserError('ما قدرت أرسل في الروم.'); });
      r.json({ ok: true });
    } catch (e) { r.json({ ok: false, text: e instanceof UserError ? e.message : 'صار خطأ' }); }
  });
  app.get('/api/bot', (_, r) => r.json(db.global().status || {}));
  app.put('/api/bot', (q, r) => {
    const { type, text, url } = q.body;
    db.global().status = type && text ? { type, text, url } : null; db.save();
    $load('psystem').applyStatus(client);
    r.json({ ok: true });
  });
  if (opts) { mounted = app; return; }
  app.listen(process.env.PORT || 3000, () => console.log(`لوحة التحكم: http://localhost:${process.env.PORT || 3000}`));
}
module.exports = { commands, init, app: () => mounted };
};

/* ================= mount ================= */
$f.mount = module => {
// Police كنظام فرعي داخل بوت v3: أوامر بريفكس (افتراضي !) + حماية + ترحيب + رتب بالرياكشن + ألوان + قفل ... + لوحة /police
// أوامر السلاش حق Police (ما نسجلها عشان حد 100 أمر)
const { Events } = require('discord.js');
const { loadEmojis, eph } = require('./core')('utils');
const { META } = require('./core')('meta');

function mount(client, dashOpts) {
  client.commands = new Map(); client.aliasMap = new Map();
  const DUP = new Set(['top', 'ban', 'unban', 'timeout', 'untimeout', 'kick', 'warn', 'warnings', 'clearwarns', 'delwarn', 'setwarnrole', 'setprison', 'prison', 'unprison', 'prisoners', 'help', 'setstatus', 'backup', 'restore', 'setprefix', 'myrank', 'id']); // مكررة مع 𝖭𝟨𝖫 | نـطـل
  const reg = c => { if (DUP.has(c.name)) return; client.commands.set(c.name, c); (c.aliases || []).forEach(a => client.aliasMap.set(a.toLowerCase(), c)); };
  const interactions = [];
  Object.values({ a: require('./commands')('channels') }).forEach(l => l.forEach(reg));
  Object.values({ a: require('./commands')('moderation') }).forEach(l => l.forEach(reg));
  Object.values({ a: require('./commands')('settings') }).forEach(l => l.forEach(reg));
  client.polMount = dashOpts;
  const mods = { automation: require('./community')('automation'), colors: require('./community')('colors'), customroles: require('./community')('customroles'), dashboard: $load('pdashboard'), lockdown: require('./moderation')('lockdown'), logs: require('./moderation')('plogs'), rooms: require('./community')('rooms'), system: $load('psystem'), teemleo: require('./community')('teemleo'), welcome: require('./community')('welcome'), tickets: require('./community')('ptickets'), levels: require('./economy')('xp') };
  for (const [name, m] of Object.entries(mods)) {
    if (name !== 'dashboard') (m.commands || []).forEach(reg);   // أمر !dashboard القديم ما نحتاجه
    try { m.init?.(client); } catch (e) { console.error('[police]', name, e.message); }
    if (m.interaction) interactions.push(m.interaction);
  }
  for (const c of client.commands.values()) { const m = META[c.name]; if (m) { c.category = m[0]; c.desc = m[1]; c.opts = m[2]; c.ta = m[3]; } }
  require('./core')('handler')(client);
  require('./core')('protection')(client);
  client.once(Events.ClientReady, () => loadEmojis(client).then(() => console.log(`[police] جاهز • ${client.commands.size} أمر`)).catch(e => console.error('[police] emojis', e.message)));

  // يرجع true إذا Police هو اللي تعامل مع التفاعل
  async function interaction(i) {
    for (const fn of interactions) {
      try { if (await fn(i)) return true; }
      catch (e) { console.error('[police]', e); if (i.isRepliable() && !i.replied && !i.deferred) i.reply(eph('صار خطأ غير متوقع.')).catch(() => {}); return true; }
    }
    return false;
  }
  return { interaction, app: () => $load('pdashboard').app() };
}
module.exports = { mount };
};
