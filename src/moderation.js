// moderation: modactions, bans, jail, punish, reports, msglog, logs, lockdown, plogs
// الاستخدام: require('./moderation')('اسم القسم')
const $c = {}, $f = {};
function $load(n) {
  if (!$c[n]) { const module = $c[n] = { exports: {} }; $f[n](module); }
  return $c[n].exports;
}
module.exports = $load;

/* ================= modactions ================= */
$f.modactions = module => {
// باند / طرد / تايم أوت / تحذير (مع رتبة) + لوق للإدارة. تستخدمه أوامر السلاش وأوامر البريفكس
const { PermissionFlagsBits: P } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { sendLog } = require('./core')('logsend');
const bans = $load('bans');
const punish = $load('punish');

const M = gid => { const g = db.guild(gid); g.mod ||= {}; g.mod.cases ||= 0; g.mod.warns ||= {}; g.mod.warnRoles ||= []; return g.mod; };
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const outranks = (guild, mod, target) => mod.id === guild.ownerId || mod.roles.highest.position > target.roles.highest.position;
const MAX_TO = 28 * 864e5;

async function caseLog(guild, { title, icon, mod, targetId, reason, extra = [], kind, ms, link, pextra }) {
  const m = M(guild.id); const id = ++m.cases; db.save();
  if (kind) punish.post(guild, { kind, mod, targetId, reason, ms, link, extra: pextra });
  await sendLog(guild, 'mod', ui.msg(ui.box({
    title: `${E(icon)} ${title} #${id}`,
    body: [`**العضو:** <@${targetId}> (\`${targetId}\`)`, `**المشرف:** <@${mod.id}>`, `**السبب:** ${cut(reason || 'بدون سبب', 500)}`, ...extra.filter(Boolean), `**الوقت:** <t:${Math.floor(Date.now() / 1000)}:F>`].join('\n'),
    footer: BRAND,
  })));
  return id;
}
const dmUser = (client, id, title, body) => client.users.fetch(id).then(u => u.send(ui.msg(ui.box({ title, body, footer: BRAND }))).catch(() => {})).catch(() => {});

async function ban(guild, mod, userId, reason, days = 0, link) {
  const tm = await guild.members.fetch(userId).catch(() => null);
  if (tm && (tm.id === guild.ownerId || !outranks(guild, mod, tm) || !tm.bannable)) throw new Error('ما أقدر أبند هذا العضو (رتبته أعلى أو مثل رتبتك).');
  await dmUser(guild.client, userId, `${E('hammer')} تم حظرك`, `تم حظرك من **${guild.name}**.\n**السبب:** ${reason || 'بدون سبب'}`);
  await guild.members.ban(userId, { reason: `${mod.user.tag}: ${reason || '-'}`, deleteMessageSeconds: Math.min(Math.max(days, 0), 7) * 86400 });
  const id = await caseLog(guild, { title: 'باند', icon: 'hammer', kind: 'ban', link, pextra: days ? [`**حذف رسائل :** ${days} يوم`] : [], mod, targetId: userId, reason, extra: [days ? `**حذف رسائل:** ${days} يوم` : ''] });
  return `تم باند <@${userId}> (قضية #${id})`;
}
async function unban(guild, mod, userId, reason, link) {
  await guild.bans.remove(userId, `${mod.user.tag}: ${reason || '-'}`).catch(() => { throw new Error('هذا العضو مو محظور.'); });
  const id = await caseLog(guild, { title: 'فك باند', icon: 'unblock', kind: 'unban', link, mod, targetId: userId, reason });
  return `تم فك الباند عن <@${userId}> (قضية #${id})`;
}
async function kick(guild, mod, member, reason, link) {
  if (member.id === guild.ownerId || !outranks(guild, mod, member) || !member.kickable) throw new Error('ما أقدر أطرد هذا العضو.');
  await dmUser(guild.client, member.id, `${E('kick')} تم طردك`, `تم طردك من **${guild.name}**.\n**السبب:** ${reason || 'بدون سبب'}`);
  await member.kick(`${mod.user.tag}: ${reason || '-'}`);
  const id = await caseLog(guild, { title: 'طرد', icon: 'kick', kind: 'kick', link, mod, targetId: member.id, reason });
  return `تم طرد <@${member.id}> (قضية #${id})`;
}
async function timeout(guild, mod, member, ms, reason, link) {
  if (!ms || ms > MAX_TO) throw new Error('المدة لازم تكون بين دقيقة و 28 يوم.');
  if (member.id === guild.ownerId || !outranks(guild, mod, member) || !member.moderatable) throw new Error('ما أقدر أعطي هذا العضو تايم أوت.');
  await member.timeout(ms, `${mod.user.tag}: ${reason || '-'}`);
  await dmUser(guild.client, member.id, `${E('clock')} تايم أوت`, `أخذت تايم أوت في **${guild.name}** لمدة <t:${Math.floor((Date.now() + ms) / 1000)}:R>.\n**السبب:** ${reason || 'بدون سبب'}`);
  const id = await caseLog(guild, { title: 'تايم أوت', icon: 'clock', kind: 'timeout', ms, link, mod, targetId: member.id, reason, extra: [`**ينتهي:** <t:${Math.floor((Date.now() + ms) / 1000)}:R>`] });
  return `تم تايم أوت <@${member.id}> (قضية #${id})`;
}
async function untimeout(guild, mod, member, reason, link) {
  await member.timeout(null, `${mod.user.tag}: ${reason || '-'}`);
  const id = await caseLog(guild, { title: 'فك تايم أوت', icon: 'unmute', kind: 'untimeout', link, mod, targetId: member.id, reason });
  return `تم فك التايم أوت عن <@${member.id}> (قضية #${id})`;
}
async function warn(guild, mod, member, reason, link) {
  if (member.user.bot) throw new Error('ما تقدر تحذر بوت.');
  const m = M(guild.id), list = (m.warns[member.id] ||= []);
  list.push({ by: mod.id, reason: reason || 'بدون سبب', at: Date.now() }); db.save();
  const n = list.length, roles = m.warnRoles;
  let rid = null;
  if (roles.length) {
    rid = roles[Math.min(n, roles.length) - 1];
    const rm = roles.filter(r => r !== rid && member.roles.cache.has(r));
    if (rm.length) await member.roles.remove(rm).catch(() => {});
    await member.roles.add(rid).catch(() => {});
  }
  await dmUser(guild.client, member.id, `${E('alert')} تحذير`, `وصلك تحذير في **${guild.name}**.\n**السبب:** ${reason || 'بدون سبب'}\n**عدد تحذيراتك:** ${n}`);
  const id = await caseLog(guild, { title: 'تحذير', icon: 'alert', kind: 'warn', link, pextra: [`**عدد التحذيرات :** ${n}`, rid ? `**الرتبة :** <@&${rid}>` : ''], mod, targetId: member.id, reason, extra: [`**عدد التحذيرات:** ${n}`, rid ? `**الرتبة:** <@&${rid}>` : ''] });
  return `تم تحذير <@${member.id}> (التحذير رقم ${n}${rid ? `، رتبة <@&${rid}>` : ''}) — قضية #${id}`;
}
function warns(guild, userId) {
  const list = M(guild.id).warns[userId] || [];
  return list.length ? list.slice(-10).map((w, k) => `**${k + 1}.** <t:${Math.floor(w.at / 1000)}:d> — ${cut(w.reason, 100)} (بواسطة <@${w.by}>)`).join('\n') : 'ما عليه تحذيرات.';
}
async function clearWarns(guild, member) {
  const m = M(guild.id); delete m.warns[member.id]; db.save();
  if (m.warnRoles.length) await member.roles.remove(m.warnRoles).catch(() => {});
}

/* ---------- أوامر السلاش ---------- */
async function slash(i) {
  const name = i.commandName, g = i.guild, mod = i.member, link = i.channel?.url;
  const out = (t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` })));
  try {
    if (name === 'ban') return out(await ban(g, mod, i.options.getUser('user').id, i.options.getString('reason'), i.options.getInteger('delete_days') || 0, link));
    if (name === 'unban') return out(await unban(g, mod, i.options.getString('user_id').trim(), i.options.getString('reason'), link));
    const m = i.options.getMember('user');
    if (['kick', 'timeout', 'untimeout', 'warn'].includes(name) && !m) return out('العضو مو موجود بالسيرفر.', false);
    if (name === 'kick') return out(await kick(g, mod, m, i.options.getString('reason'), link));
    if (name === 'timeout') return out(await timeout(g, mod, m, bans.parse(i.options.getString('duration')), i.options.getString('reason'), link));
    if (name === 'untimeout') return out(await untimeout(g, mod, m, i.options.getString('reason'), link));
    if (name === 'warn') return out(await warn(g, mod, m, i.options.getString('reason'), link));
    if (name === 'warns') return i.reply(ui.msg(ui.box({ title: 'التحذيرات', body: warns(g, i.options.getUser('user').id), footer: BRAND }), { eph: true }));
    if (name === 'mod') {
      const sub = i.options.getSubcommand();
      if (sub === 'warn-roles') {
        M(g.id).warnRoles = ['level1', 'level2', 'level3'].map(k => i.options.getRole(k)?.id).filter(Boolean); db.save();
        return out(`رتب التحذيرات: ${M(g.id).warnRoles.map(r => `<@&${r}>`).join(' ← ') || '—'}`);
      }
      if (sub === 'clear-warns') { const t = i.options.getMember('user'); if (!t) return out('العضو مو موجود.', false); await clearWarns(g, t); return out(`تم مسح تحذيرات <@${t.id}>.`); }
    }
  } catch (e) {
    const p = ui.msg(ui.box({ body: `${E('cross')} ${e.message}` }), { eph: true });
    return i.replied || i.deferred ? i.followUp(p) : i.reply(p);
  }
}

module.exports = { ban, unban, kick, timeout, untimeout, warn, warns, clearWarns, slash, M, P };
};

/* ================= bans ================= */
$f.bans = module => {
// باند / تايم أوت من إنشاء الرومات المؤقتة
const db = require('./core')('db');
const MAX = 365 * 864e5;

function active(g, uid) {
  const b = g.voice.bans?.[uid];
  if (!b) return null;
  if (b.until && b.until < Date.now()) { delete g.voice.bans[uid]; db.save(); return null; }
  return b;
}
function add(g, uid, { until = null, reason = '', by }) {
  (g.voice.bans ||= {})[uid] = { until, reason, by, at: Date.now() };
  db.save();
}
function remove(g, uid) {
  const had = !!g.voice.bans?.[uid];
  if (had) { delete g.voice.bans[uid]; db.save(); }
  return had;
}
// يرجع: ms للمدة، 0 = دائم، NaN = غير صحيح
function parse(s) {
  s = String(s || '').trim().toLowerCase();
  if (!s || ['perm', 'permanent', 'forever', 'دائم'].includes(s)) return 0;
  const m = s.match(/^(\d+)\s*(m|h|d|w)$/);
  if (!m) return NaN;
  return Math.min(+m[1] * { m: 6e4, h: 36e5, d: 864e5, w: 6048e5 }[m[2]], MAX);
}
const when = b => (b.until ? `ينتهي <t:${Math.floor(b.until / 1000)}:R>` : 'دائم');

module.exports = { active, add, remove, parse, when };
};

/* ================= jail ================= */
$f.jail = module => {
// نظام السجن: رتبة سجين + إخفاء كل الرومات + قرآن + عداد متحرك + سجن تلقائي للمخالفين
const { AttachmentBuilder, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const bans = $load('bans');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { sendLog } = require('./core')('logsend');
const punish = $load('punish');
const { roomCard } = require('./core')('cards');

let V = null;
try { V = require('@discordjs/voice'); try { process.env.FFMPEG_PATH ||= require('ffmpeg-static'); } catch { /* اختياري */ } } catch { console.warn('[jail] @discordjs/voice غير مثبت — القرآن معطّل'); }

const J = gid => {
  const g = db.guild(gid); g.jail ||= {}; const j = g.jail;
  j.prisoners ||= {}; j.offenses ||= {}; j.immune ||= []; j.keep ||= [];
  j.durations ||= ['30m', '2h', '6h', '1d']; j.quran ||= 'https://server8.mp3quran.net/afs/'; j.history ||= {};
  return j;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
  return [d && `${d}ي`, h && `${h}س`, m && `${m}د`, (!d && !h) && `${sec}ث`].filter(Boolean).join(' ') || '0ث';
}

/* ---------- القرآن ---------- */
const SURAHS = [2, 18, 36, 55, 56, 67, 78, 1];
const quran = new Map();
const quranUrl = (j, n) => `${j.quran.replace(/\/?$/, '/')}${String(n).padStart(3, '0')}.mp3`;

function playNext(guild, st) {
  const j = J(guild.id);
  try { st.player.play(V.createAudioResource(quranUrl(j, SURAHS[st.idx++ % SURAHS.length]))); }
  catch (e) { console.error('[quran]', e.message); }
}
async function ensureQuran(guild) {
  if (!V) return;
  const j = J(guild.id); if (!j.voiceId) return;
  const ch = guild.channels.cache.get(j.voiceId); if (!ch) return;
  let st = quran.get(guild.id);
  if (!st) {
    const player = V.createAudioPlayer();
    st = { player, idx: 0 }; quran.set(guild.id, st);
    player.on(V.AudioPlayerStatus.Idle, () => playNext(guild, st));
    player.on('error', e => { console.error('[quran]', e.message); setTimeout(() => playNext(guild, st), 3000); });
  }
  const cur = V.getVoiceConnection(guild.id);
  if (cur && cur.joinConfig.channelId === ch.id) return;
  const conn = V.joinVoiceChannel({ channelId: ch.id, guildId: guild.id, adapterCreator: guild.voiceAdapterCreator, selfDeaf: false });
  conn.subscribe(st.player);
  conn.on(V.VoiceConnectionStatus.Disconnected, async () => {
    try { await Promise.race([V.entersState(conn, V.VoiceConnectionStatus.Signalling, 5000), V.entersState(conn, V.VoiceConnectionStatus.Connecting, 5000)]); }
    catch { conn.destroy(); setTimeout(() => ensureQuran(guild), 5000); }
  });
  playNext(guild, st);
  syncPlayer(guild);
}
function syncPlayer(guild) {
  const st = quran.get(guild.id), j = J(guild.id), ch = guild.channels.cache.get(j.voiceId);
  if (!st || !ch) return;
  const humans = ch.members.filter(m => !m.user.bot).size;
  if (humans > 0) st.player.unpause(); else st.player.pause();
}

/* ---------- الإعداد ---------- */
async function applyOverwrites(guild, role) {
  const j = J(guild.id); let n = 0;
  for (const ch of guild.channels.cache.values()) {
    if ([j.categoryId, j.voiceId, j.textId].includes(ch.id)) continue;
    if (ch.isThread?.()) continue;
    await ch.permissionOverwrites.edit(role, { ViewChannel: false }).catch(() => {});
    n++; await sleep(350);
  }
  return n;
}

async function setup(guild) {
  const j = J(guild.id);
  const role = j.roleId && guild.roles.cache.get(j.roleId) || await guild.roles.create({ name: 'سجين', color: 0x6b7280, permissions: [], reason: 'Jail setup' });
  j.roleId = role.id;
  const hide = [{ id: guild.id, deny: [P.ViewChannel] }];
  const cat = j.categoryId && guild.channels.cache.get(j.categoryId) || await guild.channels.create({
    name: 'السجن', type: ChannelType.GuildCategory,
    permissionOverwrites: [...hide, { id: role.id, allow: [P.ViewChannel] }],
  });
  j.categoryId = cat.id;
  const voice = j.voiceId && guild.channels.cache.get(j.voiceId) || await guild.channels.create({
    name: 'روم السجن', type: ChannelType.GuildVoice, parent: cat.id,
    permissionOverwrites: [...hide, { id: role.id, allow: [P.ViewChannel, P.Connect], deny: [P.Speak, P.Stream] }],
  });
  j.voiceId = voice.id;
  const text = j.textId && guild.channels.cache.get(j.textId) || await guild.channels.create({
    name: 'تعليمات-السجن', type: ChannelType.GuildText, parent: cat.id,
    permissionOverwrites: [...hide, { id: role.id, allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages] }],
  });
  j.textId = text.id; db.save();
  ensureQuran(guild);
  const total = guild.channels.cache.size;
  applyOverwrites(guild, role).then(n => text.send(`تم تطبيق إخفاء الرومات عن رتبة السجين على ${n} روم.`).catch(() => {})).catch(() => {});
  return { role, voice, text, total };
}
async function onChannelCreate(ch) {
  const j = J(ch.guild.id);
  if (!j.roleId || [j.categoryId, j.voiceId, j.textId].includes(ch.id) || ch.isThread?.()) return;
  await ch.permissionOverwrites.edit(j.roleId, { ViewChannel: false }).catch(() => {});
}

/* ---------- رسالة السجين (عداد متحرك بـ <t:R>) ---------- */
async function postMsg(guild, uid, p, first = false) {
  const j = J(guild.id), ch = guild.channels.cache.get(j.textId); if (!ch) return;
  const end = Math.floor((Date.now() + p.remaining) / 1000);
  const state = p.done ? `${E('check')} **تم الإفراج**`
    : p.running ? `${E('live')} **العداد شغّال** — ينتهي <t:${end}:R>`
      : `${E('clock')} **العداد متوقف** — المتبقي ${fmt(p.remaining)}\nادخل <#${j.voiceId}> وافتح السماعة عشان يكمل.`;
  const c = ui.box({
    title: `${E('lock')} سجن`,
    body: [
      `**المسجون:** <@${uid}>`, `**السبب:** ${p.reason}`, `**المدة الكلية:** ${fmt(p.total)}`, `**بواسطة:** <@${p.by}>`, '', state, '',
      '### تعليمات',
      `• ادخل روم السجن <#${j.voiceId}> واسمع القرآن.`,
      '• **لا تسوي دفن (Deafen) ولا تطلع من الروم**، لأن لو سويت دفن أو طلعت يوقف العداد.',
      '• المدة ما تنقص إلا وأنت **داخل الروم وبدون دفن**.',
    ].join('\n'),
    footer: BRAND,
  });
  const payload = ui.msg(c, { pre: `<@${uid}>` });
  let msg = p.msgId && await ch.messages.fetch(p.msgId).catch(() => null);
  if (msg) await msg.edit(payload).catch(() => {});
  else { msg = await ch.send({ ...payload, allowedMentions: { users: [uid] } }).catch(() => null); if (msg) { p.msgId = msg.id; db.save(); } }
}

/* ---------- العداد ---------- */
let ticks = 0;
async function tick(guild) {
  const j = J(guild.id); if (!j.voiceId) return;
  const now = Date.now();
  for (const [uid, p] of Object.entries(j.prisoners)) {
    const vs = guild.voiceStates.cache.get(uid);
    const inRoom = !!vs && vs.channelId === j.voiceId && !vs.selfDeaf && !vs.serverDeaf;
    const dt = p.lastTick ? now - p.lastTick : 0; p.lastTick = now;
    if (p.running && dt > 0) p.remaining -= Math.min(dt, 15000);
    const changed = p.running !== inRoom; p.running = inRoom;
    if (p.remaining <= 0) { await release(guild, uid, { by: guild.client.user.id, reason: 'انتهت المدة' }).catch(e => console.error('[jail]', e.message)); continue; }
    if (changed) { await postMsg(guild, uid, p); db.save(); }
  }
}

/* ---------- سجن / إفراج ---------- */
async function jail(guild, target, { ms, reason, by }) {
  const j = J(guild.id);
  if (!j.roleId || !j.voiceId || !j.textId) throw new Error('نظام السجن غير مفعّل. استخدم /jail setup');
  const me = await guild.members.fetchMe();
  if (target.id === guild.ownerId || target.permissions.has(P.Administrator)) throw new Error('ما يمدي تسجن أدمن أو صاحب السيرفر.');
  if (j.immune.some(r => target.roles.cache.has(r))) throw new Error('هذا العضو مستثنى من السجن.');
  if (target.roles.highest.position >= me.roles.highest.position) throw new Error('رتبة العضو أعلى من رتبة البوت.');
  const old = j.prisoners[target.id];
  const botTop = me.roles.highest.position;
  const saved = old ? old.roles : target.roles.cache.filter(r => r.id !== guild.id && r.id !== j.roleId && !r.managed && r.position < botTop).map(r => r.id);
  const stay = target.roles.cache.filter(r => r.id !== guild.id && (r.managed || r.position >= botTop || j.keep.includes(r.id))).map(r => r.id);
  await target.roles.set([...new Set([...stay, j.roleId])], `Jail: ${reason}`);
  const p = { roles: saved, remaining: ms, total: ms, reason, by, at: Date.now(), lastTick: Date.now(), running: false, msgId: old?.msgId || null };
  j.prisoners[target.id] = p;
  (j.history[target.id] ||= []).push({ at: Date.now(), ms, reason, by }); db.save();
  if (target.voice.channelId) await target.voice.setChannel(j.voiceId).catch(() => {});
  await postMsg(guild, target.id, p, true);
  ensureQuran(guild);
  punish.post(guild, { kind: 'jail', mod: by, targetId: target.id, reason, ms });
  sendLog(guild, 'jail', ui.msg(ui.box({
    title: `${E('lock')} تم سجن عضو`,
    body: `**العضو:** <@${target.id}>\n**المدة:** ${fmt(ms)}\n**السبب:** ${reason}\n**بواسطة:** <@${by}>\n**الرتب المسحوبة:** ${saved.map(r => `<@&${r}>`).join(' ') || '—'}`,
    footer: BRAND,
  })));
  return p;
}

async function release(guild, uid, { by, reason }) {
  const j = J(guild.id), p = j.prisoners[uid]; if (!p) throw new Error('هذا العضو مو مسجون.');
  delete j.prisoners[uid]; db.save();
  const m = await guild.members.fetch(uid).catch(() => null);
  if (m) {
    const cur = m.roles.cache.filter(r => r.id !== guild.id && r.id !== j.roleId).map(r => r.id);
    const back = p.roles.filter(id => guild.roles.cache.has(id));
    await m.roles.set([...new Set([...cur, ...back])], `Release: ${reason}`).catch(e => console.error('[jail]', e.message));
    m.send(ui.msg(ui.box({ title: `${E('check')} تم الإفراج عنك`, body: `تم الإفراج عنك في **${guild.name}**. ${reason}`, footer: BRAND }))).catch(() => {});
  }
  p.done = true; p.running = false; await postMsg(guild, uid, p);
  punish.post(guild, { kind: 'release', mod: by, targetId: uid, reason });
  sendLog(guild, 'jail', ui.msg(ui.box({ title: `${E('unlock')} إفراج`, body: `**العضو:** <@${uid}>\n**السبب:** ${reason}\n**بواسطة:** <@${by}>`, footer: BRAND })));
}

/* ---------- المخالفات التلقائية ---------- */
async function violation(guild, { executor, victim, action, room, revert }) {
  try {
    const g = db.guild(guild.id), r = g.voice.rooms[room.id];
    if (!r || !executor || executor.bot || executor.id === victim.id) return;
    if (executor.id === r.owner || r.trusted.includes(executor.id)) return;
    const j = J(guild.id); if (!j.roleId) return;
    const em = await guild.members.fetch(executor.id).catch(() => null); if (!em) return;
    if (em.permissions.has(P.Administrator) || j.immune.some(x => em.roles.cache.has(x))) return;
    try { await revert?.(); } catch { /* ما قدرنا نتراجع */ }
    const n = (j.offenses[executor.id] = (j.offenses[executor.id] || 0) + 1); db.save();
    const ms = bans.parse(j.durations[Math.min(n, j.durations.length) - 1]) || 1800000;
    let p = null, err = null;
    try { p = await jail(guild, em, { ms, reason: `مخالفة: ${action} في روم مؤقت مو لك`, by: guild.client.user.id }); } catch (e) { err = e.message; }
    const png = await roomCard({
      name: room.name, createdAt: room.createdTimestamp, status: `${action} (reverted)`, statusIcon: 'alert',
      members: [...room.members.values()].map(m => ({ name: m.displayName, avatar: m.displayAvatarURL({ extension: 'png', size: 64 }), muted: m.voice.mute || m.voice.selfMute, deafened: m.voice.deaf || m.voice.selfDeaf, highlight: m.id === victim.id })),
    }).catch(() => null);
    const c = ui.box({
      title: `${E('alert')} رصد إشراف صوتي غير مصرّح`,
      body: [
        'حادثة إساءة استخدام صلاحيات تم رصدها وتفعيل الاستجابة الأمنية.', '',
        `**المنفّذ:** <@${executor.id}> (\`${executor.id}\`)`, `**الضحية:** <@${victim.id}> (\`${victim.id}\`)`,
        `**الإجراء:** ${action} (تم التراجع)`, `**الروم:** <#${room.id}>`, `**الوقت:** <t:${Math.floor(Date.now() / 1000)}:F>`,
        `**المخالفة رقم:** ${n}`, err ? `**السجن:** تعذر — ${err}` : `**مدة السجن:** ${fmt(ms)}`,
        `**الرتب المسحوبة:** ${p?.roles.map(x => `<@&${x}>`).join(' ') || '—'}`,
        `**رتب محتفظ بها:** ${j.keep.map(x => `<@&${x}>`).join(' ') || '—'}`,
      ].join('\n'),
      image: png ? 'attachment://v.png' : undefined, footer: BRAND,
    });
    await sendLog(guild, 'violation', ui.msg(c, png ? { files: [new AttachmentBuilder(png, { name: 'v.png' })] } : {}));
  } catch (e) { console.error('[guard]', e.message); }
}

/* ---------- أحداث ---------- */
function onVoice(o, n) {
  const guild = n.guild || o.guild, j = J(guild.id);
  if (!j.voiceId) return;
  if (o.channelId === j.voiceId || n.channelId === j.voiceId) syncPlayer(guild);
  if (j.prisoners[n.id]) tick(guild).catch(() => {});
}
function start(client) {
  client.once('ready', () => {
    for (const guild of client.guilds.cache.values()) ensureQuran(guild).catch(e => console.error('[quran]', e.message));
    setInterval(async () => {
      for (const guild of client.guilds.cache.values()) { await tick(guild).catch(() => {}); }
      if (++ticks % 12 === 0) db.save();
    }, 5000);
  });
}

/* ---------- الأوامر ---------- */
async function command(i) {
  const j = J(i.guildId), sub = i.options.getSubcommand();
  const say = (t, good = true, pub = false) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: !pub }));

  if (sub === 'setup') {
    await i.deferReply({ flags: ui.EPH });
    try { const r = await setup(i.guild); return i.editReply(`${E('check')} تم تجهيز السجن: ${r.voice} و ${r.text} ورتبة ${r.role}.\nجاري إخفاء الرومات عن رتبة السجين في الخلفية (ياخذ دقايق لو الروم كثير).`); }
    catch (e) { return i.editReply(`${E('cross')} ${e.message}`); }
  }
  if (sub === 'add') {
    const m = i.options.getMember('user'); if (!m) return say('العضو مو موجود بالسيرفر.', false);
    const ms = bans.parse(i.options.getString('duration'));
    if (!ms || Number.isNaN(ms)) return say('مدة غير صحيحة. مثال: `30m` أو `2h` أو `1d`.', false);
    try { await jail(i.guild, m, { ms, reason: i.options.getString('reason') || 'بدون سبب', by: i.user.id }); return say(`تم سجن <@${m.id}> لمدة **${fmt(ms)}**.`, true, true); }
    catch (e) { return say(e.message, false); }
  }
  if (sub === 'release') {
    const u = i.options.getUser('user');
    try { await release(i.guild, u.id, { by: i.user.id, reason: i.options.getString('reason') || 'إفراج يدوي' }); return say(`تم الإفراج عن <@${u.id}>.`, true, true); }
    catch (e) { return say(e.message, false); }
  }
  if (sub === 'list') {
    const t = Object.entries(j.prisoners).map(([uid, p]) => `<@${uid}> — ${p.running ? 'يعدّ' : 'متوقف'} • المتبقي ${fmt(p.remaining)} • ${p.reason}`).join('\n') || 'ما فيه سجناء.';
    return i.reply(ui.msg(ui.box({ title: 'السجناء', body: t.slice(0, 3500), footer: BRAND }), { eph: true }));
  }
  if (sub === 'history') {
    const u = i.options.getUser('user'), h = j.history[u.id] || [];
    return i.reply(ui.msg(ui.box({ title: `سوابق ${u.username}`, body: `مخالفات تلقائية: **${j.offenses[u.id] || 0}**\n` + (h.slice(-10).map(x => `<t:${Math.floor(x.at / 1000)}:d> • ${fmt(x.ms)} • ${x.reason}`).join('\n') || 'ما فيه سوابق.'), footer: BRAND }), { eph: true }));
  }
  if (sub === 'immune' || sub === 'keep') {
    const role = i.options.getRole('role'), arr = j[sub], rm = i.options.getBoolean('remove');
    if (rm) j[sub] = arr.filter(x => x !== role.id); else if (!arr.includes(role.id)) arr.push(role.id);
    db.save(); return say(`${sub === 'immune' ? 'المستثنين من السجن' : 'الرتب المحتفظ بها'}: ${j[sub].map(x => `<@&${x}>`).join(' ') || '—'}`);
  }
  if (sub === 'quran') { j.quran = i.options.getString('url'); db.save(); const st = quran.get(i.guildId); if (st) playNext(i.guild, st); return say('تم تحديث مصدر القرآن (رابط مجلد ملفات mp3 بأسماء 001.mp3 ...).'); }
  if (sub === 'durations') {
    const list = i.options.getString('list').split(/[,\s]+/).filter(Boolean);
    if (!list.length || list.some(x => !bans.parse(x) || Number.isNaN(bans.parse(x)))) return say('صيغة غير صحيحة. مثال: `30m,2h,6h,1d`', false);
    j.durations = list; db.save(); return say(`مدد المخالفات: ${list.join(' ← ')}`);
  }
}

