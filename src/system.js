// system: host, backup, status, dashboard, psystem, pdashboard, mount
// الاستخدام: require('./system')('اسم القسم')
const $c = {}, $f = {};
function $load(n) {
  if (!$c[n]) { const module = $c[n] = { exports: {} }; $f[n](module); }
  return $c[n].exports;
}
module.exports = $load;

/* ================= host ================= */
$f.host = module => {
const fs = require('fs');
const path = require('path');
const { fork, spawn } = require('child_process');
const AdmZip = require('adm-zip');
const { ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const ui = require('./core')('ui');
const events = require('./core')('events');
const { E } = require('./core')('icons');
const { isOwner } = require('./core')('owner');
const { BRAND } = require('./core')('config');

const ROOT = path.join(__dirname, '..');
const BOTS = path.join(ROOT, 'bots');
const STATE = path.join(ROOT, 'hosted.json');
const PRELOAD = path.join(__dirname, 'hostPreload.js');
fs.mkdirSync(BOTS, { recursive: true });

let state = {};
try { state = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch {}
const save = () => { fs.writeFileSync(STATE, JSON.stringify(state, null, 1), { mode: 0o600 }); events.emit('change', 'hosted'); };
const procs = new Map();
const sessions = new Map();

/* ---------- ملفات ---------- */
const folders = () => fs.readdirSync(BOTS, { withFileTypes: true }).filter(d => d.isDirectory() && /^[\w-]+$/.test(d.name)).map(d => d.name);

function entries(name) {
  const base = path.join(BOTS, name), out = [];
  (function walk(d, depth) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (depth < 2) walk(p, depth + 1); }
      else if (/\.(js|mjs|cjs|py)$/.test(e.name)) out.push(path.relative(base, p).split(path.sep).join('/'));
    }
  })(base, 0);
  const pref = ['index.js', 'main.js', 'bot.js', 'app.js', 'src/index.js'];
  const rank = f => { const k = pref.indexOf(f); return k < 0 ? 99 : k; };
  return out.sort((a, b) => rank(a) - rank(b) || a.split('/').length - b.split('/').length || a.localeCompare(b)).slice(0, 25);
}

function extract(buf, name) {
  const zip = new AdmZip(buf);
  const list = zip.getEntries().filter(e => !e.isDirectory && !e.entryName.includes('__MACOSX') && !/(^|\/)\.DS_Store$/.test(e.entryName));
  const total = list.reduce((s, e) => s + e.header.size, 0);
  if (total > 300 * 1024 * 1024) throw new Error('الملف كبير بعد الفك (أكثر من 300MB)');
  const names = list.map(e => e.entryName.replace(/\\/g, '/'));
  const first = names[0]?.split('/')[0];
  const strip = names.length && names.every(n => n.includes('/') && n.split('/')[0] === first) ? first + '/' : '';
  const dir = path.join(BOTS, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  for (const e of list) {
    let rel = e.entryName.replace(/\\/g, '/'); if (strip) rel = rel.slice(strip.length);
    const target = path.resolve(dir, rel);
    if (!target.startsWith(dir + path.sep)) continue; // حماية zip-slip
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, e.getData());
  }
  return list.length;
}

/* ---------- التشغيل ---------- */
const sh = (cmd, args, cwd, ms = 300000) => new Promise(res => {
  const p = spawn(cmd, args, { cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME || ROOT } });
  let out = ''; p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d));
  const t = setTimeout(() => p.kill('SIGKILL'), ms);
  p.on('close', code => { clearTimeout(t); res({ code, out: out.slice(-1200) }); });
  p.on('error', e => { clearTimeout(t); res({ code: -1, out: e.message }); });
});

async function whoami(token) {
  const r = await fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: `Bot ${token}` } });
  if (!r.ok) throw new Error('التوكن غير صحيح.');
  const u = await r.json();
  return { id: u.id, tag: u.username };
}

