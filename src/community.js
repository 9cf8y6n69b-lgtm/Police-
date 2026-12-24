// community: voice, sticky, autoreply, social, apply, tickets, servermap, archive, rolecmd, automation, colors, customroles, rooms, welcome, teemleo
// الاستخدام: require('./community')('اسم القسم')
const $c = {}, $f = {};
function $load(n) {
  if (!$c[n]) { const module = $c[n] = { exports: {} }; $f[n](module); }
  return $c[n].exports;
}
module.exports = $load;

/* ================= voice ================= */
// آخر رقم تكت موجود في السيرفر (أسماء الرومات + رومات اللوق والطلبات) عشان الترقيم يكمل
async function lastTicket(guild, logIds = []) {
  let max = 0;
  const see = (text, re) => { for (const x of String(text || '').matchAll(re)) max = Math.max(max, +x[1]); };
  for (const c of guild.channels.cache.values()) see(c.name, /^ticket-(\d+)/g);
  for (const id of new Set(logIds.filter(Boolean))) {
    const list = await guild.channels.cache.get(id)?.messages.fetch({ limit: 100 }).catch(() => null);
    for (const msg of list?.values() || []) {
      if (msg.author.id !== guild.client.user.id) continue;
      see(msg.content, /ticket-(\d+)|رقم التكت\D{0,8}(\d+)/g);
      for (const a of msg.attachments.values()) see(a.name, /ticket-(\d+)/g);
    }
  }
  return max;
}

// يرجّع رومات التكت المفتوحة اللي ضاعت من البيانات بعد التحديث
async function adoptTickets(client) {
  const stores = ['db', 'pdb'].map(n => require('./core')(n));
  for (const guild of client.guilds.cache.values()) {
    for (const ch of guild.channels.cache.values()) {
      const num = +(/^ticket-(\d+)$/.exec(ch.name)?.[1] || 0);
      if (!num || stores.some(s => s.guild(guild.id).tickets?.open?.[ch.id])) continue;
      const owner = [...ch.permissionOverwrites.cache.values()].find(o => o.type === 1 && o.id !== client.user.id)?.id;
      const first = await ch.messages.fetch({ after: '0', limit: 5 }).catch(() => null);
      if (!owner || !first) continue;
      const police = JSON.stringify([...first.values()].map(x => x.components)).includes('ptk:');
      const store = stores[police ? 1 : 0], T = store.guild(guild.id).tickets;
      if (!T?.cats.length) continue;
      T.open[ch.id] = { owner, num, cat: T.cats[0].id, at: ch.createdTimestamp, claimer: null, closing: null, req: null };
      T.seq = Math.max(T.seq, num);
      store.save();
    }
  }
}

// تكت واحد لكل عضو (يشمل نظامي التكت)
const openingTicket = new Set();
async function oneTicket(i, run) {
  const key = i.guildId + i.user.id;
  const say = content => i.reply({ content, flags: 64 });
  if (openingTicket.has(key)) return say('تكتك قاعد يفتح، انتظر شوي.');
  for (const store of ['db', 'pdb']) {
    const open = require('./core')(store).guild(i.guildId).tickets?.open || {};
    const ex = Object.keys(open).find(id => open[id].owner === i.user.id && i.guild.channels.cache.has(id));
    if (ex) return say(`عندك تكت مفتوح: <#${ex}>`);
  }
  openingTicket.add(key);
  try { return await run(); } finally { openingTicket.delete(key); }
}

$f.voice = module => {
const {
  ActionRowBuilder, StringSelectMenuBuilder, UserSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType, MessageFlags,
} = require('discord.js');
const db = require('./core')('db');
const { E, X } = require('./core')('icons');
const ui = require('./core')('ui');
const bans = require('./moderation')('bans');
const { BRAND } = require('./core')('config');
const { sendLog } = require('./core')('logsend');

const EPH = MessageFlags.Ephemeral;
const cooldown = new Map();

/* ---------- أدوات ---------- */
const okP = t => ui.msg(ui.box({ body: `${E('check')} ${t}` }));
const errP = t => ui.msg(ui.box({ body: `${E('cross')} ${t}` }));
const eph = p => ({ ...p, flags: p.flags | EPH });
const fromPanel = i => i.message && !i.message.flags.has(EPH);       // الضغط جا من اللوحة العامة
const resetPanel = i => fromPanel(i) && i.message.edit(panelPayload(i.guild)).catch(() => {});
async function respond(i, payload) {
  if (i.isMessageComponent() && !fromPanel(i) && !i.replied && !i.deferred) return i.update(payload);
  if (i.replied || i.deferred) return i.editReply(payload);
  await i.reply(eph(payload));
  return resetPanel(i);
}
const sheet = (title, row) => ui.msg(ui.box({ title, rows: [row] }));
const menu = (id, ph, items) => new ActionRowBuilder().addComponents(
  new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(ph).addOptions(
    items.map(([value, label, description, icon]) => ({ label, value, description, ...(X(icon) ? { emoji: X(icon) } : {}) })),
  ),
);
const userPick = (action, ph) => new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(`v:pick:${action}`).setPlaceholder(ph).setMinValues(1).setMaxValues(1));

const LOOK = ['تغيير شكل الروم', [
  ['lock', 'قفل الروم', 'منع دخول أعضاء جدد', 'lock'],
  ['open', 'فتح الروم', 'السماح للجميع بالدخول', 'unlock'],
  ['hide', 'إخفاء الروم', 'إخفاء الروم عن الأعضاء', 'hide'],
  ['show', 'إظهار الروم', 'إظهار الروم للأعضاء', 'show'],
  ['rename', 'تغيير الاسم', 'تغيير اسم الروم', 'rename'],
  ['limit', 'تغيير الحد', 'تحديد عدد الأعضاء', 'limit'],
  ['region', 'تغيير المنطقة', 'تغيير منطقة الصوت', 'region'],
  ['ptt', 'اضغط للتحدث', 'تفعيل أو إيقاف اضغط للتحدث', 'ptt'],
  ['music', 'بوت الموسيقى', 'نقل بوت موسيقى لرومك', 'music'],
]];
const ACCESS = ['التحكم بالوصول للروم', [
  ['trust', 'توثيق عضو', 'السماح لعضو بالتحكم بالروم معك', 'trust'],
  ['untrust', 'إلغاء توثيق', 'سحب صلاحية التحكم من عضو', 'untrust'],
  ['trusted', 'الأعضاء الموثوقين', 'عرض من وثقتهم', 'trusted'],
  ['block', 'حظر عضو', 'منع عضو من دخول رومك', 'block'],
  ['unblock', 'فك حظر عضو', 'السماح لعضو محظور بالدخول', 'unblock'],
  ['kick', 'طرد عضو', 'فصل عضو من رومك', 'kick'],
  ['transfer', 'نقل الملكية', 'إعطاء الروم لعضو داخله', 'crown'],
  ['blocked', 'المحظورين', 'عرض من حظرتهم', 'list'],
]];
const CHATM = ['إدارة شات الروم', [
  ['unmutechat', 'السماح بالكتابة', 'فك كتم عضو في الشات', 'chat_unmute'],
  ['mutechat', 'كتم عضو بالشات', 'منع عضو من الكتابة بشات الروم', 'chat_mute'],
  ['chatopen', 'فتح الشات', 'السماح للجميع بالكتابة', 'chat_open'],
  ['chatlock', 'قفل الشات', 'الكتابة للمالك والموثوقين فقط', 'chat_lock'],
  ['autoclear', 'مسح الشات التلقائي', 'تشغيل أو إيقاف مسح الرسائل', 'clear'],
]];
const REGIONS = ['auto', 'brazil', 'hongkong', 'india', 'japan', 'rotterdam', 'russia', 'singapore', 'southafrica', 'sydney', 'us-central', 'us-east', 'us-south', 'us-west'];

/* ---------- اللوحة: 3 قوائم مباشرة مثل الصورة ---------- */
function panelPayload(guild) {
  const s = db.guild(guild.id);
  const c = ui.box({
    title: 'التحكم بالروم الخاص بك',
    body:
      'أهلاً بك في نظام الرومات المؤقتة. لو تبي تعدّل تفاصيل رومك اختر اللي تحتاجه من القوائم تحت.\n' +
      (s.voice.creator ? `ادخل <#${s.voice.creator}> عشان تنشئ رومك، وبعدها تتحكم فيه من هنا.\n` : '') +
      '\n### أوامر الروم\nاستخدم القوائم تحت للتحكم بالروم أو بالأعضاء.',
    thumb: s.settings.panelImage,
    footer: `${BRAND} • ${guild.name}`,
  });
  c.addActionRowComponents(
    menu('v:panel:look', 'تغيير شكل الروم', LOOK[1]),
    menu('v:panel:access', 'التحكم بالوصول للروم', ACCESS[1]),
    menu('v:panel:chat', 'إدارة شات الروم', CHATM[1]),
    ui.row(ui.btn('r:new', 'إبلاغ عن تخريب', 'alert')),
  );
  return ui.msg(c);
}

/* ---------- لوقات الرومات ---------- */
const kv = (...a) => a.filter(Boolean).join('\n');
async function roomLog(guild, key, title, icon, lines, footer) {
  await sendLog(guild, key, ui.msg(ui.box({ title: `${E(icon)} ${title}`, body: kv(...lines), footer: footer || BRAND })));
}

/* ---------- الغرف ---------- */
function getCtx(i) {
  const g = db.guild(i.guildId), rooms = g.voice.rooms;
  const cur = i.member.voice?.channelId;
  const can = id => rooms[id] && (rooms[id].owner === i.user.id || rooms[id].trusted.includes(i.user.id));
  const id = can(cur) ? cur : Object.keys(rooms).find(k => rooms[k].owner === i.user.id);
  if (!id) return null;
  const ch = i.guild.channels.cache.get(id);
  if (!ch) return null;
  return { g, ch, r: rooms[id], isOwner: rooms[id].owner === i.user.id };
}
const NO_ROOM = 'لازم تكون مالك روم مؤقت (أو موثوق فيه) عشان تستخدم هذا.';
const ONLY_OWNER = 'هذا الأمر لمالك الروم فقط.';

async function onVoice(oldS, newS) {
  const guild = newS.guild, g = db.guild(guild.id), v = g.voice;
  if (newS.channelId && newS.channelId === v.creator && oldS.channelId !== newS.channelId) {
    const m = newS.member;
    const ban = bans.active(g, m.id);
    if (ban) {
      await m.voice.disconnect().catch(() => {});
      m.send(ui.msg(ui.box({ title: `${E('block')} ممنوع من إنشاء رومات مؤقتة`, body: `${bans.when(ban)}${ban.reason ? `\n**السبب:** ${ban.reason}` : ''}`, footer: BRAND }))).catch(() => {});
      return;
    }
    const last = cooldown.get(m.id) || 0;
    if (Date.now() - last < 5000) return m.voice.disconnect().catch(() => {});
    cooldown.set(m.id, Date.now());
    const creator = newS.channel;
    const ch = await guild.channels.create({
      name: `${m.displayName}'s Room`.slice(0, 90), type: ChannelType.GuildVoice, parent: v.category || creator.parentId, userLimit: 0,
      permissionOverwrites: [{ id: m.id, allow: ['ViewChannel', 'Connect', 'Speak', 'SendMessages'] }],
    });
    v.rooms[ch.id] = { owner: m.id, trusted: [], blocked: [], autoClear: false, createdAt: Date.now() };
    db.save();
    const moved = await m.voice.setChannel(ch).then(() => true).catch(() => false);
    if (!moved) { await ch.delete().catch(() => {}); delete v.rooms[ch.id]; db.save(); return; }
    const cat = ch.parent;
    roomLog(guild, 'room', 'تم إنشاء روم مؤقت', 'check', [
      `**المالك:** <@${m.id}> • \`${m.id}\``, `**الروم:** <#${ch.id}> • \`${ch.id}\``,
      `**الكاتجوري:** ${cat ? `${cat.name} • \`${cat.id}\`` : '—'}`, `**أُنشئ من:** <#${creator.id}> • \`${creator.id}\``,
      '**الحد الابتدائي:** بدون حد', `**الوقت:** <t:${Math.floor(Date.now() / 1000)}:F> (<t:${Math.floor(Date.now() / 1000)}:R>)`,
    ], `Room ID: ${ch.id}`);
  }
  if (oldS.channelId && v.rooms[oldS.channelId] && oldS.channelId !== newS.channelId) {
    const ch = oldS.channel;
    if (ch && ch.members.size === 0) {
      const r = v.rooms[ch.id];
      delete v.rooms[ch.id]; db.save();
      await ch.delete().catch(() => {});
      roomLog(guild, 'room', 'تم حذف الروم المؤقت', 'trash', [
        `**الروم:** \`${ch.name}\` • \`${ch.id}\``, `**المالك:** <@${r.owner}>`, `**الوقت:** <t:${Math.floor(Date.now() / 1000)}:F>`,
      ], `Room ID: ${ch.id}`);
    }
  }
}

function start(client) {
  client.once('ready', async () => {
    for (const [gid, g] of Object.entries(db.all())) {
      const guild = client.guilds.cache.get(gid); if (!guild) continue;
      for (const id of Object.keys(g.voice?.rooms || {})) {
        const ch = await guild.channels.fetch(id).catch(() => null);
        if (!ch) delete g.voice.rooms[id];
        else if (ch.members.size === 0) { delete g.voice.rooms[id]; await ch.delete().catch(() => {}); }
      }
    }
    db.save();
  });
  setInterval(async () => {   // مسح الشات التلقائي كل 10 دقايق
    for (const [gid, g] of Object.entries(db.all())) {
      const guild = client.guilds.cache.get(gid); if (!guild) continue;
      for (const [id, r] of Object.entries(g.voice?.rooms || {})) {
        if (!r.autoClear) continue;
        const ch = guild.channels.cache.get(id);
        if (ch?.bulkDelete) await ch.bulkDelete(100, true).catch(() => {});
      }
    }
  }, 10 * 60 * 1000);
}

/* ---------- التفاعلات ---------- */
async function handle(i) {
  const [, kind, arg] = i.customId.split(':');
  if (i.isStringSelectMenu() && (kind === 'panel' || kind === 'act')) return act(i, i.values[0]);
  if (i.isUserSelectMenu() && kind === 'pick') return pick(i, arg, i.values[0]);
  if (i.isModalSubmit()) {
    const ctx = getCtx(i); if (!ctx) return i.reply(eph(errP(NO_ROOM)));
    const val = i.fields.getTextInputValue('v');
    if (arg === 'rename') { await ctx.ch.setName(val.slice(0, 90)).catch(() => {}); return i.reply(eph(okP(`تم تغيير اسم الروم إلى **${val.slice(0, 90)}**`))); }
    if (arg === 'limit') {
      const n = Math.max(0, Math.min(99, parseInt(val) || 0)); await ctx.ch.setUserLimit(n);
      return i.reply(eph(okP(n ? `تم تحديد الحد بـ **${n}** أعضاء` : 'تم إلغاء الحد')));
    }
  }
}
function modal(id, title, label, ph) {
  return new ModalBuilder().setCustomId(`v:modal:${id}`).setTitle(title).addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('v').setLabel(label).setPlaceholder(ph).setStyle(TextInputStyle.Short).setRequired(true)),
  );
}

async function moveMusic(i, ch) {
  const g = db.guild(i.guildId), s = g.settings;
  const ids = s.musicBots?.length ? s.musicBots : (s.musicBot ? [s.musicBot] : []);
  if (!ids.length) return errP('ما فيه بوتات موسيقى. الإدارة تضيفها بـ `/music add`.');
  const bots = (await Promise.all(ids.map(id => i.guild.members.fetch(id).catch(() => null)))).filter(Boolean);
  const inRoom = bots.find(b => b.voice.channelId === ch.id);
  if (inRoom) return okP(`بوت الموسيقى <@${inRoom.id}> موجود بالفعل في رومك.`);
  const free = bots.find(b => b.voice.channel && b.voice.channel.members.filter(x => !x.user.bot).size === 0);
  if (!free) return errP('كل بوتات الموسيقى مشغولة أو مو متصلة بروم صوتي.');
  await free.voice.setChannel(ch).catch(() => {});
  return okP(`تم نقل <@${free.id}> لرومك.`);
}