module.exports = { start, onVoice, onChannelCreate, command, violation, jail, release, setup };
};

/* ================= punish ================= */
$f.punish = module => {
// كارد العقوبات (تحذير / تايم أوت / باند / طرد / سجن وفكها) في روم لوق "punish"
const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const cards = require('./core')('cards');
const { sendLog } = require('./core')('logsend');

const KINDS = {
  warn: ['تحذير', 0xd9a21b], timeout: ['تايم أوت', 0x4f5bd5], untimeout: ['فك تايم أوت', 0x3ba776],
  ban: ['باند', 0xd64545], unban: ['فك باند', 0x3ba776], kick: ['طرد', 0xe0782b], jail: ['سجن', 0x8a5bd6], release: ['إفراج', 0x3ba776],
};
// كل نوع له روم لحاله (punish_warn ...)، وإذا ما انحدد يروح للروم العام punish
const ROOM = { warn: 'warn', timeout: 'timeout', untimeout: 'timeout', ban: 'ban', unban: 'ban', kick: 'kick', jail: 'jail', release: 'jail' };
function dur(ms) {
  const s = Math.max(0, Math.round(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return [d && `${d} يوم`, h && `${h} ساعة`, m && `${m} دقيقة`].filter(Boolean).join(' و ') || `${s} ثانية`;
}

// kind, mod (id أو user أو member), targetId, reason, ms (للتايم/السجن), link, extra[] (أسطر إضافية)
async function post(guild, { kind, mod, targetId, reason, ms, link, extra = [] }) {
  try {
    const [title, color] = KINDS[kind]; const modId = mod?.id || mod;
    const mu = await guild.client.users.fetch(modId).catch(() => null);
    const timed = ms && (kind === 'timeout' || kind === 'jail');
    const lines = [
      `**إلى :** <@${targetId}>`,
      `**بواسطة :** <@${modId}>`,
      link ? `**الرسالة :** [اضغط هنا](${link})` : '',
      ...(kind === 'ban' ? ['**المدة :** دائم'] : []),
      ...(timed ? [`**المدة :** ${dur(ms)}`, `**ينتهي في :** <t:${Math.floor((Date.now() + ms) / 1000)}:f>`] : []),
      ...extra.filter(Boolean),
    ].filter(Boolean);
    const clean = String(reason || 'بدون سبب').replace(/`/g, "'").slice(0, 600);
    const file = new AttachmentBuilder(cards.punishIcon(kind), { name: 'p.png' });
    const e = new EmbedBuilder().setColor(color).setTitle(title)
      .setAuthor({ name: guild.name, iconURL: guild.iconURL() || undefined })
      .setDescription(`${lines.join('\n')}\n\`\`\`السبب : ${clean}\`\`\``)
      .setThumbnail('attachment://p.png')
      .setFooter({ text: mu?.username || 'النظام', iconURL: mu?.displayAvatarURL() }).setTimestamp();
    const g = require('./core')('db').guild(guild.id), own = `punish_${ROOM[kind]}`;
    await sendLog(guild, g.logs[own] ? own : 'punish', { embeds: [e], files: [file] });
  } catch (e) { console.error('[punish]', e.message); }
}

module.exports = { post, dur, KINDS };
};

/* ================= reports ================= */
$f.reports = module => {
const {
  ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, PermissionFlagsBits,
} = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const bans = $load('bans');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { roomCard } = require('./core')('cards');

const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const cool = new Map();
const eph = p => ({ ...p, flags: p.flags | ui.EPH });
const note = (t, good = true) => ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }));
const rid = () => Math.random().toString(36).slice(2, 8);

