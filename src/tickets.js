// التكت: أقسام + استلام (يعطي نقاط) + تقييم الإداري قبل الإغلاق + نسخة المحادثة + إحصائيات الإداريين
const { ChannelType, PermissionFlagsBits: P, AttachmentBuilder } = require('discord.js');
const db = require('./db');
const eco = require('./eco');
const ui = require('./ui');
const { E } = require('./icons');
const { BRAND } = require('./config');

const RATE_TIMEOUT = 3 * 60 * 1000;   // مهلة التقييم قبل ما ينغلق التكت لحاله
const pad = n => String(n).padStart(4, '0');
const T = gid => db.guild(gid).tickets;
const stars = n => '★'.repeat(n) + '☆'.repeat(5 - n);
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const note = (t, good = true) => ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true });
const stat = (t, uid) => (t.stats[uid] ||= { claimed: 0, sum: 0, count: 0 });
const VIEW = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles];

const rolesOf = (t, cat) => [...new Set([...t.staffRoles, ...(cat?.roles || [])])];
const isStaff = (m, t, cat) => !!m && (m.permissions.has(P.ManageGuild) || rolesOf(t, cat).some(r => m.roles.cache.has(r)));

/* ---------- الرسائل ---------- */
function controls(claimed, closing) {
  return ui.row(
    ui.btn('ttk:claim', claimed ? 'تم الاستلام' : 'استلام', 'check').setDisabled(!!claimed || !!closing),
    ui.btn('ttk:tr', 'نسخة', 'doc'),
    ui.btn('ttk:close', 'إغلاق', 'lock').setDisabled(!!closing),
  );
}
function intro(t, tk, cat) {
  const staff = rolesOf(t, cat);
  const body = [
    `**صاحب التكت:** <@${tk.owner}>`, `**القسم:** ${cat?.name || '—'}`, `**الرقم:** ${pad(tk.num)}`,
    `**فُتح:** <t:${Math.floor(tk.at / 1e3)}:R>`,
    tk.claimer ? `**المستلم:** <@${tk.claimer}>` : `${staff.map(r => `<@&${r}>`).join(' ')} بانتظار استلام التكت`,
    '', 'اكتب مشكلتك هنا وانتظر الإداري.',
  ].join('\n');
  return ui.msg(ui.box({ title: `${E('ticket')} تكت #${pad(tk.num)}`, body, rows: [controls(!!tk.claimer, !!tk.closing)], footer: BRAND }), { pre: `<@${tk.owner}>` });
}
function panelMsg(t, { title, text, image }) {
  const rows = [];
  for (let k = 0; k < Math.min(t.cats.length, 25); k += 5) {
    rows.push(ui.row(...t.cats.slice(k, k + 5).map(c => {
      const b = ui.btn(`ttk:open:${c.id}`, cut(c.name, 80), 'ticket');
      if (c.emoji) { try { b.setEmoji(c.emoji); } catch { /* ايموجي غير صالح */ } }
      return b;
    })));
  }
  return ui.msg(ui.box({ title: title || `${E('ticket')} الدعم الفني`, body: text || 'اختر القسم المناسب لفتح تكت، وبيجيك أحد الإداريين.', image: image || undefined, rows, footer: BRAND }));
}

/* ---------- نسخة المحادثة ---------- */
async function transcript(channel) {
  const all = []; let before;
  for (let n = 0; n < 5; n++) {
    const b = await channel.messages.fetch({ limit: 100, before }); if (!b.size) break;
    all.push(...b.values()); before = b.last().id;
  }
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const body = all.reverse().map(m => {
    const text = m.content || (m.components?.length ? '[رسالة بأزرار]' : '');
    return `<div class="m"><b>${esc(m.author.tag)}</b> <small>${m.createdAt.toISOString()}</small><div>${esc(text).replace(/\n/g, '<br>')}</div>${[...m.attachments.values()].map(a => `<div><a href="${a.url}">${esc(a.name)}</a></div>`).join('')}</div>`;
  }).join('');
  const html = `<!doctype html><meta charset="utf-8"><title>${esc(channel.name)}</title><style>body{background:#111;color:#eee;font-family:sans-serif;direction:rtl;padding:20px}.m{padding:8px;border-bottom:1px solid #333}small{color:#888}a{color:#9cf}</style><h2>${esc(channel.name)}</h2>${body}`;
  return new AttachmentBuilder(Buffer.from(html), { name: `${channel.name}.html` });
}

