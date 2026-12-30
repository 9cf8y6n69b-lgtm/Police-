// ملف الإعدادات: leo (أو leo.env أو .env) — أول واحد موجود ينقرأ
const fs = require('fs');
const path = require('path');
for (const f of ['leo', 'leo.env', '.env']) {
  const p = path.join(__dirname, f);
  if (fs.existsSync(p) && fs.statSync(p).isFile()) { require('dotenv').config({ path: p }); break; }
}
const { Client, GatewayIntentBits, Partials, Events, MessageFlags } = require('discord.js');
const icons = require('./src/core')('icons');
const commands = require('./src/commands')('commands');
const voice = require('./src/community')('voice');
const logs = require('./src/moderation')('logs');
const social = require('./src/community')('social');
const apply = require('./src/community')('apply');
const status = require('./src/system')('status');
const owner = require('./src/core')('owner');
const reports = require('./src/moderation')('reports');
const sticky = require('./src/community')('sticky');
const servermap = require('./src/community')('servermap');
const backup = require('./src/system')('backup');
const eco = require('./src/economy')('eco');
const top = require('./src/economy')('top');
const shop = require('./src/economy')('shop');
const jail = require('./src/moderation')('jail');
const msglog = require('./src/moderation')('msglog');
const prefix = require('./src/commands')('prefix');
const autoreply = require('./src/community')('autoreply');
const archive = require('./src/community')('archive');
const rolecmd = require('./src/community')('rolecmd');
const help = require('./src/commands')('help');
const promo = require('./src/economy')('promo');
const ranks = require('./src/economy')('ranks');
const dashboard = require('./src/system')('dashboard');
const police = require('./src/system')('mount');

// يغير اسم البوت وصورته وبنره مرة وحدة (ديسكورد يحد تغيير الاسم)
async function applyBrand(client) {
  const asset = n => path.join(__dirname, 'assets', n);
  const steps = [
    ['name', () => client.user.setUsername(require('./src/core')('config').BRAND)],
    ['avatar', () => client.user.setAvatar(asset('server-avatar.png'))],
    ['banner', () => client.user.setBanner?.(asset('rank-banner.png'))],
  ];
  for (const [key, run] of steps) {
    const flag = path.join(__dirname, `.brand-${key}`);
    if (fs.existsSync(flag)) continue;
    // ما ننتظر الرد عشان حد ديسكورد ما يعلق التشغيل
    Promise.resolve().then(run).then(() => fs.writeFileSync(flag, '1')).catch(e => console.error(`[brand ${key}]`, e.message));
  }
}