const canReview = (i, g) => i.memberPermissions.has(PermissionFlagsBits.ManageChannels) || (g.settings.reportRole && i.member.roles.cache.has(g.settings.reportRole));

async function dm(client, uid, title, body) {
  const u = await client.users.fetch(uid).catch(() => null);
  return u?.send(ui.msg(ui.box({ title, body, footer: BRAND }))).catch(() => {});
}

/* ---------- كرت البلاغ ---------- */
function card(rep) {
  const status = {
    open: 'قيد المراجعة',
    accepted: `مقبول — <@${rep.handler}>`,
    rejected: `مرفوض — <@${rep.handler}>`,
    closed: `مغلق — <@${rep.handler}>`,
  }[rep.status];
  const lines = [
    `**الروم:** <#${rep.roomId}> (\`${cut(rep.roomName, 40)}\`)`,
    `**المالك:** <@${rep.ownerId}>`,
    `**المبلّغ:** <@${rep.reporter}> • <t:${Math.floor(rep.createdAt / 1000)}:R>`,
    `**السالفة:**\n> ${cut(rep.reason, 500).replace(/\n/g, '\n> ')}`,
    `**الأعضاء وقت البلاغ:** ${rep.members.map(m => `<@${m.id}>`).join(' ').slice(0, 700) || '—'}`,
    `**الحالة:** ${status}`,
  ];
  if (rep.status === 'rejected') lines.push(`**سبب الرفض:** ${cut(rep.rejectReason || '—', 300)}`);
  if (rep.status === 'accepted') lines.push(`**الهدف المحدد للإجراءات:** <@${rep.target}>`);
  if (rep.actions.length) lines.push(`\n**الإجراءات:**\n${rep.actions.slice(-6).join('\n')}`);

  let rows = [];
  if (rep.status === 'open') {
    rows = [ui.row(ui.btn(`r:acc:${rep.id}`, 'قبول', 'check'), ui.btn(`r:rej:${rep.id}`, 'رفض', 'cross'))];
  } else if (rep.status === 'accepted') {
    const opts = rep.members.slice(0, 25).map(m => ({
      label: cut(m.name, 100), value: m.id, default: m.id === rep.target,
      ...(m.id === rep.ownerId ? { description: 'مالك الروم' } : {}),
    }));
    rows = [
      ui.row(
        ui.btn(`r:act:${rep.id}:view`, 'عرض الروم', 'show'), ui.btn(`r:act:${rep.id}:lock`, 'قفل الروم', 'lock'),
        ui.btn(`r:act:${rep.id}:rename`, 'إعادة الاسم', 'rename'), ui.btn(`r:act:${rep.id}:delete`, 'حذف الروم', 'trash'),
        ui.btn(`r:act:${rep.id}:warn`, 'تحذير المالك', 'alert'),
      ),
      new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`r:tgt:${rep.id}`).setPlaceholder('اختر العضو المستهدف').addOptions(opts)),
      ui.row(
        ui.btn(`r:act:${rep.id}:dc`, 'فصل العضو', 'kick'), ui.btn(`r:act:${rep.id}:ban`, 'باند الرومات', 'block'),
        ui.btn(`r:act:${rep.id}:timeout`, 'تايم أوت', 'bell'), ui.btn(`r:act:${rep.id}:unban`, 'فك الباند', 'unblock'),
        ui.btn(`r:act:${rep.id}:close`, 'إغلاق البلاغ', 'check'),
      ),
    ];
  }
  return ui.box({ title: `${E('alert')} بلاغ #${rep.id}`, body: lines.join('\n'), rows, footer: `${BRAND} • Report #${rep.id}` });
}
const refresh = (i, rep) => i.update(ui.msg(card(rep)));
const log = (rep, uid, icon, text) => { rep.actions.push(`${E(icon)} <@${uid}>: ${text}`); db.save(); };