function patchFiles(dir, token) {
  const cfg = path.join(dir, 'config.json');
  if (fs.existsSync(cfg)) {
    try {
      const j = JSON.parse(fs.readFileSync(cfg, 'utf8')); let ch = false;
      for (const k of Object.keys(j)) if (/^(bot_?)?token$/i.test(k) && typeof j[k] === 'string') { j[k] = token; ch = true; }
      if (ch) fs.writeFileSync(cfg, JSON.stringify(j, null, 2));
    } catch {}
  }
  const envf = path.join(dir, '.env');
  if (fs.existsSync(envf)) {
    const t = fs.readFileSync(envf, 'utf8');
    if (/^(TOKEN|DISCORD_TOKEN|BOT_TOKEN)=/m.test(t)) fs.writeFileSync(envf, t.replace(/^(TOKEN|DISCORD_TOKEN|BOT_TOKEN)=.*$/gm, '$1=' + token));
  }
}

const isRunning = n => { const r = procs.get(n); return !!r && !r.exited; };
const running = () => [...procs.values()].filter(r => !r.exited).map(r => ({ name: r.name, tag: state[r.name]?.tag || r.name }));

// كل بوت مستضاف ياخذ بورت خاص (يبدأ من PORT+1) عشان ما يتعارض مع Teem Leo
function nextPort() {
  const used = new Set([...procs.values()].filter(r => !r.exited).map(r => r.port));
  let p = (parseInt(process.env.PORT) || 3000) + 1;
  while (used.has(p)) p++;
  return p;
}

async function start(name, entry, token, { install = true, restarts = 0 } = {}) {
  const dir = path.join(BOTS, name), abs = path.resolve(dir, entry);
  if (!fs.existsSync(dir)) throw new Error('المجلد غير موجود');
  if (!abs.startsWith(dir + path.sep) || !fs.existsSync(abs)) throw new Error('الملف غير موجود');
  if (token === process.env.TOKEN) throw new Error('هذا توكن Teem Leo نفسه.');
  if (isRunning(name)) await stop(name);

  const nm = path.join(dir, 'node_modules');
  if (!fs.existsSync(nm)) {
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      if (install) {
        const r = await sh('npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], dir);
        if (r.code !== 0) throw new Error('فشل npm install:\n' + r.out);
      }
    } else if (fs.existsSync(path.join(ROOT, 'node_modules'))) {
      try { fs.symlinkSync(path.join(ROOT, 'node_modules'), nm, 'junction'); } catch {}
    }
  }
  patchFiles(dir, token);

  const port = nextPort();
  const env = { PORT: String(port), PATH: process.env.PATH, HOME: process.env.HOME || dir, NODE_ENV: 'production', TOKEN: token, DISCORD_TOKEN: token, BOT_TOKEN: token, token, HOST_PRESENCE: JSON.stringify(state[name]?.presence || null) };
  Object.keys(env).forEach(k => env[k] === undefined && delete env[k]);
  const py = abs.endsWith('.py');
  const child = py ? spawn('python3', [abs], { cwd: dir, env }) : fork(abs, [], { cwd: dir, env, silent: true, execArgv: ['--require', PRELOAD] });

  const old = procs.get(name);
  const rec = { name, entry, child, log: old ? old.log.slice(-50) : [], startedAt: Date.now(), port, exited: false, stopping: false, restarts };
  const push = d => { for (const l of String(d).split('\n')) if (l.trim()) { rec.log.push(l.replaceAll(token, '***').slice(0, 400)); if (rec.log.length > 200) rec.log.shift(); } };
  child.stdout?.on('data', push); child.stderr?.on('data', push);
  child.on('error', e => push('[error] ' + e.message));
  child.on('exit', (code, sig) => {
    rec.exited = true; push(`[exit ${code ?? sig}]`);
    if (!rec.stopping && state[name]?.running && restarts < 5) {
      const next = Date.now() - rec.startedAt > 600000 ? 0 : restarts + 1;
      setTimeout(() => { if (state[name]?.running && !isRunning(name)) start(name, entry, token, { install: false, restarts: next }).catch(() => {}); }, 5000);
    }
  });
  procs.set(name, rec);
  state[name] = { ...(state[name] || {}), token, entry, running: true };
  save();
  return rec;
}