async function act(i, action) {
  const ctx = getCtx(i);
  if (!ctx) return respond(i, errP(NO_ROOM));
  const { ch, r, isOwner } = ctx;
  const everyone = i.guild.roles.everyone, edit = p => ch.permissionOverwrites.edit(everyone, p);

  switch (action) {
    case 'lock': await edit({ Connect: false }); return respond(i, okP('تم قفل الروم'));
    case 'open': await edit({ Connect: null }); return respond(i, okP('تم فتح الروم'));
    case 'hide': await edit({ ViewChannel: false }); return respond(i, okP('تم إخفاء الروم'));
    case 'show': await edit({ ViewChannel: null }); return respond(i, okP('تم إظهار الروم'));
    case 'rename': await i.showModal(modal('rename', 'تغيير اسم الروم', 'الاسم الجديد', 'رومي')); return resetPanel(i);
    case 'limit': await i.showModal(modal('limit', 'تغيير الحد', 'عدد الأعضاء (0 = بدون حد)', '5')); return resetPanel(i);
    case 'region': return respond(i, sheet('تغيير المنطقة', menu('v:act:setregion', 'اختر منطقة الصوت', REGIONS.map(x => [x, x === 'auto' ? 'تلقائي' : x, 'منطقة الصوت', 'region']))));
    case 'ptt': {
      const on = ch.permissionOverwrites.cache.get(everyone.id)?.deny.has('UseVAD');
      await edit({ UseVAD: on ? null : false });
      return respond(i, okP(`اضغط للتحدث الحين **${on ? 'متوقف' : 'شغّال'}**`));
    }
    case 'music': return respond(i, await moveMusic(i, ch));
    case 'trust': case 'untrust': case 'transfer':
      if (!isOwner) return respond(i, errP(ONLY_OWNER));
    // eslint-disable-next-line no-fallthrough
    case 'block': case 'unblock': case 'kick': case 'mutechat': case 'unmutechat': {
      const ph = { trust: 'اختر عضو لتوثيقه', untrust: 'اختر عضو لإلغاء توثيقه', transfer: 'اختر المالك الجديد', block: 'اختر عضو لحظره', unblock: 'اختر عضو لفك حظره', kick: 'اختر عضو لطرده', mutechat: 'اختر عضو لكتمه بالشات', unmutechat: 'اختر عضو لفك كتمه' }[action];
      return respond(i, sheet(ph, userPick(action, ph)));
    }
    case 'trusted': return respond(i, listP('الأعضاء الموثوقين', r.trusted));
    case 'blocked': return respond(i, listP('المحظورين', r.blocked));
    case 'chatopen': await edit({ SendMessages: null }); return respond(i, okP('تم فتح الشات للجميع'));
    case 'chatlock': await edit({ SendMessages: false }); return respond(i, okP('تم قفل الشات، الكتابة لك وللموثوقين فقط'));
    case 'autoclear': r.autoClear = !r.autoClear; db.save(); return respond(i, okP(`مسح الشات التلقائي الحين **${r.autoClear ? 'شغّال' : 'متوقف'}** (كل 10 دقايق)`));
    default:
      if (REGIONS.includes(action)) { await ch.setRTCRegion(action === 'auto' ? null : action).catch(() => {}); return respond(i, okP(`تم تغيير المنطقة إلى **${action}**`)); }
  }
}
const listP = (title, ids) => ui.msg(ui.box({ title, body: ids.length ? ids.map(x => `<@${x}>`).join('\n') : 'ما فيه أحد.' }));

async function pick(i, action, uid) {
  const ctx = getCtx(i);
  if (!ctx) return respond(i, errP(NO_ROOM));
  const { ch, r, isOwner } = ctx;
  if (['trust', 'untrust', 'transfer'].includes(action) && !isOwner) return respond(i, errP(ONLY_OWNER));
  if (uid === r.owner && action !== 'unmutechat') return respond(i, errP('ما تقدر تسوي هذا لمالك الروم.'));
  const m = await i.guild.members.fetch(uid).catch(() => null);
  if (!m || m.user.bot) return respond(i, errP('اختر عضو حقيقي.'));
  const po = ch.permissionOverwrites;
  const drop = a => { a.splice(0, a.length, ...a.filter(x => x !== uid)); };
  const AR = { trust: 'توثيق', untrust: 'إلغاء توثيق', block: 'حظر', unblock: 'فك حظر', kick: 'طرد', transfer: 'نقل ملكية', mutechat: 'كتم بالشات', unmutechat: 'فك كتم بالشات' };
  const log = () => roomLog(i.guild, 'trust', AR[action], 'trusted', [
    `**الإجراء:** ${AR[action]}`, `**الروم:** <#${ch.id}>`, `**المالك:** <@${r.owner}>`, `**العضو:** <@${uid}>`, `**بواسطة:** <@${i.user.id}>`, `**الوقت:** <t:${Math.floor(Date.now() / 1000)}:F>`,
  ], `Room ID: ${ch.id}`);

  switch (action) {
    case 'trust':
      await po.edit(uid, { ViewChannel: true, Connect: true, SendMessages: true });
      drop(r.blocked); if (!r.trusted.includes(uid)) r.trusted.push(uid);
      db.save(); log(); return respond(i, okP(`<@${uid}> صار يقدر يتحكم بروم معك`));
    case 'untrust': await po.delete(uid).catch(() => {}); drop(r.trusted); db.save(); log(); return respond(i, okP(`تم سحب صلاحية <@${uid}>`));
    case 'block':
      await po.edit(uid, { Connect: false }); drop(r.trusted); if (!r.blocked.includes(uid)) r.blocked.push(uid);
      if (m.voice.channelId === ch.id) await m.voice.disconnect().catch(() => {});
      db.save(); log(); return respond(i, okP(`تم حظر <@${uid}> من رومك`));
    case 'unblock': await po.delete(uid).catch(() => {}); drop(r.blocked); db.save(); log(); return respond(i, okP(`<@${uid}> يقدر يدخل مرة ثانية`));
    case 'kick':
      if (m.voice.channelId !== ch.id) return respond(i, errP('هذا العضو مو داخل رومك.'));
      await m.voice.disconnect().catch(() => {}); log(); return respond(i, okP(`تم فصل <@${uid}>`));
    case 'transfer': {
      if (m.voice.channelId !== ch.id) return respond(i, errP('المالك الجديد لازم يكون داخل الروم.'));
      const old = r.owner;
      await po.edit(uid, { ViewChannel: true, Connect: true, Speak: true, SendMessages: true });
      await po.edit(old, { ViewChannel: true, Connect: true, Speak: true, SendMessages: true });
      r.owner = uid; drop(r.trusted); if (!r.trusted.includes(old)) r.trusted.push(old);
      db.save(); log(); return respond(i, okP(`<@${uid}> الحين مالك الروم`));
    }
    case 'mutechat': await po.edit(uid, { SendMessages: false }); log(); return respond(i, okP(`<@${uid}> ما يقدر يكتب بشات الروم`));
    case 'unmutechat': await po.edit(uid, { SendMessages: null }); log(); return respond(i, okP(`<@${uid}> يقدر يكتب مرة ثانية`));
  }
}

module.exports = { start, onVoice, handle, panelPayload };
};

/* ================= sticky ================= */
$f.sticky = module => {
// تعليمات ثابتة لكل روم: كل ما أحد يرسل رسالة، البوت يحذف تعليماته القديمة ويرسلها من جديد تحت
const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, PermissionFlagsBits } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const timers = new Map();
const say = (i, t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));

const payload = st => ui.msg(ui.box({ title: st.title || undefined, body: st.text, image: st.image || undefined, footer: `${BRAND} • تعليمات الروم` }));

async function repost(client, guildId, channelId) {
  const st = db.guild(guildId).sticky[channelId];
  if (!st) return;
  const ch = await client.channels.fetch(channelId).catch(() => null);
  if (!ch?.send) return;
  if (st.lastId) await ch.messages.delete(st.lastId).catch(() => {});
  const m = await ch.send(payload(st)).catch(e => { console.error('[sticky]', e.message); return null; });
  if (m) { st.lastId = m.id; db.save(); }
}

function onMessage(client, m) {
  if (!m.guildId || m.author.id === client.user.id) return;
  if (!db.guild(m.guildId).sticky[m.channelId]) return;
  clearTimeout(timers.get(m.channelId));
  timers.set(m.channelId, setTimeout(() => repost(client, m.guildId, m.channelId), 2000));
}

async function command(i) {
  const g = db.guild(i.guildId), sub = i.options.getSubcommand();
  if (sub === 'list') {
    const t = Object.entries(g.sticky).map(([id, s]) => `<#${id}> — ${s.title ? `**${s.title}** • ` : ''}${s.text.slice(0, 60).replace(/\n/g, ' ')}…`).join('\n') || 'ما فيه تعليمات.';
    return i.reply(ui.msg(ui.box({ title: 'Sticky instructions', body: t.slice(0, 3500), footer: BRAND }), { eph: true }));
  }
  const ch = i.options.getChannel('channel');
  if (sub === 'remove') {
    const st = g.sticky[ch.id];
    if (!st) return say(i, 'هذا الروم ما فيه تعليمات.', false);
    if (st.lastId) await ch.messages.delete(st.lastId).catch(() => {});
    delete g.sticky[ch.id]; db.save();
    return say(i, `تم حذف التعليمات من ${ch}.`);
  }
  // set
  const old = g.sticky[ch.id];
  const input = (id, label, style, req, max, val) => {
    const t = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(req).setMaxLength(max);
    if (val) t.setValue(val.slice(0, max));
    return new ActionRowBuilder().addComponents(t);
  };
  return i.showModal(new ModalBuilder().setCustomId(`k:set:${ch.id}`).setTitle('تعليمات الروم').addComponents(
    input('title', 'العنوان (اختياري)', TextInputStyle.Short, false, 100, old?.title),
    input('text', 'نص التعليمات', TextInputStyle.Paragraph, true, 3000, old?.text),
    input('image', 'رابط صورة (اختياري)', TextInputStyle.Short, false, 300, old?.image),
  ));
}

async function handle(i) {
  if (!i.isModalSubmit()) return;
  if (!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)) return say(i, 'ما عندك صلاحية.', false);
  const cid = i.customId.split(':')[2], g = db.guild(i.guildId);
  const old = g.sticky[cid];
  g.sticky[cid] = {
    title: i.fields.getTextInputValue('title').trim(), text: i.fields.getTextInputValue('text').trim(),
    image: i.fields.getTextInputValue('image').trim(), lastId: old?.lastId || null,
  };
  db.save();
  await say(i, `تم حفظ التعليمات في <#${cid}>.`);
  await repost(i.client, i.guildId, cid);
}

module.exports = { command, handle, onMessage };
};

/* ================= autoreply ================= */
$f.autoreply = module => {
// ردود تلقائية: كلمة -> رد. مطابقة (نفس الكلمة / موجودة بجملة) + رومات محددة أو كلها + رتبة مطلوبة أو الجميع
const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { norm } = require('./core')('textutil');

const A = gid => { const g = db.guild(gid); g.autoreply ||= {}; g.autoreply.rules ||= {}; g.autoreply.seq ||= 0; return g.autoreply; };
const cuts = new Map();
const drafts = new Map();
const trigs = r => String(r.trigger).split('|').map(norm).filter(t => t.length >= 2);
const matches = (r, text) => { const t = trigs(r); return r.match === 'exact' ? t.includes(text) : t.some(x => text.includes(x)); };
const longest = r => Math.max(0, ...trigs(r).map(x => x.length));

function upsert(gid, o) {
  const a = A(gid);
  const trigger = String(o.trigger || '').trim().slice(0, 200), reply = String(o.reply || '').trim().slice(0, 1900);
  if (!trigger || !reply) throw new Error('الكلمة والرد مطلوبين.');
  if (!trigs({ trigger }).length) throw new Error('الكلمة قصيرة (حرفين على الأقل).');
  const id = o.id && a.rules[o.id] ? o.id : String(++a.seq);
  const cd = o.cooldown === undefined || o.cooldown === null || o.cooldown === '' ? 30 : (parseInt(o.cooldown) || 0);
  a.rules[id] = {
    id, trigger, reply, match: o.match === 'exact' ? 'exact' : 'contains',
    channels: [...new Set(o.channels || [])].slice(0, 25), roleId: o.roleId || null, cooldown: Math.min(Math.max(cd, 0), 3600),
  };
  db.save(); return a.rules[id];
}
function remove(gid, id) { const a = A(gid); if (!a.rules[id]) return false; delete a.rules[id]; db.save(); return true; }

function onMessage(client, m) {
  if (!m.guildId || m.author.bot || !m.content) return;
  const rules = Object.values(A(m.guildId).rules); if (!rules.length) return;
  const text = norm(m.content); if (!text) return;
  const where = [m.channelId, m.channel?.parentId].filter(Boolean);
  const hit = rules
    .filter(r => (!r.channels.length || r.channels.some(c => where.includes(c))) && (!r.roleId || m.member?.roles.cache.has(r.roleId)) && matches(r, text))
    .sort((a, b) => (b.match === 'exact') - (a.match === 'exact') || longest(b) - longest(a))[0];
  if (!hit) return;
  const k = `${m.guildId}:${hit.id}:${m.author.id}`, now = Date.now();
  if (hit.cooldown && now - (cuts.get(k) || 0) < hit.cooldown * 1000) return;
  if (cuts.size > 5000) cuts.clear();
  cuts.set(k, now);
  const out = hit.reply.replaceAll('{user}', `<@${m.author.id}>`).replaceAll('{server}', m.guild.name).replaceAll('{channel}', `<#${m.channelId}>`);
  m.reply({ content: out.slice(0, 2000), allowedMentions: { repliedUser: false, users: [m.author.id] } }).catch(() => {});
}

/* ---------- الأوامر ---------- */
const say = (i, t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));
const chOpts = i => ['channel', 'channel2', 'channel3', 'channel4', 'channel5'].map(n => i.options.getChannel(n)?.id).filter(Boolean);
const where = r => (r.channels.length ? r.channels.map(c => `<#${c}>`).join(' ') : 'كل الرومات');

async function command(i) {
  const a = A(i.guildId), sub = i.options.getSubcommand();
  if (sub === 'list') {
    const t = Object.values(a.rules).map(r => `\`${r.id}\` **${r.trigger}** (${r.match === 'exact' ? 'نفس الكلمة' : 'بجملة'}) • ${where(r)} • ${r.roleId ? `<@&${r.roleId}>` : 'الجميع'}\n-# ${r.reply.slice(0, 70).replace(/\n/g, ' ')}`).join('\n\n') || 'ما فيه ردود.';
    return i.reply(ui.msg(ui.box({ title: `${E('chat')} الردود التلقائية`, body: t.slice(0, 3800), footer: BRAND }), { eph: true }));
  }
  if (sub === 'remove') return say(i, remove(i.guildId, i.options.getString('id')) ? 'تم حذف الرد.' : 'ما لقيت هذا الآيدي.', !!a.rules);
  if (sub === 'channels') {
    const r = a.rules[i.options.getString('id')]; if (!r) return say(i, 'ما لقيت هذا الآيدي.', false);
    r.channels = i.options.getBoolean('all') ? [] : chOpts(i); db.save();
    return say(i, `الرومات: ${where(r)}`);
  }
  // add / edit
  let old = null;
  if (sub === 'edit') { old = a.rules[i.options.getString('id')]; if (!old) return say(i, 'ما لقيت هذا الآيدي.', false); }
  const chs = chOpts(i);
  drafts.set(i.user.id, {
    id: old?.id, match: i.options.getString('match') || old?.match || 'contains',
    roleId: i.options.getRole('role')?.id ?? old?.roleId ?? null, cooldown: i.options.getInteger('cooldown') ?? old?.cooldown ?? 30,
    channels: chs.length ? chs : (old?.channels || []),
  });
  const inp = (id, label, style, max, val, ph) => {
    const t = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(true).setMaxLength(max);
    if (ph) t.setPlaceholder(ph); if (val) t.setValue(val.slice(0, max));
    return new ActionRowBuilder().addComponents(t);
  };
  return i.showModal(new ModalBuilder().setCustomId('ar:save').setTitle(old ? 'تعديل رد تلقائي' : 'رد تلقائي جديد').addComponents(
    inp('trigger', 'الكلمات (افصل بينها بـ |)', TextInputStyle.Short, 200, old?.trigger, 'سلام عليكم | السلام عليكم'),
    inp('reply', 'الرد ({user} {server} {channel})', TextInputStyle.Paragraph, 1900, old?.reply),
  ));
}

async function handle(i) {
  if (!i.isModalSubmit()) return;
  const d = drafts.get(i.user.id) || {};
  try {
    const r = upsert(i.guildId, { ...d, trigger: i.fields.getTextInputValue('trigger'), reply: i.fields.getTextInputValue('reply') });
    drafts.delete(i.user.id);
    return say(i, `تم حفظ الرد (آيدي \`${r.id}\`): **${r.trigger}** • ${r.match === 'exact' ? 'نفس الكلمة' : 'بجملة'} • ${where(r)} • ${r.roleId ? `<@&${r.roleId}>` : 'الجميع'}`);
  } catch (e) { return say(i, e.message, false); }
}

module.exports = { onMessage, command, handle, upsert, remove, A };
};

/* ================= social ================= */
$f.social = module => {
const ui = require('./core')('ui');
const db = require('./core')('db');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const txt = async (url, headers = {}) => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', ...headers }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} من ${new URL(url).host}`);
  return r.text();
};
const dec = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const RSSHUB = () => (process.env.RSSHUB_URL || '').replace(/\/$/, '');

function parseFeed(xml, max = 5) {
  const items = [...xml.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/g)].slice(0, max).map(m => m[0]);
  return items.map(it => {
    const title = dec((it.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1] || 'New post');
    const link = (it.match(/<link[^>]*href="([^"]+)"/) || it.match(/<link[^>]*>([\s\S]*?)<\/link>/) || [])[1];
    const guid = (it.match(/<(?:guid|id)[^>]*>([\s\S]*?)<\/(?:guid|id)>/) || [])[1];
    const img = (it.match(/<media:thumbnail[^>]*url="([^"]+)"/) || it.match(/<enclosure[^>]*url="([^"]+)"/) || it.match(/<img[^>]*src="([^"]+)"/) || [])[1];
    const url = dec(link || '');
    return { id: dec(guid || url || title), title: title.replace(/<[^>]+>/g, '').slice(0, 250), url, thumb: img && dec(img) };
  }).filter(x => x.url);
}