/* ---------- إنشاء بلاغ (من العضو) ---------- */
async function start(i) {
  const g = db.guild(i.guildId);
  const room = i.member.voice?.channelId;
  if (!room || !g.voice.rooms[room]) return i.reply(eph(note('لازم تكون داخل روم مؤقت عشان تبلّغ. إذا كنت خارج أي روم ما تقدر ترسل بلاغ.', false)));
  if (!g.settings.reportChannel) return i.reply(eph(note('نظام البلاغات غير مفعّل. الإدارة تستخدم `/setup report`.', false)));
  if (Date.now() - (cool.get(i.user.id) || 0) < 120000) return i.reply(eph(note('انتظر شوي قبل ما ترسل بلاغ ثاني.', false)));
  if (Object.values(g.reports).some(r => r.reporter === i.user.id && r.roomId === room && r.status === 'open')) return i.reply(eph(note('عندك بلاغ مفتوح على هذا الروم.', false)));
  return i.showModal(new ModalBuilder().setCustomId(`r:newm:${room}`).setTitle('بلاغ على الروم').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('why').setLabel('وش السالفة؟').setPlaceholder('اكتب وش صار بالتفصيل...').setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(10).setMaxLength(500)),
  ));
}

async function submit(i, room) {
  const g = db.guild(i.guildId), r = g.voice.rooms[room], ch = i.guild.channels.cache.get(room);
  if (!r || !ch) return i.reply(eph(note('الروم ما عاد موجود.', false)));
  if (i.member.voice?.channelId !== room) return i.reply(eph(note('لازم تكون داخل الروم وقت إرسال البلاغ.', false)));
  const rc = await i.guild.channels.fetch(g.settings.reportChannel).catch(() => null);
  if (!rc) return i.reply(eph(note('روم البلاغات غير موجود، بلّغ الإدارة.', false)));

  const members = [...ch.members.values()].filter(m => !m.user.bot).map(m => ({ id: m.id, name: m.displayName }));
  if (!members.some(m => m.id === r.owner)) {
    const o = await i.guild.members.fetch(r.owner).catch(() => null);
    members.unshift({ id: r.owner, name: o?.displayName || 'Owner' });
  }
  const rep = {
    id: rid(), roomId: room, roomName: ch.name, ownerId: r.owner, reporter: i.user.id, reason: i.fields.getTextInputValue('why').trim(),
    members, status: 'open', target: r.owner, actions: [], createdAt: Date.now(),
  };
  const role = g.settings.reportRole;
  const sent = await rc.send({ ...ui.msg(card(rep), { pre: role ? `<@&${role}>` : undefined }), allowedMentions: { roles: role ? [role] : [] } });
  rep.msgId = sent.id; rep.channelId = rc.id;
  g.reports[rep.id] = rep; db.save();
  cool.set(i.user.id, Date.now());
  return i.reply(eph(note('تم إرسال بلاغك للإدارة، بنراجعه ونرد عليك بالخاص.')));
}

