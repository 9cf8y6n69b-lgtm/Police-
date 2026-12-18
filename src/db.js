const fs = require('fs'), path = require('path');
const FILE = path.join(__dirname, '..', 'data', 'db.json');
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
  prefix: process.env.PREFIX || '!', perms: {}, aliases: {}, highRole: null, warnRole: null,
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
  custom: { room: null, anchor: null, map: {} },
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