async function stop(name) {
  const rec = procs.get(name);
  if (state[name]) { state[name].running = false; save(); }
  if (!rec || rec.exited) return;
  rec.stopping = true;
  await new Promise(res => {
    rec.child.once('exit', res);
    rec.child.kill('SIGTERM');
    setTimeout(() => { if (!rec.exited) rec.child.kill('SIGKILL'); res(); }, 5000);
  });
}

function autostart() {
  for (const [name, s] of Object.entries(state)) {
    if (name.startsWith('_') || !s.running) continue;
    start(name, s.entry, s.token).catch(e => console.error('[host] autostart', name, e.message));
  }
}

/* ---------- الحالة (Presence) ---------- */
function setPresence(name, p) {
  state[name] = { ...(state[name] || {}), presence: p }; save();
  const rec = procs.get(name);
  if (rec && !rec.exited && rec.child.connected) rec.child.send({ type: 'presence', data: p });
}
const getTeem = () => state._teem || null;
const setTeem = p => { state._teem = p; save(); };

/* ---------- واجهات ---------- */
const deny = i => i.reply(ui.msg(ui.box({ body: `${E('cross')} هذا الأمر لمالك البوت فقط.` }), { eph: true }));
const note = (t, good = true) => ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }));
const selectRow = (id, ph, options) => new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(ph).addOptions(options));

async function panel(i) {
  if (!isOwner(i.user)) return deny(i);
  const c = ui.box({
    title: `${E('shield')} Bot Hosting`,
    body: `شغّل بوت جديد على نفس استضافة ${BRAND}.\nاضغط **فعل البوت**، اختر المجلد ثم الملف، وبعدها حط التوكن.\n\nالبوتات المتوفرة: **${folders().length}** • الشغّالة: **${running().length}**`,
    rows: [ui.row(ui.btn('h:go', 'فعل البوت', 'plus'))], footer: BRAND,
  });
  return i.reply(ui.msg(c));
}

function controls(name) {
  return ui.row(ui.btn(`h:stop:${name}`, 'إيقاف', 'cross'), ui.btn(`h:restart:${name}`, 'إعادة تشغيل', 'link'), ui.btn(`h:logs:${name}`, 'السجل', 'list'));
}