/* ---------- تفاعلات الإدارة ---------- */
async function handle(i) {
  const [, kind, id, action] = i.customId.split(':');
  if (kind === 'new') return start(i);
  if (kind === 'newm') return submit(i, id);

  const g = db.guild(i.guildId), rep = g.reports[id];
  if (!rep) return i.reply(eph(note('هذا البلاغ ما عاد موجود.', false)));
  if (!canReview(i, g)) return i.reply(eph(note('ما عندك صلاحية.', false)));
  const client = i.client;

  if (kind === 'acc') {
    if (rep.status !== 'open') return i.reply(eph(note('هذا البلاغ تم التعامل معه.', false)));
    rep.status = 'accepted'; rep.handler = i.user.id; db.save();
    dm(client, rep.reporter, `${E('check')} تم قبول بلاغك`, `الإدارة استلمت بلاغك عن الروم **${cut(rep.roomName, 40)}** وبتتعامل معه. شكراً لك.`);
    return refresh(i, rep);
  }
  if (kind === 'rej') {
    if (rep.status !== 'open') return i.reply(eph(note('هذا البلاغ تم التعامل معه.', false)));
    return i.showModal(new ModalBuilder().setCustomId(`r:rejm:${id}`).setTitle('سبب رفض البلاغ').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('why').setLabel('السبب').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(300)),
    ));
  }
  if (kind === 'rejm') {
    rep.status = 'rejected'; rep.handler = i.user.id; rep.rejectReason = i.fields.getTextInputValue('why').trim(); db.save();
    dm(client, rep.reporter, `${E('cross')} تم رفض بلاغك`, `**الروم:** ${cut(rep.roomName, 40)}\n**السبب:** ${rep.rejectReason}`);
    return refresh(i, rep);
  }

  if (rep.status !== 'accepted') return i.reply(eph(note('اقبل البلاغ أول.', false)));

  if (kind === 'tgt') { rep.target = i.values[0]; db.save(); return refresh(i, rep); }

  if (kind === 'tom') {
    const ms = bans.parse(i.fields.getTextInputValue('d'));
    if (!ms || Number.isNaN(ms)) return i.reply(eph(note('مدة غير صحيحة. مثال: `30m` أو `2h` أو `7d`.', false)));
    return applyBan(i, g, rep, Date.now() + ms);
  }

  if (kind === 'act') return act(i, g, rep, action);
}

async function targetMember(i, rep) {
  const m = await i.guild.members.fetch(rep.target).catch(() => null);
  if (!m) return null;
  return m;
}
const isStaff = m => m.permissions.has(PermissionFlagsBits.ManageGuild);

async function applyBan(i, g, rep, until) {
  const m = await targetMember(i, rep);
  if (m && isStaff(m)) return i.reply(eph(note('ما تقدر تطبق هذا على عضو من الإدارة.', false)));
  bans.add(g, rep.target, { until, reason: `بلاغ #${rep.id}: ${cut(rep.reason, 100)}`, by: i.user.id });
  if (m?.voice.channelId === rep.roomId) await m.voice.disconnect().catch(() => {});
  dm(i.client, rep.target, `${E('block')} تم منعك من إنشاء رومات مؤقتة`, `${bans.when({ until })}\n**السبب:** بلاغ على الروم **${cut(rep.roomName, 40)}**`);
  log(rep, i.user.id, 'block', until ? `منع <@${rep.target}> من إنشاء رومات (${bans.when({ until })})` : `باند دائم لـ <@${rep.target}> من إنشاء الرومات`);
  return refresh(i, rep);
}

async function act(i, g, rep, action) {
  const ch = i.guild.channels.cache.get(rep.roomId);
  const roomGone = () => i.reply(eph(note('الروم انحذف أو ما عاد موجود.', false)));

  switch (action) {
    case 'view': {
      if (!ch) return i.reply(eph(note(`الروم انحذف. آخر أعضاء مسجلين: ${rep.members.map(m => `<@${m.id}>`).join(' ')}`, false)));
      const png = await roomCard({
        name: ch.name, createdAt: ch.createdTimestamp, status: `Report #${rep.id}`, statusIcon: 'alert',
        members: [...ch.members.values()].map(m => ({ name: m.displayName, avatar: m.displayAvatarURL({ extension: 'png', size: 64 }), muted: m.voice.mute || m.voice.selfMute, deafened: m.voice.deaf || m.voice.selfDeaf, highlight: m.id === rep.target })),
      });
      const r = g.voice.rooms[rep.roomId] || { trusted: [], blocked: [] };
      const ow = ch.permissionOverwrites.cache.get(i.guild.id);
      const body = [
        `**الروم:** <#${ch.id}>`, `**المالك:** <@${r.owner || rep.ownerId}>`,
        `**الحد:** ${ch.userLimit || 'بدون'} • **مقفل:** ${ow?.deny.has('Connect') ? 'نعم' : 'لا'} • **مخفي:** ${ow?.deny.has('ViewChannel') ? 'نعم' : 'لا'}`,
        `**الموثوقين:** ${r.trusted.map(x => `<@${x}>`).join(' ') || '—'}`, `**المحظورين:** ${r.blocked.map(x => `<@${x}>`).join(' ') || '—'}`,
      ].join('\n');
      return i.reply(ui.msg(ui.box({
        title: 'عرض الروم', body, image: 'attachment://room.png',
        rows: [ui.row(ui.linkBtn(`https://discord.com/channels/${i.guildId}/${ch.id}`, 'افتح الروم', 'link'))],
      }), { eph: true, files: [new AttachmentBuilder(png, { name: 'room.png' })] }));
    }
    case 'lock':
      if (!ch) return roomGone();
      await ch.permissionOverwrites.edit(i.guild.roles.everyone, { Connect: false });
      log(rep, i.user.id, 'lock', 'قفل الروم'); return refresh(i, rep);
    case 'rename': {
      if (!ch) return roomGone();
      const o = await i.guild.members.fetch(rep.ownerId).catch(() => null);
      await ch.setName(`${o?.displayName || 'User'}'s Room`.slice(0, 90)).catch(() => {});
      log(rep, i.user.id, 'rename', 'إعادة اسم الروم للاسم الافتراضي'); return refresh(i, rep);
    }
    case 'delete':
      if (!ch) return roomGone();
      delete g.voice.rooms[rep.roomId]; db.save();
      await ch.delete().catch(() => {});
      log(rep, i.user.id, 'trash', 'حذف الروم'); return refresh(i, rep);
    case 'warn': {
      await dm(i.client, rep.ownerId, `${E('alert')} تحذير من الإدارة`, `وصلنا بلاغ على روم **${cut(rep.roomName, 40)}**.\n**السالفة:** ${cut(rep.reason, 300)}\nالتزم بقوانين السيرفر، التكرار يعرضك للعقوبة.`);
      log(rep, i.user.id, 'alert', `تحذير <@${rep.ownerId}> بالخاص`); return refresh(i, rep);
    }
    case 'dc': {
      const m = await targetMember(i, rep);
      if (!m) return i.reply(eph(note('ما لقيت العضو.', false)));
      if (isStaff(m)) return i.reply(eph(note('ما تقدر تطبق هذا على عضو من الإدارة.', false)));
      if (m.voice.channelId !== rep.roomId) return i.reply(eph(note('العضو مو داخل الروم الحين.', false)));
      await m.voice.disconnect().catch(() => {});
      log(rep, i.user.id, 'kick', `فصل <@${rep.target}> من الروم`); return refresh(i, rep);
    }
    case 'ban': return applyBan(i, g, rep, null);
    case 'timeout':
      return i.showModal(new ModalBuilder().setCustomId(`r:tom:${rep.id}`).setTitle('تايم أوت من الرومات المؤقتة').addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('d').setLabel('المدة (مثال: 30m أو 2h أو 7d)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(10)),
      ));
    case 'unban': {
      const had = bans.remove(g, rep.target);
      if (!had) return i.reply(eph(note('هذا العضو ما عليه باند.', false)));
      log(rep, i.user.id, 'unblock', `فك الباند عن <@${rep.target}>`); return refresh(i, rep);
    }
    case 'close': {
      rep.status = 'closed'; rep.handler = i.user.id; db.save();
      dm(i.client, rep.reporter, `${E('check')} تمت معالجة بلاغك`, `تم إغلاق بلاغك عن الروم **${cut(rep.roomName, 40)}** بعد اتخاذ الإجراء المناسب. شكراً لتعاونك.`);
      return refresh(i, rep);
    }
  }
}

module.exports = { handle };
};

/* ================= msglog ================= */
$f.msglog = module => {
// لوق حذف رسالة / تعديل رسالة / حذف صورة (مع إظهار الصورة). يحتاج Message Content Intent عشان يشوف النص
const { AttachmentBuilder, AuditLogEvent } = require('discord.js');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { sendLog, target, isLogChannel } = require('./core')('logsend');
const db = require('./core')('db');

const cache = new Map();           // id -> {author, channelId, content, files:[{name,buf}], at}
let bytes = 0;
const MAXB = 60 * 1024 * 1024, MAXN = 4000;
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function trim() {
  while ((cache.size > MAXN || bytes > MAXB) && cache.size) {
    const [k, v] = cache.entries().next().value;
    bytes -= v.files.reduce((s, f) => s + f.buf.length, 0); cache.delete(k);
  }
}

async function onCreate(m) {
  if (!m.guildId || m.author?.bot || isLogChannel(m.guildId, m.channelId)) return;
  const entry = { author: { id: m.author.id, tag: m.author.username }, channelId: m.channelId, content: m.content || '', files: [], at: Date.now() };
  cache.set(m.id, entry);
  for (const a of [...m.attachments.values()].slice(0, 4)) {
    if (!a.contentType?.startsWith('image/') || a.size > 8 * 1024 * 1024) continue;
    try {
      const buf = Buffer.from(await (await fetch(a.url)).arrayBuffer());
      const ext = (a.name || 'img.png').split('.').pop().slice(0, 5);
      entry.files.push({ name: `img${entry.files.length}.${ext}`, buf }); bytes += buf.length;
    } catch { /* تجاهل */ }
  }
  trim();
}

async function deleter(guild, authorId, channelId) {
  try {
    await new Promise(r => setTimeout(r, 1000));
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MessageDelete, limit: 5 });
    const e = logs.entries.find(x => Date.now() - x.createdTimestamp < 6000 && x.target?.id === authorId && x.extra?.channel?.id === channelId);
    return e?.executor || null;
  } catch { return null; }
}