/* ---------- فتح ---------- */
async function open(i, catId) {
  const t = T(i.guildId), cat = t.cats.find(c => c.id === catId);
  if (!cat) return i.reply(note('هذا القسم ما عاد موجود.', false));
  const ex = Object.entries(t.open).find(([id, x]) => x.owner === i.user.id && i.guild.channels.cache.has(id));
  if (ex) return i.reply(note(`عندك تكت مفتوح: <#${ex[0]}>`, false));
  await i.deferReply({ flags: ui.EPH });
  const num = ++t.seq, staff = rolesOf(t, cat).filter(r => i.guild.roles.cache.has(r));
  const ch = await i.guild.channels.create({
    name: `ticket-${pad(num)}`, type: ChannelType.GuildText,
    parent: t.category && i.guild.channels.cache.get(t.category) ? t.category : null,
    permissionOverwrites: [
      { id: i.guild.id, deny: [P.ViewChannel] },
      { id: i.user.id, allow: VIEW },
      { id: i.client.user.id, allow: [...VIEW, P.ManageChannels, P.ManageMessages, P.EmbedLinks] },
      ...staff.map(id => ({ id, allow: VIEW })),
    ],
  }).catch(e => { console.error('[ticket] create', e.message); return null; });
  if (!ch) { t.seq--; return i.editReply(note('ما قدرت أفتح التكت، تأكد من صلاحياتي (Manage Channels).', false)); }
  const tk = { owner: i.user.id, num, cat: cat.id, at: Date.now(), claimer: null, closing: null };
  t.open[ch.id] = tk; db.save();
  await ch.send({ ...intro(t, tk, cat), allowedMentions: { users: [i.user.id], roles: staff } }).catch(e => console.error('[ticket] intro', e.message));
  return i.editReply(note(`تم فتح تكتك: <#${ch.id}>`));
}

/* ---------- استلام (+ نقاط) ---------- */
async function claim(i) {
  const t = T(i.guildId), tk = t.open[i.channelId];
  if (!tk) return i.reply(note('هذا مو روم تكت.', false));
  const cat = t.cats.find(c => c.id === tk.cat);
  if (!isStaff(i.member, t, cat)) return i.reply(note('الاستلام للإدارة فقط.', false));
  if (i.user.id === tk.owner) return i.reply(note('ما تقدر تستلم تكتك.', false));
  if (tk.claimer) return i.reply(note(`التكت مستلم من <@${tk.claimer}>.`, false));
  tk.claimer = i.user.id; stat(t, i.user.id).claimed++;
  const pts = eco.G(i.guildId).cfg.ticketClaimPts;
  const got = pts > 0 ? eco.addPoints(i.guildId, i.user.id, pts, 'ticket') : 0;
  db.save();
  await i.update(intro(t, tk, cat));
  await i.channel.permissionOverwrites.edit(i.user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true }).catch(() => {});
  i.channel.send({
    ...ui.msg(ui.box({ body: `${E('check')} تم استلام التكت بواسطة <@${i.user.id}>${got ? ` • +${got} نقطة` : ''}` }), { pre: `<@${tk.owner}>` }),
    allowedMentions: { users: [tk.owner] },
  }).catch(() => {});
}

