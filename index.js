// بوت قطاع الشعلة الأمني — نظام عسكري متكامل
const http = require('http');
const { Client, GatewayIntentBits, Events, ActivityType } = require('discord.js');
const cfg = require('./config.json');
const db = require('./src/db');
const fw = require('./src/framework');
const { route } = require('./src/interactions');
const scheduler = require('./src/scheduler');
const { embed } = require('./src/util');

const token = process.env.TOKEN || cfg.token;
if (!token || token.includes('ضع_توكن')) { console.error('❌ ضع توكن البوت في config.json (أو متغير البيئة TOKEN).'); process.exit(1); }

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });

async function register(guild) {
  try { await guild.commands.set(fw.payload()); console.log(`✅ سُجّلت ${fw.total()} أمراً في ${guild.name}`); }
  catch (e) { console.error(`❌ تسجيل الأوامر في ${guild.name}:`, e.message); }
}

client.once(Events.ClientReady, async () => {
  console.log(`🛡️ ${client.user.tag} جاهز — ${fw.total()} أمر في ${fw.all().length} قسم`);
  client.user.setPresence({ activities: [{ name: 'قطاع الشعلة الأمني • /info help', type: ActivityType.Watching }], status: 'online' });
  await client.application.commands.set([]).catch(() => {});   // تنظيف أوامر عامة قديمة
  for (const g of client.guilds.cache.values()) await register(g);
  scheduler.start(client);
});
client.on(Events.GuildCreate, register);
client.on(Events.InteractionCreate, (i) => route(i, client));

client.on(Events.GuildMemberAdd, async (m) => {
  const g = db.guild(m.guild.id);
  if (g.config.autorole) await m.roles.add(g.config.autorole).catch(() => {});
  if (g.config.welcome) {
    const ch = m.guild.channels.cache.get(g.config.welcome.channel);
    if (ch) ch.send({ content: `${m}`, embeds: [embed({ title: '👋 مرحباً بك', desc: g.config.welcome.text.replace(/\{user\}/g, `${m}`), thumb: m.user.displayAvatarURL() })] }).catch(() => {});
  }
  const log = m.guild.channels.cache.get(g.config.channels.logJoin);
  if (log) log.send({ embeds: [embed({ title: '📥 انضمام', desc: `${m} (${m.user.tag})`, ts: true })] }).catch(() => {});
});
client.on(Events.GuildMemberRemove, async (m) => {
  const g = db.guild(m.guild.id);
  const log = m.guild.channels.cache.get(g.config.channels.logJoin);
  if (log) log.send({ embeds: [embed({ title: '📤 مغادرة', desc: `${m.user.tag}${g.members[m.id] ? '\n⚠️ كان منسوباً في أحد القطاعات' : ''}`, color: 0x4b5563 })] }).catch(() => {});
});

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

// خادم بسيط لاستضافات تتطلب منفذاً (Render وغيرها)
http.createServer((req, res) => { res.writeHead(200); res.end('Shulah Security Bot is running'); }).listen(process.env.PORT || cfg.port || 3000);

client.login(token);