/* ---------- المزودات ---------- */
const providers = {
  async youtube(sub) {
    sub.meta ||= {};
    if (!sub.meta.cid) {
      const u = sub.username;
      if (/^UC[\w-]{22}$/.test(u)) sub.meta.cid = u;
      else {
        const t = await txt(`https://www.youtube.com/${u.startsWith('@') ? u : '@' + u}`, { Cookie: 'CONSENT=YES+1' });
        const m = t.match(/"channelId":"(UC[\w-]{22})"/) || t.match(/channel\/(UC[\w-]{22})/);
        if (!m) throw new Error('ما لقيت قناة اليوتيوب، تأكد من اليوزر (@handle) أو رابط القناة');
        sub.meta.cid = m[1];
      }
    }
    const out = { live: null, posts: null };
    const xml = await txt(`https://www.youtube.com/feeds/videos.xml?channel_id=${sub.meta.cid}`);
    const vids = [...xml.matchAll(/<entry>[\s\S]*?<\/entry>/g)].slice(0, 5).map(m => {
      const id = (m[0].match(/<yt:videoId>(.*?)<\/yt:videoId>/) || [])[1];
      return { id, title: dec((m[0].match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ''), url: `https://www.youtube.com/watch?v=${id}`, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
    });
    if (sub.mode !== 'live') out.posts = vids;
    if (sub.mode !== 'posts') {
      try {
        const t = await txt(`https://www.youtube.com/channel/${sub.meta.cid}/live`, { Cookie: 'CONSENT=YES+1' });
        const vid = (t.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/) || [])[1];
        if (vid && /"isLive":true/.test(t)) out.live = { id: vid, title: dec((t.match(/<meta name="title" content="([^"]*)"/) || [])[1] || 'Live now'), url: `https://www.youtube.com/watch?v=${vid}`, thumb: `https://i.ytimg.com/vi/${vid}/maxresdefault_live.jpg?t=${Date.now()}` };
      } catch { /* نجرب الطريقة الثانية */ }
      if (!out.live) {
        for (const v of vids.slice(0, 3)) {
          try {
            const t = await txt(v.url, { Cookie: 'CONSENT=YES+1' });
            if (/"isLiveNow":true/.test(t)) { out.live = { id: v.id, title: v.title, url: v.url, thumb: `https://i.ytimg.com/vi/${v.id}/maxresdefault_live.jpg?t=${Date.now()}` }; break; }
          } catch { /* تخطي */ }
        }
      }
    }
    return out;
  },

  async twitch(sub) {
    const { TWITCH_CLIENT_ID: id, TWITCH_CLIENT_SECRET: sec } = process.env;
    if (!id || !sec) throw new Error('حط TWITCH_CLIENT_ID و TWITCH_CLIENT_SECRET في .env');
    if (!providers._tw || providers._tw.exp < Date.now()) {
      const r = await (await fetch(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${sec}&grant_type=client_credentials`, { method: 'POST' })).json();
      providers._tw = { token: r.access_token, exp: Date.now() + (r.expires_in - 600) * 1000 };
    }
    const H = { 'Client-Id': id, Authorization: `Bearer ${providers._tw.token}` };
    const api = async p => (await fetch(`https://api.twitch.tv/helix/${p}`, { headers: H })).json();
    const login = sub.username.toLowerCase();
    sub.meta ||= {};
    if (!sub.meta.uid) { const u = await api(`users?login=${login}`); if (!u.data?.[0]) throw new Error('ما لقيت حساب تويتش'); sub.meta.uid = u.data[0].id; }
    const out = { live: null, posts: null };
    if (sub.mode !== 'posts') {
      const s = (await api(`streams?user_id=${sub.meta.uid}`)).data?.[0];
      if (s) out.live = { id: s.id, title: s.title, url: `https://twitch.tv/${login}`, thumb: s.thumbnail_url.replace('{width}', '1280').replace('{height}', '720') + `?t=${Date.now()}` };
    }
    if (sub.mode !== 'live') {
      const since = new Date(Date.now() - 3 * 864e5).toISOString();
      const c = await api(`clips?broadcaster_id=${sub.meta.uid}&first=5&started_at=${since}`);
      out.posts = (c.data || []).map(x => ({ id: x.id, title: x.title, url: x.url, thumb: x.thumbnail_url }));
    }
    return out;
  },

  async tiktok(sub) {
    const u = sub.username.replace(/^@/, '');
    const out = { live: null, posts: null };
    if (sub.mode !== 'posts') {
      let lib; try { lib = require('tiktok-live-connector'); } catch { throw new Error('ثبّت الحزمة: npm i tiktok-live-connector'); }
      const Conn = lib.TikTokLiveConnection || lib.WebcastPushConnection;
      const c = new Conn(u);
      let live = false;
      try {
        if (c.fetchIsLive) live = await c.fetchIsLive();
        else { const info = await c.getRoomInfo(); live = info?.status === 2; }
      } catch (e) { throw new Error('تيك توك: ' + (e?.message || e)); }
      if (live) out.live = { id: 'live', title: `@${u} is live on TikTok`, url: `https://www.tiktok.com/@${u}/live` };
    }
    if (sub.mode !== 'live') {
      if (RSSHUB()) out.posts = parseFeed(await txt(`${RSSHUB()}/tiktok/user/${u}`));
      else {
        const html = await txt(`https://www.tiktok.com/@${u}`);
        const ids = [...new Set([...html.matchAll(/\/video\/(\d{18,20})/g)].map(m => m[1]))].sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : -1)).slice(0, 5);
        out.posts = ids.map(id => ({ id, title: `New TikTok from @${u}`, url: `https://www.tiktok.com/@${u}/video/${id}` }));
      }
    }
    return out;
  },

  async kick(sub) {
    const j = JSON.parse(await txt(`https://kick.com/api/v2/channels/${sub.username.toLowerCase()}`, { Accept: 'application/json' }));
    const ls = j.livestream;
    return { live: ls ? { id: String(ls.id), title: ls.session_title || 'Live now', url: `https://kick.com/${sub.username}`, thumb: ls.thumbnail?.url } : null, posts: null };
  },

  async instagram(sub) { return rss(sub, `/instagram/user/${sub.username.replace(/^@/, '')}`); },
  async x(sub) { return rss(sub, `/twitter/user/${sub.username.replace(/^@/, '')}`); },
  async rss(sub) { return { live: null, posts: parseFeed(await txt(sub.username)) }; },
};
async function rss(sub, route) {
  if (!RSSHUB()) throw new Error('هذي المنصة تحتاج RSSHUB_URL في .env');
  return { live: null, posts: parseFeed(await txt(RSSHUB() + route)) };
}

const NAMES = { youtube: 'YouTube', twitch: 'Twitch', tiktok: 'TikTok', kick: 'Kick', instagram: 'Instagram', x: 'X', rss: 'RSS' };
const COLORS = { youtube: 0xff0000, twitch: 0x9146ff, tiktok: 0x25f4ee, kick: 0x53fc18, instagram: 0xe1306c, x: 0x111111, rss: 0xf59e0b };

/* ---------- الإشعارات ---------- */
function mentionOf(m) {
  if (!m || m.type === 'none') return '';
  if (m.type === 'everyone') return '@everyone';
  if (m.type === 'here') return '@here';
  if (m.type === 'role') return `<@&${m.id}>`;
  return '';
}
async function notify(client, gid, sub, kind, item, isTest = false) {
  const ch = await client.channels.fetch(sub.channelId).catch(() => null);
  if (!ch) return;
  const live = kind === 'live';
  const tpl = sub.message || (live ? '{mention} {user} بدأ بث مباشر الحين!' : '{mention} {user} نزّل مقطع جديد!');
  const pre = tpl.replaceAll('{mention}', mentionOf(sub.mention)).replaceAll('{user}', sub.username).replaceAll('{title}', item.title || '').replaceAll('{url}', item.url).replaceAll('{platform}', NAMES[sub.platform]).trim();
  const c = ui.box({
    title: `${E(live ? 'live' : 'clip')} ${live ? 'LIVE NOW' : 'New post'}`,
    body: `${E('p_' + sub.platform)} **${sub.username}** • ${NAMES[sub.platform]}\n${item.title || ''}`,
    image: item.thumb,
    rows: [ui.row(ui.linkBtn(item.url, live ? 'Watch' : 'Open', live ? 'live' : 'link'))],
    footer: BRAND + (isTest ? ' • تجربة' : ''),
  });
  const parse = [];
  if (sub.mention?.type === 'everyone' || sub.mention?.type === 'here') parse.push('everyone');
  await ch.send({ ...ui.msg(c, { pre: pre || undefined }), allowedMentions: { parse, roles: sub.mention?.type === 'role' ? [sub.mention.id] : [] } });
}

async function pollOne(client, gid, sub) {
  const res = await providers[sub.platform](sub);
  const st = (sub.state ||= { seen: [], liveId: null, init: false });
  if (sub.mode !== 'posts') {
    if (res.live) {
      if (st.liveId !== res.live.id) { await notify(client, gid, sub, 'live', res.live); st.liveId = res.live.id; }
    } else st.liveId = null;
  }
  if (sub.mode !== 'live' && res.posts) {
    if (!st.init) st.seen = res.posts.map(x => x.id);
    else {
      const fresh = res.posts.filter(x => !st.seen.includes(x.id));
      for (const x of fresh.reverse()) { await notify(client, gid, sub, 'post', x); st.seen.unshift(x.id); } // يتسجل بعد نجاح الإرسال فقط
    }
    st.seen = st.seen.slice(0, 60);
  }
  st.init = true;
  sub.lastCheck = Date.now();
}

function start(client) {
  const every = (parseInt(process.env.POLL_SECONDS) || 120) * 1000;
  const loop = async () => {
    for (const [gid, g] of Object.entries(db.all())) {
      for (const sub of g.social || []) {
        try { await pollOne(client, gid, sub); sub.err = null; }
        catch (e) { if (sub.err !== e.message) console.error(`[social] ${sub.platform}/${sub.username}:`, e.message); sub.err = e.message; }
        await new Promise(r => setTimeout(r, 1500));
      }
    }
    db.save();
  };
  client.once('ready', () => { setTimeout(loop, 10000); setInterval(loop, every); });
}

/* ---------- ربط / تجربة ---------- */
function normalize(platform, input) {
  let u = String(input || '').trim();
  if (platform === 'rss') return u;
  if (/^https?:\/\//i.test(u)) {
    try {
      const parts = new URL(u).pathname.split('/').filter(Boolean);
      if (platform === 'youtube') {
        if (parts[0] === 'channel' && parts[1]) return parts[1];
        if (parts[0]?.startsWith('@')) return parts[0];
        if ((parts[0] === 'c' || parts[0] === 'user') && parts[1]) return '@' + parts[1];
        u = parts[0] || u;
      } else u = parts[0] || u;
    } catch { /* نخليه كما هو */ }
  }
  u = u.split(/[/?#]/)[0];
  return platform === 'youtube' ? u : u.replace(/^@/, '');
}

async function addSub(client, guildId, o) {
  if (!providers[o.platform] || o.platform.startsWith('_')) throw new Error('منصة غير مدعومة');
  const username = normalize(o.platform, o.username);
  if (!username) throw new Error('اكتب اليوزر أو رابط الحساب');
  if (o.mention?.type === 'role' && !o.mention.id) throw new Error('حدد الرتبة للمنشن');
  const ch = await client.channels.fetch(o.channelId).catch(() => null);
  if (!ch?.permissionsFor?.(client.user)?.has(['ViewChannel', 'SendMessages'])) throw new Error('البوت ما عنده صلاحية الإرسال في هذا الروم');
  const sub = {
    id: Math.random().toString(36).slice(2, 8), platform: o.platform, username, channelId: o.channelId,
    mode: o.mode || 'all', mention: o.mention || { type: 'none' }, message: o.message || null,
  };
  let res;
  try { res = await providers[o.platform](sub); }
  catch (e) { throw new Error(`ما قدرت أوصل للحساب: ${e.message}`); }
  sub.state = { seen: (res.posts || []).map(x => x.id), liveId: res.live?.id || null, init: true };
  sub.lastCheck = Date.now();
  db.guild(guildId).social.push(sub); db.save();
  return { sub, found: { live: res.live?.title || null, latest: res.posts?.[0]?.title || null } };
}

async function sendTest(client, guildId, sub) {
  const res = await providers[sub.platform](sub);
  const item = res.live || res.posts?.[0];
  if (!item) throw new Error('ما فيه بث حالي ولا منشورات أرسلها للتجربة');
  await notify(client, guildId, sub, res.live ? 'live' : 'post', item, true);
  return res.live ? 'live' : 'post';
}

module.exports = { start, NAMES, addSub, sendTest, normalize };
};

/* ================= apply ================= */
$f.apply = module => {
const { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, PermissionFlagsBits } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const say = (i, t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// كرت التقديم المرسل للمراجعين
function submission(form, data, statusText, withButtons) {
  const body = [`المتقدم: <@${data.uid}>`, ...data.answers.map(a => `**${cut(a.q, 80)}**\n${cut(a.a || '—', 600)}`)].join('\n\n');
  return ui.box({
    title: `${E('doc')} ${form.title}`, body, thumb: data.avatar,
    rows: withButtons ? [ui.row(ui.btn(`a:acc:${form.name}:${data.uid}`, 'قبول', 'check'), ui.btn(`a:rej:${form.name}:${data.uid}`, 'رفض', 'cross'))] : [],
    footer: `${BRAND} • ${statusText}`,
  });
}

/* ---------- أوامر الأدمن ---------- */
async function command(i) {
  const g = db.guild(i.guildId), forms = g.apply.forms, sub = i.options.getSubcommand();
  const name = i.options.getString('form')?.toLowerCase();
  const form = name && forms[name];
  if (name && sub !== 'create' && !form) return say(i, 'ما لقيت هذا التقديم. استخدم `/apply list`.', false);

  switch (sub) {
    case 'create': {
      if (forms[name]) return say(i, 'الاسم مستخدم.', false);
      forms[name] = {
        name, title: i.options.getString('title'), desc: i.options.getString('description') || 'اضغط الزر تحت للتقديم.',
        resultChannel: i.options.getChannel('results').id, acceptRole: i.options.getRole('accept_role')?.id || null,
        reviewerRole: i.options.getRole('reviewer_role')?.id || null, open: true, questions: [], pending: {},
      };
      db.save(); return say(i, `تم إنشاء التقديم **${name}**. أضف الأسئلة بـ \`/apply question-add\` (حد أقصى 5) ثم انشر اللوحة بـ \`/apply panel\`.`);
    }
    case 'question-add': {
      if (form.questions.length >= 5) return say(i, 'ديسكورد يسمح بـ 5 أسئلة بالنموذج الواحد.', false);
      form.questions.push({ q: i.options.getString('question'), long: i.options.getString('style') === 'long', required: i.options.getBoolean('required') ?? true });
      db.save(); return say(i, `تمت إضافة السؤال (${form.questions.length}/5).`);
    }
    case 'question-remove': {
      const n = i.options.getInteger('number');
      if (!form.questions[n - 1]) return say(i, 'رقم غير صحيح.', false);
      form.questions.splice(n - 1, 1); db.save(); return say(i, 'تم حذف السؤال.');
    }
    case 'panel': {
      if (!form.questions.length) return say(i, 'أضف سؤال واحد على الأقل.', false);
      const ch = i.options.getChannel('channel');
      const c = ui.box({
        title: `${E('doc')} ${form.title}`, body: form.desc, image: i.options.getString('image') || undefined,
        rows: [ui.row(ui.btn(`a:open:${name}`, 'تقديم', 'doc'))], footer: BRAND,
      });
      await ch.send(ui.msg(c));
      return say(i, `تم نشر اللوحة في ${ch}.`);
    }
    case 'toggle': form.open = !form.open; db.save(); return say(i, form.open ? 'التقديم **مفتوح**.' : 'التقديم **مقفل**.');
    case 'delete': delete forms[name]; db.save(); return say(i, 'تم حذف التقديم.');
    case 'list': {
      const t = Object.values(forms).map(f => `**${f.name}** — ${f.title} • ${f.questions.length} أسئلة • ${f.open ? 'مفتوح' : 'مقفل'}`).join('\n') || 'ما فيه تقديمات.';
      return i.reply(ui.msg(ui.box({ title: 'Applications', body: t, footer: BRAND }), { eph: true }));
    }
  }
}

/* ---------- تفاعلات ---------- */
async function handle(i) {
  const [, kind, formName, uid] = i.customId.split(':');
  const g = db.guild(i.guildId), form = g.apply.forms[formName];

  if (kind === 'open') {
    if (!form) return say(i, 'هذا التقديم ما عاد موجود.', false);
    if (!form.open) return say(i, 'التقديم مقفل حالياً.', false);
    if (form.pending[i.user.id]) return say(i, 'عندك تقديم قيد المراجعة.', false);
    const m = new ModalBuilder().setCustomId(`a:sub:${formName}`).setTitle(cut(form.title, 45));
    form.questions.forEach((q, n) => m.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId(`q${n}`).setLabel(cut(q.q, 45)).setPlaceholder(cut(q.q, 100))
        .setStyle(q.long ? TextInputStyle.Paragraph : TextInputStyle.Short).setRequired(q.required).setMaxLength(q.long ? 600 : 200),
    )));
    return i.showModal(m);
  }

  if (kind === 'sub' && i.isModalSubmit()) {
    const rc = await i.guild.channels.fetch(form.resultChannel).catch(() => null);
    if (!rc) return say(i, 'روم النتائج غير موجود، بلّغ الإدارة.', false);
    const data = { uid: i.user.id, avatar: i.user.displayAvatarURL({ extension: 'png', size: 128 }), answers: form.questions.map((q, n) => ({ q: q.q, a: i.fields.getTextInputValue(`q${n}`) })) };
    const role = form.reviewerRole;
    await rc.send({ ...ui.msg(submission(form, data, 'قيد المراجعة', true), { pre: role ? `<@&${role}>` : undefined }), allowedMentions: { roles: role ? [role] : [] } });
    form.pending[i.user.id] = data; db.save();
    return say(i, 'تم إرسال تقديمك، انتظر رد الإدارة.');
  }

  const isReviewer = i.memberPermissions?.has(PermissionFlagsBits.ManageRoles) || (form?.reviewerRole && i.member?.roles.cache.has(form.reviewerRole));
  if ((kind === 'acc' || kind === 'rej') && !isReviewer) return say(i, 'ما عندك صلاحية.', false);

  if (kind === 'acc') {
    const m = await i.guild.members.fetch(uid).catch(() => null);
    if (m && form.acceptRole) await m.roles.add(form.acceptRole).catch(() => {});
    const data = form.pending[uid]; delete form.pending[uid]; db.save();
    m?.send(ui.msg(ui.box({ title: `${E('check')} تم قبول تقديمك`, body: `تم قبولك في **${form.title}** بسيرفر ${i.guild.name}.`, footer: BRAND }))).catch(() => {});
    return i.update(ui.msg(data ? submission(form, data, `تم القبول بواسطة ${i.user.tag}`, false) : ui.box({ body: `${E('check')} تم القبول بواسطة ${i.user.tag}` })));
  }
  if (kind === 'rej') {
    return i.showModal(new ModalBuilder().setCustomId(`a:rejm:${formName}:${uid}`).setTitle('سبب الرفض').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('السبب (اختياري)').setStyle(TextInputStyle.Paragraph).setRequired(false)),
    ));
  }
  if (kind === 'rejm') {
    const reason = i.fields.getTextInputValue('reason') || 'بدون سبب';
    const m = await i.guild.members.fetch(uid).catch(() => null);
    const data = form?.pending[uid]; if (form) { delete form.pending[uid]; db.save(); }
    m?.send(ui.msg(ui.box({ title: `${E('cross')} تم رفض تقديمك`, body: `**السبب:** ${reason}`, footer: BRAND }))).catch(() => {});
    return i.update(ui.msg(data ? submission(form, data, `تم الرفض بواسطة ${i.user.tag} — ${cut(reason, 80)}`, false) : ui.box({ body: `${E('cross')} تم الرفض بواسطة ${i.user.tag}` })));
  }
}

module.exports = { command, handle };
};

/* ================= tickets ================= */
$f.tickets = module => {
// التكت: أقسام + استلام (يعطي نقاط) + تقييم الإداري قبل الإغلاق + نسخة المحادثة + إحصائيات الإداريين
const { ChannelType, PermissionFlagsBits: P, AttachmentBuilder } = require('discord.js');
const db = require('./core')('db');
const eco = require('./economy')('eco');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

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
    ui.btn('tk:claim', claimed ? 'تم الاستلام' : 'استلام', 'check').setDisabled(!!claimed || !!closing),
    ui.btn('tk:tr', 'نسخة', 'doc'),
    ui.btn('tk:close', 'إغلاق', 'lock').setDisabled(!!closing),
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
      const b = ui.btn(`tk:open:${c.id}`, cut(c.name, 80), 'ticket');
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
const open = (i, catId) => oneTicket(i, () => openNow(i, catId));
async function openNow(i, catId) {
  const t = T(i.guildId), cat = t.cats.find(c => c.id === catId);
  if (!cat) return i.reply(note('هذا القسم ما عاد موجود.', false));
  const ex = Object.entries(t.open).find(([id, x]) => x.owner === i.user.id && i.guild.channels.cache.has(id));
  if (ex) return i.reply(note(`عندك تكت مفتوح: <#${ex[0]}>`, false));
  await i.deferReply({ flags: ui.EPH });
  t.seq = Math.max(t.seq, await lastTicket(i.guild, [t.log, t.requests]));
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
          ui.row(...[1, 2, 3, 4, 5].map(n => ui.btn(`tk:rate:${n}`, `${n}`, 'star'))),
          ui.row(ui.btn('tk:rate:0', 'تخطي التقييم', 'cross')),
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
  if (tk.claimer) { stat(t, tk.claimer).closed = (stat(t, tk.claimer).closed || 0) + 1; require('./economy')('ranks').ticketDoneAsync(guild, tk.claimer).catch(() => {}); }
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
  const adopt = () => adoptTickets(client).catch(e => console.error('[ticket] adopt', e.message));
  if (client.isReady()) adopt(); else client.once(require('discord.js').Events.ClientReady, adopt);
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
};

/* ================= servermap ================= */
$f.servermap = module => {
// خريطة السيرفر: تشرح كل روم تبيه، وتتحدث لحالها لما تضيف أو تحذف
const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, ChannelType, PermissionFlagsBits } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');

const say = (i, t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));
const MAXC = 3400;

const iconOf = ch => (ch.type === ChannelType.GuildVoice || ch.type === ChannelType.GuildStageVoice ? 'speaker'
  : ch.type === ChannelType.GuildAnnouncement ? 'bell' : ch.type === ChannelType.GuildForum ? 'doc' : 'chat');

function build(guild, g) {
  const items = Object.entries(g.map.entries).map(([id, d]) => ({ ch: guild.channels.cache.get(id), d })).filter(x => x.ch);
  const groups = new Map();
  for (const it of items) {
    const key = it.ch.parentId || '_none';
    if (!groups.has(key)) groups.set(key, { name: it.ch.parent?.name || 'عام', pos: it.ch.parent?.position ?? -1, list: [] });
    groups.get(key).list.push(it);
  }
  const sorted = [...groups.values()].sort((a, b) => a.pos - b.pos);
  const chunks = []; let cur = '';
  const flush = () => { if (cur.trim()) chunks.push(cur.trim()); cur = ''; };
  for (const grp of sorted) {
    grp.list.sort((a, b) => a.ch.position - b.ch.position);
    let head = `### ${grp.name}\n`;
    if (cur.length + head.length > MAXC) flush();
    cur += head;
    for (const it of grp.list) {
      const line = `${E(iconOf(it.ch))} <#${it.ch.id}> — ${it.d}\n`;
      if (cur.length + line.length > MAXC) { flush(); cur += `### ${grp.name} (تابع)\n`; }
      cur += line;
    }
    cur += '\n';
  }
  flush();
  if (!chunks.length) chunks.push('ما فيه شرح للرومات بعد. استخدم `/map add`.');
  return chunks.map((body, n) => ui.msg(ui.box({
    title: n === 0 ? (g.map.title || 'Server Map') : undefined, body, image: n === 0 ? g.map.image || undefined : undefined,
    footer: `${BRAND} • ${guild.name}`,
  })));
}

async function refresh(guild) {
  const g = db.guild(guild.id), m = g.map;
  if (!m.channelId) return false;
  const ch = await guild.channels.fetch(m.channelId).catch(() => null);
  if (!ch) return false;
  const payloads = build(guild, g);
  if (payloads.length === m.msgs.length) {
    try {
      for (let n = 0; n < payloads.length; n++) await (await ch.messages.fetch(m.msgs[n])).edit(payloads[n]);
      return true;
    } catch { /* نرسلها من جديد */ }
  }
  for (const id of m.msgs) await ch.messages.delete(id).catch(() => {});
  m.msgs = [];
  for (const p of payloads) m.msgs.push((await ch.send(p)).id);
  db.save();
  return true;
}

async function command(i) {
  const g = db.guild(i.guildId), sub = i.options.getSubcommand();

  if (sub === 'list') {
    const t = Object.entries(g.map.entries).map(([id, d]) => `<#${id}> — ${d.slice(0, 80)}`).join('\n') || 'ما فيه شرح.';
    return i.reply(ui.msg(ui.box({ title: 'Map entries', body: t.slice(0, 3500), footer: BRAND }), { eph: true }));
  }
  if (sub === 'publish') {
    const ch = i.options.getChannel('channel');
    g.map.title = i.options.getString('title') || g.map.title || 'Server Map';
    const img = i.options.getString('image'); if (img) g.map.image = img;
    if (g.map.channelId && g.map.channelId !== ch.id) {
      const old = await i.guild.channels.fetch(g.map.channelId).catch(() => null);
      for (const id of g.map.msgs) await old?.messages.delete(id).catch(() => {});
      g.map.msgs = [];
    }
    g.map.channelId = ch.id; db.save();
    await i.deferReply({ flags: ui.EPH });
    await refresh(i.guild);
    return i.editReply(`${E('check')} تم نشر الخريطة في ${ch}. تتحدث تلقائياً مع أي تعديل.`);
  }

  const ch = i.options.getChannel('channel');
  if (sub === 'remove') {
    if (!g.map.entries[ch.id]) return say(i, 'هذا الروم ما له شرح.', false);
    delete g.map.entries[ch.id]; db.save();
    await refresh(i.guild);
    return say(i, `تم حذف شرح ${ch} من الخريطة.`);
  }
  // add
  const t = new TextInputBuilder().setCustomId('d').setLabel(`شرح الروم (${ch.name})`.slice(0, 45)).setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(300);
  if (g.map.entries[ch.id]) t.setValue(g.map.entries[ch.id]);
  return i.showModal(new ModalBuilder().setCustomId(`m:add:${ch.id}`).setTitle('شرح الروم').addComponents(new ActionRowBuilder().addComponents(t)));
}

async function handle(i) {
  if (!i.isModalSubmit()) return;
  if (!i.memberPermissions.has(PermissionFlagsBits.ManageGuild)) return say(i, 'ما عندك صلاحية.', false);
  const cid = i.customId.split(':')[2], g = db.guild(i.guildId);
  g.map.entries[cid] = i.fields.getTextInputValue('d').trim(); db.save();
  const live = g.map.channelId;
  await say(i, `تمت إضافة شرح <#${cid}>.${live ? ' جاري تحديث الخريطة...' : ' انشر الخريطة بـ `/map publish`.'}`);
  if (live) await refresh(i.guild);
}

module.exports = { command, handle, refresh };
};

/* ================= archive ================= */
$f.archive = module => {
// أرشيف: رد على رسالة واكتب "ارشيف" (أو آيدي الرسالة/رابطها + ارشيف) والبوت يحفظها في روم الأرشيف كرسالة أو ملف
const { AttachmentBuilder, PermissionFlagsBits: P } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { norm } = require('./core')('textutil');

const AR = gid => { const g = db.guild(gid); g.archive ||= {}; const a = g.archive; a.mode ||= 'message'; a.roles ||= []; a.done ||= {}; return a; };
const WORDS = new Set(['ارشيف', 'archive']);
const LINK = /discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/;
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

async function grab(msg) {
  const files = []; let total = 0, k = 0;
  for (const a of msg.attachments.values()) {
    if (a.size > 12 * 1024 * 1024 || total + a.size > 22 * 1024 * 1024) continue;
    try {
      const buf = Buffer.from(await (await fetch(a.url)).arrayBuffer()); total += buf.length;
      const image = !!a.contentType?.startsWith('image/');
      const ext = ((a.name || '').split('.').pop() || 'bin').replace(/[^\w]/g, '').slice(0, 6) || 'bin';
      files.push({ name: `${image ? 'img' : 'file'}${k++}.${ext}`, orig: a.name || `file${k}`, buf, image });
    } catch { /* نتجاوزه */ }
  }
  return files;
}

function asText(msg, by) {
  const L = [
    `الأرشيف — ${new Date().toISOString()}`, `رقم الرسالة: ${msg.id}`, `الكاتب: ${msg.author?.username} (${msg.author?.id})`,
    `الروم: #${msg.channel?.name} (${msg.channelId})`, `وقت الإرسال: ${msg.createdAt.toISOString()}`, `الرابط: ${msg.url}`,
    `أرشفها: ${by.username} (${by.id})`, '', '--- المحتوى ---', msg.content || '(بدون نص)',
  ];
  if (msg.embeds.length) { L.push('', '--- Embeds ---'); for (const e of msg.embeds) L.push([e.title, e.description].filter(Boolean).join(' — ') || '(embed)'); }
  if (msg.attachments.size) { L.push('', '--- المرفقات ---'); for (const a of msg.attachments.values()) L.push(`${a.name} (${a.size} bytes) ${a.url}`); }
  return L.join('\n');
}

async function archiveMessage(guild, msg, by) {
  const cfg = AR(guild.id);
  if (!cfg.channel) throw new Error('ما فيه روم أرشيف. استخدم /archive channel أو الداشبورد.');
  const dest = await guild.channels.fetch(cfg.channel).catch(() => null);
  if (!dest?.send) throw new Error('روم الأرشيف غير موجود.');
  if (cfg.done[msg.id]) throw new Error('هذي الرسالة مؤرشفة من قبل.');
  if (msg.partial) msg = await msg.fetch();
  const files = await grab(msg);

  if (cfg.mode === 'message' || cfg.mode === 'both') {
    const imgs = files.filter(f => f.image), others = files.filter(f => !f.image);
    const c = ui.box({
      title: `${E('box')} أرشيف رسالة`,
      body: [
        `**الكاتب:** <@${msg.author.id}> (${msg.author.username})`, `**الروم:** <#${msg.channelId}>`,
        `**الإرسال:** <t:${Math.floor(msg.createdTimestamp / 1000)}:F>`, `**الرابط:** [الرسالة الأصلية](${msg.url})`, `**أرشفها:** <@${by.id}>`,
        '', msg.content ? cut(msg.content, 2500) : '*(بدون نص)*',
        msg.embeds.length ? `\n-# يحتوي ${msg.embeds.length} embed` : '',
      ].filter(x => x !== '').join('\n'),
      images: imgs.map(f => `attachment://${f.name}`), footer: `${BRAND} • ${msg.id}`,
    });
    await dest.send({ ...ui.msg(c, { files: imgs.map(f => new AttachmentBuilder(f.buf, { name: f.name })) }), allowedMentions: { parse: [] } });
    if (others.length) await dest.send({ content: `ملفات الرسالة المؤرشفة \`${msg.id}\`:`, files: others.map(f => new AttachmentBuilder(f.buf, { name: f.orig })), allowedMentions: { parse: [] } });
  }
  if (cfg.mode === 'file' || cfg.mode === 'both') {
    await dest.send({
      content: `أرشيف رسالة \`${msg.id}\` من <@${msg.author.id}>`,
      files: [new AttachmentBuilder(Buffer.from(asText(msg, by), 'utf8'), { name: `archive-${msg.id}.txt` }), ...files.map(f => new AttachmentBuilder(f.buf, { name: f.orig }))],
      allowedMentions: { parse: [] },
    });
  }
  cfg.done[msg.id] = Date.now();
  const ids = Object.keys(cfg.done); if (ids.length > 800) for (const k of ids.slice(0, ids.length - 800)) delete cfg.done[k];
  db.save();
  return dest;
}

const canArchive = (member, cfg) => member.permissions.has(P.ManageMessages) || cfg.roles.some(r => member.roles.cache.has(r));

async function onMessage(client, m) {
  if (!m.guildId || m.author.bot || !m.content || m.content.length > 160) return;
  const raw = m.content.trim(), link = raw.match(LINK);
  const toks = norm(link ? raw.replace(/https?:\/\/\S+/g, '') : raw).split(' ').filter(Boolean);
  if (!toks.some(t => WORDS.has(t))) return;
  const rest = toks.filter(t => !WORDS.has(t));
  const idTok = rest.find(t => /^\d{17,20}$/.test(t));
  if (rest.length > (idTok ? 1 : 0)) return;             // الكلمة + (آيدي اختياري) فقط، عشان ما يشتغل بالدردشة العادية
  const cfg = AR(m.guildId);
  if (!m.member || !canArchive(m.member, cfg)) return;
  let target = null;
  try {
    if (link && link[1] === m.guildId) target = await (await m.guild.channels.fetch(link[2])).messages.fetch(link[3]);
    else if (idTok) target = await m.channel.messages.fetch(idTok);
    else if (m.reference?.messageId) target = await m.fetchReference();
  } catch { return m.reply({ content: '⚠ ما لقيت الرسالة.', allowedMentions: { repliedUser: false } }).catch(() => {}); }
  if (!target) return;
  try { await archiveMessage(m.guild, target, m.author); await m.react('✅').catch(() => {}); }
  catch (e) { m.reply({ content: `⚠ ${e.message}`, allowedMentions: { repliedUser: false } }).catch(() => {}); }
}

/* ---------- الأوامر ---------- */
async function command(i) {
  const cfg = AR(i.guildId), sub = i.options.getSubcommand();
  const say = (t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));
  const MODE = { message: 'رسالة', file: 'ملف', both: 'رسالة + ملف' };
  if (sub === 'channel') { cfg.channel = i.options.getChannel('channel').id; db.save(); return say(`روم الأرشيف: <#${cfg.channel}>`); }
  if (sub === 'mode') { cfg.mode = i.options.getString('mode'); db.save(); return say(`شكل الأرشيف: **${MODE[cfg.mode]}**`); }
  if (sub === 'role') {
    const r = i.options.getRole('role');
    cfg.roles = i.options.getBoolean('remove') ? cfg.roles.filter(x => x !== r.id) : [...new Set([...cfg.roles, r.id])]; db.save();
    return say(`الرتب المسموح لها بالأرشفة: ${cfg.roles.map(x => `<@&${x}>`).join(' ') || '— (صلاحية إدارة الرسائل فقط)'}`);
  }
  if (sub === 'save') {
    await i.deferReply({ flags: ui.EPH });
    try {
      const ch = i.options.getChannel('channel') || i.channel;
      const msg = await ch.messages.fetch(i.options.getString('message_id').trim());
      await archiveMessage(i.guild, msg, i.user);
      return i.editReply(`${E('check')} تمت الأرشفة في <#${cfg.channel}>.`);
    } catch (e) { return i.editReply(`${E('cross')} ${e.message}`); }
  }
  return i.reply(ui.msg(ui.box({
    title: `${E('box')} الأرشيف`,
    body: `**الروم:** ${cfg.channel ? `<#${cfg.channel}>` : 'غير محدد'}\n**الشكل:** ${MODE[cfg.mode]}\n**الرتب المسموحة:** ${cfg.roles.map(x => `<@&${x}>`).join(' ') || 'إدارة الرسائل فقط'}\n\nالطريقة: رد على الرسالة واكتب **ارشيف**، أو اكتب **ارشيف** مع آيدي الرسالة أو رابطها.`,
    footer: BRAND,
  }), { eph: true }));
}

module.exports = { onMessage, command, archiveMessage, AR };
};