async function handle(i) {
  if (!isOwner(i.user)) return deny(i);
  const [, kind, arg] = i.customId.split(':');

  if (kind === 'go') {
    const fs_ = folders();
    if (!fs_.length) return i.reply(ui.msg(ui.box({ body: `${E('cross')} ما فيه بوتات داخل \`bots/\`.\nارفع zip بالأمر \`/host upload\` أو حط مجلد البوت يدوياً.` }), { eph: true }));
    const opts = fs_.slice(0, 25).map(n => ({ label: n, value: n, description: isRunning(n) ? 'شغّال الحين' : `${entries(n).length} ملفات قابلة للتشغيل` }));
    return i.reply(ui.msg(ui.box({ title: '1) اختر مجلد البوت', rows: [selectRow('h:folder', 'اختر المجلد', opts)] }), { eph: true }));
  }

  if (kind === 'folder' && i.isStringSelectMenu()) {
    const name = i.values[0], list = entries(name);
    if (!list.length) return i.update(note('ما لقيت ملفات js/py داخل هذا المجلد.', false));
    sessions.set(i.user.id, { folder: name });
    const opts = list.map((f, n) => ({ label: f.slice(-100), value: f, ...(n === 0 ? { description: 'مقترح' } : {}) }));
    return i.update(ui.msg(ui.box({ title: '2) اختر الملف اللي يشغّله البوت', body: `المجلد: **${name}**`, rows: [selectRow('h:file', 'اختر الملف', opts)] })));
  }

  if (kind === 'file' && i.isStringSelectMenu()) {
    const s = sessions.get(i.user.id); if (!s) return i.update(note('انتهت الجلسة، اضغط فعل البوت من جديد.', false));
    s.file = i.values[0];
    const m = new ModalBuilder().setCustomId('h:token').setTitle('توكن البوت').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('t').setLabel('Bot Token').setStyle(TextInputStyle.Short).setRequired(true).setMinLength(50)),
    );
    return i.showModal(m);
  }

  if (kind === 'token' && i.isModalSubmit()) {
    const s = sessions.get(i.user.id);
    if (!s?.file) return i.reply(ui.msg(note('انتهت الجلسة، اضغط فعل البوت من جديد.', false).components[0], { eph: true }));
    const token = i.fields.getTextInputValue('t').trim();
    await i.reply(ui.msg(ui.box({ body: `${E('clear')} جاري التحقق من التوكن وتشغيل **${s.folder}** (${s.file})...\nأول تشغيل ممكن ياخذ دقيقة بسبب تثبيت الحزم.` }), { eph: true }));
    try {
      const me = await whoami(token);
      state[s.folder] = { ...(state[s.folder] || {}), tag: me.tag, botId: me.id }; // يحفظ قبل التشغيل
      await start(s.folder, s.file, token);
      sessions.delete(i.user.id);
      return i.editReply(ui.msg(ui.box({
        title: `${E('check')} تم تشغيل البوت`,
        body: `**${me.tag}** (\`${me.id}\`)\nالمجلد: \`${s.folder}\`\nالملف: \`${s.file}\`\n\nتحكم بحالته من \`/حالة\`.`,
        rows: [controls(s.folder)], footer: BRAND,
      })));
    } catch (e) {
      return i.editReply(ui.msg(ui.box({ body: `${E('cross')} ${String(e.message).slice(0, 1500)}` })));
    }
  }

  if (kind === 'stop') { await stop(arg); return i.update(note(`تم إيقاف **${arg}**.`)); }
  if (kind === 'restart') {
    const s = state[arg]; if (!s) return i.update(note('ما لقيت بيانات هذا البوت.', false));
    await i.update(note(`جاري إعادة تشغيل **${arg}**...`));
    try { await start(arg, s.entry, s.token, { install: false }); return i.editReply(ui.msg(ui.box({ body: `${E('check')} تمت إعادة التشغيل.`, rows: [controls(arg)] }))); }
    catch (e) { return i.editReply(note(String(e.message).slice(0, 1500), false)); }
  }
  if (kind === 'logs') {
    const rec = procs.get(arg);
    const t = rec?.log.slice(-25).join('\n') || 'لا يوجد سجل.';
    return i.reply(ui.msg(ui.box({ title: `سجل ${arg}`, body: '```\n' + t.slice(-3300).replaceAll('```', "'''") + '\n```' }), { eph: true }));
  }
}

/* ---------- /host ---------- */
async function command(i) {
  if (!isOwner(i.user)) return deny(i);
  const sub = i.options.getSubcommand();
  const reply = (t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));

  if (sub === 'upload') {
    const att = i.options.getAttachment('file');
    if (!/\.zip$/i.test(att.name)) return reply('لازم ملف zip.', false);
    const name = (i.options.getString('name') || att.name.replace(/\.zip$/i, '')).toLowerCase().replace(/[^\w-]/g, '-').slice(0, 40);
    await i.deferReply({ flags: ui.EPH });
    try {
      const buf = Buffer.from(await (await fetch(att.url)).arrayBuffer());
      const n = extract(buf, name);
      events.emit('change', 'bots');
      return i.editReply(`${E('check')} تم رفع **${name}** (${n} ملف). الحين استخدم \`/تشغيل\`.`);
    } catch (e) { return i.editReply(`${E('cross')} ${e.message}`); }
  }
  if (sub === 'list') {
    const t = folders().map(n => `${isRunning(n) ? E('live') : E('list')} **${n}**${state[n]?.tag ? ` — ${state[n].tag}` : ''} • ${isRunning(n) ? 'شغّال' : 'متوقف'}`).join('\n') || 'ما فيه بوتات.';
    return i.reply(ui.msg(ui.box({ title: 'Hosted bots', body: t, footer: BRAND }), { eph: true }));
  }
  const name = i.options.getString('name');
  if (!folders().includes(name)) return reply('ما لقيت هذا البوت.', false);
  if (sub === 'stop') { await stop(name); return reply(`تم إيقاف **${name}**.`); }
  if (sub === 'restart') {
    const s = state[name]; if (!s?.token) return reply('شغّله أول مرة من `/تشغيل`.', false);
    await i.deferReply({ flags: ui.EPH });
    try { await start(name, s.entry, s.token, { install: false }); return i.editReply(`${E('check')} تمت إعادة التشغيل.`); }
    catch (e) { return i.editReply(`${E('cross')} ${String(e.message).slice(0, 1500)}`); }
  }
  if (sub === 'logs') {
    const t = procs.get(name)?.log.slice(-25).join('\n') || 'لا يوجد سجل.';
    return i.reply(ui.msg(ui.box({ title: `سجل ${name}`, body: '```\n' + t.slice(-3300).replaceAll('```', "'''") + '\n```' }), { eph: true }));
  }
  if (sub === 'remove') {
    await stop(name); delete state[name]; save();
    fs.rmSync(path.join(BOTS, name), { recursive: true, force: true });
    return reply(`تم حذف **${name}** نهائياً.`);
  }
}