/* ---------- إغلاق + تقييم ---------- */
async function close(i) {
  const t = T(i.guildId), tk = t.open[i.channelId];
  if (!tk) return i.reply(note('هذا مو روم تكت.', false));
  const cat = t.cats.find(c => c.id === tk.cat);
  if (!isStaff(i.member, t, cat) && i.user.id !== tk.owner) return i.reply(note('الإغلاق للإدارة أو صاحب التكت.', false));
  if (tk.closing) return i.reply(note('التكت قيد الإغلاق.', false));
  if (t.ratingOn && tk.claimer && !tk.rated) {
    tk.closing = { by: i.user.id, at: Date.now() }; db.save();
    await i.reply({
      ...ui.msg(ui.box({
        title: `${E('star')} قيّم الإداري قبل الإغلاق`,
        body: `<@${tk.owner}> كيف كانت خدمة <@${tk.claimer}>؟ اختر من 1 إلى 5.\n-# ينغلق التكت تلقائياً بعد 3 دقائق لو ما تم التقييم.`,
        rows: [
          ui.row(...[1, 2, 3, 4, 5].map(n => ui.btn(`ttk:rate:${n}`, `${n}`, 'star'))),
          ui.row(ui.btn('ttk:rate:0', 'تخطي التقييم', 'cross')),
        ],
        footer: BRAND,
      }), { pre: `<@${tk.owner}>` }),
      allowedMentions: { users: [tk.owner] },
    });
    const m = await i.fetchReply().catch(() => null);
    if (m) { tk.closing.msg = m.id; db.save(); }
    return;
  }
  await i.reply(ui.msg(ui.box({ body: `${E('clock')} سيتم إغلاق التكت خلال 5 ثواني...` })));
  return finalize(i.client, i.guild, i.channel, tk, { by: i.user.id });
}

async function rate(i, arg) {
  const t = T(i.guildId), tk = t.open[i.channelId];
  if (!tk || !tk.closing) return i.reply(note('ما فيه تقييم مفتوح.', false));
  if (i.user.id !== tk.owner) return i.reply(note('التقييم لصاحب التكت فقط.', false));
  if (tk.rated) return i.reply(note('تم التقييم من قبل.', false));
  const n = Math.max(0, Math.min(5, parseInt(arg) || 0));
  tk.rated = true;
  let text = `${E('check')} تم تخطي التقييم.`;
  if (n > 0 && tk.claimer) {
    const st = stat(t, tk.claimer); st.sum += n; st.count++; tk.rating = n;
    const per = eco.G(i.guildId).cfg.ratingPts, got = per > 0 ? eco.addPoints(i.guildId, tk.claimer, n * per, 'ticket') : 0;
    text = `${E('check')} شكراً! تقييمك ${stars(n)} للإداري <@${tk.claimer}>${got ? ` (+${got} نقطة له)` : ''}`;
  }
  db.save();
  await i.update(ui.msg(ui.box({ body: `${text}\nسيتم إغلاق التكت خلال 5 ثواني...` })));
  return finalize(i.client, i.guild, i.channel, tk, { by: tk.closing.by });
}

async function finalize(client, guild, channel, tk, { by, auto = false }) {
  const t = T(guild.id), cat = t.cats.find(c => c.id === tk.cat);
  if (t.open[channel.id] !== tk) return;            // انقفل من قبل
  delete t.open[channel.id];
  if (tk.claimer) { stat(t, tk.claimer).closed = (stat(t, tk.claimer).closed || 0) + 1; require('./ranks').ticketDoneAsync(guild, tk.claimer).catch(() => {}); }
  db.save();
  const log = t.log && guild.channels.cache.get(t.log);
  if (log) {
    const file = await transcript(channel).catch(() => null);
    const rating = tk.rating ? `${stars(tk.rating)} (${tk.rating}/5)` : tk.claimer ? (auto ? 'انتهت المهلة بدون تقييم' : 'بدون تقييم') : '—';
    await log.send({
      content: `**تم إغلاق تكت ${pad(tk.num)}**\nصاحب التكت: <@${tk.owner}>\nالقسم: ${cat?.name || '-'}\nالمستلم: ${tk.claimer ? `<@${tk.claimer}>` : 'لا يوجد'}\nالتقييم: ${rating}\nأغلقه: ${by ? `<@${by}>` : 'تلقائياً'}`,
      ...(file ? { files: [file] } : {}), allowedMentions: { parse: [] },
    }).catch(e => console.error('[ticket] log', e.message));
  }
  setTimeout(() => channel.delete().catch(() => {}), 5000);
}