async function onDelete(m) {
  if (!m.guildId || isLogChannel(m.guildId, m.channelId)) return;
  const e = cache.get(m.id);
  const author = e?.author || (m.author && !m.author.bot ? { id: m.author.id, tag: m.author.username } : null);
  if (!author) return;
  if (m.author?.bot) return;
  const guild = m.guild || (m.client.guilds.cache.get(m.guildId)); if (!guild) return;
  const content = e?.content ?? m.content ?? '';
  const files = e?.files || [];
  if (e) { bytes -= files.reduce((s, f) => s + f.buf.length, 0); cache.delete(m.id); }
  const by = await deleter(guild, author.id, m.channelId);
  const hasImg = files.length > 0;
  const key = hasImg && (await target(guild, 'msgimage')) ? 'msgimage' : 'msgdelete';
  const c = ui.box({
    title: `${E(hasImg ? 'image' : 'trash')} ${hasImg ? 'حذف صورة' : 'حذف رسالة'}`,
    body: [
      `**الكاتب:** <@${author.id}> (${author.tag})`, `**الروم:** <#${m.channelId}>`, `**الحاذف:** ${by ? `<@${by.id}>` : 'الكاتب نفسه أو غير معروف'}`,
      `**الوقت:** <t:${Math.floor(Date.now() / 1000)}:F>`,
      content ? `**المحتوى:**\n${cut(content, 1500)}` : (e ? '' : '**المحتوى:** غير متاح (الرسالة قديمة أو Message Content Intent مو مفعّل)'),
    ].filter(Boolean).join('\n'),
    images: files.map(f => `attachment://${f.name}`), footer: BRAND,
  });
  await sendLog(guild, key, ui.msg(c, { files: files.map(f => new AttachmentBuilder(f.buf, { name: f.name })) }));
}

async function onUpdate(o, n) {
  if (!n.guildId || n.author?.bot || isLogChannel(n.guildId, n.channelId)) return;
  const e = cache.get(n.id);
  const before = e?.content ?? o.content ?? '', after = n.content ?? '';
  if (before === after || (!before && !after)) return;
  if (e) e.content = after;
  const guild = n.guild || n.client.guilds.cache.get(n.guildId); if (!guild) return;
  const c = ui.box({
    title: `${E('rename')} تعديل رسالة`,
    body: [
      `**الكاتب:** <@${n.author?.id || e?.author.id}>`, `**الروم:** <#${n.channelId}> • [الرسالة](https://discord.com/channels/${n.guildId}/${n.channelId}/${n.id})`,
      `**قبل:**\n${before ? cut(before, 900) : '(غير متاح)'}`, `**بعد:**\n${cut(after, 900)}`,
    ].join('\n'),
    footer: BRAND,
  });
  await sendLog(guild, 'msgedit', ui.msg(c));
}

module.exports = { onCreate, onDelete, onUpdate };
};

/* ================= logs ================= */
$f.logs = module => {
const { AttachmentBuilder, AuditLogEvent } = require('discord.js');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { roomCard } = require('./core')('cards');
const { BRAND } = require('./core')('config');
const { sendLog } = require('./core')('logsend');
const jail = $load('jail');

const TYPES = {
  join: { title: 'دخول عضو', icon: 'join', statusIcon: 'join' },
  leave: { title: 'خروج / فصل عضو', icon: 'leave', statusIcon: 'leave' },
  move: { title: 'نقل عضو', icon: 'move', statusIcon: 'move' },
  mute: { title: 'ميوت عضو', icon: 'mute', statusIcon: 'mute' },
  unmute: { title: 'فك ميوت', icon: 'unmute', statusIcon: 'unmute', cfg: 'mute' },
  deafen: { title: 'دفن عضو', icon: 'deaf', statusIcon: 'deaf' },
  undeafen: { title: 'فك دفن', icon: 'undeaf', statusIcon: 'undeaf', cfg: 'deafen' },
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function auditBy(guild, type, { targetId, destId, keys } = {}) {
  await sleep(1200);
  try {
    const logs = await guild.fetchAuditLogs({ type, limit: 8 });
    const now = Date.now();
    const e = logs.entries.find(x => now - x.createdTimestamp < 6000
      && (!targetId || x.target?.id === targetId)
      && (!destId || x.extra?.channel?.id === destId)
      && (!keys || x.changes?.some(c => keys.includes(c.key))));
    return e?.executor || null;
  } catch { return null; }
}

const snapshot = (channel, hid) => (channel ? [...channel.members.values()].map(m => ({
  name: m.displayName, avatar: m.displayAvatarURL({ extension: 'png', size: 64 }),
  muted: m.voice.mute || m.voice.selfMute, deafened: m.voice.deaf || m.voice.selfDeaf, highlight: m.id === hid,
})) : []);

async function emit(type, { guild, member, roomChannel, byUser, statusText, from, to }) {
  const t = TYPES[type];
  const png = await roomCard({
    name: roomChannel?.name || 'Unknown room', createdAt: roomChannel?.createdTimestamp || Date.now(),
    status: statusText, statusIcon: t.statusIcon, members: snapshot(roomChannel, member.id),
  });
  const lines = type === 'move'
    ? [`${E('leave')} **من:** ${from ? `<#${from.id}>` : '`unknown`'}`, `${E('join')} **إلى:** ${to ? `<#${to.id}>` : '`unknown`'}`]
    : [`${E('speaker')} **الروم:** ${roomChannel ? `<#${roomChannel.id}>` : '`unknown`'}`];
  const by = byUser || member.user;
  const c = ui.box({
    title: `${E(t.icon)} ${t.title}`,
    body: [`${E('trusted')} **العضو:** <@${member.id}> (${member.displayName})`, ...lines, `${E('shield')} **بواسطة:** <@${by.id}>`].join('\n'),
    image: 'attachment://card.png', footer: `${BRAND} • ${guild.name}`,
  });
  await sendLog(guild, t.cfg || type, ui.msg(c, { files: [new AttachmentBuilder(png, { name: 'card.png' })] }));
}

async function onVoice(o, n) {
  const guild = n.guild || o.guild, member = n.member || o.member;
  if (!member) return;

  if (o.channelId !== n.channelId) {
    if (!o.channelId) return emit('join', { guild, member, roomChannel: n.channel, statusText: `${member.displayName} دخل` });
    if (!n.channelId) {
      const by = await auditBy(guild, AuditLogEvent.MemberDisconnect);
      return emit('leave', { guild, member, roomChannel: o.channel, byUser: by, statusText: `${member.displayName} طلع من الروم` });
    }
    const by = await auditBy(guild, AuditLogEvent.MemberMove, { destId: n.channelId });
    await emit('move', { guild, member, roomChannel: n.channel, from: o.channel, to: n.channel, byUser: by, statusText: `${member.displayName} انتقل` });
    if (by && o.channel) jail.violation(guild, { executor: by, victim: member, action: 'Voice Move', room: o.channel, revert: () => member.voice.setChannel(o.channel) });
    return;
  }

  const ch = n.channel; if (!ch) return;
  const server = async (type, keys, label, action, revert, active) => {
    const by = await auditBy(guild, AuditLogEvent.MemberUpdate, { targetId: member.id, keys });
    await emit(type, { guild, member, roomChannel: ch, byUser: by, statusText: `${label} بواسطة ${by?.username || member.displayName}` });
    if (active && by) jail.violation(guild, { executor: by, victim: member, action, room: ch, revert });
  };
  if (o.serverMute !== n.serverMute) return server(n.serverMute ? 'mute' : 'unmute', ['mute'], n.serverMute ? 'ميوت' : 'فك ميوت', 'Voice Mute', () => member.voice.setMute(false), n.serverMute);
  if (o.serverDeaf !== n.serverDeaf) return server(n.serverDeaf ? 'deafen' : 'undeafen', ['deaf'], n.serverDeaf ? 'دفن' : 'فك دفن', 'Voice Deafen', () => member.voice.setDeaf(false), n.serverDeaf);
  if (o.selfMute !== n.selfMute) return emit(n.selfMute ? 'mute' : 'unmute', { guild, member, roomChannel: ch, statusText: `${n.selfMute ? 'ميوت' : 'فك ميوت'} ذاتي` });
  if (o.selfDeaf !== n.selfDeaf) return emit(n.selfDeaf ? 'deafen' : 'undeafen', { guild, member, roomChannel: ch, statusText: `${n.selfDeaf ? 'دفن' : 'فك دفن'} ذاتي` });
}

module.exports = { onVoice };
};

/* ================= lockdown ================= */
$f.lockdown = module => {
const db = require('./core')('pdb');
const { UserError, usage, getMember, idOf, findRole, parseDuration, fmtDur, checkHierarchy, applyOverwrite, dm, send, log, isHigh } = require('./core')('utils');
const { PermissionFlagsBits: P } = require('discord.js');

const BL_DENY = { ViewChannel: false, Connect: false, SendMessages: false };
const roleOf = (guild, id) => guild.roles.cache.get(id);

const commands = [
  // ---------- البلاك ليست ----------
  { name: 'setblacklist', aliases: ['تجهيز-بلاك-ليست'], category: 'settings', async run({ msg, args, g }) {
    let role = findRole(msg.guild, args.join(' ')) || roleOf(msg.guild, g.blacklist.role);
    if (!role) role = await msg.guild.roles.create({ name: 'Blacklist', permissions: [], reason: 'نظام البلاك ليست' });
    g.blacklist.role = role.id; db.save();
    await applyOverwrite(msg.guild, role, BL_DENY);
  } },
  { name: 'blacklist', aliases: ['بلاك-ليست', 'بلاك'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); const role = roleOf(msg.guild, g.blacklist.role);
    if (!id) throw usage(g, 'blacklist <@العضو> [السبب]');
    if (!role) throw new UserError(`جهز الرتبة أول بالأمر ${g.prefix}setblacklist`);
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    if (g.blacklist.exemptUsers.includes(id) || m.roles.cache.some(r => g.blacklist.exemptRoles.includes(r.id))) throw new UserError('العضو معفي من البلاك ليست.');
    checkHierarchy(msg, m);
    if (!g.blacklist.list.includes(id)) g.blacklist.list.push(id); db.save();
    await m.roles.add(role).catch(() => { throw new UserError('ما قدرت أعطيه رتبة البلاك ليست.'); });
    if (m.voice.channelId) m.voice.disconnect().catch(() => {});
    dm(m.user, `تم إضافتك للبلاك ليست في **${msg.guild.name}**${args[1] ? `\nالسبب: ${args.slice(1).join(' ')}` : ''}`);
    log(msg, 'blacklist', id, args.slice(1).join(' '));
  } },
  { name: 'unblacklist', aliases: ['فك-بلاك-ليست', 'فك-بلاك'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id) throw usage(g, 'unblacklist <@العضو>');
    if (!g.blacklist.list.includes(id)) throw new UserError('العضو مو في البلاك ليست.');
    g.blacklist.list = g.blacklist.list.filter(x => x !== id); db.save();
    const m = await getMember(msg.guild, id); if (m && g.blacklist.role) await m.roles.remove(g.blacklist.role).catch(() => {});
  } },
  { name: 'blexempt', aliases: ['اعفاء-بلاك-ليست'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]), r = findRole(msg.guild, args.join(' '));
    const tog = (a, v) => { const i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); };
    if (id) tog(g.blacklist.exemptUsers, id); else if (r) tog(g.blacklist.exemptRoles, r.id); else throw usage(g, 'blexempt <@عضو | رتبة>   (مرة تضيف ومرة تحذف)');
    db.save();
  } },
  // ---------- السجن ----------
  { name: 'setprison', aliases: ['تجهيز-السجن'], category: 'settings', async run({ msg, args, g }) {
    const vc = msg.guild.channels.cache.get((args[0] || '').replace(/[<#>]/g, ''));
    if (!vc?.isVoiceBased()) throw usage(g, 'setprison <#روم صوتي للسجن>');
    let role = roleOf(msg.guild, g.prison.role) || await msg.guild.roles.create({ name: 'Prison', permissions: [], reason: 'نظام السجن' });
    g.prison.role = role.id; g.prison.voice = vc.id; db.save();
    await applyOverwrite(msg.guild, role, { ViewChannel: false, Connect: false, SendMessages: false }, [vc.id]);
    await vc.permissionOverwrites.edit(role, { ViewChannel: true, Connect: true, Speak: false, Stream: false });
  } },
  { name: 'prison', aliases: ['سجن'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]), ms = parseDuration(args[1]), reason = args.slice(2).join(' ') || 'بدون سبب';
    const role = roleOf(msg.guild, g.prison.role), vc = msg.guild.channels.cache.get(g.prison.voice);
    if (!id || !ms) throw usage(g, 'prison <@العضو> <المدة 30m/2h/1d> [السبب]');
    if (!role || !vc) throw new UserError(`جهز السجن أول بالأمر ${g.prefix}setprison`);
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    checkHierarchy(msg, m);
    g.prison.jailed[id] = { left: ms, reason, last: Date.now() }; db.save();
    await m.roles.add(role).catch(() => { throw new UserError('ما قدرت أعطيه رتبة السجن.'); });
    if (m.voice.channelId) m.voice.setChannel(vc).catch(() => {});
    dm(m.user, `تم سجنك في **${msg.guild.name}** لمدة ${fmtDur(ms)}\nالسبب: ${reason}\nادخل الروم الصوتي للسجن، والمدة تنحسب فقط وأنت فيه.`);
    log(msg, 'prison', id, reason);
  } },
  { name: 'unprison', aliases: ['فك-سجن'], category: 'admin', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id || !g.prison.jailed[id]) throw new UserError('العضو مو مسجون.');
    await release(msg.guild, g, id);
  } },
  { name: 'prisoners', aliases: ['المسجونين'], category: 'admin', async run({ msg, g }) {
    const e = Object.entries(g.prison.jailed); if (!e.length) throw new UserError('ما فيه مسجونين.');
    await send(msg, '### المسجونين\n' + e.map(([u, j]) => `<@${u}> — باقي ${fmtDur(j.left)} — ${j.reason}`).join('\n')); return { silent: true };
  } },
];