async function autocomplete(i) {
  if (!isOwner(i.user)) return i.respond([]);
  const q = i.options.getFocused().toLowerCase();
  return i.respond(folders().filter(n => n.includes(q)).slice(0, 25).map(n => ({ name: n, value: n })));
}

function list() {
  return folders().map(n => ({ name: n, tag: state[n]?.tag || null, entry: state[n]?.entry || null, running: isRunning(n), startedAt: procs.get(n)?.startedAt || null, presence: state[n]?.presence || null }));
}
const logsOf = n => (procs.get(n)?.log || []).slice(-100);
async function restartSaved(name) {
  const s = state[name]; if (!s?.token) throw new Error('شغّله أول مرة من /تشغيل');
  await start(name, s.entry, s.token, { install: false });
}

async function stopAll() { for (const n of [...procs.keys()]) await stop(n); }
function reload() {
  let s = {}; try { s = JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch {}
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, s);
}

module.exports = { list, logsOf, restartSaved, stop, stopAll, reload, panel, handle, command, autocomplete, autostart, running, setPresence, getTeem, setTeem };
};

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
const host = $load('host');
const status = $load('status');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { isOwner } = require('./core')('owner');
const eco = require('./economy')('eco');

const ROOT = path.join(__dirname, '..');
const BACKUPS = path.join(ROOT, 'backups');
const BOTS = path.join(ROOT, 'bots');
const HOSTED = path.join(ROOT, 'hosted.json');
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
const LABELS = { voice: 'الرومات المؤقتة', logs: 'اللوقات', social: 'السوشل', apply: 'التقديمات', settings: 'الإعدادات', reports: 'البلاغات', sticky: 'تعليمات الرومات', map: 'الخريطة' };

function hostedState() { try { return JSON.parse(fs.readFileSync(HOSTED, 'utf8')); } catch { return {}; } }

function walkBots() {
  const out = [];
  if (!fs.existsSync(BOTS)) return out;
  (function w(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) w(p);
      else if (e.isFile()) {
        const rel = path.relative(BOTS, p).split(path.sep).join('/');
        if (rel.includes('/')) out.push({ abs: p, rel, size: fs.statSync(p).size });
      }
    }
  })(BOTS);
  return out;
}

function sections() {
  const out = {};
  for (const [gid, g] of Object.entries(db.all())) {
    for (const k of Object.keys(g)) {
      if (k === 'voice') { const v = { ...g.voice }; delete v.rooms; out[`${gid}:voice`] = h(v); }
      else out[`${gid}:${k}`] = h(g[k]);
    }
  }
  for (const [n, v] of Object.entries(hostedState())) out[`hosted:${n}`] = h(v);
  const byBot = {};
  for (const f of walkBots()) (byBot[f.rel.split('/')[0]] ||= []).push(f.rel + ':' + f.size);
  for (const [n, list] of Object.entries(byBot)) out[`files:${n}`] = h(list.sort());
  return out;
}

function describe(prev, cur) {
  const keys = new Set([...Object.keys(prev), ...Object.keys(cur)]);
  const names = new Set();
  for (const k of keys) {
    if (prev[k] === cur[k]) continue;
    if (k.startsWith('hosted:')) names.add(k === 'hosted:_teem' ? 'حالة Teem Leo' : `بوت مستضاف: ${k.slice(7)}`);
    else if (k.startsWith('files:')) names.add(`ملفات البوت: ${k.slice(6)}`);
    else names.add(LABELS[k.split(':')[1]] || k.split(':')[1]);
  }
  return [...names];
}

