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
const host = require('./src/system')('host');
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
const tickets = require('./src/community')('tickets');
const promo = require('./src/economy')('promo');
const ranks = require('./src/economy')('ranks');
const dashboard = require('./src/system')('dashboard');
const police = require('./src/system')('mount');

const PORT = parseInt(process.env.PORT) || 3000;
let dashStarted = false;
const BASE = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildInvites, GatewayIntentBits.GuildMessageReactions, GatewayIntentBits.GuildModeration];

function makeClient(withContent, withMembers = false) {
  const client = new Client({ intents: [...BASE, ...(withContent ? [GatewayIntentBits.MessageContent] : []), ...(withMembers ? [GatewayIntentBits.GuildMembers] : [])], partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.User, Partials.GuildMember] });

  voice.start(client); social.start(client); eco.start(client); top.start(client); shop.start(client); jail.start(client); tickets.start(client); promo.start(client); ranks.start(client);
  const pol = police.mount(client, { auth: dashboard.polAuth });
  client.pol = pol;

  client.once(Events.ClientReady, async () => {
    console.log(`Teem Leo online as ${client.user.tag} (Message Content: ${withContent ? 'ON' : 'OFF'})`);
    await owner.load(client);
    status.applySaved(client);
    await icons.ensure(client);
    await commands.register(client).catch(e => console.error('[commands]', e.message));
    host.autostart();
    backup.start(client);
    if (!dashStarted) { dashStarted = true; dashboard.start(client, PORT); }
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
      if (i.isAutocomplete()) return await host.autocomplete(i);
      if (i.isChatInputCommand()) return await commands.run(i);
      if (await pol.interaction(i)) return;
      const id = i.customId || '';
      if (id.startsWith('v:')) return await voice.handle(i);
      if (id.startsWith('a:')) return await apply.handle(i);
      if (id.startsWith('r:')) return await reports.handle(i);
      if (id.startsWith('k:')) return await sticky.handle(i);
      if (id.startsWith('m:')) return await servermap.handle(i);
      if (id.startsWith('h:')) return await host.handle(i);
      if (id.startsWith('e:')) return await eco.handle(i);
      if (id.startsWith('t:')) return await top.handle(i, client);
      if (id.startsWith('sh:')) return await shop.handle(i);
      if (id.startsWith('ar:')) return await autoreply.handle(i);
      if (id.startsWith('hp:')) return await help.handle(i);
      if (id.startsWith('tk:')) return await tickets.handle(i);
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

process.on('unhandledRejection', e => console.error('[unhandled]', e));
process.on('SIGTERM', () => process.exit(0));
main().catch(e => { console.error('[login]', e.message); process.exit(1); });
