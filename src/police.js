// جسر أنظمة Police داخل Teem Leo
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'police', 'src');
const req = p => require(path.join(ROOT, p));
let interactions = [], client = null;

function attach(c) {
  client = c; interactions = [];
  c.commands = new Map(); c.aliasMap = new Map(); c.setMaxListeners(40);
  const reg = x => { c.commands.set(x.name, x); (x.aliases || []).forEach(a => c.aliasMap.set(a.toLowerCase(), x)); };
  for (const f of fs.readdirSync(path.join(ROOT, 'commands')).filter(f => f.endsWith('.js'))) req('commands/' + f).forEach(reg);
  for (const f of fs.readdirSync(path.join(ROOT, 'modules')).filter(f => f.endsWith('.js'))) {
    const m = req('modules/' + f);
    (m.commands || []).forEach(reg);
    if (f !== 'slash.js') { m.init?.(c); if (m.interaction) interactions.push(m.interaction); }
  }
  const { META } = req('meta');
  for (const x of c.commands.values()) { const m = META[x.name]; if (m) [x.category, x.desc, x.opts, x.ta] = m; }
  req('handler')(c); req('protection')(c);
  req('db').onSave(() => require('./events').emit('change', 'police'));
  c.once(require('discord.js').Events.ClientReady, () => req('utils').loadEmojis(c));
}

// أوامر السلاش: الأسماء المكررة تبقى لـ v3.4، وحد ديسكورد 100
function slashBody(taken) {
  if (!client) return [];
  let built = [];
  const fake = { commands: client.commands, once: (_, fn) => fn(), on: () => {} };
  fake.guilds = { cache: [{ commands: { set: async b => { built = b; } } }] };
  req('modules/slash').init(fake);
  const free = built.filter(x => !taken.has(x.name)), max = 100 - taken.size;
  if (free.length > max) console.log('[police] بدون سلاش (تشتغل بالبريفكس):', free.slice(max).map(x => x.name).join(', '));
  return free.slice(0, max);
}

// يرجع true إذا Police تكفل بالتفاعل
async function handle(i, taken) {
  if (!client) return false;
  if (i.isChatInputCommand() || i.isAutocomplete()) {
    if (taken.has(i.commandName) || !client.commands.has(i.commandName)) return false;
    return req('modules/slash').interaction(i);
  }
  for (const fn of interactions) if (await fn(i)) return true;
  return false;
}
module.exports = { attach, slashBody, handle };