async function release(guild, g, id) {
  delete g.prison.jailed[id]; db.save();
  const m = await getMember(guild, id);
  if (m && g.prison.role) { await m.roles.remove(g.prison.role).catch(() => {}); dm(m.user, `انتهت مدة سجنك في **${guild.name}**.`); }
}

function init(client) {
  // رومات جديدة تنخفي عن البلاك ليست والسجن
  client.on('channelCreate', async c => {
    if (!c.guild || c.isThread()) return; const g = db.guild(c.guild.id);
    for (const id of [g.blacklist.role, g.prison.role]) { const r = id && c.guild.roles.cache.get(id); if (r) await c.permissionOverwrites.edit(r, BL_DENY).catch(() => {}); }
  });
  // رجوع الرتبة اذا طلع ودخل او انسحبت بالغلط
  const reapply = async m => {
    const g = db.guild(m.guild.id);
    if (g.blacklist.list.includes(m.id) && g.blacklist.role && !m.roles.cache.has(g.blacklist.role)) await m.roles.add(g.blacklist.role).catch(() => {});
    if (g.prison.jailed[m.id] && g.prison.role && !m.roles.cache.has(g.prison.role)) await m.roles.add(g.prison.role).catch(() => {});
  };
  client.on('guildMemberAdd', reapply);
  client.on('guildMemberUpdate', (o, n) => reapply(n));
  client.on('voiceStateUpdate', (o, n) => {
    const g = db.guild(n.guild.id);
    if (n.channelId && g.blacklist.list.includes(n.id)) n.disconnect().catch(() => {});
    if (g.prison.jailed[n.id]) g.prison.jailed[n.id].last = Date.now(); // لا يحسب وقت خارج الروم
  });
  // مؤقت السجن: يحسب فقط وهو داخل روم السجن
  setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      const g = db.guild(guild.id); let dirty = false;
      for (const [id, j] of Object.entries(g.prison.jailed)) {
        const now = Date.now(), inside = guild.voiceStates.cache.get(id)?.channelId === g.prison.voice;
        if (inside) { j.left -= now - j.last; dirty = true; }
        j.last = now;
        if (j.left <= 0) await release(guild, g, id);
      }
      if (dirty) db.save();
    }
  }, 10000).unref();
}
module.exports = { commands, init };
};

