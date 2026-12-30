// economy: eco, shop, top, ranks, promo, xp
// الاستخدام: require('./economy')('اسم القسم')
const $c = {}, $f = {};
function $load(n) {
  if (!$c[n]) { const module = $c[n] = { exports: {} }; $f[n](module); }
  return $c[n].exports;
}
module.exports = $load;

/* ================= eco ================= */
$f.eco = module => {
// النقاط + الستريك + وقت الفويس + عدد الرسائل (ملف economy.json منفصل عشان ما يثقل الإعدادات)
const fs = require('fs');
const path = require('path');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const FILE = path.join(__dirname, '..', 'economy.json');
let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
let dirty = false;
const touch = () => { dirty = true; };
function flush() { if (!dirty) return; dirty = false; try { fs.writeFileSync(FILE, JSON.stringify(data)); } catch (e) { console.error('[eco]', e.message); } }
setInterval(flush, 15000).unref?.();
process.on('exit', flush);

const DEF = { restoreBase: 50, restorePer: 5, chatPts: 1, chatCooldown: 60, chatCap: 100, voicePts: 1, voiceCap: 200, streakPts: 5, ticketClaimPts: 20, ratingPts: 5 };
function G(gid) {
  const g = (data[gid] ||= {});
  g.users ||= {}; g.jobs ||= {}; g.tasks ||= {};
  g.shop ||= {}; g.shop.items ||= {}; g.shop.timed ||= []; g.shop.seq ||= 0;
  g.cfg ||= {}; for (const [k, v] of Object.entries(DEF)) if (g.cfg[k] == null) g.cfg[k] = v;
  g.cfg.milestones ||= {};
  return g;
}
function U(gid, uid) {
  const g = G(gid);
  const u = (g.users[uid] ||= { points: 0, earned: 0, tkPts: 0, voiceMs: 0, msgs: 0, streak: 0, best: 0, last: null, lost: null, freeUsed: false, shield: 0, remind: true, day: { d: null, chat: 0, voice: 0 }, lastMsg: 0 });
  if (u.earned == null) u.earned = u.points;   // حسابات قديمة: نعتبر رصيدها الحالي مكتسب
  if (u.tkPts == null) u.tkPts = 0;
  return u;
}
const dayStr = (off = 0) => new Date(Date.now() + 3 * 3600e3 + off * 864e5).toISOString().slice(0, 10);   // توقيت الرياض
const riyadh = () => { const d = new Date(Date.now() + 3 * 3600e3); return { h: d.getUTCHours(), m: d.getUTCMinutes() }; };
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function addPoints(gid, uid, n, kind) {
  const g = G(gid), u = U(gid, uid), today = dayStr();
  if (u.day.d !== today) u.day = { d: today, chat: 0, voice: 0 };
  if (kind === 'chat' || kind === 'voice') {
    const cap = kind === 'chat' ? g.cfg.chatCap : g.cfg.voiceCap;
    n = Math.max(0, Math.min(n, cap - u.day[kind])); u.day[kind] += n;
  }
  u.points += n; u.earned += n; if (kind === 'ticket') u.tkPts += n; dirty = true; return n;
}
function pay(gid, uid, n) { const u = U(gid, uid); if (u.points < n) return false; u.points -= n; dirty = true; return true; }

const KEY = { points: 'points', voice: 'voiceMs', chat: 'msgs', streak: 'streak' };
const top = (gid, cat, n = 10) => Object.entries(G(gid).users).map(([uid, u]) => ({ uid, v: u[KEY[cat]] || 0 })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, n);
function rankOf(gid, cat, uid) {
  const all = Object.entries(G(gid).users).map(([id, u]) => ({ id, v: u[KEY[cat]] || 0 })).sort((a, b) => b.v - a.v);
  const k = all.findIndex(x => x.id === uid); return k < 0 ? null : k + 1;
}
const fmtVoice = ms => { const m = Math.floor(ms / 60000); return `${Math.floor(m / 60)}h ${m % 60}m`; };

/* ---------- الرسائل + الستريك ---------- */
function onMessage(client, m) {
  if (!m.guildId || m.author.bot) return;
  const g = G(m.guildId), u = U(m.guildId, m.author.id), now = Date.now();
  if (now - u.lastMsg >= g.cfg.chatCooldown * 1000) {
    u.lastMsg = now; u.msgs++; addPoints(m.guildId, m.author.id, g.cfg.chatPts, 'chat'); dirty = true;
  }
  if (g.cfg.streakChannel && m.channelId === g.cfg.streakChannel) streakHit(client, m, g, u).catch(e => console.error('[streak]', e.message));
}

const restoreCost = (g, u) => (u.freeUsed ? g.cfg.restoreBase + g.cfg.restorePer * u.lost.count : 0);
const lostValid = u => u.lost && u.lost.expires > Date.now();

async function streakHit(client, m, g, u) {
  if (m.content && m.content.trim().length < 3 && m.attachments.size === 0) return;   // رسالة قصيرة جداً ما تحسب
  const today = dayStr(), y = dayStr(-1);
  if (u.last === today) return;
  if (u.last === y) u.streak += 1;
  else if (!u.last || u.streak === 0) u.streak = 1;
  else if (u.shield > 0 && u.last === dayStr(-2)) { u.shield--; u.streak += 1; }          // الدرع يحمي يوم واحد
  else { u.lost = { count: u.streak, expires: Date.now() + 864e5 }; u.streak = 1; }      // انكسر
  u.last = today; u.best = Math.max(u.best, u.streak); dirty = true;

  const sp = g.cfg.streakPts > 0 ? addPoints(m.guildId, m.author.id, g.cfg.streakPts, 'streak') : 0;
  let extra = '';
  const ms = g.cfg.milestones[u.streak];
  if (ms) {
    if (ms.points) addPoints(m.guildId, m.author.id, ms.points);
    if (ms.roleId) await m.member?.roles.add(ms.roleId).catch(() => {});
    extra = `\n${E('trophy')} مرحلة **${u.streak}** يوم! ${ms.points ? `+${ms.points} نقطة` : ''}`;
  }
  const rows = [];
  let note = '';
  if (lostValid(u)) {
    const cost = restoreCost(g, u);
    note = `\nخسرت ستريك **${u.lost.count}** يوم. ${cost ? `استرجاعه بـ **${cost}** نقطة` : '**استرجاعه مجاني (أول مرة)**'}`;
    rows.push(ui.row(ui.btn(`e:rs:${m.guildId}:${m.author.id}`, 'استرجاع الستريك', 'flame')));
  }
  const msg = await m.channel.send({
    ...ui.msg(ui.box({ body: `${E('flame')} ستريكك **${u.streak}** يوم${sp ? ` • +${sp} نقطة` : ''}${extra}${note}`, rows, footer: BRAND })),
    reply: { messageReference: m.id, failIfNotExists: false }, allowedMentions: { repliedUser: false },
  }).catch(() => null);
  if (msg) setTimeout(() => msg.delete().catch(() => {}), rows.length ? 90000 : 8000);
}

/* ---------- استرجاع / تذكير ---------- */
function restore(gid, uid) {
  const g = G(gid), u = U(gid, uid);
  if (!lostValid(u)) return { ok: false, text: 'ما عندك ستريك مفقود تقدر تسترجعه (انتهت المهلة أو ما فيه).' };
  const cost = restoreCost(g, u);
  if (cost && !pay(gid, uid, cost)) return { ok: false, text: `رصيدك ما يكفي. تحتاج **${cost}** نقطة وعندك **${u.points}**.` };
  if (!cost) u.freeUsed = true;
  const today = dayStr();
  if (u.last === today) u.streak = u.lost.count + 1;
  else { u.streak = u.lost.count; u.last = dayStr(-1); }
  u.best = Math.max(u.best, u.streak); u.lost = null; dirty = true;
  return { ok: true, text: `تم استرجاع ستريكك: **${u.streak}** يوم ${cost ? `(-${cost} نقطة)` : '(مجاناً)'}` };
}

async function dm(client, uid, payload) { const u = await client.users.fetch(uid).catch(() => null); return u?.send(payload).then(() => true).catch(() => false); }

async function jobs(client) {
  const { h, m } = riyadh(), today = dayStr();
  for (const gid of Object.keys(data)) {
    const g = G(gid); if (!g.cfg.streakChannel) continue;
    // 00:05 → فحص الانكسار
    if (h === 0 && m >= 5 && g.jobs.rollover !== today) {
      g.jobs.rollover = today;
      const broken = [];
      for (const [uid, u] of Object.entries(g.users)) {
        if (!(u.streak > 0) || !u.last || u.last >= dayStr(-1)) continue;
        if (u.shield > 0 && u.last === dayStr(-2)) { u.shield--; u.last = dayStr(-1); continue; }
        u.lost = { count: u.streak, expires: Date.now() + 864e5 }; u.streak = 0; broken.push(uid);
      }
      for (const uid of broken) {
        const u = U(gid, uid), cost = restoreCost(g, u);
        const ok = await dm(client, uid, ui.msg(ui.box({
          title: `${E('flame')} انكسر ستريكك`, body: `خسرت ستريك **${u.lost.count}** يوم.\n${cost ? `تقدر تسترجعه بـ **${cost}** نقطة` : '**استرجاعه مجاني (أول مرة)**'} خلال 24 ساعة.`,
          rows: [ui.row(ui.btn(`e:rs:${gid}:${uid}`, 'استرجاع الستريك', 'flame'))], footer: BRAND,
        })));
        if (!ok) {
          const ch = await client.channels.fetch(g.cfg.streakChannel).catch(() => null);
          ch?.send({ content: `<@${uid}> انكسر ستريكك (${u.lost.count} يوم). أرسل رسالة هنا وتطلع لك خيار الاسترجاع.`, allowedMentions: { users: [uid] } }).catch(() => {});
        }
      }
      dirty = true;
    }
    // 21:00 → تذكير
    if (h === 21 && m >= 0 && g.jobs.remind !== today) {
      g.jobs.remind = today;
      for (const [uid, u] of Object.entries(g.users)) {
        if (u.streak > 0 && u.remind && u.last === dayStr(-1)) {
          dm(client, uid, ui.msg(ui.box({ body: `${E('clock')} تذكير: ستريكك **${u.streak}** يوم ينتهي بعد 3 ساعات! أرسل رسالة في <#${g.cfg.streakChannel}>.`, rows: [ui.row(ui.btn(`e:rm:${gid}`, 'إيقاف التذكير', 'bell'))], footer: BRAND })));
        }
      }
      dirty = true;
    }
  }
}

function voiceTick(client) {
  for (const guild of client.guilds.cache.values()) {
    const g = G(guild.id), jv = require('./core')('db').guild(guild.id).jail?.voiceId;
    for (const ch of guild.channels.cache.values()) {
      if (!ch.isVoiceBased() || ch.id === guild.afkChannelId || ch.id === jv) continue;
      const humans = ch.members.filter(x => !x.user.bot);
      for (const mb of humans.values()) {
        if (mb.voice.selfDeaf || mb.voice.serverDeaf) continue;
        const u = U(guild.id, mb.id); u.voiceMs += 60000;
        if (humans.size >= 2) { addPoints(guild.id, mb.id, g.cfg.voicePts, 'voice'); $load('ranks').voice(guild, mb); }
      }
    }
  }
  dirty = true;
}

function start(client) {
  client.once('ready', () => {
    setInterval(() => voiceTick(client), 60000);
    setInterval(() => jobs(client).catch(e => console.error('[eco jobs]', e.message)), 60000);
  });
}

/* ---------- واجهات ---------- */
function profilePayload(gid, uid, name) {
  const u = U(gid, uid), r = c => rankOf(gid, c, uid);
  const body = [
    `**النقاط:** ${u.points.toLocaleString('en')} (ترتيب ${r('points') ?? '—'})`,
    `**الستريك:** ${u.streak} يوم (أطول: ${u.best}) • ترتيب ${r('streak') ?? '—'} ${u.shield ? `• درع ×${u.shield}` : ''}`,
    `**الفويس:** ${fmtVoice(u.voiceMs)} (ترتيب ${r('voice') ?? '—'})`,
    `**الشات:** ${u.msgs.toLocaleString('en')} رسالة (ترتيب ${r('chat') ?? '—'})`,
    u.tkPts ? `**نقاط التكت:** ${u.tkPts.toLocaleString('en')}` : '',
  ].filter(Boolean).join('\n');
  return ui.msg(ui.box({ title: `${E('trophy')} ${name || 'تفاعلي'}`, body, footer: BRAND }), { eph: true });
}

async function handle(i) {
  const [, kind, gid, uid] = i.customId.split(':');
  if (kind === 'rs') {
    if (uid && i.user.id !== uid) return i.reply(ui.msg(ui.box({ body: `${E('cross')} هذا الزر مو لك.` }), { eph: true }));
    const r = restore(gid || i.guildId, uid || i.user.id);
    const p = ui.msg(ui.box({ body: `${E(r.ok ? 'check' : 'cross')} ${r.text}` }));
    return i.guildId ? i.reply({ ...p, flags: p.flags | ui.EPH }) : i.update(p);
  }
  if (kind === 'rm') { const u = U(gid, i.user.id); u.remind = false; dirty = true; return i.update(ui.msg(ui.box({ body: `${E('check')} تم إيقاف التذكير.` }))); }
  if (kind === 'st') return i.reply(profilePayload(i.guildId, i.user.id, i.member?.displayName));
  if (kind === 'rsp') {
    const r = restore(i.guildId, i.user.id);
    return i.reply(ui.msg(ui.box({ body: `${E(r.ok ? 'check' : 'cross')} ${r.text}` }), { eph: true }));
  }
}

async function command(i) {
  const g = G(i.guildId), name = i.commandName, sub = i.options.getSubcommand(false);
  const say = (t, good = true, pub = false) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: !pub }));

  if (name === 'balance') {
    const t = i.options.getUser('user') || i.user, u = U(i.guildId, t.id);
    const nx = $load('promo').nextLine(i.guildId, t.id);
    return i.reply(ui.msg(ui.box({ body: `${E('coin')} رصيد <@${t.id}>: **${u.points.toLocaleString('en')}** نقطة • ستريك **${u.streak}**${nx ? `\n${nx}` : ''}` }), { eph: true }));
  }
  if (name === 'points') {
    const t = i.options.getUser('user'), n = i.options.getInteger('amount');
    if (sub === 'give') { addPoints(i.guildId, t.id, n); return say(`تم إعطاء <@${t.id}> **${n}** نقطة.`, true, true); }
    if (sub === 'remove') { const u = U(i.guildId, t.id); u.points = Math.max(0, u.points - n); dirty = true; return say(`تم خصم **${n}** نقطة من <@${t.id}>.`, true, true); }
    if (sub === 'set') { U(i.guildId, t.id).points = n; dirty = true; return say(`تم ضبط رصيد <@${t.id}> على **${n}**.`, true, true); }
  }
  if (name === 'eco') {
    if (sub === 'streak') { g.cfg.streakChannel = i.options.getChannel('channel').id; dirty = true; return say(`روم الستريك: <#${g.cfg.streakChannel}>`); }
    if (sub === 'streak-panel') {
      const ch = i.options.getChannel('channel');
      await ch.send(ui.msg(ui.box({
        title: `${E('flame')} الستريك`, body: 'أرسل رسالة وحدة كل يوم في روم الستريك عشان يزيد عدادك. إذا فاتك يوم ينكسر، وتقدر تسترجعه.',
        rows: [ui.row(ui.btn('e:st', 'ستريكي', 'trophy'), ui.btn('e:rsp', 'استرجاع ستريكي', 'flame'))], footer: BRAND,
      })));
      return say(`تم نشر لوحة الستريك في ${ch}.`);
    }
    if (sub === 'config') {
      const opt = i.options.getString('option'), val = i.options.getInteger('value');
      g.cfg[opt] = val; dirty = true; return say(`تم ضبط \`${opt}\` على **${val}**.`);
    }
    if (sub === 'milestone') {
      const days = i.options.getInteger('days'), pts = i.options.getInteger('points') || 0, role = i.options.getRole('role');
      g.cfg.milestones[days] = { points: pts, roleId: role?.id || null }; dirty = true;
      return say(`مرحلة ستريك **${days}** يوم: ${pts} نقطة ${role ? `+ رتبة ${role}` : ''}.`);
    }
    if (sub === 'stats') {
      const c = g.cfg;
      return i.reply(ui.msg(ui.box({ title: 'إعدادات النقاط', body: Object.entries(c).filter(([k]) => k !== 'milestones').map(([k, v]) => `\`${k}\`: ${k === 'streakChannel' ? `<#${v}>` : v}`).join('\n') + `\n\nالمراحل: ${Object.entries(c.milestones).map(([d, m]) => `${d}ي→${m.points}`).join('، ') || '—'}`, footer: BRAND }), { eph: true }));
    }
  }
}

module.exports = { G, U, touch, onMessage, start, handle, command, top, rankOf, profilePayload, addPoints, pay, dayStr, fmtVoice, all: () => data, replace: o => { for (const k of Object.keys(data)) delete data[k]; Object.assign(data, o); dirty = true; flush(); }, flush };
};

/* ================= shop ================= */
$f.shop = module => {
// المتجر (شراء بالنقاط) + المهام (رابط تعطي نقاط)
const crypto = require('crypto');
const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const eco = $load('eco');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const SECRET = process.env.DASHBOARD_PASSWORD || process.env.TOKEN || 'teemleo';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url').slice(0, 22);
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const EPHP = p => ({ ...p, flags: p.flags | ui.EPH });
const note = (t, good = true) => ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }));
const TYPE_AR = { role: 'رتبة', shield: 'درع ستريك', code: 'كود', manual: 'منتج يدوي' };

/* ---------- لوحة المتجر ---------- */
function shopPanel(guild) {
  const g = eco.G(guild.id), items = Object.values(g.shop.items);
  const lines = items.map(it => `${E('coin')} **${it.name}** — ${it.price} نقطة${it.stock != null ? ` • متبقي ${Math.max(0, it.stock - it.sold)}` : ''}${it.desc ? `\n-# ${it.desc}` : ''}`).join('\n\n') || 'ما فيه منتجات بعد.';
  const rows = [];
  if (items.length) rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('sh:pick').setPlaceholder('اختر منتج للشراء').addOptions(
    items.slice(0, 25).map(it => ({ label: cut(`${it.name} — ${it.price}`, 100), value: it.id, description: cut(`${TYPE_AR[it.type]}${it.desc ? ' • ' + it.desc : ''}`, 100) })),
  )));
  rows.push(ui.row(ui.btn('sh:bal', 'رصيدي', 'coin')));
  return ui.msg(ui.box({ title: `${E('cart')} المتجر`, body: lines, rows, footer: BRAND }));
}
function taskPanel(guild) {
  const g = eco.G(guild.id), tasks = Object.values(g.tasks);
  const lines = tasks.map(t => `${E('gift')} **${t.name}** — +${t.reward} نقطة${t.cooldownH ? ` • كل ${t.cooldownH} ساعة` : ' • مرة وحدة'}${t.desc ? `\n-# ${t.desc}` : ''}`).join('\n\n') || 'ما فيه مهام بعد.';
  const rows = [];
  for (let k = 0; k < Math.min(tasks.length, 10); k += 5) rows.push(ui.row(...tasks.slice(k, k + 5).map(t => ui.btn(`sh:task:${t.id}`, cut(t.name, 40), 'gift'))));
  return ui.msg(ui.box({ title: `${E('gift')} المهام`, body: lines, rows, footer: BRAND }));
}

/* ---------- الشراء ---------- */
async function buy(i, itemId) {
  const gid = i.guildId, g = eco.G(gid), it = g.shop.items[itemId], uid = i.user.id;
  if (!it) return note('هذا المنتج ما عاد موجود.', false);
  it.bought ||= {};
  if (it.stock != null && it.sold >= it.stock) return note('نفد المخزون.', false);
  if (it.limit && (it.bought[uid] || 0) >= it.limit) return note(`وصلت الحد الأقصى للشراء (${it.limit}).`, false);
  const u = eco.U(gid, uid);
  if (u.points < it.price) return note(`رصيدك ما يكفي. السعر **${it.price}** ورصيدك **${u.points}**.`, false);
  if (it.type === 'code' && !it.codes?.length) return note('ما فيه أكواد متبقية.', false);

  let result = '';
  const refund = () => { u.points += it.price; eco.touch(); };
  eco.pay(gid, uid, it.price);
  try {
    if (it.type === 'role') {
      await i.member.roles.add(it.roleId);
      if (it.durationH) { g.shop.timed.push({ uid, roleId: it.roleId, until: Date.now() + it.durationH * 3600e3 }); }
      result = `تم إعطاؤك رتبة <@&${it.roleId}>${it.durationH ? ` لمدة ${it.durationH} ساعة` : ''}.`;
    } else if (it.type === 'shield') { u.shield++; result = `حصلت على درع ستريك (عندك ${u.shield}). يحمي ستريكك إذا فاتك يوم.`; }
    else if (it.type === 'code') { const code = it.codes.shift(); result = `كودك: \`${code}\``; i.user.send(ui.msg(ui.box({ title: it.name, body: `كودك: \`${code}\``, footer: BRAND }))).catch(() => {}); }
    else { // manual
      const order = ++g.shop.seq; const ch = g.shop.logChannel && await i.guild.channels.fetch(g.shop.logChannel).catch(() => null);
      if (ch) await ch.send(ui.msg(ui.box({ title: `${E('cart')} طلب يدوي #${order}`, body: `**المنتج:** ${it.name}\n**العضو:** <@${uid}>\n**السعر:** ${it.price}`, rows: [ui.row(ui.btn(`sh:done:${uid}:${order}`, 'تم التسليم', 'check'))], footer: BRAND })));
      result = 'تم إنشاء طلبك، الإدارة بتسلّمه لك قريباً.';
    }
  } catch (e) { refund(); return note(`تعذر تنفيذ الشراء: ${e.message}`, false); }
  it.sold++; it.bought[uid] = (it.bought[uid] || 0) + 1; eco.touch();
  const log = g.shop.logChannel && await i.guild.channels.fetch(g.shop.logChannel).catch(() => null);
  if (log && it.type !== 'manual') log.send(ui.msg(ui.box({ title: `${E('cart')} عملية شراء`, body: `<@${uid}> اشترى **${it.name}** بـ ${it.price} نقطة`, footer: BRAND }))).catch(() => {});
  return note(`${result}\nرصيدك الحين: **${u.points}**`);
}

/* ---------- المهام ---------- */
function canClaim(t, uid) {
  const last = t.claims?.[uid];
  if (!last) return { ok: true };
  if (!t.cooldownH) return { ok: false, text: 'أخذت نقاط هذي المهمة من قبل.' };
  const left = last + t.cooldownH * 3600e3 - Date.now();
  return left <= 0 ? { ok: true } : { ok: false, text: `تقدر تعيدها بعد ${Math.ceil(left / 3600e3)} ساعة.` };
}
function award(gid, uid, t) { t.claims ||= {}; t.claims[uid] = Date.now(); eco.addPoints(gid, uid, t.reward); eco.touch(); }

function redeem(token) {
  try {
    const [p, sig] = String(token).split('.');
    if (!p || sig !== sign(p)) return { ok: false, error: 'رابط غير صالح' };
    const d = JSON.parse(Buffer.from(p, 'base64url').toString());
    if (Date.now() > d.x) return { ok: false, error: 'انتهت صلاحية الرابط، ارجع اضغط الزر من ديسكورد' };
    const t = eco.G(d.g).tasks[d.t]; if (!t) return { ok: false, error: 'المهمة غير موجودة' };
    const c = canClaim(t, d.u);
    if (c.ok) award(d.g, d.u, t);
    return { ok: true, url: t.url };
  } catch { return { ok: false, error: 'رابط غير صالح' }; }
}

/* ---------- تفاعلات ---------- */
async function handle(i) {
  const [, kind, a, b] = i.customId.split(':');
  const g = eco.G(i.guildId);
  if (kind === 'bal') return i.reply(EPHP(note(`رصيدك: **${eco.U(i.guildId, i.user.id).points}** نقطة`)));
  if (kind === 'pick') {
    const it = g.shop.items[i.values[0]]; if (!it) return i.reply(EPHP(note('المنتج غير موجود.', false)));
    const u = eco.U(i.guildId, i.user.id);
    return i.reply(ui.msg(ui.box({
      title: it.name, body: `${it.desc || ''}\n**النوع:** ${TYPE_AR[it.type]}\n**السعر:** ${it.price} نقطة\n**رصيدك:** ${u.points}`,
      rows: [ui.row(ui.btn(`sh:ok:${it.id}`, 'تأكيد الشراء', 'check'))],
    }), { eph: true }));
  }
  if (kind === 'ok') return i.update(await buy(i, a));
  if (kind === 'done') {
    if (!i.memberPermissions.has('ManageGuild')) return i.reply(EPHP(note('ما عندك صلاحية.', false)));
    i.client.users.fetch(a).then(u => u.send(ui.msg(ui.box({ body: `${E('check')} تم تسليم طلبك #${b}.`, footer: BRAND }))).catch(() => {})).catch(() => {});
    return i.update(ui.msg(ui.box({ body: `${E('check')} الطلب #${b} للعضو <@${a}> تم تسليمه بواسطة ${i.user}` })));
  }
  if (kind === 'task') {
    const t = g.tasks[a]; if (!t) return i.reply(EPHP(note('المهمة غير موجودة.', false)));
    const c = canClaim(t, i.user.id); if (!c.ok) return i.reply(EPHP(note(c.text, false)));
    const base = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
    if (base) {
      const p = b64({ g: i.guildId, u: i.user.id, t: t.id, x: Date.now() + 15 * 60e3 });
      return i.reply(ui.msg(ui.box({ body: `افتح الرابط تحت وبتنحسب لك **+${t.reward}** نقطة تلقائياً.`, rows: [ui.row(ui.linkBtn(`${base}/go/${p}.${sign(p)}`, 'افتح واستلم النقاط', 'gift'))] }), { eph: true }));
    }
    award(i.guildId, i.user.id, t);
    return i.reply(ui.msg(ui.box({ body: `${E('check')} حصلت على **+${t.reward}** نقطة!`, rows: [ui.row(ui.linkBtn(t.url, 'افتح الرابط', 'link'))] }), { eph: true }));
  }
}

/* ---------- أوامر الإدارة ---------- */
async function command(i) {
  const g = eco.G(i.guildId), name = i.commandName, sub = i.options.getSubcommand();
  const say = (t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));

  if (name === 'shop') {
    if (sub.startsWith('add-')) {
      const type = sub.slice(4), id = String(++g.shop.seq);
      const it = { id, type, name: i.options.getString('name'), price: i.options.getInteger('price'), desc: i.options.getString('desc') || '', stock: i.options.getInteger('stock') ?? null, limit: i.options.getInteger('limit') || 0, sold: 0, bought: {} };
      if (type === 'role') { it.roleId = i.options.getRole('role').id; it.durationH = i.options.getInteger('hours') || 0; }
      if (type === 'code') { it.codes = i.options.getString('codes').split(/[,\n]/).map(s => s.trim()).filter(Boolean); it.stock = it.codes.length; }
      g.shop.items[id] = it; eco.touch();
      return say(`تمت إضافة **${it.name}** (آيدي \`${id}\`). انشر اللوحة بـ \`/shop panel\`.`);
    }
    if (sub === 'remove') { const id = i.options.getString('id'); if (!g.shop.items[id]) return say('الآيدي غير موجود.', false); delete g.shop.items[id]; eco.touch(); return say('تم الحذف.'); }
    if (sub === 'list') return i.reply(ui.msg(ui.box({ title: 'المنتجات', body: Object.values(g.shop.items).map(it => `\`${it.id}\` **${it.name}** — ${it.price} • ${TYPE_AR[it.type]} • مباع ${it.sold}`).join('\n') || 'ما فيه.', footer: BRAND }), { eph: true }));
    if (sub === 'panel') {
      const ch = i.options.getChannel('channel'); await ch.send(shopPanel(i.guild)); return say(`تم نشر المتجر في ${ch}.`);
    }
    if (sub === 'log') { g.shop.logChannel = i.options.getChannel('channel').id; eco.touch(); return say('تم تحديد روم لوق المتجر.'); }
  }
  if (name === 'task') {
    if (sub === 'add') {
      const id = String(++g.shop.seq);
      g.tasks[id] = { id, name: i.options.getString('name'), url: i.options.getString('url'), reward: i.options.getInteger('reward'), desc: i.options.getString('desc') || '', cooldownH: i.options.getInteger('cooldown_hours') || 0, claims: {} };
      eco.touch(); return say(`تمت إضافة المهمة (آيدي \`${id}\`). انشر اللوحة بـ \`/task panel\`.`);
    }
    if (sub === 'remove') { const id = i.options.getString('id'); if (!g.tasks[id]) return say('الآيدي غير موجود.', false); delete g.tasks[id]; eco.touch(); return say('تم الحذف.'); }
    if (sub === 'list') return i.reply(ui.msg(ui.box({ title: 'المهام', body: Object.values(g.tasks).map(t => `\`${t.id}\` **${t.name}** +${t.reward} • ${Object.keys(t.claims || {}).length} استلموا`).join('\n') || 'ما فيه.', footer: BRAND }), { eph: true }));
    if (sub === 'panel') { const ch = i.options.getChannel('channel'); await ch.send(taskPanel(i.guild)); return say(`تم نشر المهام في ${ch}.`); }
  }
}

