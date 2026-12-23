const path = require('path'), crypto = require('crypto');
const express = require('express');
const { Collection } = require('discord.js');
const db = require('../db');
const { TYPES } = require('./logs');
const { CATS, META, buildArgs } = require('../meta');
const { UserError, fmtDur, owners } = require('../utils');

const ROOTS = ['prefix', 'perms', 'aliases', 'highRole', 'warnRole', 'special', 'protect', 'logs', 'welcome', 'autoreplies', 'blacklist', 'tickets', 'prison', 'autoline', 'autoreact', 'custom'];
const BLOCK = ['tickets.open', 'tickets.seq', 'prison.jailed', 'blacklist.list', 'custom.map'];
const textOf = o => {
  const walk = x => x && typeof x === 'object' ? (x.content || '') + (x.components || []).map(walk).join('\n') : '';
  try { return ((o.components || []).map(c => walk(c.toJSON ? c.toJSON() : c)).join('\n') || o.content || '').trim(); } catch { return ''; }
};

const codes = new Map(); // رابط دخول لمرة وحدة -> وقت الانتهاء
const commands = [{ name: 'dashboard', aliases: ['لوحة', 'داشبورد'], category: 'settings', noSlash: true, async run({ msg }) {
  if (!owners.includes(msg.author.id) && msg.author.id !== msg.guild.ownerId) throw new UserError('هذا الأمر لمالك البوت فقط.');
  const base = (process.env.DASH_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  if (!base || !process.env.DASH_PASSWORD) throw new UserError('حط DASH_PASSWORD و DASH_URL (رابط اللوحة) في المتغيرات.');
  const code = crypto.randomUUID(); codes.set(code, Date.now() + 5 * 60000);
  await msg.author.send({ content: `رابط دخول اللوحة (مرة وحدة، ٥ دقايق، لا ترسله لأحد):\n<${base}/#login=${code}>` })
    .catch(() => { throw new UserError('افتح الخاص عشان أرسل لك الرابط.'); });
} }];

function init(client) {
  if (!process.env.DASH_PASSWORD) return console.log('لوحة التحكم معطلة (ضع DASH_PASSWORD في .env)');
  const app = express(), sessions = new Set();
  app.use(express.json({ limit: '1mb' }));
  app.use('/assets', express.static(path.join(__dirname, '..', '..', 'assets')));
  app.get('/', (_, r) => r.sendFile(path.join(__dirname, '..', '..', 'public', 'index.html')));
  app.post('/api/login', (q, r) => {
    const exp = codes.get(q.body?.code); codes.delete(q.body?.code);
    if (!(exp > Date.now()) && String(q.body?.password || '').trim() !== process.env.DASH_PASSWORD.trim()) return r.status(401).json({ error: 'كلمة المرور خطأ' });
    const t = crypto.randomUUID(); sessions.add(t); r.json({ token: t });
  });
  app.use('/api', (q, r, n) => sessions.has(q.headers['x-token']) ? n() : r.status(401).json({ error: 'unauth' }));
  const guildOf = (q, r) => { const g = client.guilds.cache.get(q.params.id); if (!g) r.status(404).json({ error: 'not found' }); return g; };
  const av = u => u.displayAvatarURL({ extension: 'png', size: 64 });

  app.get('/api/guilds', (_, r) => r.json(client.guilds.cache.map(g => ({ id: g.id, name: g.name }))));
  app.get('/api/g/:id', (q, r) => {
    const guild = guildOf(q, r); if (!guild) return;
    const cfg = db.guild(guild.id), safe = {}; ROOTS.forEach(k => safe[k] = cfg[k]);
    r.json({
      config: safe,
      meta: {
        roles: guild.roles.cache.filter(x => x.id !== guild.id && !x.managed).sort((a, b) => b.position - a.position).map(x => ({ id: x.id, name: x.name })),
        channels: guild.channels.cache.filter(c => [0, 2, 4, 5, 13].includes(c.type)).map(c => ({ id: c.id, name: c.name, type: c.type })),
        emojis: guild.emojis.cache.map(e => ({ str: e.toString(), name: e.name, url: e.imageURL() })),
        commands: [...client.commands.values()].map(c => ({ name: c.name, category: c.category, desc: c.desc || '', aliases: c.aliases || [], opts: c.opts || [] })),
        cats: CATS, logTypes: TYPES,
      },
    });
  });
  app.put('/api/g/:id', (q, r) => {
    const guild = guildOf(q, r); if (!guild) return;
    const { path: p, value } = q.body, parts = String(p || '').split('.');
    if (!parts.every(x => /^[A-Za-z0-9_]+$/.test(x)) || !ROOTS.includes(parts[0]) || BLOCK.includes(p) || parts.some(x => ['__proto__', 'constructor', 'prototype'].includes(x))) return r.status(400).json({ error: 'مسار غير مسموح' });
    let o = db.guild(guild.id);
    for (const k of parts.slice(0, -1)) { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; }
    o[parts.at(-1)] = value; db.save(); r.json({ ok: true });
  });

  // ---- نظرة عامة ----
  app.get('/api/g/:id/overview', (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const T = g.tickets, P = g.protect;
    r.json({
      name: guild.name, icon: guild.iconURL({ extension: 'png', size: 128 }), members: guild.memberCount, channels: guild.channels.cache.size, roles: guild.roles.cache.size,
      boost: guild.premiumSubscriptionCount || 0, ping: client.ws.ping, uptime: Math.floor(process.uptime()), bot: client.user.tag, commands: client.commands.size,
      stats: { tickets: Object.keys(T.open).length, warns: g.warns.length, blacklist: g.blacklist.list.length, jailed: Object.keys(g.prison.jailed).length, replies: g.autoreplies.length, custom: Object.keys(g.custom.map).length },
      checks: [
        { ok: !!g.highRole, label: 'الرتبة العليا محددة', page: 'general' },
        { ok: !!(g.logs.all || Object.keys(g.logs.types).length), label: 'اللوقات مفعلة', page: 'logs' },
        { ok: !!g.welcome.channel, label: 'روم الترحيب محدد', page: 'welcome' },
        { ok: !!(T.requests && T.cats.length), label: 'التكت جاهز (روم الطلبات + قسم)', page: 'tickets' },
        { ok: ['badwords', 'spam', 'invites', 'links', 'repeat', 'imgmulti'].some(k => P[k].on), label: 'نوع حماية واحد على الأقل', page: 'protect' },
        { ok: !!g.blacklist.role, label: 'البلاك ليست مجهزة', page: 'send' },
        { ok: !!(g.prison.role && g.prison.voice), label: 'السجن مجهز', page: 'send' },
        { ok: !!process.env.BACKUP_CHANNEL_ID, label: 'النسخ الاحتياطي (BACKUP_CHANNEL_ID)', page: 'send' },
      ],
    });
  });
  // ---- بحث الأعضاء + بروفايل ----
  app.get('/api/g/:id/members', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const s = String(q.query.q || '').trim();
    try {
      let list = /^\d{15,20}$/.test(s) ? [await guild.members.fetch(s).catch(() => null)].filter(Boolean) : [...(await guild.members.search({ query: s, limit: 8 })).values()];
      r.json(list.map(m => ({ id: m.id, name: m.displayName, tag: m.user.tag, avatar: av(m.user) })));
    } catch { r.json([]); }
  });
  app.get('/api/g/:id/member/:uid', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const m = await guild.members.fetch(q.params.uid).catch(() => null); if (!m) return r.status(404).json({ error: 'not found' });
    r.json({ id: m.id, name: m.displayName, tag: m.user.tag, avatar: av(m.user), joined: m.joinedTimestamp, created: m.user.createdTimestamp,
      roles: m.roles.cache.filter(x => x.id !== guild.id).sort((a, b) => b.position - a.position).map(x => x.name),
      warns: g.warns.filter(w => w.user === m.id).length, blacklisted: g.blacklist.list.includes(m.id), jailed: !!g.prison.jailed[m.id],
      timeout: m.communicationDisabledUntilTimestamp > Date.now(), voice: m.voice.channel?.name || null, custom: g.custom.map[m.id] || null });
  });
  // ---- قوائم (تحذيرات / بلاك ليست / سجن / تكت) ----
  app.get('/api/g/:id/lists', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const names = {}; const ids = new Set([...g.warns.slice(-60).map(w => w.user), ...g.blacklist.list, ...Object.keys(g.prison.jailed), ...Object.values(g.tickets.open).map(t => t.owner)]);
    await Promise.all([...ids].slice(0, 80).map(async id => { names[id] = (await client.users.fetch(id).catch(() => null))?.tag || id; }));
    r.json({ names,
      warns: g.warns.slice(-60).reverse(), blacklist: g.blacklist.list,
      jailed: Object.entries(g.prison.jailed).map(([id, j]) => ({ id, left: fmtDur(j.left), reason: j.reason })),
      tickets: Object.entries(g.tickets.open).map(([ch, t]) => ({ ch, owner: t.owner, num: t.num, claimer: t.claimer, at: t.at, name: guild.channels.cache.get(ch)?.name || ch })) });
  });
  // ---- تنفيذ أي أمر من الداشبورد (يعمل باسم مالك السيرفر) ----
  app.post('/api/g/:id/run', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return;
    const { cmd: name, options = {}, channel } = q.body, cmd = client.commands.get(name);
    if (!cmd || !META[name]) return r.status(400).json({ ok: false, text: 'أمر غير معروف' });
    const owner = await guild.members.fetch(guild.ownerId).catch(() => null);
    const ch = guild.channels.cache.get(channel) || guild.channels.cache.find(c => c.isTextBased() && !c.isVoiceBased());
    if (!owner) return r.json({ ok: false, text: 'ما قدرت أجيب مالك السيرفر' });
    const out = [], args = buildArgs(name, options);
    const msg = { id: 'dash', guild, guildId: guild.id, member: owner, author: owner.user, client, channel: ch, channelId: ch?.id, content: args.join(' '), attachments: new Collection(),
      delete: async () => {}, react: async () => {}, reply: async o => { out.push(textOf(o)); return { delete: async () => {} }; } };
    try {
      await cmd.run({ msg, args, client, g: db.guild(guild.id), db });
      client.emit('cmdUsed', { guild, user: client.user, cmd: name, channel: ch, args: `[الداشبورد] ${args.join(' ')}` });
      r.json({ ok: true, text: out.filter(Boolean).join('\n') || 'تم التنفيذ بنجاح' });
    } catch (e) {
      if (!(e instanceof UserError)) console.error('[dash run]', e);
      r.json({ ok: false, text: e instanceof UserError ? e.message : 'صار خطأ غير متوقع' });
    }
  });

  // ---- Teem Leo: رتب الرياكشن + التوب + إمبد وزر ----
  const leo = () => require('./teemleo');
  app.get('/api/g/:id/leo', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const top = t => Object.entries(g.xp).map(([id, u]) => [id, u[t] || 0]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const ids = new Set([...top('chat'), ...top('voice')].map(x => x[0])), names = {};
    await Promise.all([...ids].map(async id => { names[id] = (await client.users.fetch(id).catch(() => null))?.username || id; }));
    r.json({ rr: g.rr || {}, names, chat: top('chat'), voice: top('voice') });
  });
  app.post('/api/g/:id/leo/rr', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id); g.rr ||= {};
    const { op, channel, message, emoji, role } = q.body || {};
    try {
      const k = (/<a?:\w+:(\d+)>/.exec(emoji || '') || [])[1] || emoji;
      if (!/^\d{15,20}$/.test(message || '') || !emoji) throw new UserError('اكتب ايدي الرسالة والايموجي.');
      if (op === 'remove') { if (g.rr[message]) { delete g.rr[message][k]; if (!Object.keys(g.rr[message]).length) delete g.rr[message]; } db.save(); return r.json({ ok: true }); }
      const ro = guild.roles.cache.get(role), ch = guild.channels.cache.get(channel);
      if (!ro || !ch?.isTextBased()) throw new UserError('اختر الروم والرتبة.');
      if (ro.managed || leo().dangerous(ro) || ro.position >= guild.members.me.roles.highest.position) throw new UserError('هذي الرتبة ما تنفع (أعلى من البوت أو فيها صلاحيات إدارية).');
      const m = await ch.messages.fetch(message).catch(() => null); if (!m) throw new UserError('ما لقيت الرسالة في هذا الروم.');
      await m.react(emoji).catch(() => { throw new UserError('ما قدرت أضيف الايموجي.'); });
      (g.rr[message] ||= {})[k] = ro.id; db.save(); r.json({ ok: true });
    } catch (e) { r.json({ ok: false, text: e instanceof UserError ? e.message : 'صار خطأ' }); }
  });
  app.post('/api/g/:id/leo/button', async (q, r) => {
    const guild = guildOf(q, r); if (!guild) return; const g = db.guild(guild.id);
    const { channel, text, img, label, act } = q.body || {};
    try {
      const ch = guild.channels.cache.get(channel); if (!ch?.isTextBased()) throw new UserError('اختر الروم.');
      await ch.send(await leo().buildButtonMessage(guild, g, text || '', img || '', label || '', act || '')).catch(e => { if (e instanceof UserError) throw e; throw new UserError('ما قدرت أرسل في الروم.'); });
      r.json({ ok: true });
    } catch (e) { r.json({ ok: false, text: e instanceof UserError ? e.message : 'صار خطأ' }); }
  });
  app.get('/api/bot', (_, r) => r.json(db.global().status || {}));
  app.put('/api/bot', (q, r) => {
    const { type, text, url } = q.body;
    db.global().status = type && text ? { type, text, url } : null; db.save();
    require('./system').applyStatus(client);
    r.json({ ok: true });
  });
  if (process.env.POLICE_PORT) app.listen(process.env.POLICE_PORT, () => console.log(`لوحة التحكم: http://localhost:${process.env.POLICE_PORT}`));
}
module.exports = { commands, init };