/* ================= rolecmd ================= */
$f.rolecmd = module => {
// أوامر رتب مخصصة: "صور @العضو" يعطيه الرتبة اللي حددتها (وكلمة اختيارية لسحبها)
const { PermissionFlagsBits: P } = require('discord.js');
const db = require('./core')('db');
const ui = require('./core')('ui');
const { E } = require('./core')('icons');
const { BRAND } = require('./core')('config');
const { norm } = require('./core')('textutil');

const R = gid => { const g = db.guild(gid); g.rolecmd ||= {}; g.rolecmd.cmds ||= {}; g.rolecmd.seq ||= 0; return g.rolecmd; };

function add(gid, o) {
  const r = R(gid), word = String(o.word || '').trim().slice(0, 30);
  if (norm(word).length < 1) throw new Error('اكتب الكلمة.');
  if (!o.roleId) throw new Error('حدد الرتبة.');
  const id = o.id && r.cmds[o.id] ? o.id : String(++r.seq);
  r.cmds[id] = {
    id, word, roleId: o.roleId, removeWord: String(o.removeWord || '').trim().slice(0, 30) || null,
    reply: String(o.reply || '').trim().slice(0, 500), allowed: [...new Set(o.allowed || [])].slice(0, 10),
  };
  db.save(); return r.cmds[id];
}
const remove = (gid, id) => { const r = R(gid); if (!r.cmds[id]) return false; delete r.cmds[id]; db.save(); return true; };

async function onMessage(client, m) {
  if (!m.guildId || m.author.bot || !m.content || !m.member) return;
  const cmds = Object.values(R(m.guildId).cmds); if (!cmds.length) return;
  const toks = m.content.trim().split(/\s+/), first = norm(toks[0]); if (!first) return;
  const cmd = cmds.find(c => norm(c.word) === first || (c.removeWord && norm(c.removeWord) === first)); if (!cmd) return;
  const removing = !!cmd.removeWord && norm(cmd.removeWord) === first && norm(cmd.word) !== first;
  const me = m.member;
  if (!(me.permissions.has(P.ManageRoles) || cmd.allowed.some(r => me.roles.cache.has(r)))) return;   // بدون صلاحية: تجاهل صامت

  let uid = m.mentions.users.filter(u => !u.bot).first()?.id
    || toks.slice(1).find(t => /^<?@?!?\d{17,20}>?$/.test(t))?.replace(/\D/g, '');
  if (!uid && m.reference?.messageId) uid = (await m.fetchReference().catch(() => null))?.author?.id;
  if (!uid) return;

  const say = t => m.reply({ content: t, allowedMentions: { parse: [], repliedUser: false } }).catch(() => {});
  const target = await m.guild.members.fetch(uid).catch(() => null);
  if (!target) return say('⚠ العضو مو موجود بالسيرفر.');
  const role = m.guild.roles.cache.get(cmd.roleId);
  if (!role) return say('⚠ الرتبة محذوفة، عدّل الأمر.');
  const bot = await m.guild.members.fetchMe();
  if (role.managed || role.position >= bot.roles.highest.position) return say('⚠ ما أقدر أتحكم بهذي الرتبة (أعلى من رتبتي).');
  if (m.guild.ownerId !== me.id && !me.permissions.has(P.Administrator) && role.position >= me.roles.highest.position) return say('⚠ هذي الرتبة أعلى من رتبتك.');
  try {
    if (removing) await target.roles.remove(role, `rolecmd by ${m.author.tag}`); else await target.roles.add(role, `rolecmd by ${m.author.tag}`);
  } catch (e) { return say(`⚠ ${e.message}`); }
  const tpl = (removing ? '' : cmd.reply) || (removing ? 'تم سحب رتبة {role} من {target}' : 'تم إعطاء {target} رتبة {role}');
  say(tpl.replaceAll('{target}', `<@${target.id}>`).replaceAll('{role}', `**${role.name}**`).replaceAll('{user}', `<@${m.author.id}>`));
}

/* ---------- الأوامر ---------- */
async function command(i) {
  const r = R(i.guildId), sub = i.options.getSubcommand();
  const say = (t, good = true) => i.reply(ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true }));
  if (sub === 'add') {
    try {
      const c = add(i.guildId, {
        word: i.options.getString('word'), roleId: i.options.getRole('role').id, reply: i.options.getString('reply'),
        removeWord: i.options.getString('remove_word'), allowed: [i.options.getRole('allowed_role')?.id].filter(Boolean),
      });
      return say(`تم: **${c.word} @عضو** يعطي <@&${c.roleId}>${c.removeWord ? ` و **${c.removeWord} @عضو** يسحبها` : ''} (آيدي \`${c.id}\`).`);
    } catch (e) { return say(e.message, false); }
  }
  if (sub === 'remove') return say(remove(i.guildId, i.options.getString('id')) ? 'تم الحذف.' : 'ما لقيت هذا الآيدي.');
  return i.reply(ui.msg(ui.box({
    title: `${E('crown')} أوامر الرتب`,
    body: Object.values(r.cmds).map(c => `\`${c.id}\` **${c.word}** → <@&${c.roleId}>${c.removeWord ? ` • سحب: **${c.removeWord}**` : ''} • من يقدر: ${c.allowed.length ? c.allowed.map(x => `<@&${x}>`).join(' ') + ' + إدارة الرتب' : 'إدارة الرتب'}`).join('\n') || 'ما فيه أوامر رتب.',
    footer: BRAND,
  }), { eph: true }));
}