function start(client) {
  client.once('ready', () => {
    setInterval(async () => {   // إزالة الرتب المؤقتة المنتهية
      for (const guild of client.guilds.cache.values()) {
        const g = eco.G(guild.id), now = Date.now(), done = g.shop.timed.filter(t => t.until <= now);
        if (!done.length) continue;
        g.shop.timed = g.shop.timed.filter(t => t.until > now); eco.touch();
        for (const t of done) { const m = await guild.members.fetch(t.uid).catch(() => null); await m?.roles.remove(t.roleId).catch(() => {}); }
      }
    }, 60000);
  });
}

module.exports = { start, handle, command, redeem };
};

/* ================= top ================= */
$f.top = module => {
// رسالة التوب: صورة (متحركة) + أزرار (ستريك / فويس / شات / نقاط) + تفاعلي
// الإرسال: /top send (أو /eco top) أو النصي: -top / -توب
const { AttachmentBuilder } = require('discord.js');
const eco = $load('eco');
const cards = require('./core')('cards');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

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
  return cards.topCard({ title: C.title, subtitle: `${C.sub} • ${BRAND}`, rows, cols: C.cols, note: live ? 'Updates every 2 min' : BRAND }, { animated });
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
};

/* ================= ranks ================= */
$f.ranks = module => {
// رتب الإداريين: ترقية بالنقاط + التكت + الأيام (تبدأ من الصفر بعد كل ترقية) + بطاقة رتبتي
// النقاط = تكت×10 + كل 100 رسالة×5 + كل ساعة فويس×3   (نفس rank_card.py)
const { AttachmentBuilder, PermissionFlagsBits: P } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const cards = require('./core')('cards');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const DAY = 86400e3;
const DEFAULT_LADDER = [
  ['Trial', 0, 0, 0], ['Trainee', 60, 2, 5], ['Trusted', 100, 3, 7], ['Newbie', 140, 4, 7], ['Normal', 170, 4, 10], ['Noble', 200, 5, 10],
  ['Skilled', 250, 6, 14], ['Senior', 750, 18, 30], ['Supreme', 1100, 25, 45], ['Ace', 1500, 35, 60], ['Alpha', 2200, 50, 90],
].map(([name, points, tickets, days]) => ({ name, points, tickets, days, roleId: null }));
const NAMES = DEFAULT_LADDER.map(r => r.name);

const R = gid => {
  const r = (db.guild(gid).ranks ||= {});
  if (!r.ladder?.length) r.ladder = JSON.parse(JSON.stringify(DEFAULT_LADDER));
  r.users ||= {}; r.pending ||= {}; if (r.warnDelay == null) r.warnDelay = 7;
  if (r.inactivity == null) r.inactivity = true;
  return r;
};
const pts = rec => rec.tickets * 10 + Math.floor(rec.msgs / 100) * 5 + Math.floor((rec.voiceMs / 3600e3) * 3);
const daysOf = rec => Math.floor((Date.now() - rec.since) / DAY);
const idx = (r, name) => r.ladder.findIndex(x => x.name === name);
const note = (t, good = true) => ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true });
const isReviewer = (m, r) => m.permissions.has(P.ManageRoles) || m.permissions.has(P.ManageGuild) || (r.reviewRole && m.roles.cache.has(r.reviewRole));

