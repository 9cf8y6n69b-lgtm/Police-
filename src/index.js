require('dotenv').config();
const { Client, GatewayIntentBits: I, Partials, Events } = require('discord.js');
const fs = require('fs'), path = require('path');
const { loadEmojis, eph } = require('./utils');
const { META } = require('./meta');

const client = new Client({
  intents: [I.Guilds, I.GuildMembers, I.GuildMessages, I.MessageContent, I.GuildVoiceStates, I.GuildModeration, I.GuildInvites, I.GuildMessageReactions],
  partials: [Partials.Message, Partials.Channel, Partials.GuildMember, Partials.Reaction, Partials.User],
});
client.commands = new Map(); client.aliasMap = new Map();
const reg = c => { client.commands.set(c.name, c); (c.aliases || []).forEach(a => client.aliasMap.set(a.toLowerCase(), c)); };

// أوامر الإدارة الأساسية
for (const f of fs.readdirSync(path.join(__dirname, 'commands')).filter(f => f.endsWith('.js'))) require('./commands/' + f).forEach(reg);
// وحدات الأنظمة
const interactions = [];
for (const f of fs.readdirSync(path.join(__dirname, 'modules')).filter(f => f.endsWith('.js'))) {
  const m = require('./modules/' + f);
  (m.commands || []).forEach(reg); m.init?.(client); if (m.interaction) interactions.push(m.interaction);
}
for (const c of client.commands.values()) { const m = META[c.name]; if (m) { c.category = m[0]; c.desc = m[1]; c.opts = m[2]; c.ta = m[3]; } }
require('./handler')(client);
require('./protection')(client);

client.on(Events.InteractionCreate, async i => {
  for (const fn of interactions) {
    try { if (await fn(i)) return; }
    catch (e) { console.error(e); if (i.isRepliable() && !i.replied && !i.deferred) i.reply(eph('صار خطأ غير متوقع.')).catch(() => {}); return; }
  }
});
client.once(Events.ClientReady, async () => { await loadEmojis(client); console.log(`جاهز: ${client.user.tag} | الأوامر: ${client.commands.size}`); });
process.on('unhandledRejection', e => console.error('unhandled', e));
// ===== تشخيص تسجيل الدخول =====
console.log('[boot] TOKEN', process.env.TOKEN ? `موجود (طول ${process.env.TOKEN.length})` : 'غير موجود!');
client.on('error', e => console.error('[client error]', e));
client.on('warn', m => console.warn('[client warn]', m));
client.on('shardError', e => console.error('[shardError]', e));
client.on('shardDisconnect', (ev, id) => console.error('[shardDisconnect]', id, ev.code, ev.reason));
client.on('shardReady', id => console.log('[shardReady]', id));
client.rest.on('rateLimited', r => console.warn('[rateLimited]', r.route, r.timeToReset));
const t0 = setTimeout(() => console.error('[boot] مرت 45 ثانية والبوت ما صار ready — غالباً Intents غير مفعلة أو IP محظور'), 45000);
client.once(Events.ClientReady, () => clearTimeout(t0));
client.login(process.env.TOKEN).then(() => console.log('[boot] login resolved'))
  .catch(e => { console.error('[login FAILED]', e.code || '', e.message); process.exit(1); });