module.exports = { onMessage, command, add, remove, R };
};

/* ================= automation ================= */
$f.automation = module => {
const path = require('path');
const db = require('./core')('pdb');
const { usage, UserError, findChannel, send, imgFile } = require('./core')('utils');

const norm = s => s.toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim();
const cool = new Map();
const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');
const tog = (a, v) => { const i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); return i < 0; };
const lineFile = g => {
  const a = g.autoline;
  if (a.preset === 'custom' && a.image) return imgFile(a.image, 'line.png');
  return imgFile(a.preset === 'wavy' ? 'wavy-divider.png' : 'divider.png', 'line.png');
};

const commands = [
  { name: 'autoreply', aliases: ['رد-تلقائي', 'ردود'], category: 'auto', async run({ msg, args, g }) {
    const op = args[0], rest = args.slice(1).join(' ');
    if (op === 'list') {
      if (!g.autoreplies.length) throw new UserError('ما فيه ردود.');
      await send(msg, '### الردود التلقائية\n' + g.autoreplies.map((a, i) => `**${i + 1}.** \`${a.t}\` ${a.w ? '(داخل الرسالة)' : '(تطابق كامل)'} ← ${a.k === 'react' ? (a.e || []).join(' ') : a.r.slice(0, 60)}`).join('\n'));
      return { silent: true };
    }
    const find = t => g.autoreplies.findIndex(a => norm(a.t) === norm(t));
    if (op === 'remove') { const i = find(rest); if (i < 0) throw new UserError('الرد غير موجود.'); g.autoreplies.splice(i, 1); db.save(); return; }
    if (op === 'wildcard') { const i = find(rest); if (i < 0) throw new UserError('الرد غير موجود.'); g.autoreplies[i].w = !g.autoreplies[i].w; db.save(); return; }
    const [t, ...r] = rest.split('|'), body = r.join('|').trim();
    if (!['add', 'addreact'].includes(op) || !t?.trim() || !body) throw usage(g, 'autoreply add <الكلمة> | <الرد>\nأو: autoreply addreact <الكلمة> | <ايموجي ايموجي>\nأو: autoreply wildcard|remove <الكلمة> ، autoreply list');
    if (find(t) >= 0) throw new UserError('هذي الكلمة لها رد من قبل.');
    g.autoreplies.push(op === 'add' ? { t: t.trim(), r: body, w: false, k: 'msg', e: [] } : { t: t.trim(), r: '', w: false, k: 'react', e: body.split(/\s+/) });
    db.save();
  } },
  { name: 'autoline', aliases: ['خط-تلقائي'], category: 'auto', async run({ msg, args, g }) {
    const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'autoline <#روم>   (مرة تفعل ومرة تعطل)');
    tog(g.autoline.channels, c.id); db.save();
  } },
  { name: 'setline', aliases: ['صورة-الخط'], category: 'auto', async run({ args, g }) {
    if (args[0] === 'default') { g.autoline.preset = 'divider'; g.autoline.image = ''; }
    else if (/^https?:\/\//.test(args[0] || '')) { g.autoline.image = args[0]; g.autoline.preset = 'custom'; }
    else throw usage(g, 'setline <رابط الصورة|default>');
    db.save();
  } },
  { name: 'autoreact', aliases: ['رياكشن-تلقائي'], category: 'auto', async run({ msg, args, g }) {
    const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'autoreact <#روم> <text|image|all> <الايموجيات...>   — أو autoreact <#روم> off');
    if (args[1] === 'off') { delete g.autoreact[c.id]; db.save(); return; }
    const type = args[1], emojis = args.slice(2);
    if (!['text', 'image', 'all'].includes(type) || !emojis.length) throw usage(g, 'autoreact <#روم> <text|image|all> <الايموجيات...>');
    g.autoreact[c.id] = { type, emojis }; db.save();
  } },
];

function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.id === client.user.id) return;
    const g = db.guild(msg.guildId), hasImg = msg.attachments.some(a => isImg(a) || a.contentType?.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(a.name || ''));
    // خط تلقائي (صورة عادية بدون ايمبيد)
    if (g.autoline.channels.includes(msg.channelId) && !(g.rooms.feel.includes(msg.channelId))) msg.channel.send({ files: [lineFile(g)] }).catch(() => {});
    // رياكشن تلقائي
    const ar = g.autoreact[msg.channelId];  // المفاتيح المؤقتة من الداشبورد (_new..) تتجاهل تلقائياً
    if (ar && !msg.author.bot) {
      const hit = ar.type === 'all' || (ar.type === 'image' ? hasImg : (!hasImg && msg.content));
      if (hit) for (const e of ar.emojis) await msg.react(e).catch(() => {});
    }
    // ردود تلقائية: اول تطابق فقط، wildcard = الكلمة داخل الرسالة
    if (msg.author.bot || !msg.content || msg.content.startsWith(g.prefix)) return;
    const text = norm(msg.content);
    if (g.rooms.rchat.length && !g.rooms.rchat.includes(msg.channelId)) return;
    const hit = g.autoreplies.find(a => a.t && (a.w ? text.includes(norm(a.t)) : text === norm(a.t)));
    if (!hit) return;
    const k = msg.channelId + hit.t; if (Date.now() - (cool.get(k) || 0) < 3000) return; cool.set(k, Date.now());
    if (hit.k === 'react') { for (const e of hit.e || []) await msg.react(e).catch(() => {}); return; }
    const out = hit.r.replace(/\{user\}|\[user\]/gi, `<@${msg.author.id}>`).replace(/\{server\}|\[server\]/gi, msg.guild.name);
    msg.reply({ content: out, allowedMentions: { users: [msg.author.id], repliedUser: false } }).catch(() => {});
  });
}
module.exports = { commands, init, lineFile };
};

/* ================= colors ================= */
$f.colors = module => {
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const fs = require('fs'), path = require('path');
const { AttachmentBuilder, StringSelectMenuBuilder, MessageFlags } = require('discord.js');
const db = require('./core')('pdb');
const { card, row, eph, UserError, findChannel, emo } = require('./core')('utils');

const MAX = 15;
const colorRoles = guild => Array.from({ length: MAX }, (_, i) => guild.roles.cache.find(r => r.name === String(i + 1))).map((r, i) => r && { n: i + 1, role: r });

async function drawImage(list) {
  const cols = 5, cell = 200, gap = 24, pad = 44, rows = Math.ceil(MAX / cols);
  const W = pad * 2 + cols * cell + (cols - 1) * gap, H = pad * 2 + rows * cell + (rows - 1) * gap;
  const c = createCanvas(W, H), x = c.getContext('2d');
  // خلفية = بنر السيرفر (تغطية كاملة)
  const bg = await loadImage(fs.readFileSync(path.join(__dirname, '..', 'assets', 'rank-banner.png')));
  const k = Math.max(W / bg.width, H / bg.height), bw = bg.width * k, bh = bg.height * k;
  x.drawImage(bg, (W - bw) / 2, (H - bh) / 2, bw, bh);
  x.fillStyle = 'rgba(0,0,0,.22)'; x.beginPath(); x.roundRect(14, 14, W - 28, H - 28, 36); x.fill();
  const rr = (px, py, w, h, r) => { x.beginPath(); x.roundRect(px, py, w, h, r); };
  for (const e of list.filter(Boolean)) {
    const i = e.n - 1, px = pad + (i % cols) * (cell + gap), py = pad + Math.floor(i / cols) * (cell + gap);
    const hex = e.role.color ? `#${e.role.color.toString(16).padStart(6, '0')}` : '#99aab5';
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 20; x.shadowOffsetY = 6;
    rr(px, py, cell, cell, 34); x.fillStyle = hex; x.fill();
    x.shadowColor = 'transparent'; x.lineWidth = 4; x.strokeStyle = 'rgba(255,255,255,.55)'; rr(px, py, cell, cell, 34); x.stroke();
    const rgb = parseInt(hex.slice(1), 16), lum = ((rgb >> 16) * 0.299 + ((rgb >> 8) & 255) * 0.587 + (rgb & 255) * 0.114);
    x.fillStyle = lum > 150 ? '#111' : '#fff'; x.font = 'bold 96px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(e.n), px + cell / 2, py + cell / 2 + 4);
  }
  return new AttachmentBuilder(c.toBuffer('image/png'), { name: 'colors.png' });
}

const commands = [{
  name: 'colors', aliases: ['الوان', 'ألوان'], category: 'auto',
  async run({ msg }) {
    const list = colorRoles(msg.guild);
    if (!list.some(Boolean)) throw new UserError('ما لقيت رتب بأسماء من 1 إلى 15. سو الرتب وسمها بالأرقام وحط لكل وحدة لونها.');
    const sel = new StringSelectMenuBuilder().setCustomId('col:pick').setPlaceholder('اختر لونك')
      .addOptions(...list.filter(Boolean).map(e => ({ label: `اللون ${e.n}`, value: String(e.n) })), { label: 'إزالة لوني', value: 'none' });
    const e = emo('color'); if (e) sel.options.forEach(o => o.setEmoji(e));
    await msg.channel.send({ files: [await drawImage(list)], components: [row(sel)] });
    msg.delete().catch(() => {}); return { silent: true };
  },
}];

async function interaction(i) {
  if (!i.isStringSelectMenu() || i.customId !== 'col:pick') return false;
  const v = i.values[0], all = colorRoles(i.guild).filter(Boolean).map(e => e.role);
  const target = v === 'none' ? null : all.find(r => r.name === v);
  if (v !== 'none' && !target) return i.reply(eph('هذا اللون ما عاد موجود.')), true;
  try {
    const rem = i.member.roles.cache.filter(r => all.some(a => a.id === r.id) && r.id !== target?.id);
    if (rem.size) await i.member.roles.remove(rem);
    if (target && !i.member.roles.cache.has(target.id)) await i.member.roles.add(target);
    await i.reply(eph(target ? `تم تغيير لونك إلى <@&${target.id}>` : 'تم إزالة لونك.'));
  } catch { await i.reply(eph('ما قدرت أعدل رتبتك، تأكد أن رتبة البوت فوق رتب الألوان.')); }
  return true;
}
module.exports = { commands, interaction };
};

/* ================= customroles ================= */
$f.customroles = module => {
const { StringSelectMenuBuilder, UserSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, MessageFlags } = require('discord.js');
const db = require('./core')('pdb');
const { card, row, btn, eph, emo, UserError, usage, idOf, getMember, findRole, findChannel, v2, send } = require('./core')('utils');

const ownerRole = (g, uid) => g.custom.map[uid];
function panel(role) {
  const sel = new StringSelectMenuBuilder().setCustomId(`cr:menu:${role.id}`).setPlaceholder('تحكم في رتبتك').addOptions(
    { label: 'تعديل اسم الرتبة', value: 'name' }, { label: 'لون الرتبة', value: 'color' }, { label: 'إضافة ايموجي للرتبة', value: 'emoji' },
    { label: 'إعطاء الرتبة لشخص', value: 'give' }, { label: 'سحب الرتبة من شخص', value: 'take' }, { label: 'عرض الأشخاص', value: 'list' });
  const e = emo('role'); if (e) sel.options.forEach(o => o.setEmoji(e));
  return card(`### لوحة رتبتك\nالرتبة: <@&${role.id}>`, { rows: [row(sel)] });
}
const modal = (id, title, label, ph) => new ModalBuilder().setCustomId(id).setTitle(title).addComponents(
  new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('v').setLabel(label).setPlaceholder(ph || '').setStyle(TextInputStyle.Short).setRequired(true)));

async function createFor(guild, g, member, name) {
  const role = await guild.roles.create({ name: name.slice(0, 100), reason: 'رتبة مخصصة' });
  const anchor = g.custom.anchor && guild.roles.cache.get(g.custom.anchor);
  if (anchor) await role.setPosition(Math.max(1, anchor.position - 1)).catch(() => {});
  await member.roles.add(role); g.custom.map[member.id] = role.id; db.save(); return role;
}