/* ---------- بناء الملف ---------- */
function buildZip(reason, light) {
  const zip = new AdmZip();
  zip.addFile('manifest.json', Buffer.from(JSON.stringify({ type: 'teemleo-backup', version: 1, createdAt: new Date().toISOString(), reason, hasBots: !light }, null, 1)));
  zip.addFile('data.json', Buffer.from(JSON.stringify(db.all(), null, 1)));
  zip.addFile('economy.json', Buffer.from(JSON.stringify(eco.all())));
  try { const pdb = require('./core')('pdb'); zip.addFile('police.json', Buffer.from(JSON.stringify(pdb.all()))); } catch { /* Police اختياري */ }
  zip.addFile('hosted.json', Buffer.from(fs.existsSync(HOSTED) ? fs.readFileSync(HOSTED) : '{}'));
  if (!light) for (const f of walkBots()) zip.addFile('bots/' + f.rel, fs.readFileSync(f.abs));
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

    const total = walkBots().reduce((s, f) => s + f.size, 0);
    let light = total > 100 * 1024 * 1024;
    let buf = buildZip(reason, light);
    if (!light && buf.length > LIMIT) { buf = buildZip(reason, true); light = true; }

    const name = `teemleo-backup-${stamp()}.zip`;
    fs.writeFileSync(path.join(BACKUPS, name), buf);
    prune();

    // رسالة عادية + ملف (مو V2) عشان الملف يوصل مضمون
    const text = [
      '**نسخة احتياطية جديدة**',
      `**التغيير:** ${reason}`,
      `**الحجم:** ${(buf.length / 1048576).toFixed(2)}MB`,
      light ? 'ملفات البوتات المستضافة كبيرة، النسخة فيها الإعدادات وبيانات البوتات فقط بدون ملفاتها.' : '',
      'للاسترجاع: استخدم `/restore` وارفق هذا الملف.',
      '-# الملف فيه توكنات البوتات المستضافة، لا تشاركه مع أحد.',
    ].filter(Boolean).join('\n');
    const payload = { content: text, files: [new AttachmentBuilder(buf, { name })] };
    let sent = false; lastError = null;
    // إذا فيه روم محدد ما نرسل شي في الخاص
    if (!process.env.BACKUP_CHANNEL_ID) {
      try { const user = await client.users.fetch(TARGET); await user.send(payload); sent = true; }
      catch (e) { lastError = `الخاص: ${e.message}`; }
    }
    if (!sent && process.env.BACKUP_CHANNEL_ID) {
      try { const ch = await client.channels.fetch(process.env.BACKUP_CHANNEL_ID); await ch.send({ content: text, files: [new AttachmentBuilder(buf, { name })] }); sent = true; }
      catch (e) { lastError = `الروم: ${e.message}`; }
    }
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
  setTimeout(() => run(false), 15000);
  setInterval(() => run(true, 'نسخة يومية'), 24 * 60 * 60 * 1000);
}

/* ---------- الأوامر ---------- */
const deny = i => i.reply(ui.msg(ui.box({ body: `${E('cross')} هذا الأمر لمالك البوت فقط.` }), { eph: true }));