/* ---------- تفاعلات ---------- */
async function handle(i) {
  const [, act, arg] = i.customId.split(':');
  if (act === 'open') return open(i, i.isStringSelectMenu() ? i.values[0] : arg);
  if (act === 'claim') return claim(i);
  if (act === 'close') return close(i);
  if (act === 'rate') return rate(i, arg);
  if (act === 'tr') {
    const t = T(i.guildId), tk = t.open[i.channelId];
    if (!tk) return i.reply(note('هذا مو روم تكت.', false));
    if (!isStaff(i.member, t, t.cats.find(c => c.id === tk.cat))) return i.reply(note('للإدارة فقط.', false));
    await i.deferReply({ flags: ui.EPH });
    return i.editReply({ content: 'نسخة المحادثة:', files: [await transcript(i.channel)] }).catch(() => i.editReply(note('ما قدرت أجهز النسخة.', false)));
  }
}

/* ---------- أوامر الإدارة ---------- */
async function command(i) {
  const t = T(i.guildId), g = eco.G(i.guildId), sub = i.options.getSubcommand();
  const say = (m, good = true) => i.reply(note(m, good));

  if (sub === 'setup') {
    const out = [];
    const cat = i.options.getChannel('category'), log = i.options.getChannel('log'), role = i.options.getRole('staff_role'), rating = i.options.getBoolean('rating');
    if (cat) { t.category = cat.id; out.push(`الكاتجوري: ${cat}`); }
    if (log) { t.log = log.id; out.push(`روم اللوق: ${log}`); }
    if (role) {
      if (i.options.getBoolean('remove')) { t.staffRoles = t.staffRoles.filter(r => r !== role.id); out.push(`تم حذف ${role} من رتب الإدارة`); }
      else { if (!t.staffRoles.includes(role.id)) t.staffRoles.push(role.id); out.push(`رتبة إدارة عامة: ${role}`); }
    }
    if (rating != null) { t.ratingOn = rating; out.push(`تقييم الإداري قبل الإغلاق: **${rating ? 'مفعل' : 'معطل'}**`); }
    db.save();
    const cur = [`الكاتجوري: ${t.category ? `<#${t.category}>` : '—'}`, `اللوق: ${t.log ? `<#${t.log}>` : '—'}`, `رتب الإدارة العامة: ${t.staffRoles.map(r => `<@&${r}>`).join(' ') || '—'}`, `التقييم: ${t.ratingOn ? 'مفعل' : 'معطل'}`, `الأقسام: ${t.cats.length}`].join('\n');
    return i.reply(ui.msg(ui.box({ title: 'إعدادات التكت', body: `${out.length ? out.join('\n') + '\n\n' : ''}${cur}`, footer: BRAND }), { eph: true }));
  }
  if (sub === 'cat-add') {
    const name = i.options.getString('name'), role = i.options.getRole('role');
    if (t.cats.some(c => c.name === name)) return say('فيه قسم بنفس الاسم.', false);
    t.cats.push({ id: Date.now().toString(36), name, roles: [role.id], desc: i.options.getString('desc') || '', emoji: i.options.getString('emoji') || '' });
    db.save(); return say(`تمت إضافة القسم **${name}** (رتبة ${role}). انشر اللوحة بـ \`/ticket panel\`.`);
  }
  if (sub === 'cat-remove') {
    const name = i.options.getString('name'), k = t.cats.findIndex(c => c.name === name);
    if (k < 0) return say('القسم غير موجود.', false);
    t.cats.splice(k, 1); db.save(); return say('تم حذف القسم. أعد نشر اللوحة لتحديثها.');
  }
  if (sub === 'cat-list') {
    return i.reply(ui.msg(ui.box({ title: 'أقسام التكت', body: t.cats.map(c => `**${c.name}** — ${c.roles.map(r => `<@&${r}>`).join(' ')}${c.desc ? ` • ${c.desc}` : ''}`).join('\n') || 'ما فيه أقسام. أضف بـ `/ticket cat-add`.', footer: BRAND }), { eph: true }));
  }
  if (sub === 'panel') {
    if (!t.cats.length) return say('أضف قسم أول بـ `/ticket cat-add`.', false);
    const ch = i.options.getChannel('channel');
    await ch.send(panelMsg(t, { title: i.options.getString('title'), text: i.options.getString('text'), image: i.options.getString('image') }));
    return say(`تم نشر لوحة التكت في ${ch}.`);
  }
  if (sub === 'points') {
    const claimP = i.options.getInteger('claim'), star = i.options.getInteger('per_star');
    if (claimP != null) g.cfg.ticketClaimPts = claimP;
    if (star != null) g.cfg.ratingPts = star;
    eco.touch();
    return say(`نقاط الاستلام: **${g.cfg.ticketClaimPts}** • نقاط لكل نجمة تقييم: **${g.cfg.ratingPts}** (5 نجوم = ${g.cfg.ratingPts * 5} نقطة)`);
  }
  if (sub === 'stats') {
    const u = i.options.getUser('user') || i.user, s = t.stats[u.id] || { claimed: 0, sum: 0, count: 0 };
    return i.reply(ui.msg(ui.box({
      title: `${E('ticket')} إحصائيات ${u.displayName || u.username}`,
      body: `**التكتات المستلمة:** ${s.claimed}\n**المغلقة:** ${s.closed || 0}\n**التقييم:** ${s.count ? `${(s.sum / s.count).toFixed(2)} / 5 (${s.count} تقييم)` : 'لا يوجد'}\n**نقاط التكت:** ${eco.U(i.guildId, u.id).tkPts.toLocaleString('en')}`,
      footer: BRAND,
    }), { eph: true }));
  }
  if (sub === 'staff-top') {
    const list = Object.entries(t.stats).filter(([, s]) => s.claimed > 0).sort((a, b) => b[1].claimed - a[1].claimed).slice(0, 10);
    const body = list.map(([uid, s], k) => `**${k + 1}.** <@${uid}> — ${s.claimed} تكت • ${s.count ? `${stars(Math.round(s.sum / s.count))} ${(s.sum / s.count).toFixed(1)}` : 'بدون تقييم'}`).join('\n') || 'ما فيه بيانات بعد.';
    return i.reply(ui.msg(ui.box({ title: 'أفضل الإداريين', body, footer: BRAND }), { eph: true }));
  }
}

function start(client) {
  // أي تكت تحذف روّمه يدوياً ينشال من القائمة
  client.on('channelDelete', ch => { if (!ch.guildId) return; const t = T(ch.guildId); if (t.open[ch.id]) { delete t.open[ch.id]; db.save(); } });
  // انتهاء مهلة التقييم (يشتغل حتى بعد إعادة تشغيل البوت)
  client.once('ready', () => setInterval(async () => {
    for (const guild of client.guilds.cache.values()) {
      const t = T(guild.id);
      for (const [chId, tk] of Object.entries(t.open)) {
        if (!tk.closing || Date.now() - tk.closing.at < RATE_TIMEOUT) continue;
        const ch = guild.channels.cache.get(chId);
        if (!ch) { delete t.open[chId]; db.save(); continue; }
        try {
          tk.rated = true;
          if (tk.closing.msg) await ch.messages.fetch(tk.closing.msg).then(m => m.edit(ui.msg(ui.box({ body: `${E('clock')} انتهت مهلة التقييم. سيتم إغلاق التكت...` })))).catch(() => {});
          await finalize(client, guild, ch, tk, { by: tk.closing.by, auto: true });
        } catch (e) { console.error('[ticket] timeout', e.message); }
      }
    }
  }, 30000));
}

module.exports = { handle, command, start };