const commands = [
  { name: 'customrole', aliases: ['رول-مخصص', 'رتبة-مخصصة'], category: 'roles', async run({ msg, args, g }) {
    const id = idOf(args[0]), name = args.slice(1).join(' ');
    if (!id || !name) throw usage(g, 'customrole <@العضو> <اسم الرتبة>');
    if (g.custom.map[id] && msg.guild.roles.cache.has(g.custom.map[id])) throw new UserError('العضو عنده رتبة مخصصة.');
    const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
    await createFor(msg.guild, g, m, name).catch(() => { throw new UserError('ما قدرت أنشئ الرتبة.'); });
  } },
  { name: 'delcustomrole', aliases: ['حذف-رول-مخصص'], category: 'roles', async run({ msg, args, g }) {
    const id = idOf(args[0]); if (!id || !g.custom.map[id]) throw new UserError('العضو ما عنده رتبة مخصصة.');
    await msg.guild.roles.cache.get(g.custom.map[id])?.delete().catch(() => {}); delete g.custom.map[id]; db.save();
  } },
  { name: 'setcustomroom', aliases: ['روم-رولي'], category: 'settings', async run({ msg, args, g }) {
    if (args[0] === 'off') g.custom.room = null; else { const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'setcustomroom <#روم|off>   (العضو يكتب "رولي" فيه)'); g.custom.room = c.id; }
    db.save();
  } },
  { name: 'setgroupanchor', aliases: ['موضع-رتب-القروب'], category: 'settings', async run({ msg, args, g }) {
    if (args[0] === 'off') { g.custom.groupAnchor = null; db.save(); return; }
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'setgroupanchor <رتبة|off>   (رتب القروب الجديدة createrole/createroles تنحط تحتها مباشرة)');
    g.custom.groupAnchor = r.id; db.save();
  } },
  { name: 'setcustomanchor', aliases: ['موضع-الرتب-المخصصة'], category: 'settings', async run({ msg, args, g }) {
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'setcustomanchor <رتبة>   (الرتب الجديدة تنحط تحتها مباشرة)');
    g.custom.anchor = r.id; db.save();
  } },
];

function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.bot) return; const g = db.guild(msg.guildId);
    if (!g.custom.room || msg.channelId !== g.custom.room || msg.content.trim() !== 'رولي') return;
    const role = msg.guild.roles.cache.get(ownerRole(g, msg.author.id));
    const r = await msg.reply({ ...(role ? panel(role) : v2('ما عندك رتبة مخصصة.')), allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
    if (r) setTimeout(() => { r.delete().catch(() => {}); msg.delete().catch(() => {}); }, 120000);
  });
}

async function interaction(i) {
  const id = i.customId; if (!id?.startsWith('cr:')) return false;
  const [, act, a, b] = id.split(':');
  if (act === 'acc' || act === 'dec') { // دعوة وصلت بالخاص: cr:acc:guildId:roleId
    const guild = i.client.guilds.cache.get(a), role = guild?.roles.cache.get(b);
    if (act === 'acc' && role) { const m = await getMember(guild, i.user.id); await m?.roles.add(role).catch(() => {}); }
    await i.update(v2(act === 'acc' ? 'تم قبول الدعوة.' : 'تم رفض الدعوة.')); return true;
  }
  const g = db.guild(i.guildId);
  const roleId = act === 'm' ? b : a, role = i.guild.roles.cache.get(roleId);
  if (!role || ownerRole(g, i.user.id) !== roleId) { await i.reply(eph('هذي مو رتبتك.')); return true; }
  if (i.isStringSelectMenu() && act === 'menu') {
    const v = i.values[0];
    if (v === 'name') return await i.showModal(modal(`cr:m:name:${roleId}`, 'اسم الرتبة', 'الاسم الجديد')), true;
    if (v === 'color') return await i.showModal(modal(`cr:m:color:${roleId}`, 'لون الرتبة', 'الكود HEX', '#ff0000')), true;
    if (v === 'emoji') return await i.showModal(modal(`cr:m:emoji:${roleId}`, 'ايموجي الرتبة', 'الايموجي', 'يحتاج بوست لفل 2')), true;
    if (v === 'list') { const ms = role.members.map(m => `<@${m.id}>`); await i.reply(eph(`### أصحاب الرتبة (${ms.length})\n${ms.join(' ') || 'لا أحد'}`)); return true; }
    const sel = new UserSelectMenuBuilder().setCustomId(`cr:${v}:${roleId}`).setPlaceholder(v === 'give' ? 'اختر الشخص' : 'اختر من تسحب منه');
    await i.reply(card(v === 'give' ? 'اختر الشخص وبنرسل له دعوة:' : 'اختر الشخص:', { rows: [row(sel)], flags: MessageFlags.Ephemeral })); return true;
  }
  if (i.isModalSubmit()) {
    const v = i.fields.getTextInputValue('v').trim();
    try {
      if (a === 'name') await role.setName(v.slice(0, 100));
      else if (a === 'color') { if (!/^#?[0-9a-f]{6}$/i.test(v)) return await i.reply(eph('اكتب كود لون صحيح مثل #ff0000')), true; await role.setColor(v.startsWith('#') ? v : '#' + v); }
      else if (a === 'emoji') { const m = /<a?:\w+:(\d+)>/.exec(v); await role.setIcon(m ? `https://cdn.discordapp.com/emojis/${m[1]}.png` : v); }
      await i.reply(eph('تم التعديل.'));
    } catch { await i.reply(eph('ما قدرت أعدل (الايموجي يحتاج بوست لفل 2).')); }
    return true;
  }
  if (i.isUserSelectMenu() && act === 'give') {
    const uid = i.values[0], u = await i.client.users.fetch(uid).catch(() => null);
    if (!u || u.bot || uid === i.user.id) return await i.update(v2('اختيار غير صالح.')), true;
    const ok = await u.send(card(`**${i.user.tag}** يدعوك لرتبته **${role.name}** في ${i.guild.name}`, { rows: [row(btn(`cr:acc:${i.guildId}:${roleId}`, 'قبول', 'accept'), btn(`cr:dec:${i.guildId}:${roleId}`, 'رفض', 'decline'))] })).then(() => true).catch(() => false);
    await i.update(v2(ok ? `تم إرسال الدعوة إلى <@${uid}>` : 'ما قدرت أرسل له خاص.')); return true;
  }
  if (i.isUserSelectMenu() && act === 'take') {
    const m = await getMember(i.guild, i.values[0]);
    if (!m || m.id === i.user.id || !m.roles.cache.has(roleId)) return await i.update(v2('الشخص ما عنده الرتبة.')), true;
    await m.roles.remove(role).catch(() => {}); await i.update(v2(`تم سحب الرتبة من <@${m.id}>`)); return true;
  }
  return false;
}
module.exports = { commands, init, interaction };
};

/* ================= rooms ================= */
$f.rooms = module => {
// أوامر الرومات
const db = require('./core')('pdb');
const { UserError, usage, findChannel, parseDuration, card, send, react, icon } = require('./core')('utils');

const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');
const toggle = (a, v) => { const i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); return i < 0; };
const chan = (msg, args) => findChannel(msg.guild, args[0]) || msg.channel;
const say = async (msg, t) => { await send(msg, t); return { silent: true }; };
const setting = key => async ({ msg, args, g }) => {
  const c = chan(msg, args), on = toggle(g.rooms[key], c.id); db.save();
  return say(msg, `${on ? 'تم التفعيل' : 'تم الإيقاف'} في <#${c.id}>`);
};
const view = async (ch, role, val) => ch.permissionOverwrites.edit(role, { ViewChannel: val });
const many = val => async ({ msg, args, g }) => {
  const list = args.map(a => findChannel(msg.guild, a)).filter(Boolean);
  if (!list.length) throw usage(g, `${val === false ? 'mhide' : 'mshow'} #شات #شات`);
  for (const c of list) await view(c, msg.guild.roles.everyone, val).catch(() => { throw new UserError('ما قدرت أعدل أحد الرومات.'); });
};
const delReply = (g, i) => {
  if (i < 0 || !g.autoreplies[i]) throw new UserError('الرد غير موجود. شوف القائمة بالأمر autoreply list');
  g.autoreplies.splice(i, 1); db.save();
};

const list = [
  ['hide', ['اخفاء'], async ({ msg, args }) => { await view(chan(msg, args), msg.guild.roles.everyone, false); }],
  ['show', ['اظهار'], async ({ msg, args }) => { await view(chan(msg, args), msg.guild.roles.everyone, null); }],
  ['hideall', ['اخفاء-الكل'], async ({ msg, g }) => {
    for (const c of msg.guild.channels.cache.filter(c => !c.isThread()).values()) await view(c, msg.guild.roles.everyone, false).catch(() => {});
  }],
  ['mhide', [], many(false)],
  ['mshow', [], many(null)],
  ['line', ['خط'], async ({ msg, g }) => { await msg.channel.send({ files: [$load('automation').lineFile(g)] }); msg.delete().catch(() => {}); return { silent: true }; }],
  ['cline', [], async ({ msg, args, g }) => {
    const c = chan(msg, args); g.autoline.channels = g.autoline.channels.filter(x => x !== c.id); db.save();
  }],
  ['dautoreply', [], async ({ args, g }) => delReply(g, g.autoreplies.findIndex(a => a.t === args.join(' ')))],
  ['dreply', [], async ({ args, g }) => delReply(g, Number(args[0]) - 1)],
  ['setrchat', [], setting('rchat')],
  ['dltrchat', [], async ({ msg, args, g }) => { const c = chan(msg, args); g.rooms.rchat = g.rooms.rchat.filter(x => x !== c.id); db.save(); }],
  ['setpic', [], setting('pic')],
  ['avtchats', [], setting('avt')],
  ['avtclear', [], async ({ g }) => { g.rooms.avt = []; db.save(); }],
  ['feedrate', [], setting('feed')],
  ['feel', [], setting('feel')],
  ['absrooms', [], setting('abs')],
  ['setclear', [], async ({ msg, args, g }) => {
    const c = chan(msg, args), v = args[findChannel(msg.guild, args[0]) ? 1 : 0], ms = parseDuration(v);
    if (v === 'off') delete g.rooms.clear[c.id];
    else if (ms && ms <= 864e5) g.rooms.clear[c.id] = ms;
    else throw usage(g, 'setclear [#شات] <10s / 5m / off>');
    db.save();
  }],
  ['setecolor', [], async ({ args, g }) => {
    if (!/^#?[0-9a-f]{6}$/i.test(args[0] || '')) throw usage(g, 'setecolor #ff0000');
    g.color = '#' + args[0].replace('#', ''); db.save();
  }],
  ['embed', ['امبيد'], async ({ msg, args, g }) => {
    const c = findChannel(msg.guild, args[0]), text = args.slice(c ? 1 : 0).join(' ');
    if (!text) throw usage(g, 'embed [#شات] <الكلام>');
    const p = card(text);
    if (g.color) p.components[0].setAccentColor(parseInt(g.color.slice(1), 16));
    await (c || msg.channel).send(p);
    return { silent: true };
  }],
];
const commands = list.map(([name, aliases, run]) => ({ name, aliases, run, category: 'channels', noSlash: true }));

function init(client) {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.bot || !msg.member) return;
    const g = db.guild(msg.guildId), r = g.rooms, id = msg.channelId;
    if (msg.content.startsWith(g.prefix)) return;
    const img = msg.attachments.some(isImg);
    if ((r.pic.includes(id) || r.avt.includes(id)) && !img && !msg.member.permissions.has('Administrator')) return msg.delete().catch(() => {});
    if (r.avt.includes(id) && !g.autoline.channels.includes(id)) msg.channel.send({ files: [$load('automation').lineFile(g)] }).catch(() => {});
    if (r.feed.includes(id)) await react(msg, 'star');
    if (r.abs.includes(id)) for (const e of ['accept', 'decline']) await react(msg, e);
    // روم القصايد: البوت يعيد القصيدة ببطاقة مرتبة باسم كاتبها ثم الخط
    if (r.feel.includes(id) && msg.content && msg.content.length <= 3500 && !msg.attachments.size) {
      const p = card(`### ${icon('pen')} قصيدة\n${msg.content}\n\n-# بقلم <@${msg.author.id}>`);
      if (g.color) p.components[0].setAccentColor(parseInt(g.color.slice(1), 16));
      const sent = await msg.channel.send(p).catch(() => null);
      if (sent) {
        msg.delete().catch(() => {});
        await react(sent, 'heart');
        await msg.channel.send({ files: [$load('automation').lineFile(g)] }).catch(() => {});
      }
    }
    if (r.clear[id]) setTimeout(() => msg.delete().catch(() => {}), r.clear[id]);
  });
}
module.exports = { commands, init };
};

/* ================= welcome ================= */
$f.welcome = module => {
const path = require('path'), fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { AttachmentBuilder } = require('discord.js');
const db = require('./core')('pdb');
const { card, usage, UserError, findChannel, findRole, send } = require('./core')('utils');

const invites = new Map(); // guildId -> Map(code -> uses)
async function cacheInvites(guild) {
  try { const i = await guild.invites.fetch(); invites.set(guild.id, new Map(i.map(x => [x.code, x.uses]))); } catch {}
}
async function findInviter(guild) {
  try {
    const old = invites.get(guild.id) || new Map(), cur = await guild.invites.fetch();
    const used = cur.find(i => i.uses > (old.get(i.code) || 0));
    invites.set(guild.id, new Map(cur.map(x => [x.code, x.uses])));
    return used?.inviter || null;
  } catch { return null; }
}
async function makeImage(user, pos) {
  const bg = await loadImage(fs.readFileSync(path.join(__dirname, '..', 'assets', 'welcome.png')));
  const c = createCanvas(bg.width, bg.height), x = c.getContext('2d');
  x.drawImage(bg, 0, 0);
  const res = await fetch(user.displayAvatarURL({ extension: 'png', forceStatic: true, size: 512 }));
  if (!res.ok) throw new Error('avatar http ' + res.status);
  const av = await loadImage(Buffer.from(await res.arrayBuffer())), r = pos.size / 2;
  x.save(); x.beginPath(); x.arc(pos.x, pos.y, r, 0, Math.PI * 2); x.clip();
  x.drawImage(av, pos.x - r, pos.y - r, pos.size, pos.size); x.restore();
  return new AttachmentBuilder(c.toBuffer('image/png'), { name: 'welcome.png' });
}
// رسالة عادية: نص + صورة مرفقة (بدون ايمبيد)
async function sendWelcome(member, inviter, report = false) {
  const g = db.guild(member.guild.id), ch = member.guild.channels.cache.get(g.welcome.channel);
  if (!ch) { if (report) throw new UserError('روم الترحيب غير موجود.'); return; }
  let file = null;
  try { file = await makeImage(member.user, g.welcome.pos); }
  catch (e) { console.error('[welcome] فشل رسم الصورة:', e); if (report) throw new UserError('فشل رسم الصورة: ' + e.message); }
  const text = `**hey : <@${member.id}>\nby : ${inviter ? `<@${inviter.id}>` : 'غير معروف'}\nWelcome server ${member.guild.name}**`;
  await ch.send({ content: text, files: file ? [file] : [], allowedMentions: { users: [...new Set([member.id, ...(inviter ? [inviter.id] : [])])] } })
    .catch(e => { console.error('[welcome] فشل الإرسال:', e); if (report) throw new UserError('ما قدرت أرسل في روم الترحيب: ' + e.message); });
}
const roleOk = (guild, id) => { const r = guild.roles.cache.get(id); return r && !r.managed && r.position < guild.members.me.roles.highest.position; };

const commands = [
  { name: 'setwelcome', aliases: ['ترحيب'], category: 'settings', async run({ msg, args, g }) {
    if (args[0] === 'off') g.welcome.channel = null;
    else { const c = findChannel(msg.guild, args[0]); if (!c) throw usage(g, 'setwelcome <#روم|off>'); g.welcome.channel = c.id; }
    db.save();
  } },
  { name: 'welcomepos', aliases: ['مكان-الصورة'], category: 'settings', async run({ args, g }) {
    const [x, y, s] = args.map(Number);
    if (![x, y, s].every(n => n > 0)) throw usage(g, 'welcomepos <x المركز> <y المركز> <القطر>   (الصورة 1000×606)');
    g.welcome.pos = { x, y, size: s }; db.save();
  } },
  { name: 'testwelcome', aliases: ['تجربة-ترحيب'], category: 'settings', async run({ msg, g }) {
    if (!g.welcome.channel) throw new UserError('حدد روم الترحيب أول.');
    await sendWelcome(msg.member, msg.author, true);
  } },
  { name: 'welcomedm', aliases: ['خاص-الدخول'], category: 'settings', async run({ args, g }) {
    if (!args.length) throw usage(g, 'welcomedm <النص|off>   (المتغيرات: {user} {server})');
    g.welcome.dm = args[0] === 'off' ? '' : args.join(' '); db.save();
  } },
  { name: 'autorole', aliases: ['رتبة-تلقائية'], category: 'settings', async run({ msg, args, g }) {
    const r = findRole(msg.guild, args.join(' ')); if (!r) throw usage(g, 'autorole <الرتبة>   (مرة تضيف ومرة تحذف)');
    const a = g.welcome.autoroles, i = a.indexOf(r.id); i < 0 ? a.push(r.id) : a.splice(i, 1); db.save();
  } },
];

function init(client) {
  client.on(require('discord.js').Events.ClientReady, () => client.guilds.cache.forEach(cacheInvites));
  client.on('inviteCreate', i => i.guild && cacheInvites(i.guild));
  client.on('inviteDelete', i => i.guild && cacheInvites(i.guild));
  client.on('guildCreate', cacheInvites);

  client.on('guildMemberRemove', m => {
    if (m.user.bot) return;
    const g = db.guild(m.guild.id), r = m.roles?.cache?.filter(x => x.id !== m.guild.id && !x.managed).map(x => x.id);
    if (r?.length) { g.leftRoles[m.id] = r; db.save(); }
  });
  client.on('guildMemberAdd', async m => {
    const g = db.guild(m.guild.id); if (m.user.bot) return;
    const inviter = await findInviter(m.guild);
    // استرجاع الرتب القديمة + الرتب التلقائية
    const ids = new Set(g.welcome.autoroles);
    if (g.welcome.restore && g.leftRoles[m.id]) { g.leftRoles[m.id].forEach(r => ids.add(r)); delete g.leftRoles[m.id]; db.save(); }
    const add = [...ids].filter(id => roleOk(m.guild, id));
    if (add.length) await m.roles.add(add).catch(() => {});
    if (g.welcome.dm) m.send(card(g.welcome.dm.replace(/{user}/g, `<@${m.id}>`).replace(/{server}/g, m.guild.name))).catch(() => {});
    sendWelcome(m, inviter);
  });
}
module.exports = { commands, init };
};