async function backupNow(i) {
  if (!isOwner(i.user)) return deny(i);
  await i.deferReply({ flags: ui.EPH });
  const ok = await run(true, 'نسخة يدوية');
  return i.editReply(ok ? `${E('check')} تم إرسال النسخة ${process.env.BACKUP_CHANNEL_ID ? `في <#${process.env.BACKUP_CHANNEL_ID}>` : 'على الخاص'}.` : `${E('cross')} تعذر الإرسال: ${lastError || 'خطأ غير معروف'}\nتأكد إن الخاص مفتوح وإن البوت يشارك صاحب الحساب سيرفر، أو حط BACKUP_CHANNEL_ID في ملف leo.`);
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
  fs.writeFileSync(path.join(BACKUPS, `pre-restore-${stamp()}.zip`), buildZip('قبل الاسترجاع', false));

  await host.stopAll();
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

  const hz = zip.getEntry('hosted.json');
  fs.writeFileSync(HOSTED, hz ? hz.getData() : '{}', { mode: 0o600 });
  host.reload();

  let restored = 0;
  if (man.hasBots) {
    for (const d of fs.readdirSync(BOTS, { withFileTypes: true })) if (d.isDirectory()) fs.rmSync(path.join(BOTS, d.name), { recursive: true, force: true });
    const seen = new Set();
    for (const e of zip.getEntries()) {
      if (e.isDirectory || !e.entryName.startsWith('bots/')) continue;
      const rel = e.entryName.slice(5);
      if (rel.split('/').includes('node_modules')) continue;
      const target = path.resolve(BOTS, rel);
      if (!target.startsWith(BOTS + path.sep)) continue;   // حماية zip-slip
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, e.getData());
      seen.add(rel.split('/')[0]);
    }
    restored = seen.size;
  }

  status.applySaved(client);
  const toStart = Object.entries(hostedState()).filter(([n, s]) => !n.startsWith('_') && s.running).length;
  host.autostart();   // يثبّت الحزم لو ناقصة ويشغّل البوتات اللي كانت شغّالة
  return i.editReply([
    `${E('check')} تم الاسترجاع من نسخة **${man.createdAt?.slice(0, 16).replace('T', ' ') || '؟'}**.`,
    `• السيرفرات: ${Object.keys(data).length}`,
    man.hasBots ? `• البوتات المستضافة المسترجعة: ${restored} (يتم تشغيل ${toStart} منها الحين، أول مرة ممكن تاخذ دقيقة للتثبيت)` : '• النسخة بدون ملفات البوتات (حجمها كان كبير)، رجعت الإعدادات فقط.',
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
const host = $load('host');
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
  const targets = [{ label: 'Teem Leo', value: '_teem' }, ...host.running().map(b => ({ label: b.tag.slice(0, 100), value: b.name, description: `bots/${b.name}` }))];
  if (!targets.some(t => t.value === s.target)) s.target = '_teem';
  const mark = (arr, cur) => arr.map(([v, l]) => ({ label: l, value: String(v), default: String(v) === String(cur) }));
  const tName = targets.find(t => t.value === s.target).label;
  const c = ui.box({
    title: `${E('bell')} Bot Status`,
    body: [
      `**البوت:** ${tName}`,
      `**الحالة:** ${s.status}`,
      `**النشاط:** ${TYPES.find(t => t[0] === Number(s.type))[1]} ${s.text ? `\`${s.text}\`` : '(بدون نص)'}`,
      Number(s.type) === 1 ? `**رابط البث:** ${s.url || '(حط رابط تويتش أو يوتيوب من زر نص النشاط)'}` : '',
      notice ? `\n${E(bad ? 'cross' : 'check')} ${notice}` : '',
    ].filter(Boolean).join('\n'),
    rows: [
      select('s:target', 'اختر البوت', targets.map(t => ({ ...t, default: t.value === s.target }))),
      select('s:status', 'الحالة', mark(STATUSES, s.status)),
      select('s:type', 'نوع النشاط', mark(TYPES, s.type)),
      ui.row(ui.btn('s:text', 'نص النشاط', 'rename'), ui.btn('s:apply', 'تطبيق', 'check'), ui.btn('s:clear', 'مسح النشاط', 'trash')),
    ],
    footer: `${BRAND} • البوتات المستضافة تظهر هنا لما تكون شغّالة`,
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
    s[kind === 'target' ? 'target' : kind === 'status' ? 'status' : 'type'] = i.values[0];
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
    if (s.target === '_teem') { client.user.setPresence(toPresence(p)); host.setTeem(p); }
    else host.setPresence(s.target, p);
    return i.update(render(i.user.id, 'تم التطبيق.'));
  }
}

function applySaved(client) {
  const p = host.getTeem();
  if (p) client.user.setPresence(toPresence(p));
}

module.exports = { panel, handle, applySaved, toPresence };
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
const host = $load('host');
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

function start(client, port) {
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
        hosted: host.list(), jailed: all.reduce((s, g) => s + Object.keys(g.jail?.prisoners || {}).length, 0), ecoUsers: Object.keys(eco.G(client.guilds.cache.first()?.id || '0').users).length, social: subs.length, socialErrors: subs.filter(s => s.err).length,
        backups: backup.list().slice(0, 1),
      });
    }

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

    /* البوتات المستضافة */
    const botName = n => { if (!host.list().some(b => b.name === n)) throw new Error('البوت غير موجود'); return n; };
    if (p === '/api/bots') return json(res, 200, host.list());
    if (p === '/api/bots/logs') return json(res, 200, { lines: host.logsOf(botName(q.name)) });
    if (p === '/api/bots/stop') { await host.stop(botName(body.name)); return json(res, 200, { ok: true }); }
    if (p === '/api/bots/restart') { await host.restartSaved(botName(body.name)); return json(res, 200, { ok: true }); }

    /* الحالة */
    if (p === '/api/presence') {
      if (req.method === 'GET') return json(res, 200, { teem: host.getTeem(), targets: [{ id: '_teem', name: 'Teem Leo' }, ...host.list().filter(b => b.running).map(b => ({ id: b.name, name: b.tag || b.name }))] });
      const pr = { status: ['online', 'idle', 'dnd', 'invisible'].includes(body.status) ? body.status : 'online', type: [0, 1, 2, 3, 5].includes(Number(body.type)) ? Number(body.type) : 0, text: String(body.text || '').slice(0, 100), url: String(body.url || '').trim() };
      if (pr.type === 1 && pr.text && !STREAM_URL.test(pr.url)) throw new Error('حالة البث تحتاج رابط تويتش أو يوتيوب صحيح');
      if (body.target === '_teem') { client.user.setPresence(status.toPresence(pr)); host.setTeem(pr); }
      else { host.setPresence(botName(body.target), pr); }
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
    const LOGKEYS = ['join', 'leave', 'move', 'mute', 'deafen', 'room', 'trust', 'mod', 'punish', 'punish_warn', 'punish_timeout', 'punish_ban', 'punish_kick', 'punish_jail', 'jail', 'violation', 'msgdelete', 'msgedit', 'msgimage'];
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

  const server = http.createServer(async (req, res) => {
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
      if (p === '/health') return json(res, 200, { name: 'Teem Leo', status: 'ok', ready: client.isReady(), uptime: Math.floor(process.uptime()) });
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
  });
  server.listen(port, '0.0.0.0', () => console.log(`[web] port ${port} • dashboard ${process.env.DASHBOARD_PASSWORD ? 'ON' : 'OFF (حط DASHBOARD_PASSWORD)'}`))
    .on('error', e => console.error('[web]', e.message));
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
    applyStatus(client);
    client.on('shardResume', () => applyStatus(client)); client.on('shardReady', () => applyStatus(client));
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
const BLOCK = ['tickets.open', 'tickets.seq', 'prison.jailed', 'blacklist.list', 'custom.map'];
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

  // ---- Teem Leo: رتب الرياكشن + التوب + إمبد وزر ----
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
  const reg = c => { client.commands.set(c.name, c); (c.aliases || []).forEach(a => client.aliasMap.set(a.toLowerCase(), c)); };
  const interactions = [];
  Object.values({ a: require('./commands')('channels') }).forEach(l => l.forEach(reg));
  Object.values({ a: require('./commands')('moderation') }).forEach(l => l.forEach(reg));
  Object.values({ a: require('./commands')('settings') }).forEach(l => l.forEach(reg));
  client.polMount = dashOpts;
  const mods = { automation: require('./community')('automation'), colors: require('./community')('colors'), customroles: require('./community')('customroles'), dashboard: $load('pdashboard'), help: require('./commands')('phelp'), lockdown: require('./moderation')('lockdown'), logs: require('./moderation')('plogs'), rooms: require('./community')('rooms'), system: $load('psystem'), teemleo: require('./community')('teemleo'), tickets: require('./community')('ptickets'), welcome: require('./community')('welcome'), xp: require('./economy')('xp') };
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