/* ================= plogs ================= */
$f.plogs = module => {
const { AuditLogEvent: AE } = require('discord.js');
const db = require('./core')('pdb');
const { card, usage, UserError, findChannel, send } = require('./core')('utils');

const TYPES = {
  ban: 'حظر عضو', unban: 'فك حظر', kick: 'طرد عضو', timeout: 'تايم أوت (إعطاء/فك)', command: 'استخدام أمر إشراف', warn: 'تحذير', automod: 'مخالفة الحماية',
  channelCreate: 'إنشاء روم', channelDelete: 'حذف روم', channelPerms: 'تعديل صلاحيات روم', thread: 'إنشاء ثريد',
  roleCreate: 'إنشاء رتبة', roleDelete: 'حذف رتبة', roleUpdate: 'تعديل رتبة', roleAdd: 'إعطاء رتبة', roleRemove: 'سحب رتبة',
  guild: 'تعديل السيرفر', invite: 'دعوات السيرفر', msgDelete: 'حذف رسالة', imgDelete: 'حذف صورة', msgEdit: 'تعديل رسالة',
  join: 'دخول عضو', leave: 'خروج عضو', nick: 'تغيير لقب', voiceJoin: 'دخول روم صوتي', voiceLeave: 'خروج من روم صوتي',
  voiceMove: 'تبديل روم صوتي', voiceMute: 'ميوت صوتي', voiceDeaf: 'كتم/دفن صوتي', voicePull: 'سحب عضو بين الرومات',
};
const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');

async function L(guild, type, title, text, media = []) {
  const g = db.guild(guild.id);
  const id = g.logs.types[type] || g.logs.all; if (!id) return;
  const ch = guild.channels.cache.get(id); if (!ch?.isTextBased()) return;
  ch.send(card(`### ${title}\n${text}\n-# <t:${Math.floor(Date.now() / 1e3)}:F>`, { media, allow: { parse: [] } })).catch(() => {});
}
async function who(guild, type, targetId) {
  try {
    const a = await guild.fetchAuditLogs({ type, limit: 6 });
    const e = a.entries.find(e => (!targetId || e.targetId === targetId) && Date.now() - e.createdTimestamp < 8000);
    return e ? { by: e.executor, reason: e.reason, entry: e } : null;
  } catch { return null; }
}
const U = u => u ? `<@${u.id}> (\`${u.id}\`)` : 'غير معروف';
const permSig = c => JSON.stringify([...c.permissionOverwrites.cache.values()].map(x => [x.id, x.allow.bitfield.toString(), x.deny.bitfield.toString()]).sort());

const commands = [{
  name: 'setlog', aliases: ['لوق', 'تحديد-لوق'], category: 'settings',
  async run({ msg, args, g }) {
    const [t, c] = args;
    if (t === 'list' || t === 'انواع') {
      await send(msg, '### أنواع اللوقات\n' + Object.entries(TYPES).map(([k, v]) => `\`${k}\` — ${v}`).join('\n')); return { silent: true };
    }
    if (!t || (t !== 'all' && !TYPES[t])) throw usage(g, 'setlog <النوع|all> <#روم|off>   (setlog list لعرض الأنواع)');
    const ch = findChannel(msg.guild, c);
    if (c === 'off') { if (t === 'all') g.logs.all = null; else delete g.logs.types[t]; }
    else if (ch) { if (t === 'all') g.logs.all = ch.id; else g.logs.types[t] = ch.id; }
    else throw usage(g, 'setlog <النوع|all> <#روم|off>');
    db.save();
  },
}];

function init(client) {
  client.on('guildBanAdd', async b => { const w = await who(b.guild, AE.MemberBanAdd, b.user.id);
    L(b.guild, 'ban', 'حظر عضو', `العضو: ${U(b.user)}\nبواسطة: ${U(w?.by)}\nالسبب: ${w?.reason || b.reason || 'بدون'}`); });
  client.on('guildBanRemove', async b => { const w = await who(b.guild, AE.MemberBanRemove, b.user.id);
    L(b.guild, 'unban', 'فك حظر', `العضو: ${U(b.user)}\nبواسطة: ${U(w?.by)}\nالسبب: ${w?.reason || 'بدون'}`); });
  client.on('guildMemberAdd', m => L(m.guild, 'join', 'دخول عضو', `${U(m.user)}\nإنشاء الحساب: <t:${Math.floor(m.user.createdTimestamp / 1e3)}:R>`));
  client.on('guildMemberRemove', async m => {
    const w = await who(m.guild, AE.MemberKick, m.id);
    if (w) L(m.guild, 'kick', 'طرد عضو', `العضو: ${U(m.user)}\nبواسطة: ${U(w.by)}\nالسبب: ${w.reason || 'بدون'}`);
    else L(m.guild, 'leave', 'خروج عضو', U(m.user));
  });
  client.on('guildMemberUpdate', async (o, n) => {
    if (o.partial) return;
    if (o.nickname !== n.nickname) L(n.guild, 'nick', 'تغيير لقب', `${U(n.user)}\nقبل: ${o.nickname || 'لا يوجد'}\nبعد: ${n.nickname || 'لا يوجد'}`);
    if (o.communicationDisabledUntilTimestamp !== n.communicationDisabledUntilTimestamp) {
      const on = n.communicationDisabledUntilTimestamp > Date.now(), w = await who(n.guild, AE.MemberUpdate, n.id);
      L(n.guild, 'timeout', on ? 'إعطاء تايم أوت' : 'فك تايم أوت', `العضو: ${U(n.user)}\nبواسطة: ${U(w?.by)}${on ? `\nينتهي: <t:${Math.floor(n.communicationDisabledUntilTimestamp / 1e3)}:R>` : ''}\nالسبب: ${w?.reason || 'بدون'}`);
    }
    const add = n.roles.cache.filter(r => !o.roles.cache.has(r.id)), rem = o.roles.cache.filter(r => !n.roles.cache.has(r.id));
    if (add.size || rem.size) {
      const w = await who(n.guild, AE.MemberRoleUpdate, n.id);
      if (add.size) L(n.guild, 'roleAdd', 'إعطاء رتبة', `العضو: ${U(n.user)}\nالرتبة: ${add.map(r => `<@&${r.id}>`).join(' ')}\nبواسطة: ${U(w?.by)}`);
      if (rem.size) L(n.guild, 'roleRemove', 'سحب رتبة', `العضو: ${U(n.user)}\nالرتبة: ${rem.map(r => `<@&${r.id}>`).join(' ')}\nبواسطة: ${U(w?.by)}`);
    }
  });
  client.on('channelCreate', async c => { if (!c.guild) return; const w = await who(c.guild, AE.ChannelCreate, c.id);
    L(c.guild, 'channelCreate', 'إنشاء روم', `الروم: <#${c.id}> (${c.name})\nبواسطة: ${U(w?.by)}`); });
  client.on('channelDelete', async c => { if (!c.guild) return; const w = await who(c.guild, AE.ChannelDelete, c.id);
    L(c.guild, 'channelDelete', 'حذف روم', `الروم: ${c.name}\nبواسطة: ${U(w?.by)}`); });
  client.on('channelUpdate', async (o, n) => {
    if (!n.guild || permSig(o) === permSig(n)) return;
    const w = await who(n.guild, AE.ChannelOverwriteUpdate, null);
    L(n.guild, 'channelPerms', 'تعديل صلاحيات روم', `الروم: <#${n.id}>\nبواسطة: ${U(w?.by)}`);
  });
  client.on('threadCreate', t => t.guild && L(t.guild, 'thread', 'إنشاء ثريد', `الثريد: <#${t.id}> (${t.name})\nبواسطة: <@${t.ownerId}>`));
  client.on('roleCreate', async r => { const w = await who(r.guild, AE.RoleCreate, r.id); L(r.guild, 'roleCreate', 'إنشاء رتبة', `الرتبة: <@&${r.id}> (${r.name})\nبواسطة: ${U(w?.by)}`); });
  client.on('roleDelete', async r => { const w = await who(r.guild, AE.RoleDelete, r.id); L(r.guild, 'roleDelete', 'حذف رتبة', `الرتبة: ${r.name}\nبواسطة: ${U(w?.by)}`); });
  client.on('roleUpdate', async (o, n) => {
    const d = []; if (o.name !== n.name) d.push(`الاسم: ${o.name} ← ${n.name}`);
    if (o.color !== n.color) d.push(`اللون: #${o.color.toString(16)} ← #${n.color.toString(16)}`);
    if (o.permissions.bitfield !== n.permissions.bitfield) d.push('تم تعديل الصلاحيات');
    if (!d.length) return; const w = await who(n.guild, AE.RoleUpdate, n.id);
    L(n.guild, 'roleUpdate', 'تعديل رتبة', `الرتبة: <@&${n.id}>\n${d.join('\n')}\nبواسطة: ${U(w?.by)}`);
  });
  client.on('guildUpdate', async (o, n) => {
    const d = []; if (o.name !== n.name) d.push(`الاسم: ${o.name} ← ${n.name}`); if (o.icon !== n.icon) d.push('تغيير الصورة');
    if (o.vanityURLCode !== n.vanityURLCode) d.push('تغيير الرابط المخصص'); if (!d.length) d.push('تعديل إعدادات');
    const w = await who(n, AE.GuildUpdate, null); L(n, 'guild', 'تعديل السيرفر', `${d.join('\n')}\nبواسطة: ${U(w?.by)}`);
  });
  client.on('inviteCreate', i => i.guild && L(i.guild, 'invite', 'إنشاء دعوة', `الكود: \`${i.code}\`\nبواسطة: ${U(i.inviter)}\nالروم: <#${i.channel?.id}>`));
  client.on('inviteDelete', i => i.guild && L(i.guild, 'invite', 'حذف دعوة', `الكود: \`${i.code}\``));
  client.on('messageDelete', m => {
    if (!m.guild || m.author?.bot) return;
    const imgs = m.attachments ? [...m.attachments.values()].filter(isImg) : [];
    const head = `الكاتب: ${m.author ? U(m.author) : 'غير معروف'}\nالروم: <#${m.channelId}>`;
    if (m.content || !imgs.length) L(m.guild, 'msgDelete', 'حذف رسالة', `${head}\n\n${m.content || '*(غير محفوظة)*'}`);
    if (imgs.length) L(m.guild, 'imgDelete', 'حذف صورة', head, imgs.map(a => a.proxyURL || a.url));
  });
  client.on('messageUpdate', (o, n) => {
    if (!n.guild || n.author?.bot || o.partial || o.content === n.content) return;
    L(n.guild, 'msgEdit', 'تعديل رسالة', `الكاتب: ${U(n.author)}\nالروم: <#${n.channelId}>\n[الذهاب للرسالة](${n.url})\n\n**قبل:** ${o.content || '-'}\n**بعد:** ${n.content || '-'}`);
  });
  client.on('voiceStateUpdate', async (o, n) => {
    const m = n.member, g = n.guild; if (!m) return;
    if (!o.channelId && n.channelId) L(g, 'voiceJoin', 'دخول روم صوتي', `${U(m.user)}\nالروم: <#${n.channelId}>`);
    else if (o.channelId && !n.channelId) L(g, 'voiceLeave', 'خروج من روم صوتي', `${U(m.user)}\nالروم: <#${o.channelId}>`);
    else if (o.channelId !== n.channelId) {
      const w = await who(g, AE.MemberMove, null);
      if (w && w.by.id !== m.id) L(g, 'voicePull', 'سحب عضو بين الرومات', `العضو: ${U(m.user)}\nمن <#${o.channelId}> إلى <#${n.channelId}>\nبواسطة: ${U(w.by)}`);
      else L(g, 'voiceMove', 'تبديل روم صوتي', `${U(m.user)}\nمن <#${o.channelId}> إلى <#${n.channelId}>`);
    }
    if (o.serverMute !== n.serverMute) L(g, 'voiceMute', n.serverMute ? 'ميوت صوتي' : 'فك ميوت صوتي', U(m.user));
    if (o.serverDeaf !== n.serverDeaf) L(g, 'voiceDeaf', n.serverDeaf ? 'دفن صوتي' : 'فك دفن صوتي', U(m.user));
  });
  client.on('cmdUsed', e => L(e.guild, 'command', 'استخدام أمر إشراف', `المستخدم: ${U(e.user)}\nالأمر: \`${e.cmd}\`\nالروم: <#${e.channel.id}>\n${e.args ? `المدخلات: ${e.args.slice(0, 300)}` : ''}`));
  client.on('modAction', e => {
    if (e.type === 'warn') L(e.guild, 'warn', 'تحذير', `العضو: <@${e.targetId}>\nبواسطة: <@${e.modId}>\nالسبب: ${e.reason}`);
    if (e.type === 'automod') L(e.guild, 'automod', 'مخالفة الحماية', `العضو: <@${e.targetId}>\nالسبب: ${e.reason}`);
  });
}
module.exports = { commands, init, TYPES };
};