// حالة العضو: لو ما له سجل نحدد رتبته من رتبه بالسيرفر (أعلى رتبة بالسلم يملكها)
function stateOf(gid, member, { create = true } = {}) {
  const r = R(gid); let rec = r.users[member.id];
  if (rec) return rec;
  if (!create) return null;
  if (r.adminRole && member.roles.cache.has(r.adminRole)) rec = { rank: 'Admin' };
  else {
    const held = r.ladder.filter(x => x.roleId && member.roles.cache.has(x.roleId));
    if (!held.length) return null;
    rec = { rank: held[held.length - 1].name };
  }
  Object.assign(rec, { since: Date.now(), tickets: 0, msgs: 0, voiceMs: 0, warns: 0, delay: 0, last: Date.now(), excuse: 0 });
  r.users[member.id] = rec; db.save(); return rec;
}

// يطابق السجل مع رتب العضو. changed = رتبه تغيرت يدوياً
function syncMember(member, changed = false) {
  if (member.user.bot) return;
  const r = R(member.guild.id), rec = r.users[member.id];
  if (!rec) return void stateOf(member.guild.id, member);
  if (!changed) return;
  const admin = r.adminRole && member.roles.cache.has(r.adminRole);
  const held = r.ladder.filter(x => x.roleId && member.roles.cache.has(x.roleId));
  const rank = admin ? 'Admin' : held[held.length - 1]?.name;
  if (rank && rank !== rec.rank) { reset(rec, rank); db.save(); }   // ترقية أو تنزيل يدوي: يبدأ العد من جديد
}

