// رتب الإداريين: ترقية بالنقاط + التكت + الأيام (تبدأ من الصفر بعد كل ترقية) + بطاقة رتبتي
// النقاط = تكت×10 + كل 100 رسالة×5 + كل ساعة فويس×3   (نفس rank_card.py)
const { AttachmentBuilder, PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');
const ui = require('./ui');
const cards = require('./cards');
const { E } = require('./icons');
const { BRAND } = require('./config');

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

// الشروط للرتبة التالية. missing = اللي ناقص
function progress(r, rec) {
  const i = idx(r, rec.rank);
  if (rec.rank === 'Admin' || i < 0 || i >= r.ladder.length - 1) return { next: null };
  const nx = r.ladder[i + 1], have = [pts(rec), rec.tickets, daysOf(rec)], need = [nx.points, nx.tickets, nx.days + rec.delay];
  return { next: nx, have, need, ok: have.every((h, k) => h >= need[k]) };
}

/* ---------- العدّادات (تُستدعى من الشات/الفويس/التكت) ---------- */
const recent = new Map();
function onMessage(client, m) {
  if (!m.guildId || m.author.bot || !m.member) return;
  const rec = stateOf(m.guildId, m.member); if (!rec) return;
  const text = (m.content || '').trim(), pre = db.guild(m.guildId).settings.prefix || '-';
  if (!text && !m.attachments.size) return;
  if (/^[\/!.\-$?+*;,]/.test(text) || (pre && text.startsWith(pre))) return;                 // أوامر البوتات ما تنحسب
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
  if (!pg.ok && !force) return { ok: false, msg: `الشروط ناقصة: ${['النقاط', 'التكت', 'الأيام'].map((l, k) => `${l} ${pg.have[k]}/${pg.need[k]}`).join(' • ')}` };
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
    if (!pg.ok) return i.reply(note(`الشروط ناقصة: ${['النقاط', 'التكت', 'الأيام'].map((l, k) => `${l} ${pg.have[k]}/${pg.need[k]}`).join(' • ')}`, false));
    if (r.pending[i.user.id]) return i.reply(note('طلبك الحالي قيد المراجعة.', false));
    const ch = r.requests && i.guild.channels.cache.get(r.requests);
    if (!ch) return i.reply(note('روم طلبات الترقية غير محدد، كلّم الإدارة.', false));
    const m = await ch.send({
      ...ui.msg(ui.box({
        title: `${E('up')} طلب ترقية`,
        body: `<@${i.user.id}> يطلب الترقية من **${rec.rank}** إلى **${pg.next.name}**\nالنقاط **${pg.have[0]}** • التكت **${pg.have[1]}** • الأيام **${pg.have[2]}**`,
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
function start(client) { client.once('ready', () => setInterval(() => tick(client).catch(e => console.error('[ranks]', e.message)), 3600e3)); }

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
      '### الشروط', `كل إنذار يأخر الترقية **${r.warnDelay}** أيام`, 'الغياب أسبوعين بدون عذر ينزلك رتبة', 'Senior وSupreme: تنزيل بدون إنذار بعد 30 يوم', 'Ace وAlpha: بدون إنذار بعد 60 يوم + تصويت الإدارة العليا',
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
    rec.warns++; rec.delay += r.warnDelay; db.save();
    logTo(i.guild, `${E('cross')} إنذار لـ <@${m.id}>: ${i.options.getString('reason') || 'بدون سبب'} — تأخرت ترقيته ${r.warnDelay} أيام (المجموع ${rec.delay}) — بواسطة <@${i.user.id}>`);
    return say(`تم إنذار <@${m.id}>. الترقية تأخرت ${r.warnDelay} أيام (المجموع ${rec.delay}).`);
  }
  if (sub === 'unwarn') {
    const rec = stateOf(i.guildId, m); if (!rec || !rec.warns) return say('ما عليه إنذارات.', false);
    rec.warns--; rec.delay = Math.max(0, rec.delay - r.warnDelay); db.save(); return say(`تم سحب إنذار. المتبقي ${rec.warns}.`);
  }
  if (sub === 'excuse') {
    const rec = stateOf(i.guildId, m); if (!rec) return say('العضو مو بسلم الرتب.', false);
    rec.excuse = Date.now() + i.options.getInteger('days') * DAY; db.save(); return say(`<@${m.id}> معذور ${i.options.getInteger('days')} يوم (ما ينزل رتبته بالغياب).`);
  }
}

module.exports = { handle, command, onMessage, voice, ticketDoneAsync, cardPayload, start, tick, NAMES };