/* ================= teemleo ================= */
$f.teemleo = module => {
// Teem Leo: رتب بالرياكشن، التوب، ايمبيد+زر، أوامر إدارية إضافية، أمر المالك
const { ModalBuilder, TextInputBuilder, TextInputStyle, ButtonBuilder, ButtonStyle, Events, PermissionFlagsBits: P } = require('discord.js');
const db = require('./core')('pdb');
const { placeBelow, UserError, usage, idOf, getMember, findRole, findChannel, checkRole, checkHierarchy, applyOverwrite, card, eph, btn, row, send, dm, sleep, emo, icon } = require('./core')('utils');

const OWNER = '1345715711095472280'; // الوحيد المسموح له بأمر الحذف الشامل
const DANGER = P.Administrator | P.ManageGuild | P.ManageRoles | P.ManageChannels | P.BanMembers | P.KickMembers | P.ManageWebhooks | P.ManageMessages | P.MentionEveryone;
const dangerous = r => (r.permissions.bitfield & DANGER) !== 0n;
const key = s => { const m = /<a?:\w+:(\d+)>/.exec(s || ''); return m ? m[1] : s; };
const eb = (id, label, k, dis = false) => { const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Secondary).setDisabled(dis); const e = emo(k); if (e) b.setEmoji({ id: e.id, name: e.name }); return b; };
const mk = (name, aliases, desc, run, extra = {}) => ({ name, aliases, category: extra.category || 'admin', desc, noSlash: true, run, ...extra });

// ---------- توب ----------
function topCard(g, type) {
  const arr = Object.entries(g.xp).map(([id, u]) => [id, u[type] || 0]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const medal = [icon('medal1'), icon('medal2'), icon('medal3')];
  const text = `## ${icon('trophy')} توب ${type === 'voice' ? `${icon('mic')} الفويس` : `${icon('chat')} الشات`}\n` + (arr.length ? arr.map(([id, v], i) => `${medal[i] || `**${i + 1}.**`} <@${id}> — \`${v}\` XP`).join('\n') : `${icon('zzz')} ما فيه نشاط للحين.`);
  return card(text, { rows: [row(eb('top:chat', 'توب الشات', 'chat', type === 'chat'), eb('top:voice', 'توب الفويس', 'mic', type === 'voice'))] });
}
const topCmd = (name, aliases, type) => mk(name, aliases, type === 'voice' ? 'توب الفويس' : type === 'chat' ? 'توب الشات' : 'توب الشات والفويس', async ({ msg, g }) => {
  await msg.channel.send(topCard(g, type || 'chat')); return { silent: true };
}, { public: true, category: 'info' });

// ---------- مساعد: رتبة الميوت ----------
async function muteRole(guild, g) {
  let r = g.muteRole && guild.roles.cache.get(g.muteRole);
  if (!r) {
    r = await guild.roles.create({ name: 'Muted', permissions: [], reason: 'Teem Leo mute' });
    g.muteRole = r.id; db.save();
    await applyOverwrite(guild, r, { SendMessages: false, AddReactions: false, Speak: false, SendMessagesInThreads: false });
  }
  return r;
}
const members = async (msg, args, g, u) => {
  const id = idOf(args[0]); if (!id) throw usage(g, u);
  const m = await getMember(msg.guild, id); if (!m) throw new UserError('ما لقيت العضو.');
  return m;
};

const commands = [
  topCmd('top', ['توب'], null), topCmd('topchat', ['توب-شات'], 'chat'), topCmd('topvoice', ['توب-فويس'], 'voice'),

  // ---------- رتب بالرياكشن ----------
  mk('reactionrole', ['rr', 'رياكشن-رول', 'رتب-رياكشن'], 'رتب بالرياكشن: add / remove / list', async ({ msg, args, g }) => {
    g.rr ||= {};
    const op = args[0];
    if (op === 'list') {
      const e = Object.entries(g.rr).flatMap(([m, map]) => Object.entries(map).map(([k, r]) => `رسالة \`${m}\` ${/^\d+$/.test(k) ? `<:e:${k}>` : k} ← <@&${r}>`));
      if (!e.length) throw new UserError('ما فيه رتب رياكشن.');
      await send(msg, '### رتب الرياكشن\n' + e.join('\n')); return { silent: true };
    }
    let i = 1, ch = findChannel(msg.guild, args[1]); if (ch) i = 2; else ch = msg.channel;
    const mid = args[i], emoji = args[i + 1];
    if (!['add', 'remove'].includes(op) || !/^\d{15,20}$/.test(mid || '') || !emoji) throw usage(g, 'rr add [#روم] <ايدي الرسالة> <ايموجي> <الرتبة>   |   rr remove <ايدي الرسالة> <ايموجي>   |   rr list');
    const k = key(emoji);
    if (op === 'remove') { if (g.rr[mid]) { delete g.rr[mid][k]; if (!Object.keys(g.rr[mid]).length) delete g.rr[mid]; } db.save(); return; }
    const role = findRole(msg.guild, args.slice(i + 2).join(' ')); if (!role) throw new UserError('ما لقيت الرتبة.');
    checkRole(msg, role);
    if (dangerous(role)) throw new UserError('ما أقدر أعطي رتبة فيها صلاحيات إدارية بالرياكشن.');
    const m = await ch.messages.fetch(mid).catch(() => null); if (!m) throw new UserError('ما لقيت الرسالة في هذا الروم.');
    await m.react(emoji).catch(() => { throw new UserError('ما قدرت أضيف الايموجي على الرسالة.'); });
    (g.rr[mid] ||= {})[k] = role.id; db.save();
  }),

  // ---------- ايمبيد + زر ----------
  mk('button', ['زر', 'امبيد-زر', 'embedbtn'], 'إرسال إمبد/صورة مع زر (رابط أو رتبة أو رد)', async ({ msg }) => {
    await msg.channel.send(card(`${icon('palette')} اضغط الزر لتصميم الرسالة والزر.`, { rows: [row(eb('eb:open:' + msg.author.id, 'تصميم', 'palette'))] }));
    return { silent: true };
  }, { category: 'channels' }),

  // ---------- أوامر إدارية ----------
  mk('mute', ['ميوت'], 'ميوت دائم برتبة (يمنع الكتابة والتكلم)', async ({ msg, args, g }) => {
    const m = await members(msg, args, g, 'mute <@العضو>'); checkHierarchy(msg, m);
    await m.roles.add(await muteRole(msg.guild, g)).catch(() => { throw new UserError('ما قدرت أعطيه الميوت.'); });
    (g.muted ||= []).includes(m.id) || g.muted.push(m.id); db.save();
  }),
  mk('unmute', ['فك-ميوت'], 'فك الميوت', async ({ msg, args, g }) => {
    const m = await members(msg, args, g, 'unmute <@العضو>');
    if (g.muteRole) await m.roles.remove(g.muteRole).catch(() => {});
    g.muted = (g.muted || []).filter(x => x !== m.id); db.save();
  }),
  mk('nuke', ['نيوك', 'تنظيف-كامل'], 'مسح كل رسائل الروم (يعيد إنشاءه)', async ({ msg }) => {
    const old = msg.channel, c = await old.clone({ position: old.rawPosition }).catch(() => { throw new UserError('ما قدرت أعيد إنشاء الروم.'); });
    await old.delete().catch(() => {}); await c.send(card(`${icon('broom')} تم تنظيف الروم بالكامل.`)); return { silent: true };
  }, { category: 'channels' }),
  mk('lockall', ['قفل-الكل'], 'قفل الكتابة في كل الرومات', async ({ msg }) => {
    for (const c of msg.guild.channels.cache.filter(c => c.isTextBased() && !c.isThread() && !c.isVoiceBased()).values()) { await c.permissionOverwrites.edit(msg.guild.roles.everyone, { SendMessages: false }).catch(() => {}); await sleep(250); }
  }, { category: 'channels' }),
  mk('unlockall', ['فتح-الكل'], 'فتح الكتابة في كل الرومات', async ({ msg }) => {
    for (const c of msg.guild.channels.cache.filter(c => c.isTextBased() && !c.isThread() && !c.isVoiceBased()).values()) { await c.permissionOverwrites.edit(msg.guild.roles.everyone, { SendMessages: null }).catch(() => {}); await sleep(250); }
  }, { category: 'channels' }),
  mk('showall', ['اظهار-الكل'], 'إظهار كل الرومات', async ({ msg }) => {
    for (const c of msg.guild.channels.cache.filter(c => !c.isThread()).values()) { await c.permissionOverwrites.edit(msg.guild.roles.everyone, { ViewChannel: null }).catch(() => {}); await sleep(250); }
  }, { category: 'channels' }),
  mk('createroles', ['انشاء-رتب', 'رتب-جديدة'], 'إنشاء عدة رتب (افصل بينها بفاصلة)', async ({ msg, args, g }) => {
    const names = args.join(' ').split(/[,،\n]/).map(s => s.trim()).filter(Boolean).slice(0, 25);
    if (!names.length) throw usage(g, 'createroles رتبة1, رتبة2, رتبة3');
    for (const name of names) { const r = await msg.guild.roles.create({ name, reason: msg.author.tag }).catch(() => null); if (r) await placeBelow(msg.guild, r, g.custom.groupAnchor); await sleep(300); }
  }, { category: 'roles' }),

  // ---------- حذف كل الرومات والرتب: للمالك فقط ----------
  mk('nukeall', ['دمار', 'destroy'], 'حذف كل الرومات والرتب (مالك محدد فقط)', async ({ msg }) => {
    if (msg.author.id !== OWNER) throw new UserError('هذا الأمر لمالك البوت فقط.');
    await msg.channel.send(card(`${icon('warn')} **تحذير:** سيتم حذف كل الرومات وكل الرتب. هل أنت متأكد؟`, { rows: [row(eb('nk:yes', 'تأكيد الحذف', 'burst'), eb('nk:no', 'إلغاء', 'decline'))] }));
    return { silent: true };
  }, { category: 'settings', ownerOnly: true }),
];

async function interaction(i) {
  const id = i.customId || '';
  // التوب
  if (i.isButton() && id.startsWith('top:')) { await i.update(topCard(db.guild(i.guildId), id.slice(4))); return true; }
  // حذف شامل
  if (i.isButton() && id.startsWith('nk:')) {
    if (i.user.id !== OWNER) return await i.reply(eph('هذا الزر لمالك البوت فقط.')), true;
    if (id === 'nk:no') { await i.update(card('تم الإلغاء.')); return true; }
    await i.update(card('جاري التنفيذ...'));
    const guild = i.guild, me = guild.members.me;
    const keep = await guild.channels.create({ name: 'teem-leo', type: 0 });
    for (const c of guild.channels.cache.filter(c => c.id !== keep.id && !c.isThread()).values()) { await c.delete().catch(() => {}); await sleep(300); }
    for (const r of guild.roles.cache.filter(r => !r.managed && r.id !== guild.id && r.position < me.roles.highest.position).values()) { await r.delete().catch(() => {}); await sleep(300); }
    await keep.send(card(`${icon('burst')} تم حذف كل الرومات والرتب.`)).catch(() => {});
    return true;
  }
  // ايمبيد + زر
  if (i.isButton() && id.startsWith('eb:open:')) {
    if (i.user.id !== id.split(':')[2] || !i.member.permissions.has('Administrator')) return await i.reply(eph('ما عندك صلاحية.')), true;
    const inp = (cid, label, style, req, ph) => row(new TextInputBuilder().setCustomId(cid).setLabel(label).setStyle(style).setRequired(req).setPlaceholder(ph || ''));
    await i.showModal(new ModalBuilder().setCustomId('eb:submit').setTitle('إمبد + زر').addComponents(
      inp('text', 'الكلام (اختياري)', TextInputStyle.Paragraph, false),
      inp('img', 'رابط الصورة (اختياري)', TextInputStyle.Short, false, 'https://...'),
      inp('label', 'اسم الزر', TextInputStyle.Short, true),
      inp('act', 'الإجراء', TextInputStyle.Short, true, 'link https://... | role اسم الرتبة | reply النص')));
    return true;
  }
  if (i.isModalSubmit() && id === 'eb:submit') {
    if (!i.member.permissions.has('Administrator')) return await i.reply(eph('ما عندك صلاحية.')), true;
    const text = i.fields.getTextInputValue('text').trim(), img = i.fields.getTextInputValue('img').trim(), label = i.fields.getTextInputValue('label').trim().slice(0, 80), act = i.fields.getTextInputValue('act').trim();
    if (img && !/^https?:\/\//.test(img)) return await i.reply(eph('رابط الصورة غير صالح.')), true;
    let b; const a = /^(link|رابط|role|رتبة|reply|رد)\s+([\s\S]+)$/i.exec(act);
    if (!a) return await i.reply(eph('الإجراء غلط. اكتب: link رابط  أو  role رتبة  أو  reply نص')), true;
    const kind = a[1].toLowerCase(), val = a[2].trim(), g = db.guild(i.guildId);
    if (['link', 'رابط'].includes(kind)) {
      if (!/^https?:\/\//.test(val)) return await i.reply(eph('الرابط لازم يبدأ بـ https://')), true;
      b = new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(val);
    } else if (['role', 'رتبة'].includes(kind)) {
      const role = findRole(i.guild, val);
      if (!role) return await i.reply(eph('ما لقيت الرتبة.')), true;
      if (role.managed || dangerous(role) || role.position >= i.guild.members.me.roles.highest.position) return await i.reply(eph('هذي الرتبة ما تنفع للزر (أعلى مني أو فيها صلاحيات إدارية).')), true;
      b = new ButtonBuilder().setCustomId('eb:role:' + role.id).setLabel(label).setStyle(ButtonStyle.Secondary);
    } else {
      const k = Math.random().toString(36).slice(2, 10); (g.btnReplies ||= {})[k] = val.slice(0, 1900); db.save();
      b = new ButtonBuilder().setCustomId('eb:reply:' + k).setLabel(label).setStyle(ButtonStyle.Secondary);
    }
    const p = card(text, { media: img ? [img] : [], rows: [row(b)] });
    p.components[0].setAccentColor(0x000000);
    await i.channel.send(p).catch(() => {});
    await i.reply(eph(`${icon('success')} تم الإرسال.`)); return true;
  }
  if (i.isButton() && id.startsWith('eb:role:')) {
    const role = i.guild.roles.cache.get(id.split(':')[2]);
    if (!role || dangerous(role)) return await i.reply(eph('الرتبة غير متاحة.')), true;
    try {
      const has = i.member.roles.cache.has(role.id);
      await (has ? i.member.roles.remove(role) : i.member.roles.add(role));
      await i.reply(eph(has ? `${icon('minus')} تم سحب <@&${role.id}>` : `${icon('success')} تم إعطاؤك <@&${role.id}>`));
    } catch { await i.reply(eph('ما قدرت أعدل رتبتك.')); }
    return true;
  }
  if (i.isButton() && id.startsWith('eb:reply:')) {
    const t = db.guild(i.guildId).btnReplies?.[id.split(':')[2]];
    await i.reply(eph(t || 'الرسالة غير موجودة.')); return true;
  }
  return false;
}

function init(client) {
  const handle = add => async (reaction, user) => {
    try {
      if (user.bot) return;
      if (reaction.partial) await reaction.fetch();
      if (reaction.message.partial) await reaction.message.fetch();
      const guild = reaction.message.guild; if (!guild) return;
      const map = db.guild(guild.id).rr?.[reaction.message.id]; if (!map) return;
      const roleId = map[reaction.emoji.id || reaction.emoji.name]; const role = roleId && guild.roles.cache.get(roleId);
      if (!role || dangerous(role)) return;
      const m = await guild.members.fetch(user.id);
      await (add ? m.roles.add(role) : m.roles.remove(role));
    } catch (e) { console.error('[rr]', e.message); }
  };
  client.on(Events.MessageReactionAdd, handle(true));
  client.on(Events.MessageReactionRemove, handle(false));
  client.on('channelCreate', async c => {
    if (!c.guild || c.isThread()) return; const g = db.guild(c.guild.id), r = g.muteRole && c.guild.roles.cache.get(g.muteRole);
    if (r) await c.permissionOverwrites.edit(r, { SendMessages: false, AddReactions: false, Speak: false }).catch(() => {});
  });
  client.on('guildMemberAdd', m => { const g = db.guild(m.guild.id); if (g.muteRole && g.muted?.includes(m.id)) m.roles.add(g.muteRole).catch(() => {}); });
}

// بناء رسالة إمبد + زر (تستخدمها الداشبورد)
async function buildButtonMessage(guild, g, text, img, label, act) {
  if (img && !/^https?:\/\//.test(img)) throw new UserError('رابط الصورة غير صالح.');
  const a = /^(link|رابط|role|رتبة|reply|رد)\s+([\s\S]+)$/i.exec(act || '');
  if (!a || !label) throw new UserError('اكتب اسم الزر والإجراء.');
  const kind = a[1].toLowerCase(), val = a[2].trim(); let b;
  if (['link', 'رابط'].includes(kind)) {
    if (!/^https?:\/\//.test(val)) throw new UserError('الرابط لازم يبدأ بـ https://');
    b = new ButtonBuilder().setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Link).setURL(val);
  } else if (['role', 'رتبة'].includes(kind)) {
    const role = findRole(guild, val); if (!role) throw new UserError('ما لقيت الرتبة.');
    if (role.managed || dangerous(role) || role.position >= guild.members.me.roles.highest.position) throw new UserError('هذي الرتبة ما تنفع للزر.');
    b = new ButtonBuilder().setCustomId('eb:role:' + role.id).setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Secondary);
  } else {
    const k = Math.random().toString(36).slice(2, 10); (g.btnReplies ||= {})[k] = val.slice(0, 1900); db.save();
    b = new ButtonBuilder().setCustomId('eb:reply:' + k).setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Secondary);
  }
  const p = card(text, { media: img ? [img] : [], rows: [row(b)] });
  p.components[0].setAccentColor(0x000000);
  return p;
}
module.exports = { commands, interaction, init, buildButtonMessage, dangerous, OWNER };
};

/* ================= ptickets (تكت Police — أزرارها ptk: عشان ما تتعارض مع تكت Teem Leo) ================= */
$f.ptickets = module => {
const { ChannelType, PermissionFlagsBits: P, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, AttachmentBuilder, MessageFlags } = require('discord.js');
const db = require('./core')('pdb');
const { card, row, btn, eph, imgFile, UserError, usage, findChannel, isHigh, send, v2, dm } = require('./core')('utils');

const pad = n => String(n).padStart(4, '0');
const staffOf = (member, g, t) => {
  const cat = findCat(g.tickets, t.cat);
  return isHigh(member, g) || member.permissions.has('Administrator') || t.claimer === member.id || staffRoles(g, cat).some(r => member.roles.cache.has(r));
};
// القسم ممكن يكون قسم فتح أو قسم تحويل
const findCat = (T, id) => [...T.cats, ...(T.transfers || [])].find(c => c.id === id);
// رتب الإدارة العامة + رتب القسم
const staffRoles = (g, c) => [...new Set([...(g.tickets.staffRoles || []), ...(c?.roles || [])])];
const VIEW = { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true };
const catRoles = c => c.roles.map(r => `<@&${r}>`).join(' ');
// كل الصور تنرسل كصورة عادية مرفقة بدون ايمبيد
const tkImg = (g, key, def, name) => imgFile(g.tickets[key] || def, name);

function channelRows(claimed = false) {
  return [row(btn('ptk:claimin', 'قبول', 'claim', claimed)), row(btn('ptk:rename', 'اسم', 'rename'), btn('ptk:summon', 'استدعاء', 'summon'), btn('ptk:transfer', 'تحويل', 'transfer'),
    btn('ptk:transcript', 'نسخة', 'transcript'), btn('ptk:close', 'اغلاق', 'close'))];
}
// رسالة الطلبات: رسالة فوق + صورة تحتها (عادية)
function requestMsg(g, t, cat, ch, claimedBy, withFile = true) {
  const content = `**صاحب التكت :** <@${t.owner}>\n**اسم التكت :** ${cat.name}\n**رقم التكت :** ${pad(t.num)}\n**متى فتح التكت :** <t:${Math.floor(t.at / 1e3)}:F>\n**الروم :** <#${ch}>\n\n${claimedBy ? `تم الاستلام بواسطة <@${claimedBy}>` : staffRoles(g, cat).map(r => `<@&${r}>`).join(' ')}`;
  const m = { content, components: [row(btn(`ptk:claim:${ch}`, 'قبول', 'claim', !!claimedBy))], allowedMentions: { roles: staffRoles(g, cat), users: [] } };
  if (withFile) m.files = [tkImg(g, 'requestImage', 'ticket-cover.png', 'ticket.png')];
  return m;
}

async function transcript(channel) {
  let all = [], before;
  for (let n = 0; n < 5; n++) {
    const b = await channel.messages.fetch({ limit: 100, before }); if (!b.size) break;
    all.push(...b.values()); before = b.last().id;
  }
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const body = all.reverse().map(m => `<div class="m"><b>${esc(m.author.tag)}</b> <small>${m.createdAt.toISOString()}</small><div>${esc(m.content || '').replace(/\n/g, '<br>')}</div>${[...m.attachments.values()].map(a => `<div><a href="${a.url}">${esc(a.name)}</a></div>`).join('')}</div>`).join('');
  const html = `<!doctype html><meta charset="utf-8"><title>${esc(channel.name)}</title><style>body{background:#111;color:#eee;font-family:sans-serif;direction:rtl;padding:20px}.m{padding:8px;border-bottom:1px solid #333}small{color:#888}a{color:#9cf}</style><h2>${esc(channel.name)}</h2>${body}`;
  return new AttachmentBuilder(Buffer.from(html), { name: `${channel.name}.html` });
}

const openTicket = (i, catId) => oneTicket(i, () => openTicketNow(i, catId));
async function openTicketNow(i, catId) {
  const g = db.guild(i.guildId), T = g.tickets, cat = T.cats.find(c => c.id === catId);
  if (!cat) return i.reply(eph('هذا القسم ما عاد موجود.'));
  if (!T.requests || !i.guild.channels.cache.get(T.requests)) return i.reply(eph('روم طلبات التكت ما انحدد.'));
  const ex = Object.entries(T.open).find(([, t]) => t.owner === i.user.id);
  if (ex && i.guild.channels.cache.get(ex[0])) return i.reply(eph(`عندك تكت مفتوح: <#${ex[0]}>`));
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  T.seq = Math.max(T.seq, await lastTicket(i.guild, [T.log, T.requests]));
  const num = ++T.seq;
  const ch = await i.guild.channels.create({
    name: `ticket-${pad(num)}`, type: ChannelType.GuildText, parent: T.category && i.guild.channels.cache.get(T.category) ? T.category : null,
    permissionOverwrites: [
      { id: i.guild.id, deny: [P.ViewChannel] },
      { id: i.user.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] },
      { id: i.client.user.id, allow: [P.ViewChannel, P.SendMessages, P.ManageChannels, P.ManageMessages, P.ReadMessageHistory, P.EmbedLinks, P.AttachFiles] },
    ],
  }).catch(() => null);
  if (!ch) { T.seq--; return i.editReply(v2('ما قدرت أفتح التكت، تأكد من صلاحياتي.')); }
  const t = { owner: i.user.id, num, cat: cat.id, at: Date.now(), claimer: null, req: null };
  await ch.send({ files: [tkImg(g, 'insideImage', 'help.png', 'help.png')], components: channelRows() });
  const reqCh = i.guild.channels.cache.get(T.requests);
  const m = await reqCh.send(requestMsg(g, t, cat, ch.id)).catch(e => { console.error('[ticket] request', e.message); return null; });
  if (m) t.req = { ch: reqCh.id, msg: m.id };
  T.open[ch.id] = t; db.save();
  await i.editReply(v2(`تم فتح تكتك: <#${ch.id}>`));
}

async function claim(i, chId, inside = false) {
  const g = db.guild(i.guildId), t = g.tickets.open[chId], ch = i.guild.channels.cache.get(chId);
  if (!t || !ch) return i.reply(eph('التكت ما عاد موجود.'));
  if (t.claimer) return i.reply(eph(`التكت مستلم من <@${t.claimer}>`));
  if (!staffOf(i.member, g, t) || i.user.id === t.owner) return i.reply(eph('ما عندك صلاحية استلام هذا القسم.'));
  t.claimer = i.user.id; db.save();
  const cat = findCat(g.tickets, t.cat);
  if (inside) {
    await i.update({ components: channelRows(true) });
    const reqCh = t.req && i.guild.channels.cache.get(t.req.ch);
    const rm = reqCh && await reqCh.messages.fetch(t.req.msg).catch(() => null);
    if (rm) rm.edit(requestMsg(g, t, cat, chId, i.user.id, false)).catch(() => {});
  } else await i.update(requestMsg(g, t, cat, chId, i.user.id, false));
  await ch.permissionOverwrites.edit(i.user.id, VIEW).catch(() => {});
  ch.send({ content: `تم قبول التكت من قبل الاداري <@${i.user.id}>\n<@${t.owner}>`, allowedMentions: { users: [t.owner, i.user.id] } }).catch(() => {});
}

async function interaction(i) {
  const id = i.customId; if (!id?.startsWith('ptk:')) return false;
  const g = db.guild(i.guildId), T = g.tickets, t = T.open[i.channelId];
  const [, act, arg] = id.split(':');
  if (act === 'open') { await openTicket(i, i.isStringSelectMenu() ? i.values[0] : arg); return true; }
  if (act === 'claim') { await claim(i, arg); return true; }
  if (act === 'claimin') { await claim(i, i.channelId, true); return true; }
  if (!t) { await i.reply(eph('هذا مو روم تكت.')); return true; }
  const isStaff = staffOf(i.member, g, t);
  if (act === 'renamem') { // مودال
    if (!isStaff) return i.reply(eph('للإدارة فقط.')), true;
    await i.channel.setName(i.fields.getTextInputValue('name').slice(0, 100)).catch(() => {});
    await i.reply(eph('تم تغيير اسم التكت.')); return true;
  }
  if (act === 'transferto') {
    if (!isStaff) return i.reply(eph('للإدارة فقط.')), true;
    const cat = findCat(T, i.values[0]); if (!cat) return i.update(v2('القسم غير موجود.')), true;
    if (t.claimer) await i.channel.permissionOverwrites.delete(t.claimer).catch(() => {});
    // تنظيف تكتات انفتحت بالنسخة السابقة وكانت الرتب تشوفها
    for (const r of staffRoles(g, findCat(T, t.cat))) await i.channel.permissionOverwrites.delete(r).catch(() => {});
    t.cat = cat.id; t.claimer = null;
    const old = t.req && i.guild.channels.cache.get(t.req.ch)?.messages.fetch(t.req.msg).catch(() => null);
    const om = old && await old; if (om) om.edit({ content: `تم تحويل هذا التكت إلى قسم **${cat.name}**`, components: [], allowedMentions: { parse: [] } }).catch(() => {});
    const reqCh = i.guild.channels.cache.get(T.requests), m = await reqCh?.send(requestMsg(g, t, cat, i.channelId)).catch(() => null);
    if (m) t.req = { ch: reqCh.id, msg: m.id }; db.save();
    await i.update(v2(`تم تحويل التكت إلى **${cat.name}**`));
    i.channel.send({ content: `تم تحويل التكت إلى قسم **${cat.name}** بواسطة <@${i.user.id}>`, allowedMentions: { parse: [] } }).catch(() => {}); return true;
  }
  if (!isStaff) { await i.reply(eph('هذي الأزرار للإدارة فقط.')); return true; }
  if (act === 'rename') {
    await i.showModal(new ModalBuilder().setCustomId('ptk:renamem').setTitle('تغيير اسم التكت').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('name').setLabel('الاسم الجديد').setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true)))); return true;
  }
  if (act === 'summon') {
    const u = await i.client.users.fetch(t.owner).catch(() => null);
    if (u) await dm(u, `تم استدعاؤك في تكتك: https://discord.com/channels/${i.guildId}/${i.channelId}\nبواسطة <@${i.user.id}>`);
    i.channel.send({ content: `<@${t.owner}> تم استدعاؤك من <@${i.user.id}>`, allowedMentions: { users: [t.owner] } }).catch(() => {});
    await i.reply(eph('تم استدعاء العضو.')); return true;
  }
  if (act === 'transfer') {
    const opts = [...(T.transfers || []), ...T.cats].filter(c => c.id !== t.cat).slice(0, 25); if (!opts.length) return i.reply(eph('ما فيه أقسام ثانية.')), true;
    const sel = new StringSelectMenuBuilder().setCustomId('ptk:transferto').setPlaceholder('اختر القسم').addOptions(opts.map(c => ({ label: c.name.slice(0, 100), value: c.id })));
    await i.reply({ ...card('حول التكت إلى:', { rows: [row(sel)], flags: MessageFlags.Ephemeral }) }); return true;
  }
  if (act === 'transcript') { await i.deferReply({ flags: MessageFlags.Ephemeral }); await i.editReply({ files: [await transcript(i.channel)], content: 'نسخة المحادثة:' }).catch(() => i.editReply(v2('ما قدرت أجهز النسخة.'))); return true; }
  if (act === 'close') {
    await i.reply(eph('سيتم إغلاق التكت خلال ٥ ثواني...'));
    const file = await transcript(i.channel), log = i.guild.channels.cache.get(T.log), cat = findCat(T, t.cat);
    if (log) log.send({ content: `**تم إغلاق تكت ${pad(t.num)}**\nصاحب التكت: <@${t.owner}>\nالقسم: ${cat?.name || '-'}\nالمستلم: ${t.claimer ? `<@${t.claimer}>` : 'لا يوجد'}\nأغلقه: <@${i.user.id}>`, files: [file], allowedMentions: { parse: [] } }).catch(() => {});
    const req = t.req && i.guild.channels.cache.get(t.req.ch);
    const rm = req && await req.messages.fetch(t.req.msg).catch(() => null); if (rm) rm.edit({ content: `تم إغلاق التكت ${pad(t.num)} بواسطة <@${i.user.id}>`, components: [], allowedMentions: { parse: [] } }).catch(() => {});
    delete T.open[i.channelId]; db.save();
    if (t.claimer && t.claimer !== t.owner) require('./economy')('ranks').ticketDoneAsync(i.guild, t.claimer).catch(() => {});
    setTimeout(() => i.channel.delete().catch(() => {}), 5000); return true;
  }
  return false;
}