// الشروط للرتبة التالية. missing = اللي ناقص
function progress(r, rec) {
  const i = idx(r, rec.rank);
  if (rec.rank === 'Admin' || i < 0 || i >= r.ladder.length - 1) return { next: null };
  const nx = r.ladder[i + 1], have = [pts(rec), rec.tickets, daysOf(rec)], need = [nx.points, nx.tickets, nx.days + rec.delay];
  const clean = { Senior: 30, Supreme: 30, Ace: 60, Alpha: 60 }[nx.name] || 0;
  const lastWarn = Math.max(0, ...(rec.warnAt || []));
  const block = clean && Date.now() - lastWarn < clean * DAY ? ` • لازم بدون إنذار آخر ${clean} يوم` : '';
  return { next: nx, have, need, block, ok: !block && have.every((h, k) => h >= need[k]) };
}

/* ---------- العدّادات (تُستدعى من الشات/الفويس/التكت) ---------- */
const recent = new Map();
function onMessage(client, m) {
  if (!m.guildId || m.author.bot || !m.member) return;
  const rec = stateOf(m.guildId, m.member); if (!rec) return;
  const text = (m.content || '').trim(), pre = db.guild(m.guildId).settings.prefix || '-';
  if (!text && !m.attachments.size) return;
  if (/^[\/!.\-$?+*;,#]/.test(text) || (pre && text.startsWith(pre))) return;                 // أوامر البوتات ما تنحسب
  if (text && text.length < 3 && !m.attachments.size) return;
  const key = m.guildId + m.author.id, st = recent.get(key) || { t: 0, last: [] }, now = Date.now();
  if (now - st.t < 5000) return;                                                              // سبام
  const norm = text.toLowerCase().replace(/\s+/g, ' ');
  if (norm && st.last.includes(norm)) return;                                                 // تكرار
  st.t = now; st.last = [norm, ...st.last].slice(0, 4); recent.set(key, st);
  rec.msgs++; rec.last = now; db.save();
}
function voice(guild, member) {
  const rec = stateOf(guild.id, member); if (!rec) return;
  rec.voiceMs += 60000; rec.last = Date.now(); db.save();
}
function ticketDone(guild, uid) {
  const rec = R(guild.id).users[uid]; if (!rec) return;      // لو ما له سجل: ينعد أول ما يتسجل (يتسجل بأول رسالة/فويس)
  rec.tickets++; rec.last = Date.now(); db.save();
}
async function ticketDoneAsync(guild, uid) {
  const m = await guild.members.fetch(uid).catch(() => null);
  if (m) stateOf(guild.id, m);
  ticketDone(guild, uid);
}

/* ---------- البطاقة ---------- */
async function cardPayload(guild, member) {
  const r = R(guild.id), rec = stateOf(guild.id, member);
  if (!rec) return ui.msg(ui.box({ body: `${E('cross')} ما عندك رتبة من سلم الإداريين.` }), { eph: true });
  const pg = progress(r, rec), name = member.displayName;
  const buf = await cards.rankCard(rec.rank === 'Admin'
    ? { name, rank: 'Admin', next: null, final: 'أنت Admin، أعلى رتبة 👑' }
    : { name, rank: rec.rank, next: pg.next?.name || null, have: pg.have, need: pg.need });
  const rows = pg.next ? [ui.row(ui.btn('rk:req', pg.ok ? 'طلب الترقية' : 'طلب الترقية (غير مكتمل)', 'up'))] : [];
  const warn = rec.warns ? `-# إنذارات: ${rec.warns} (أخّرت الترقية ${rec.delay} يوم)` : undefined;
  return ui.msg(ui.box({ image: 'attachment://rank.png', rows, footer: warn }), { files: [new AttachmentBuilder(buf, { name: 'rank.png' })] });
}

/* ---------- ترقية / تنزيل ---------- */
const logTo = (guild, text) => {
  const ch = R(guild.id).log && guild.channels.cache.get(R(guild.id).log);
  return ch?.send({ ...ui.msg(ui.box({ body: text, footer: BRAND })), allowedMentions: { parse: [] } }).catch(() => {});
};
function reset(rec, rank) { Object.assign(rec, { rank, since: Date.now(), tickets: 0, msgs: 0, voiceMs: 0, warns: 0, delay: 0, last: Date.now() }); }
async function swapRole(guild, member, fromRole, toRole) {
  if (fromRole && fromRole !== toRole && member.roles.cache.has(fromRole)) await member.roles.remove(fromRole, 'تغيير رتبة إداري');
  if (toRole && !member.roles.cache.has(toRole)) await member.roles.add(toRole, 'تغيير رتبة إداري');
}
async function promote(guild, member, by, { force = false } = {}) {
  const r = R(guild.id), rec = stateOf(guild.id, member);
  if (!rec) return { ok: false, msg: 'العضو مو بسلم الرتب. سجّله بـ `/rank enroll`.' };
  const pg = progress(r, rec);
  if (!pg.next) return { ok: false, msg: rec.rank === 'Admin' ? 'هو Admin.' : 'وصل لآخر رتبة بالسلم (Admin باختيار الإدارة: `/rank admin`).' };
  if (!pg.ok && !force) return { ok: false, msg: `الشروط ناقصة: ${['النقاط', 'التكت', 'الأيام'].map((l, k) => `${l} ${pg.have[k]}/${pg.need[k]}`).join(' • ')}${pg.block}` };
  const cur = r.ladder[idx(r, rec.rank)];
  try { await swapRole(guild, member, cur.roleId, pg.next.roleId); }
  catch (e) { return { ok: false, msg: `ما قدرت أغيّر الرتبة: ${e.message}. تأكد إن رتبة البوت أعلى من رتب السلم.` }; }
  const from = rec.rank; reset(rec, pg.next.name); delete r.pending[member.id]; db.save();
  logTo(guild, `${E('up')} ترقية: <@${member.id}> من **${from}** إلى **${pg.next.name}**${force ? ' (تجاوز الشروط)' : ''} — بواسطة <@${by}>`);
  member.send(ui.msg(ui.box({ title: `${E('up')} مبروك الترقية!`, body: `تمت ترقيتك إلى **${pg.next.name}** في **${guild.name}**. عدّاد النقاط والتكت والأيام بدأ من الصفر.`, footer: BRAND }))).catch(() => {});
  return { ok: true, msg: `تمت ترقية <@${member.id}> من **${from}** إلى **${pg.next.name}**.`, missingRole: !pg.next.roleId };
}
async function demote(guild, member, by, why = '') {
  const r = R(guild.id), rec = stateOf(guild.id, member);
  if (!rec) return { ok: false, msg: 'العضو مو بسلم الرتب.' };
  const i = rec.rank === 'Admin' ? r.ladder.length : idx(r, rec.rank);
  if (i <= 0) return { ok: false, msg: 'هذي أدنى رتبة.' };
  const to = r.ladder[i - 1], fromRole = rec.rank === 'Admin' ? r.adminRole : r.ladder[i].roleId;
  try { await swapRole(guild, member, fromRole, to.roleId); } catch (e) { return { ok: false, msg: `ما قدرت أغيّر الرتبة: ${e.message}` }; }
  const from = rec.rank; reset(rec, to.name); db.save();
  logTo(guild, `${E('cross')} تنزيل رتبة: <@${member.id}> من **${from}** إلى **${to.name}**${why ? ` — ${why}` : ''}${by ? ` — بواسطة <@${by}>` : ''}`);
  return { ok: true, msg: `تم تنزيل <@${member.id}> من **${from}** إلى **${to.name}**.` };
}

/* ---------- تفاعلات: طلب الترقية + قبول/رفض + لوحة ---------- */
async function handle(i) {
  const [, act, arg] = i.customId.split(':'), r = R(i.guildId);
  if (act === 'me') return i.reply({ ...(await cardPayload(i.guild, i.member)), flags: ui.V2 | ui.EPH });
  if (act === 'req') {
    const rec = stateOf(i.guildId, i.member); if (!rec) return i.reply(note('ما عندك رتبة من سلم الإداريين.', false));
    const pg = progress(r, rec);
    if (!pg.next) return i.reply(note('ما فيه رتبة أعلى تطلبها.', false));
    if (!pg.ok) return i.reply(note(`الشروط ناقصة: ${['النقاط', 'التكت', 'الأيام'].map((l, k) => `${l} ${pg.have[k]}/${pg.need[k]}`).join(' • ')}${pg.block}`, false));
    if (r.pending[i.user.id]) return i.reply(note('طلبك الحالي قيد المراجعة.', false));
    const ch = r.requests && i.guild.channels.cache.get(r.requests);
    if (!ch) return i.reply(note('روم طلبات الترقية غير محدد، كلّم الإدارة.', false));
    const m = await ch.send({
      ...ui.msg(ui.box({
        title: `${E('up')} طلب ترقية`,
        body: `<@${i.user.id}> يطلب الترقية من **${rec.rank}** إلى **${pg.next.name}**\nالنقاط **${pg.have[0]}** • التكت **${pg.have[1]}** • الأيام **${pg.have[2]}**${['Ace', 'Alpha'].includes(pg.next.name) ? '\nيحتاج تصويت الإدارة العليا قبل القبول' : ''}`,
        rows: [ui.row(ui.btn(`rk:ok:${i.user.id}`, 'قبول', 'check'), ui.btn(`rk:no:${i.user.id}`, 'رفض', 'cross'))], footer: BRAND,
      }), { pre: r.reviewRole ? `<@&${r.reviewRole}>` : undefined }),
      allowedMentions: { roles: r.reviewRole ? [r.reviewRole] : [] },
    }).catch(() => null);
    if (!m) return i.reply(note('ما قدرت أرسل الطلب، تأكد من صلاحياتي بروم الطلبات.', false));
    r.pending[i.user.id] = m.id; db.save();
    return i.reply(note('تم إرسال طلب الترقية للمراجعة.'));
  }
  if (act === 'ok' || act === 'no') {
    if (!isReviewer(i.member, r)) return i.reply(note('المراجعة للمسؤولين فقط.', false));
    delete r.pending[arg]; db.save();
    if (act === 'no') return i.update(ui.msg(ui.box({ body: `${E('cross')} تم رفض طلب <@${arg}> بواسطة <@${i.user.id}>`, footer: BRAND })));
    await i.deferUpdate();
    const target = await i.guild.members.fetch(arg).catch(() => null);
    if (!target) return i.editReply(ui.msg(ui.box({ body: `${E('cross')} العضو <@${arg}> مو بالسيرفر.` })));
    const res = await promote(i.guild, target, i.user.id);
    return i.editReply(ui.msg(ui.box({ body: `${E(res.ok ? 'check' : 'cross')} ${res.msg}${res.ok ? `\nبواسطة <@${i.user.id}>` : ''}`, footer: BRAND })));
  }
}

/* ---------- الغياب (اختياري: /rank setup inactivity:true) ---------- */
async function tick(client) {
  for (const guild of client.guilds.cache.values()) {
    const r = R(guild.id); if (!r.inactivity) continue;
    for (const [uid, rec] of Object.entries(r.users)) {
      if (rec.rank === 'Trial' || rec.rank === 'Admin') continue;
      if (rec.excuse > Date.now() || Date.now() - rec.last < 14 * DAY) continue;
      const m = await guild.members.fetch(uid).catch(() => null);
      if (!m) { delete r.users[uid]; continue; }
      const res = await demote(guild, m, null, 'غياب أسبوعين بدون عذر');
      if (!res.ok) rec.last = Date.now();   // ما نكرر المحاولة كل ساعة
    }
  }
}
async function enrollAll(client) {
  for (const guild of client.guilds.cache.values()) {
    await guild.members.fetch().catch(e => console.error('[ranks] members', e.message));
    if (!R(guild.id).ladder.some(x => x.roleId)) linkRoles(guild);
    for (const m of guild.members.cache.values()) syncMember(m);
  }
}
function start(client) {
  client.once('ready', () => {
    enrollAll(client).catch(e => console.error('[ranks]', e.message));
    setInterval(() => tick(client).catch(e => console.error('[ranks]', e.message)), 3600e3);
  });
  client.on('guildMemberUpdate', (before, after) => {
    const ids = [...R(after.guild.id).ladder.map(x => x.roleId), R(after.guild.id).adminRole].filter(Boolean);
    if (ids.some(id => before.roles.cache.has(id) !== after.roles.cache.has(id))) syncMember(after, true);
  });
}

/* ---------- لوحة الشرح ---------- */
function panelMsg(r, image) {
  const table = r.ladder.slice(1).map(x => `**${x.name}** — ${x.points} نقطة • ${x.tickets} تكت • ${x.days} يوم`).join('\n');
  return ui.msg(ui.box({
    title: 'نظام رتب الإداريين', image: image || undefined,
    body: [
      '### كيف تترقى؟', '1. اجمع النقاط المطلوبة للرتبة التالية', '2. أكمل أقل عدد تكتات وأقل عدد أيام', '3. اضغط **طلب الترقية** تحت', '4. المسؤول يراجع نشاطك ويعطيك الرتبة',
      '-# النقاط والتكتات والأيام تبدأ من صفر بعد كل ترقية',
      '### النقاط', 'التكت المُستلَم والمُنجَز = **10** نقاط', 'كل **100** رسالة = **5** نقاط (السبام والتكرار وأوامر البوتات ما تنحسب)', 'كل **ساعة** فويس = **3** نقاط (AFK والدفن (Deafen) والجلوس لحالك ما تنحسب)',
      '### السلم', table, `Admin: باختيار الإدارة العليا من Alpha فقط`,
      '### الشروط', `كل إنذار يأخر الترقية **${r.warnDelay}** أيام`, 'الغياب أسبوعين بدون عذر ينزلك رتبة', 'Senior وSupreme: بدون إنذار آخر 30 يوم', 'Ace وAlpha: بدون إنذار آخر 60 يوم + تصويت الإدارة العليا',
    ].join('\n'),
    rows: [ui.row(ui.btn('rk:me', 'رتبتي', 'trophy'), ui.btn('rk:req', 'طلب الترقية', 'up'))], footer: BRAND,
  }));
}

/* ---------- أوامر الإدارة ---------- */
async function command(i) {
  const r = R(i.guildId), sub = i.options.getSubcommand(), say = (t, g = true) => i.reply(note(t, g));
  const member = async () => i.options.getMember('user') || i.guild.members.fetch(i.options.getUser('user').id).catch(() => null);

  if (sub === 'setup') {
    const out = [], ch = n => i.options.getChannel(n), role = n => i.options.getRole(n), inact = i.options.getBoolean('inactivity');
    if (ch('log')) { r.log = ch('log').id; out.push(`اللوق: ${ch('log')}`); }
    if (ch('requests')) { r.requests = ch('requests').id; out.push(`روم الطلبات: ${ch('requests')}`); }
    if (role('review_role')) { r.reviewRole = role('review_role').id; out.push(`رتبة المراجعين: ${role('review_role')}`); }
    if (role('admin_role')) { r.adminRole = role('admin_role').id; out.push(`رتبة Admin: ${role('admin_role')}`); }
    if (i.options.getInteger('warn_delay') != null) { r.warnDelay = i.options.getInteger('warn_delay'); out.push(`تأخير كل إنذار: ${r.warnDelay} يوم`); }
    if (inact != null) { r.inactivity = inact; out.push(`تنزيل الغائبين أسبوعين تلقائياً: **${inact ? 'مفعل' : 'معطل'}**`); }
    db.save(); return say(out.join('\n') || 'ما غيّرت شي.');
  }
  if (sub === 'role') {
    const name = i.options.getString('rank'), x = r.ladder[idx(r, name)], role = i.options.getRole('role');
    x.roleId = role.id; db.save();
    const me = i.guild.members.me, warn = me && role.position >= me.roles.highest.position ? '\nتنبيه: رتبة البوت لازم تكون **أعلى** من هذي الرتبة.' : '';
    return say(`ربطت **${name}** بالرتبة ${role}.${warn}`);
  }
  if (sub === 'req') {
    const name = i.options.getString('rank'), x = r.ladder[idx(r, name)];
    for (const [o, k] of [['points', 'points'], ['tickets', 'tickets'], ['days', 'days']]) { const v = i.options.getInteger(o); if (v != null) x[k] = v; }
    db.save(); return say(`شروط **${name}**: ${x.points} نقطة • ${x.tickets} تكت • ${x.days} يوم`);
  }
  if (sub === 'list') {
    const body = r.ladder.map(x => `**${x.name}** ${x.roleId ? `<@&${x.roleId}>` : '`بدون رتبة مربوطة`'} — ${x.points}ن • ${x.tickets}ت • ${x.days}ي`).join('\n');
    return i.reply(ui.msg(ui.box({ title: 'سلم الرتب', body: `${body}\n\nAdmin: ${r.adminRole ? `<@&${r.adminRole}>` : '—'} • اللوق: ${r.log ? `<#${r.log}>` : '—'} • الطلبات: ${r.requests ? `<#${r.requests}>` : '—'}\nتنزيل الغياب التلقائي: ${r.inactivity ? 'مفعل' : 'معطل'}`, footer: BRAND }), { eph: true }));
  }
  if (sub === 'panel') {
    const ch = i.options.getChannel('channel'); await ch.send(panelMsg(r, i.options.getString('image')));
    return say(`تم نشر لوحة الرتب في ${ch}.`);
  }
  const m = await member(); if (!m) return say('العضو مو موجود بالسيرفر.', false);
  if (sub === 'enroll') {
    const name = i.options.getString('rank'), rec = R(i.guildId).users[m.id];
    const cur = rec || {}; Object.assign(cur, { since: Date.now(), tickets: 0, msgs: 0, voiceMs: 0, warns: 0, delay: 0, last: Date.now(), excuse: 0 }); cur.rank = name; r.users[m.id] = cur;
    const role = r.ladder[idx(r, name)].roleId; if (role && !m.roles.cache.has(role)) await m.roles.add(role).catch(() => {});
    db.save(); return say(`تم تسجيل <@${m.id}> برتبة **${name}** (العدّادات من الصفر).`);
  }
  if (sub === 'check') {
    const rec = stateOf(i.guildId, m); if (!rec) return say('العضو مو بسلم الرتب.', false);
    const pg = progress(r, rec);
    return i.reply(ui.msg(ui.box({
      title: `${m.displayName} — ${rec.rank}`,
      body: pg.next ? `الرتبة التالية: **${pg.next.name}**\nالنقاط **${pg.have[0]}/${pg.need[0]}** • التكت **${pg.have[1]}/${pg.need[1]}** • الأيام **${pg.have[2]}/${pg.need[2]}**\n${pg.ok ? 'مستوفي الشروط ✅' : 'الشروط غير مكتملة'}\nإنذارات: ${rec.warns} • رسائل: ${rec.msgs} • فويس: ${Math.floor(rec.voiceMs / 60000)} دقيقة` : 'أعلى رتبة بالسلم.',
      footer: BRAND,
    }), { eph: true }));
  }
  if (sub === 'promote') {
    await i.deferReply({ flags: ui.EPH }); const res = await promote(i.guild, m, i.user.id, { force: i.options.getBoolean('force') });
    return i.editReply(`${res.ok ? '✅' : '❌'} ${res.msg}${res.missingRole ? '\nتنبيه: الرتبة الجديدة غير مربوطة بـ `/rank role`.' : ''}`);
  }
  if (sub === 'demote') { await i.deferReply({ flags: ui.EPH }); const res = await demote(i.guild, m, i.user.id, i.options.getString('reason') || ''); return i.editReply(`${res.ok ? '✅' : '❌'} ${res.msg}`); }
  if (sub === 'admin') {
    const rec = stateOf(i.guildId, m);
    if (!rec || rec.rank !== 'Alpha') return say('Admin يُعطى من رتبة **Alpha** فقط.', false);
    if (!r.adminRole) return say('حدد رتبة Admin أول: `/rank setup admin_role:`', false);
    try { await swapRole(i.guild, m, r.ladder[idx(r, 'Alpha')].roleId, r.adminRole); } catch (e) { return say(`ما قدرت أغيّر الرتبة: ${e.message}`, false); }
    reset(rec, 'Admin'); db.save(); logTo(i.guild, `${E('up')} <@${m.id}> صار **Admin** — بواسطة <@${i.user.id}>`);
    return say(`<@${m.id}> صار Admin.`);
  }
  if (sub === 'warn') {
    const rec = stateOf(i.guildId, m); if (!rec) return say('العضو مو بسلم الرتب.', false);
    rec.warns++; rec.delay += r.warnDelay; (rec.warnAt ||= []).push(Date.now()); db.save();
    logTo(i.guild, `${E('cross')} إنذار لـ <@${m.id}>: ${i.options.getString('reason') || 'بدون سبب'} — تأخرت ترقيته ${r.warnDelay} أيام (المجموع ${rec.delay}) — بواسطة <@${i.user.id}>`);
    return say(`تم إنذار <@${m.id}>. الترقية تأخرت ${r.warnDelay} أيام (المجموع ${rec.delay}).`);
  }
  if (sub === 'unwarn') {
    const rec = stateOf(i.guildId, m); if (!rec || !rec.warns) return say('ما عليه إنذارات.', false);
    rec.warns--; rec.warnAt?.pop(); rec.delay = Math.max(0, rec.delay - r.warnDelay); db.save(); return say(`تم سحب إنذار. المتبقي ${rec.warns}.`);
  }
  if (sub === 'excuse') {
    const rec = stateOf(i.guildId, m); if (!rec) return say('العضو مو بسلم الرتب.', false);
    rec.excuse = Date.now() + i.options.getInteger('days') * DAY; db.save(); return say(`<@${m.id}> معذور ${i.options.getInteger('days')} يوم (ما ينزل رتبته بالغياب).`);
  }
}

// يدور على الرتب بأسمائها ويربطها بالسلم
function linkRoles(guild) {
  const r = R(guild.id), clean = s => s.normalize('NFKC').toLowerCase();
  const roles = [...guild.roles.cache.values()].filter(x => !x.managed && x.id !== guild.id);
  const find = name => {
    const n = name.toLowerCase();
    let hit = roles.filter(x => clean(x.name).replace(/[^\p{L}]/gu, '') === n);
    if (!hit.length && n !== 'admin') hit = roles.filter(x => clean(x.name).split(/[^\p{L}]+/u).includes(n));
    return hit.length === 1 ? hit[0] : null;   // لو فيه أكثر من رتبة بنفس الاسم ما نخمّن
  };
  const found = {}, missing = [];
  for (const name of [...NAMES, 'Admin']) { const x = find(name); if (x) found[name] = x; else missing.push(name); }
  for (const step of r.ladder) if (found[step.name]) step.roleId = found[step.name].id;
  if (found.Admin) r.adminRole = found.Admin.id;
  db.save();
  return { found, missing };
}

module.exports = { handle, command, onMessage, voice, ticketDoneAsync, cardPayload, start, tick, NAMES, linkRoles };
};

/* ================= promo ================= */
$f.promo = module => {
// نظام الترقيات: سلم رتب بالنقاط. كل درجة = (نقاط، رتبة، مصدر)
// المصدر: all = كل النقاط المكتسبة (ما تنقص لو صرفتها بالمتجر) • tickets = نقاط التكت فقط (للإداريين)
const db = require('./core')('db');
const eco = $load('eco');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const SRC = { all: 'كل النقاط المكتسبة', tickets: 'نقاط التكت فقط' };
const P = gid => db.guild(gid).promo;
const valueOf = (u, src) => (src === 'tickets' ? u.tkPts || 0 : u.earned ?? u.points);
const steps = (p, src) => p.ladder.filter(s => (s.source || 'all') === src).sort((a, b) => a.points - b.points);
const note = (t, good = true) => ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true });

// سطر "الترقية القادمة" يظهر في /balance
function nextLine(gid, uid) {
  const p = P(gid); if (!p.ladder.length) return '';
  const u = eco.U(gid, uid), out = [];
  for (const src of ['all', 'tickets']) {
    const st = steps(p, src); if (!st.length) continue;
    const v = valueOf(u, src), nx = st.find(s => s.points > v);
    if (nx) out.push(`${E('up')} الترقية القادمة (${SRC[src]}): <@&${nx.roleId}> بعد **${(nx.points - v).toLocaleString('en')}** نقطة (${v.toLocaleString('en')}/${nx.points.toLocaleString('en')})`);
    else out.push(`${E('trophy')} وصلت لأعلى رتبة في سلم ${SRC[src]}.`);
  }
  return out.join('\n');
}

async function grant(client, guild, p, uid, u, src, target, track) {
  u.promo ||= {};
  if (u.pf && Date.now() - u.pf < 30 * 60e3) return;                   // فشل قريب: ننتظر نصف ساعة
  const role = guild.roles.cache.get(target.roleId);
  if (!role) { u.promo[src] = target.roleId; eco.touch(); return; }    // الرتبة انحذفت
  const member = await guild.members.fetch(uid).catch(() => null);
  if (!member) { u.promo[src] = target.roleId; eco.touch(); return; }  // العضو طلع
  const had = member.roles.cache.has(target.roleId);
  try {
    if (!had) await member.roles.add(target.roleId, 'ترقية بالنقاط');
    if (p.replace) {
      const lower = track.filter(s => s.roleId !== target.roleId && member.roles.cache.has(s.roleId)).map(s => s.roleId);
      if (lower.length) await member.roles.remove(lower, 'ترقية بالنقاط');
    }
  } catch (e) {
    u.pf = Date.now(); eco.touch();
    console.error('[promo]', `ما قدرت أعطي الرتبة ${role.name}:`, e.message, '— تأكد إن رتبة البوت أعلى من الرتبة');
    return;
  }
  u.promo[src] = target.roleId; u.pf = null; eco.touch();
  if (had) return;                                                      // كان عنده الرتبة من قبل: بدون إعلان
  const v = valueOf(u, src);
  const text = `${E('up')} ترقية! <@${uid}> وصل لرتبة <@&${target.roleId}> (${v.toLocaleString('en')} نقطة)`;
  const ch = p.log && guild.channels.cache.get(p.log);
  ch?.send({ ...ui.msg(ui.box({ title: 'ترقية جديدة', body: text, footer: BRAND })), allowedMentions: { parse: [] } }).catch(() => {});
  member.send(ui.msg(ui.box({ title: `${E('up')} مبروك الترقية!`, body: `وصلت لرتبة **${role.name}** في **${guild.name}** (${v.toLocaleString('en')} نقطة).`, footer: BRAND }))).catch(() => {});
}

// يفحص كل دقيقة. حد أقصى 25 عضو لكل سيرفر بالدورة عشان ما نضغط الـ API
async function tick(client) {
  for (const guild of client.guilds.cache.values()) {
    const p = P(guild.id); if (!p.ladder.length) continue;
    const users = eco.G(guild.id).users;
    let budget = 25;
    for (const src of ['all', 'tickets']) {
      const track = steps(p, src); if (!track.length) continue;
      for (const [uid, u] of Object.entries(users)) {
        if (budget <= 0) break;
        const v = valueOf(u, src); let target = null;
        for (const s of track) if (v >= s.points) target = s;
        if (!target || u.promo?.[src] === target.roleId) continue;
        budget--;
        await grant(client, guild, p, uid, u, src, target, track);
      }
    }
  }
}

function start(client) {
  client.once('ready', () => setInterval(() => tick(client).catch(e => console.error('[promo]', e.message)), 60000));
}

async function command(i) {
  const p = P(i.guildId), sub = i.options.getSubcommand();
  if (sub === 'add') {
    const points = i.options.getInteger('points'), role = i.options.getRole('role'), source = i.options.getString('source') || 'all';
    p.ladder = p.ladder.filter(s => s.roleId !== role.id);
    p.ladder.push({ points, roleId: role.id, source }); db.save();
    const me = i.guild.members.me;
    const warn = role.managed || (me && role.position >= me.roles.highest.position) ? `\n${E('cross')} تنبيه: رتبة البوت لازم تكون **أعلى** من ${role} وإلا ما يقدر يعطيها.` : '';
    return i.reply(note(`تمت إضافة درجة: **${points.toLocaleString('en')}** نقطة (${SRC[source]}) ← ${role}${warn}`));
  }
  if (sub === 'remove') {
    const role = i.options.getRole('role'), n = p.ladder.length;
    p.ladder = p.ladder.filter(s => s.roleId !== role.id); db.save();
    return i.reply(note(n === p.ladder.length ? 'هذي الرتبة مو بالسلم.' : 'تم حذف الدرجة.', n !== p.ladder.length));
  }
  if (sub === 'log') { p.log = i.options.getChannel('channel').id; db.save(); return i.reply(note(`روم إعلان الترقيات: <#${p.log}>`)); }
  if (sub === 'mode') { p.replace = i.options.getBoolean('replace'); db.save(); return i.reply(note(p.replace ? 'عند الترقية تُسحب رتبة الدرجة السابقة.' : 'رتب الدرجات السابقة تبقى مع العضو.')); }
  if (sub === 'progress') {
    const u = i.options.getUser('user') || i.user;
    return i.reply(ui.msg(ui.box({ title: `تقدّم ${u.displayName || u.username}`, body: nextLine(i.guildId, u.id) || 'ما فيه سلم ترقيات بعد.', footer: BRAND }), { eph: true }));
  }
  // list
  const lines = ['all', 'tickets'].flatMap(src => steps(p, src).map(s => `**${s.points.toLocaleString('en')}** نقطة ← <@&${s.roleId}> • ${SRC[src]}`));
  return i.reply(ui.msg(ui.box({
    title: `${E('up')} سلم الترقيات`,
    body: `${lines.join('\n') || 'ما فيه درجات. أضف بـ `/promo add`.'}\n\n**سحب الرتبة السابقة:** ${p.replace ? 'نعم' : 'لا'} • **روم الإعلان:** ${p.log ? `<#${p.log}>` : '—'}`,
    footer: BRAND,
  }), { eph: true }));
}

module.exports = { start, command, nextLine, tick };
};

/* ================= xp ================= */
$f.xp = module => {
// نظام XP: كتابي + فويس + بطاقة تنرسل لما تكتب id
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { AttachmentBuilder, EmbedBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const db = require('./core')('pdb');
const { UserError, idOf, getMember, findRole, findChannel, usage, send } = require('./core')('utils');
GlobalFonts.registerFromPath(path.join(__dirname, '..', 'fonts', 'DejaVuSans.ttf'), 'TeemLeo');

const user = (g, id) => (g.xp[id] ||= { chat: 0, voice: 0 });
function level(total) {
  let lv = 0, need = 100;
  while (total >= need) { total -= need; lv++; need = 100 + lv * 50; }
  return { lv, cur: total, need };
}
const fetchImg = async url => loadImage(Buffer.from(await (await fetch(url)).arrayBuffer()));

// ترتيب العضو حسب مجموع XP
function position(g, id) {
  const total = u => (u?.chat || 0) + (u?.voice || 0), mine = total(g.xp[id]);
  return 1 + Object.entries(g.xp).filter(([k, u]) => k !== id && total(u) > mine).length;
}

async function drawCard(member, g) {
  const c = createCanvas(1000, 360), x = c.getContext('2d');
  const u = user(g, member.id), l = level(u.chat + u.voice);
  const box = (bx, by, w, h, r, fill) => { x.beginPath(); x.roundRect(bx, by, w, h, r); x.fillStyle = fill; x.fill(); };
  const write = (t, tx, ty, size, fill = '#fff', align = 'left', max) => { x.font = `${size}px TeemLeo`; x.fillStyle = fill; x.textAlign = align; x.fillText(t, tx, ty, max); };

  // الخلفية: بنر السيرفر وعليه تعتيم عشان الكلام يبان
  x.save(); x.beginPath(); x.roundRect(0, 0, 1000, 360, 36); x.clip();
  await require('./core')('cards').banner(x, 1000, 360, 0.62);
  x.restore();

  x.save(); x.beginPath(); x.arc(170, 180, 120, 0, Math.PI * 2); x.clip();
  x.fillStyle = '#222'; x.fillRect(50, 60, 240, 240);
  try { x.drawImage(await fetchImg(member.displayAvatarURL({ extension: 'png', forceStatic: true, size: 256 })), 50, 60, 240, 240); } catch {}
  x.restore();
  x.beginPath(); x.arc(170, 180, 126, 0, Math.PI * 2); x.lineWidth = 8; x.strokeStyle = '#e8e8ec'; x.stroke();

  write(`LEVEL ${l.lv}`, 330, 65, 30);
  write(`${l.cur} / ${l.need} XP`, 950, 65, 26, '#e0e0e6', 'right');
  box(330, 82, 620, 30, 15, 'rgba(255,255,255,0.18)');
  if (l.cur) box(330, 82, Math.max(30, 620 * l.cur / l.need), 30, 15, '#f2f2f5');
  write(member.displayName, 330, 180, 48, '#fff', 'left', 620);
  [['RANK', `#${position(g, member.id)}`, 330], ['VOICE XP', u.voice, 540], ['CHAT XP', u.chat, 750]].forEach(([t, v, bx]) => {
    box(bx, 220, 200, 100, 22, 'rgba(10,10,12,0.72)'); box(bx, 244, 7, 52, 4, '#e8e8ec');
    write(t, bx + 26, 258, 22, '#b4b4be'); write(String(v), bx + 26, 300, 38, '#fff', 'left', 160);
  });
  return new AttachmentBuilder(await c.encode('png'), { name: 'level.png' });
}

/* ---------- رتب المستويات ---------- */
const TIERS = [
  { min: 0, name: 'Member', perms: [] },
  { min: 15, name: 'Active Member', perms: ['ChangeNickname'] },
  { min: 30, name: 'Elite Member', perms: ['ChangeNickname', 'MoveMembers'] },
  { min: 60, name: 'Legend Member', perms: ['ChangeNickname', 'MoveMembers'] },
  { min: 100, name: 'N6L VIP', perms: ['ChangeNickname', 'MoveMembers', 'MuteMembers', 'DeafenMembers'] },
];
const cfg = g => { g.levels ||= {}; g.levels.roles ||= {}; return g.levels; };

// العضو ياخذ رتبة مستواه بس، وتنشال رتب المستويات الثانية
const syncing = new Set();
async function syncRoles(member, g) {
  const ids = cfg(g).roles, key = member.guild.id + member.id;
  if (!Object.keys(ids).length || syncing.has(key)) return;
  const u = user(g, member.id), lv = level(u.chat + u.voice).lv;
  const want = ids[[...TIERS].reverse().find(t => lv >= t.min).min];
  const add = want && member.guild.roles.cache.has(want) && !member.roles.cache.has(want);
  const drop = Object.values(ids).filter(r => r !== want && member.roles.cache.has(r));
  if (!add && !drop.length) return;
  syncing.add(key);
  try { if (add) await member.roles.add(want, 'رتبة المستوى'); if (drop.length) await member.roles.remove(drop, 'رتبة المستوى'); }
  catch (e) { console.error('[levels]', e.message); }
  finally { syncing.delete(key); }
}

async function setup(guild, g, adminChannel) {
  const L = cfg(g), notes = [];
  for (const t of TIERS) {
    let role = guild.roles.cache.get(L.roles[t.min]) || guild.roles.cache.find(r => r.name === t.name && !r.managed);
    try {
      role ||= await guild.roles.create({ name: t.name, permissions: [], reason: 'رتب المستويات' });
      L.roles[t.min] = role.id;
      const bits = t.perms.map(p => PermissionFlagsBits[p]);
      if (bits.some(b => !role.permissions.has(b))) await role.setPermissions(role.permissions.add(bits), 'مميزات المستوى');
    } catch (e) { notes.push(`${t.name}: ${e.message}`); }
  }
  if (adminChannel && L.roles[100]) await adminChannel.permissionOverwrites.edit(L.roles[100], { ViewChannel: true }).catch(e => notes.push(`روم الإدارة: ${e.message}`));
  db.save(); return notes;
}

function infoMessage(guild, g) {
  const ch = cfg(g).channel;
  const block = (n, t, range, about, feats) => `**${n} — ${t}**\nLEVEL ${range}\n${about}\nالمميزات:\n${feats.map(f => `• ${f}`).join('\n')}`;
  const color = 'اختيار لون الاسم.', nick = 'تغيير الاسم.', pull = 'سحب الأعضاء في الرومات الصوتية.';
  const text = [
    '**أولاً: الرتب الأساسية**',
    block('01', 'Member', '0–14', 'الرتبة الأساسية لجميع الأعضاء الجدد.', [color]),
    block('02', 'Active Member', '15–29', 'للأعضاء النشطين والمتفاعلين.', [color, nick]),
    block('03', 'Elite Member', '30–59', 'للأعضاء المميزين.', [color, nick, pull]),
    block('04', 'Legend Member', '60–99', 'للأعضاء أصحاب التفاعل العالي.', [color, nick, pull, 'تغيير البادج.']),
    block('05', 'N6L VIP', '100', 'لأصحاب المستوى 100.', [color, nick, pull, 'إعطاء ميوت.', 'إعطاء دفن (Deafen).', 'صلاحية دخول الإدارة.']),
    '**ثانياً: الرتب الأسبوعية**\nرتب أسبوعية تُمنح للأعضاء الأكثر تفاعلاً ونشاطاً، ويتم اختيار المستحقين ومنحهم الرتب من قبل الإدارة.',
    '**ثالثاً: الشروط والأحكام**\n' + [
      'يُمنع استخدام الصلاحيات الممنوحة بشكل سلبي أو إساءة استخدامها، أو استخدامها للإزعاج أو الإضرار بالأعضاء.',
      'يحق للإدارة سحب الصلاحيات في حال إساءة استخدامها.',
      'الرتب والمميزات والصلاحيات قابلة للتعديل والتطوير والتحديث مستقبلاً حسب ما تراه الإدارة مناسباً.',
      'يحق للإدارة إضافة مميزات جديدة أو تعديل الصلاحيات وشروط الحصول على الرتب.',
      'جميع الرتب والصلاحيات تخضع لتنظيم وإشراف إدارة Teem N6l.',
    ].map(x => `• ${x}`).join('\n'),
    'تنويه: الحصول على أي رتبة أو صلاحية يعني الالتزام باستخدامها بالشكل الصحيح والمحافظة على بيئة المجتمع وتنظيمه.',
    `لمعرفة المستوى اكتب **/r**${ch ? ` في <#${ch}>` : ''}`,
  ].join('\n\n');
  const icon = guild.iconURL({ extension: 'png', size: 256 });
  const embed = new EmbedBuilder().setColor(0xd0d0d6).setAuthor({ name: 'Teem N6l', ...(icon ? { iconURL: icon } : {}) })
    .setTitle('نظام المستويات والرتب – Teem N6l').setDescription(text);
  if (icon) embed.setThumbnail(icon);
  return { embeds: [embed], allowedMentions: { parse: [] } };
}

const wrongRoom = (g, channelId) => { const c = cfg(g).channel; return c && c !== channelId ? `شوف مستواك في <#${c}>` : null; };

async function sendCard(msg, g, id) {
  const wrong = wrongRoom(g, msg.channelId);
  if (wrong) throw new UserError(wrong);
  const m = id ? await getMember(msg.guild, id) : msg.member;
  if (!m) throw new UserError('ما لقيت العضو.');
  await msg.reply({ files: [await drawCard(m, g)], allowedMentions: { parse: [], repliedUser: false } });
}

// أمر السلاش /r
async function slash(i) {
  const g = db.guild(i.guildId), wrong = wrongRoom(g, i.channelId);
  if (wrong) return i.reply({ content: wrong, flags: MessageFlags.Ephemeral });
  await i.deferReply();
  const m = await getMember(i.guild, i.options.getUser('العضو')?.id || i.user.id);
  if (!m) return i.editReply('ما لقيت العضو.');
  await i.editReply({ files: [await drawCard(m, g)] });
}

const commands = [
  { name: 'r', aliases: ['مستوى', 'مستواي'], category: 'info', public: true, async run({ msg, args, g }) {
    await sendCard(msg, g, idOf(args[0]));
    return { silent: true };
  } },
  { name: 'levelsetup', aliases: ['تجهيز-المستويات'], category: 'settings', async run({ msg, args, g }) {
    const ch = args[0] ? findChannel(msg.guild, args[0]) : null;
    if (args[0] && !ch) throw usage(g, 'levelsetup [#روم الإدارة]');
    const notes = await setup(msg.guild, g, ch);
    await send(msg, `**رتب المستويات**\n${TIERS.map(t => `LEVEL ${t.min}+ ← ${cfg(g).roles[t.min] ? `<@&${cfg(g).roles[t.min]}>` : 'ما انعملت'}`).join('\n')}${notes.length ? `\n\nمشاكل:\n${notes.join('\n')}` : ''}`);
    return { silent: true };
  } },
  { name: 'levelrole', aliases: ['رتبة-مستوى'], category: 'settings', async run({ msg, args, g }) {
    const min = +args[0], role = findRole(msg.guild, args.slice(1).join(' '));
    if (!TIERS.some(t => t.min === min) || !role || role.managed) throw usage(g, 'levelrole <0|15|30|60|100> <@رتبة>');
    cfg(g).roles[min] = role.id; db.save();
  } },
  { name: 'levelchannel', aliases: ['روم-المستوى'], category: 'settings', async run({ msg, args, g }) {
    const off = ['off', 'الكل'].includes(args[0]), ch = findChannel(msg.guild, args[0]);
    if (!off && !ch) throw usage(g, 'levelchannel <#روم | off>');
    cfg(g).channel = off ? null : ch.id; db.save();
  } },
  { name: 'levelinfo', aliases: ['تعليمات-المستويات', 'تعليمات'], category: 'settings', async run({ msg, args, g }) {
    const ch = findChannel(msg.guild, args[0]) || msg.channel;
    await ch.send(infoMessage(msg.guild, g));
  } },
];

const cool = new Map();
function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.bot || !msg.member) return;
    const g = db.guild(msg.guildId), key = msg.guildId + msg.author.id;
    if (Date.now() - (cool.get(key) || 0) > 60000) {
      cool.set(key, Date.now()); user(g, msg.author.id).chat += 15 + Math.floor(Math.random() * 11); db.save();
      await syncRoles(msg.member, g);
    }
    // بدون بادئة: id أو r أو /r (مع منشن اختياري)
    const m = /^(?:id|ايدي|r|\/r)(?:\s+(\S+))?$/i.exec(msg.content.trim());
    if (m && (!m[1] || idOf(m[1])) && !wrongRoom(g, msg.channelId)) await sendCard(msg, g, idOf(m[1])).catch(e => console.error('[level]', e.message));
  });
  // XP الفويس: كل دقيقة، لازم شخصين على الأقل وما يكون دافن
  setInterval(() => client.guilds.cache.forEach(guild => {
    const g = db.guild(guild.id), earned = [];
    guild.channels.cache.filter(c => c.isVoiceBased() && c.id !== guild.afkChannelId).forEach(ch => {
      const people = ch.members.filter(m => !m.user.bot);
      if (people.size < 2) return;
      people.filter(m => !m.voice.deaf).forEach(m => { user(g, m.id).voice += 10; earned.push(m); });
    });
    if (earned.length) db.save();
    earned.forEach(m => syncRoles(m, g));
  }), 60000).unref();
}
module.exports = { commands, init, slash, drawCard, syncRoles, setup, infoMessage };
};
