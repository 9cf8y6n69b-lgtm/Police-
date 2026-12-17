// إطار تعريف الأوامر: كل قسم = أمر سلاش رئيسي، وكل أمر فرعي = أمر مستقل
const fs = require('fs');
const path = require('path');
const { RANKS } = require('./ranks');

const base = (type, name, description, required, extra) => ({ type, name, description, required: !!required, ...(extra || {}) });
const o = {
  str: (n, d, r, x) => base(3, n, d, r, x),
  int: (n, d, r, x) => base(4, n, d, r, x),
  num: (n, d, r, x) => base(10, n, d, r, x),
  bool: (n, d, r) => base(5, n, d, r),
  user: (n, d, r) => base(6, n, d, r),
  chan: (n, d, r, types) => base(7, n, d, r, types ? { channel_types: types } : {}),
  role: (n, d, r) => base(8, n, d, r),
  file: (n, d, r) => base(11, n, d, r),
  sector: (r = false, d = 'القطاع') => base(3, 'sector', d, r, { autocomplete: true }),
  rank: (n, d, r) => base(4, n, d, r, { choices: RANKS.map((x) => ({ name: x.name, value: x.i })) }),
  choice: (n, d, r, list) => base(3, n, d, r, { choices: list.map((v) => (Array.isArray(v) ? { name: v[0], value: v[1] } : { name: v, value: v })) }),
};

function cmd(name, description, options, perm, run) {
  const opts = [...(options || [])].sort((a, b) => (b.required ? 1 : 0) - (a.required ? 1 : 0));
  return { name, description, options: opts, perm: perm || 'any', run };
}
const category = (name, description, cmds) => ({ name, description, cmds });

let cache = null;
function all() {
  if (cache) return cache;
  const dir = path.join(__dirname, 'commands');
  cache = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort().map((f) => require(path.join(dir, f)));
  return cache;
}
function payload() {
  return all().map((c) => ({
    name: c.name, description: c.description, dm_permission: false,
    options: c.cmds.map((x) => ({ type: 1, name: x.name, description: x.description, options: x.options })),
  }));
}
function find(catName, subName) {
  const c = all().find((x) => x.name === catName);
  return c ? c.cmds.find((x) => x.name === subName) : null;
}
const total = () => all().reduce((n, c) => n + c.cmds.length, 0);

module.exports = { o, cmd, category, all, payload, find, total };