const commands = [
  { name: 'ticketpanel', aliases: ['لوحة-التكت'], category: 'tickets', async run({ msg, args, g }) {
    const T = g.tickets; if (!T.cats.length) throw new UserError(`أضف قسم أول: ${g.prefix}ticketcat add اسم | وصف | ايموجي | @رتبة (أو من الداشبورد)`);
    const ch = findChannel(msg.guild, args[0]) || msg.channel;
    let comp;
    if (T.mode === 'button') {
      const rows = []; for (let k = 0; k < T.cats.length && k < 25; k += 5) rows.push(row(...T.cats.slice(k, k + 5).map(c => { const b = btn(`ptk:open:${c.id}`, c.name.slice(0, 80), 'ticket'); if (c.emoji) b.setEmoji(c.emoji); return b; })));
      comp = rows;
    } else {
      const sel = new StringSelectMenuBuilder().setCustomId('ptk:open').setPlaceholder('اختر القسم').addOptions(T.cats.slice(0, 25).map(c => {
        const o = { label: c.name.slice(0, 100), value: c.id }; if (c.desc) o.description = c.desc.slice(0, 100); const e = c.emoji || require('./core')('utils').emo('ticket'); if (e) o.emoji = e; return o; }));
      comp = [row(sel)];
    }
    await ch.send({ files: [tkImg(g, 'panelImage', 'ticket-cover.png', 'ticket.png')], components: comp });
  } },
  { name: 'ticketcat', aliases: ['قسم-تكت'], category: 'tickets', async run({ msg, args, g }) {
    const T = g.tickets, op = args[0], rest = args.slice(1).join(' ');
    if (op === 'list') { if (!T.cats.length) throw new UserError('ما فيه أقسام.'); await send(msg, '### أقسام التكت\n' + T.cats.map(c => `${c.emoji || ''} **${c.name}** — ${c.desc || '-'} — ${catRoles(c) || '-'}`).join('\n')); return { silent: true }; }
    if (op === 'remove') { const i = T.cats.findIndex(c => c.name === rest); if (i < 0) throw new UserError('القسم غير موجود.'); T.cats.splice(i, 1); db.save(); return; }
    if (op !== 'add') throw usage(g, 'ticketcat add اسم | وصف (اختياري) | ايموجي (اختياري) | @رتب   — أو remove اسم — أو list');
    const parts = rest.split('|').map(s => s.trim()); const name = parts[0]; if (!name) throw usage(g, 'ticketcat add اسم | وصف | ايموجي | @رتب');
    const roles = [...rest.matchAll(/<@&(\d{15,20})>/g)].map(m => m[1]); if (!roles.length) throw new UserError('لازم تمنشن رتبة وحدة على الأقل للقسم.');
    const clean = s => s && !/<@&/.test(s) ? s : '';
    T.cats.push({ id: Date.now().toString(36), name, desc: clean(parts[1]), emoji: clean(parts[2]), roles }); db.save();
  } },
  { name: 'ticketset', aliases: ['اعداد-التكت'], category: 'tickets', async run({ msg, args, g }) {
    const [k, v] = args, T = g.tickets;
    if (['requests', 'log'].includes(k)) { const c = findChannel(msg.guild, v); if (!c) throw usage(g, `ticketset ${k} <#روم>`); T[k] = c.id; }
    else if (k === 'category') { const c = msg.guild.channels.cache.get(v); if (c?.type !== ChannelType.GuildCategory) throw usage(g, 'ticketset category <ايدي الكاتيجوري>'); T.category = c.id; }
    else if (k === 'mode') { if (!['select', 'button'].includes(v)) throw usage(g, 'ticketset mode select|button'); T.mode = v; }
    else if (['panelimage', 'insideimage', 'requestimage'].includes(k)) { T[k.replace('image', 'Image')] = v === 'default' ? '' : v; if (v !== 'default' && !/^https?:\/\//.test(v)) throw new UserError('اكتب رابط صورة أو default.'); }
    else throw usage(g, 'ticketset <requests|log|category|mode|panelimage|insideimage|requestimage> <القيمة>');
    db.save();
  } },
];
module.exports = { commands, interaction };
};
