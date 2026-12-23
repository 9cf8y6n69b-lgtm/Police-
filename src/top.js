// رسالة التوب: صورة (متحركة) + أزرار (ستريك / فويس / شات / نقاط) + تفاعلي
// الإرسال: /top send (أو /eco top) أو النصي: -top / -توب
const { AttachmentBuilder } = require('discord.js');
const eco = require('./eco');
const cards = require('./cards');
const ui = require('./ui');
const { E } = require('./icons');
const { BRAND } = require('./config');

const names = new Map();
async function who(client, guild, uid) {
  const k = guild.id + uid, c = names.get(k);
  if (c && Date.now() - c.t < 600000) return c;
  let name = 'Unknown', avatar = null;
  try { const m = await guild.members.fetch(uid); name = m.displayName; avatar = m.displayAvatarURL({ extension: 'png', size: 128 }); }
  catch { try { const u = await client.users.fetch(uid); name = u.globalName || u.username; avatar = u.displayAvatarURL({ extension: 'png', size: 128 }); } catch { /* مجهول */ } }
  const v = { name, avatar, t: Date.now() };
  names.set(k, v); return v;
}

const num = n => Number(n || 0).toLocaleString('en');
// كل قسم: عنوان + 3 أعمدة (الأول هو المقياس اللي يترتب عليه)
const CATS = {
  points: { title: 'TOP 10 POINTS', sub: 'Points Leaderboard', ar: 'أعلى النقاط', cols: ['POINTS', 'STREAK', 'VOICE'], stats: u => [num(u.points), `${u.streak}d`, eco.fmtVoice(u.voiceMs)] },
  voice: { title: 'TOP 10 VOICE', sub: 'Voice Activity Leaderboard', ar: 'أكثر وقت في الفويس', cols: ['VOICE TIME', 'MESSAGES', 'POINTS'], stats: u => [eco.fmtVoice(u.voiceMs), num(u.msgs), num(u.points)], live: true },
  chat: { title: 'TOP 10 CHAT', sub: 'Chat Activity Leaderboard', ar: 'أكثر تفاعل بالشات', cols: ['MESSAGES', 'POINTS', 'VOICE'], stats: u => [num(u.msgs), num(u.points), eco.fmtVoice(u.voiceMs)] },
  streak: { title: 'TOP 10 STREAK', sub: 'Streak Leaderboard', ar: 'أعلى ستريك', cols: ['STREAK', 'BEST', 'POINTS'], stats: u => [`${u.streak} days`, `${u.best} days`, num(u.points)] },
};

// موسمي: يظهر فقط وقت الأعياد (توقيت الرياض)
function season() {
  const d = new Date(Date.now() + 3 * 3600e3), m = d.getUTCMonth() + 1, day = d.getUTCDate();
  if (m === 12 && day >= 15) return 'MERRY CHRISTMAS';
  if (m === 1 && day <= 3) return 'HAPPY NEW YEAR';
  return '';
}

async function render(client, guild, cat, animated, live = false) {
  const C = CATS[cat], list = eco.top(guild.id, cat, 10), best = list[0]?.v || 1;
  const rows = await Promise.all(list.map(async r => {
    const w = await who(client, guild, r.uid), u = eco.U(guild.id, r.uid);
    return {
      name: w.name, avatar: w.avatar, pct: Math.max(1, Math.round((r.v / best) * 100)),
      live: !!(C.live && guild.voiceStates.cache.get(r.uid)?.channelId),
      stats: C.stats(u).map(value => ({ value })),
    };
  }));
  return cards.topCard({ title: C.title, subtitle: `${C.sub} • ${BRAND}`, rows, cols: C.cols, season: season(), note: live ? 'Updates every 2 min' : BRAND }, { animated });
}

function payload(img, withFooter = true) {
  const name = `top.${img.ext}`;
  const c = ui.box({
    image: `attachment://${name}`,
    rows: [ui.row(
      ui.btn('t:streak', 'ستريك', 'flame'), ui.btn('t:voice', 'فويس', 'speaker'), ui.btn('t:chat', 'شات', 'chat'),
      ui.btn('t:points', 'نقاط', 'coin'), ui.btn('t:me', 'تفاعلي', 'trophy'),
    )],
    footer: withFooter ? `${BRAND} • يتحدث كل دقيقتين` : BRAND,
  });
  return ui.msg(c, { files: [new AttachmentBuilder(img.buffer, { name })] });
}

// إرسال رسالة التوب (تتحدث تلقائياً). لو كان فيه رسالة قديمة تنحذف.
async function publish(client, guild, channel, cat = 'points') {
  if (!CATS[cat]) cat = 'points';
  const g = eco.G(guild.id);
  if (g.topMsg) { const oc = await guild.channels.fetch(g.topMsg.c).catch(() => null); await oc?.messages.delete(g.topMsg.m).catch(() => {}); }
  const img = await render(client, guild, cat, true, true);
  const m = await channel.send(payload(img));
  g.topMsg = { c: channel.id, m: m.id }; g.topCat = cat; eco.touch();
  return m;
}

async function refreshAll(client) {
  for (const guild of client.guilds.cache.values()) {
    const g = eco.G(guild.id); if (!g.topMsg) continue;
    try {
      const ch = await guild.channels.fetch(g.topMsg.c); const msg = await ch.messages.fetch(g.topMsg.m);
      const img = await render(client, guild, g.topCat || 'points', true, true);
      await msg.edit({ ...payload(img), attachments: [] });
    } catch (e) { console.error('[top]', e.message); }
  }
}

function start(client) {
  client.once('ready', () => { setInterval(() => refreshAll(client), 120000); });
}

async function handle(i, client) {
  const cat = i.customId.split(':')[1];
  if (cat === 'me') return i.reply(eco.profilePayload(i.guildId, i.user.id, i.member?.displayName));
  if (!CATS[cat]) return;
  await i.reply(ui.msg(ui.box({ body: `${E('clock')} جاري تجهيز ${CATS[cat].ar}...` }), { eph: true }));
  try {
    const img = await render(client, i.guild, cat, false);
    await i.editReply(payload(img, false));
  } catch (e) { await i.editReply(ui.msg(ui.box({ body: `${E('cross')} ${e.message}` }))); }
}

module.exports = { publish, start, handle, CATS };
