// قاعدة بيانات JSON بسيطة وآمنة (كتابة مؤجلة + استبدال ذري للملف)
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data');
const FILE = path.join(DIR, 'db.json');
fs.mkdirSync(DIR, { recursive: true });

let data = { guilds: {} };
try {
  data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  if (!data.guilds) data.guilds = {};
} catch { /* أول تشغيل */ }

let timer = null;
function flush() {
  try {
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('[db] فشل الحفظ:', e.message); }
}
function save() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; flush(); }, 500);
}

const blank = () => ({
  config: {
    roles: {}, channels: {}, adminRoles: [], staffRoles: [],
    logChannel: null, autorole: null, welcome: null,
    ticket: { categoryId: null, logChannelId: null },
    apply: { open: true }, dutyMin: 0,
  },
  sectors: {}, members: {}, duty: {}, counters: {},
  records: {
    reports: [], cases: [], calls: [], vehicles: [], courses: [], exams: [],
    applications: [], events: [], leaves: [], circulars: [], appeals: [],
    checkpoints: [], medals: [], pursuits: [], tickets: {}, blacklist: {},
  },
  rankReq: {}, templates: {},
});

function fill(obj, def) {
  for (const k of Object.keys(def)) {
    if (obj[k] === undefined) obj[k] = JSON.parse(JSON.stringify(def[k]));
    else if (def[k] && typeof def[k] === 'object' && !Array.isArray(def[k]) && typeof obj[k] === 'object') fill(obj[k], def[k]);
  }
}

function guild(id) {
  let g = data.guilds[id];
  if (!g) g = data.guilds[id] = blank();
  else fill(g, blank());
  return g;
}
function nextId(g, key) {
  g.counters[key] = (g.counters[key] || 0) + 1;
  return g.counters[key];
}

process.on('exit', flush);
process.on('SIGINT', () => { flush(); process.exit(0); });
process.on('SIGTERM', () => { flush(); process.exit(0); });

module.exports = { guild, save, flush, nextId };