const PORT = parseInt(process.env.PORT) || 3000;
// نفتح البورت أول ما يشتغل البوت (الاستضافات مثل Render تطلبه بسرعة)، وبعدين تستلمه الداشبورد
// لين يتصل بديسكورد تعرض الصفحة وش صاير بدل الداشبورد
let state = 'البوت يحاول يتصل بديسكورد... الصفحة تتحدث لحالها.';
const web = require('http').createServer((_, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="10"><body dir="rtl" style="background:#111;color:#eee;font:18px sans-serif;padding:24px"><p>${state.replace(/[<>&]/g, '')}</p></body>`);
});
web.on('error', e => console.error('[web]', e.message));
web.listen(PORT, '0.0.0.0', () => console.log(`[web] port ${PORT} مفتوح`));
let dashStarted = false;
const BASE = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildInvites, GatewayIntentBits.GuildMessageReactions, GatewayIntentBits.GuildModeration];

function makeClient(withContent, withMembers = false) {
  const client = new Client({ presence: status.toPresence(status.getTeem()), intents: [...BASE, ...(withContent ? [GatewayIntentBits.MessageContent] : []), ...(withMembers ? [GatewayIntentBits.GuildMembers] : [])], partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.User, Partials.GuildMember] });

  client.on(Events.GuildCreate, g => require('./src/slash').onGuild(g));
  voice.start(client); social.start(client); eco.start(client); top.start(client); shop.start(client); jail.start(client); promo.start(client); ranks.start(client);
  const pol = police.mount(client, { auth: dashboard.polAuth });
  client.pol = pol;
  client.on(Events.Error, e => console.error('[client]', e.message));
  client.rest.on('rateLimited', r => {
    const secs = Math.ceil((r.retryAfter || r.timeToReset || 0) / 1000);
    console.warn(`[discord] حظر مؤقت (rate limit) لمدة ${secs} ثانية على ${r.route}`);
    if (!client.isReady()) state = `ديسكورد حاظر الاتصال مؤقتاً (rate limit)، باقي ${secs} ثانية تقريباً.`;
  });
  client.on(Events.ShardDisconnect, e => console.warn('[gateway] انقطع الاتصال', e.code));
  client.on(Events.ShardResume, () => console.log('[gateway] رجع الاتصال'));

  client.once(Events.ClientReady, async () => {
    console.log(`𝖭𝟨𝖫 | نـطـل online as ${client.user.tag} (Message Content: ${withContent ? 'ON' : 'OFF'})`);
    if (!dashStarted) { dashStarted = true; dashboard.start(client, PORT, web); }
    // الأوامر تتسجل أول شي، ما تنتظر رفع الأيقونات
    commands.register(client).catch(e => console.error('[commands] فشل التسجيل:', e));
    await applyBrand(client);
    await owner.load(client);
    status.applySaved(client);
    await icons.ensure(client);
    backup.start(client);
  });

  client.on(Events.VoiceStateUpdate, (o, n) => {
    voice.onVoice(o, n).catch(e => console.error('[voice]', e));
    logs.onVoice(o, n).catch(e => console.error('[logs]', e));
    try { jail.onVoice(o, n); } catch (e) { console.error('[jail]', e); }
  });
  client.on(Events.ChannelCreate, ch => { if (ch.guild) jail.onChannelCreate(ch).catch(() => {}); });

  client.on(Events.MessageCreate, m => {
    try { sticky.onMessage(client, m); eco.onMessage(client, m); ranks.onMessage(client, m); } catch (e) { console.error('[msg]', e); }
    msglog.onCreate(m).catch(() => {});
    if (withContent) {
      require('./src/guide').onMessage(m).catch(e => console.error('[guide]', e));
      prefix.onMessage(client, m).catch(e => console.error('[prefix]', e));
      rolecmd.onMessage(client, m).catch(e => console.error('[rolecmd]', e));
      archive.onMessage(client, m).catch(e => console.error('[archive]', e));
      try { autoreply.onMessage(client, m); } catch (e) { console.error('[autoreply]', e); }
    }
  });
  client.on(Events.MessageDelete, m => { msglog.onDelete(m).catch(e => console.error('[msglog]', e)); });
  client.on(Events.MessageUpdate, async (o, n) => {
    try { if (n.partial) n = await n.fetch().catch(() => n); await msglog.onUpdate(o, n); } catch (e) { console.error('[msglog]', e); }
  });

  client.on(Events.InteractionCreate, async i => {
    try {
      if (i.isAutocomplete()) return await require('./src/slash').autocomplete(i);
      if (i.isChatInputCommand()) return await commands.run(i);
      if (i.customId?.startsWith('gr:')) return await require('./src/slash').handle(i);
      if (i.customId?.startsWith('mp:')) return await require('./src/guide').handle(i);
      if (await pol.interaction(i)) return;
      const id = i.customId || '';
      if (id.startsWith('v:')) return await voice.handle(i);
      if (id.startsWith('a:')) return await apply.handle(i);
      if (id.startsWith('r:')) return await reports.handle(i);
      if (id.startsWith('k:')) return await sticky.handle(i);
      if (id.startsWith('m:')) return await servermap.handle(i);
      if (id.startsWith('e:')) return await eco.handle(i);
      if (id.startsWith('t:')) return await top.handle(i, client);
      if (id.startsWith('sh:')) return await shop.handle(i);
      if (id.startsWith('ar:')) return await autoreply.handle(i);
      if (id.startsWith('hp:')) return await help.handle(i);
      if (id.startsWith('rk:')) return await ranks.handle(i);
      if (id.startsWith('s:')) return await status.handle(i, client);
    } catch (e) {
      console.error('[interaction]', e);
      if (i.isAutocomplete?.()) return;
      const p = { content: 'صار خطأ، حاول مرة ثانية.', flags: MessageFlags.Ephemeral };
      if (i.replied || i.deferred) i.followUp(p).catch(() => {}); else i.reply(p).catch(() => {});
    }
  });
  return client;
}

async function main() {
  // نجرب بكل الانتنتس (الأعضاء + محتوى الرسائل)، وإذا واحد منها مو مفعّل في البورتال ننزل درجة
  const tries = [[true, true], [false, true], [true, false], [false, false]];
  for (const [withContent, withMembers] of tries) {
    const client = makeClient(withContent, withMembers);
    try { await client.login(process.env.TOKEN); return; }
    catch (e) {
      client.destroy();
      if (/disallowed intents/i.test(e.message) && (withContent || withMembers)) {
        console.warn(`[intents] غير مفعّل في البورتال، أجرب بدونه (Message Content: ${withContent ? 'ON' : 'OFF'}، Server Members: ${withMembers ? 'ON' : 'OFF'}). فعّلهم من Developer Portal ← Bot ← Privileged Gateway Intents.`);
        continue;
      }
      throw e;
    }
  }
}

process.on('uncaughtException', e => console.error('[crash]', e));
// لو البوت علّق أكثر من ثانيتين ينكتب في الكونسول
let tick = Date.now();
setInterval(() => { const lag = Date.now() - tick - 1000; if (lag > 2000) console.warn(`[lag] البوت علّق ${Math.round(lag / 1000)} ثانية`); tick = Date.now(); }, 1000).unref();
process.on('unhandledRejection', e => console.error('[unhandled]', e));
process.on('SIGTERM', () => process.exit(0));
setTimeout(() => {
  if (dashStarted) return;
  console.warn('[login] البوت ما اتصل بديسكورد بعد دقيقة');
  if (state.startsWith('البوت يحاول')) state = 'مر أكثر من دقيقة والبوت ما اتصل بديسكورد. غالباً ديسكورد حاظر آيبي الاستضافة مؤقتاً. شوف الـ Logs.';
}, 60000).unref();
main().catch(e => {
  console.error('[login]', e.message);
  state = !process.env.TOKEN ? 'ما فيه TOKEN. حطه في Render ← Environment.' : `فشل الدخول لديسكورد: ${e.message}`;
  setTimeout(() => process.exit(1), 5 * 60000);   // تبقى الصفحة تعرض السبب، وبعدين يعيد المحاولة
});
