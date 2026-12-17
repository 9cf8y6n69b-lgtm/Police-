const { ChannelType, PermissionFlagsBits: P, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { cmd, category, o } = require('../framework');
const R = require('../ranks');
const S = require('../structure');
const T = require('../texts');
const cfg = require('../../config.json');
const { embed, asset, COLORS, sleep } = require('../util');
const { sectorSlug } = require('../sectorutil');

const SPACE = cfg.channelSpace || 'ㅤ';
const tname = (n) => n.replace(/ /g, SPACE);

// ============ تعريف الرولات (من الأعلى للأدنى) ============
function roleSpecs(g, onlySector = null) {
  const specs = [];
  const orgPerms = (x) => {
    if (['owner', 'founder'].includes(x.key)) return [P.Administrator];
    if (x.admin) return [P.ManageMessages, P.ModerateMembers, P.KickMembers, P.ManageNicknames, P.MoveMembers, P.MuteMembers, P.DeafenMembers, P.ManageThreads, P.MentionEveryone];
    if (['support_head', 'apps_head', 'monitor', 'admin', 'mod'].includes(x.key)) return [P.ManageMessages, P.ModerateMembers, P.ManageNicknames];
    return [];
  };
  const add = (key, name, color, hoist = false, perms = [], extra = {}) => specs.push({ key, name, color, hoist, perms, ...extra });
  if (!onlySector) {
    R.ORG.forEach((x) => add('org_' + x.key, R.deco(x.sym, x.name), x.color, x.hoist, orgPerms(x)));
    R.COMMAND.forEach((x) => add(x.key, R.deco(x.sym, x.name), x.color, true));
  }
  const sectors = onlySector ? [onlySector] : Object.values(g.sectors);
  for (const s of sectors) {
    (s.lead || []).forEach((n, i) => add(`lead_${s.id}_${i}`, R.deco('⚜', n), s.color, true, [], { sector: s.id, leader: true }));
  }
  if (!onlySector) R.RANKS.forEach((r) => add('rank_' + r.i, r.role, r.color, r.i <= 7));
  for (const s of sectors) {
    add(`tag_${s.id}`, R.tag(s.name), s.color, true, [], { sector: s.id, tag: true });
    add(`off_${s.id}`, R.deco('◈', 'ضباط ' + s.name), s.color, false, [], { sector: s.id, officer: true });
  }
  if (!onlySector) {
    R.SPECIALTIES.forEach((n, i) => add('spec_' + i, R.deco('⌖', n), 0x7a8b84));
    R.VEH_LICENSES.forEach((n, i) => add('veh_' + i, R.deco('⚙', n), 0x6d7a55));
    R.MEDAL_ROLES.forEach((n, i) => add('medal_' + i, R.deco('✧', n), 0xd8c27a));
    R.GENERAL.forEach((x) => add('gen_' + x.key, R.deco('◇', x.name), 0x9aa5a0));
    add('pun_suspended', R.deco('✗', 'موقوف'), 0x8b3a3a);
    add('pun_banned', R.deco('✗', 'محظور'), 0x5a1f1f);
  }
  return specs;
}

async function createRoles(c, progress, onlySector = null) {
  const { guild, g } = c;
  const specs = roleSpecs(g, onlySector);
  let made = 0; let found = 0;
  await guild.roles.fetch().catch(() => {});
  // الإنشاء من الأدنى للأعلى ليظهر الترتيب صحيحاً
  const rev = [...specs].reverse();
  for (let k = 0; k < rev.length; k++) {
    const sp = rev[k];
    let role = g.config.roles[sp.key] && guild.roles.cache.get(g.config.roles[sp.key]);
    if (!role) role = guild.roles.cache.find((r) => r.name === sp.name);
    if (!role) {
      role = await guild.roles.create({ name: sp.name, color: sp.color, hoist: sp.hoist, mentionable: false, permissions: sp.perms, reason: 'إعداد نظام الفريق الأمني للشعلة' })
        .catch((e) => { progress.errors.push(`رول ${sp.name}: ${e.message}`); return null; });
      if (role) made++;
    } else found++;
    if (!role) continue;
    g.config.roles[sp.key] = role.id;
    if (sp.sector) {
      const s = g.sectors[sp.sector];
      s.roles = s.roles || {}; s.leaderRoleIds = s.leaderRoleIds || [];
      if (sp.tag) s.roles.tag = role.id;
      if (sp.officer) s.roles.officer = role.id;
      if (sp.leader && !s.leaderRoleIds.includes(role.id)) s.leaderRoleIds.push(role.id);
    }
    if (sp.key.startsWith('org_')) {
      const org = R.ORG.find((x) => 'org_' + x.key === sp.key);
      if (org?.admin && !g.config.adminRoles.includes(role.id)) g.config.adminRoles.push(role.id);
      if (!g.config.staffRoles.includes(role.id)) g.config.staffRoles.push(role.id);
    }
    if (k % 8 === 0) await progress.tick(`الرولات: ${k + 1}/${rev.length}`);
  }
  c.save();
  return { made, found, total: specs.length };
}

// ============ الصلاحيات ============
const TEXT = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks, P.AddReactions, P.UseExternalEmojis];
const READ = [P.ViewChannel, P.ReadMessageHistory, P.AddReactions];
const VOICE = [P.ViewChannel, P.Connect, P.Speak, P.Stream, P.UseVAD];

function overwritesFor(c, vis, f, sector) {
  const { guild, g } = c;
  const Rl = g.config.roles;
  const ow = [];
  const everyone = guild.roles.everyone.id;
  const adminIds = g.config.adminRoles;
  const cmdIds = Object.keys(Rl).filter((k) => k.startsWith('cmd_')).map((k) => Rl[k]);
  const allow = (id, bits) => ow.push({ id, allow: bits });
  const base = f.v ? VOICE : TEXT;

  if (f.staff) {
    ow.push({ id: everyone, deny: [P.ViewChannel] });
    [...adminIds, ...g.config.staffRoles].forEach((id) => allow(id, base));
    return dedupe(ow);
  }
  if (vis === 'all') {
    if (f.ro && !f.v) { ow.push({ id: everyone, allow: READ, deny: [P.SendMessages, P.CreatePublicThreads] }); adminIds.forEach((id) => allow(id, TEXT)); }
    else ow.push({ id: everyone, allow: [P.ViewChannel] });
    return dedupe(ow);
  }
  ow.push({ id: everyone, deny: [P.ViewChannel] });
  const roGuard = f.ro && !f.v;
  const grant = (id) => allow(id, roGuard ? READ : base);
  if (vis === 'sector' && sector) {
    const tag = sector.roles?.tag;
    const off = sector.roles?.officer;
    const leaders = sector.leaderRoleIds || [];
    if (f.off) { if (off) allow(off, base); }
    else if (tag) grant(tag);
    leaders.forEach((id) => allow(id, base));
    cmdIds.forEach((id) => allow(id, base));
    adminIds.forEach((id) => allow(id, base));
  } else if (vis === 'allsectors') {
    Object.values(g.sectors).forEach((s) => s.roles?.tag && grant(s.roles.tag));
    cmdIds.forEach((id) => allow(id, base));
    adminIds.forEach((id) => allow(id, base));
  } else if (vis === 'command') {
    cmdIds.forEach((id) => allow(id, base));
    adminIds.forEach((id) => allow(id, base));
  } else if (vis === 'admin') {
    adminIds.forEach((id) => allow(id, base));
  }
  return dedupe(ow);
}
function dedupe(ow) {
  const m = new Map();
  for (const x of ow) if (x.id && !m.has(x.id)) m.set(x.id, x);
  return [...m.values()];
}

// ============ إنشاء الرومات ============
async function buildPlan(c, plan, sector, progress, label) {
  const { guild, g } = c;
  let made = 0;
  for (const cat of plan) {
    const catOw = overwritesFor(c, cat.vis, { v: false, ro: false }, sector);
    let parent = guild.channels.cache.find((x) => x.type === ChannelType.GuildCategory && x.name === cat.name);
    if (!parent) {
      parent = await guild.channels.create({ name: cat.name, type: ChannelType.GuildCategory, permissionOverwrites: catOw, reason: 'إعداد النظام' })
        .catch((e) => { progress.errors.push(`قسم ${cat.name}: ${e.message}`); return null; });
      if (!parent) continue;
      made++;
    }
    for (const f of cat.ch) {
      const raw = f.n;
      const name = f.v ? raw : tname(raw);
      let existing = null;
      const map = sector ? (sector.channels = sector.channels || {}) : g.config.channels;
      if (map[f.key]) existing = guild.channels.cache.get(map[f.key]);
      if (!existing) existing = guild.channels.cache.find((x) => x.parentId === parent.id && x.name === name);
      if (!existing) {
        const flags = { ...f, ro: f.ro || (cat.ro && !f.v) };
        existing = await guild.channels.create({
          name, type: f.v ? ChannelType.GuildVoice : ChannelType.GuildText, parent: parent.id,
          permissionOverwrites: overwritesFor(c, cat.vis, flags, sector), reason: 'إعداد النظام',
        }).catch((e) => { progress.errors.push(`روم ${raw}: ${e.message}`); return null; });
        if (existing) made++;
      }
      if (existing) map[f.key] = existing.id;
    }
    await progress.tick(`${label}: ${cat.name}`);
  }
  c.save();
  return made;
}

function ensureDefaultSectors(g) {
  for (const d of R.SECTORS) {
    if (!g.sectors[d.id]) {
      g.sectors[d.id] = {
        id: d.id, name: d.name, en: d.en, emoji: d.emoji, color: d.color, banner: d.banner, kind: d.kind, lead: d.lead,
        desc: '', channels: {}, roles: {}, leaderRoleIds: [], locked: false, created: Date.now(),
      };
    }
  }
}

async function postIntro(c, sector) {
  const ch = (key) => c.guild.channels.cache.get(sector.channels?.[key]);
  const circ = ch('circulars');
  if (circ) {
    await circ.send({
      embeds: [embed({ title: `${sector.emoji} ${sector.name}`, desc: sector.desc || `قطاع ${sector.name} — جزء من الفريق الأمني للشعلة.\nكل تعاميم القطاع الرسمية تُنشر في هذا الروم.`, color: sector.color, image: sector.banner ? 'attachment://' + sector.banner : undefined })],
      files: sector.banner ? [asset(sector.banner)] : [],
    }).catch(() => {});
  }
  const cond = ch('conditions');
  if (cond) await cond.send({ embeds: [embed({ title: '📋 شروط القطاع', desc: T.sectorConditions, color: sector.color })] }).catch(() => {});
  const codes = ch('codes');
  if (codes) await codes.send({ embeds: [embed({ title: '📻 الأكواد اللاسلكية', desc: T.codes.map(([a, b]) => `**${a}** — ${b}`).join('\n'), color: sector.color })] }).catch(() => {});
  const dutyCh = ch('duty');
  if (dutyCh) await dutyCh.send({ files: [asset('duty.png')], embeds: [dutyPanel(sector)], components: [dutyButtons(sector.id)] }).catch(() => {});
}

const dutyPanel = (s) => embed({ title: `⏱️ نظام الدوام — ${s.name}`, desc: 'سجّل دخولك عند بدء الخدمة وخروجك عند الانتهاء.\nيمكنك أخذ استراحة قصيرة ولن تُحتسب من وقت الدوام.', color: s.color, image: 'attachment://duty.png' });
const dutyButtons = (sid) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`du:start:${sid}`).setLabel('تسجيل دخول').setEmoji('🟢').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId('du:break').setLabel('استراحة').setEmoji('☕').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('du:resume').setLabel('عودة').setEmoji('▶️').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId('du:end').setLabel('تسجيل خروج').setEmoji('🔴').setStyle(ButtonStyle.Danger),
);

const TICKET_CATS = [
  ['دعم فني', '🛠️', 'مشكلة تقنية أو استفسار عن النظام'], ['شكوى', '📣', 'شكوى على عضو أو إجراء'],
  ['بلاغ', '🚨', 'بلاغ عن مخالفة أو خرق للقوانين'], ['استفسار', '❓', 'سؤال عام عن السيرفر'], ['اقتراح', '💡', 'فكرة لتطوير السيرفر'],
];

async function postPanels(c) {
  const { guild, g } = c;
  const ch = (k) => guild.channels.cache.get(g.config.channels[k]);
  const posted = [];
  const w = ch('welcome');
  if (w) { await w.send({ files: [asset('welcome.png')], embeds: [embed({ title: 'مرحباً بك في الفريق الأمني للشعلة', desc: 'نظام عسكري متكامل لمحاكاة القطاعات الأمنية.\nاقرأ القوانين، ثم قدّم على القطاع المناسب لك.', image: 'attachment://welcome.png' })] }); posted.push('الترحيب'); }
  const r = ch('rules');
  if (r) { await r.send({ files: [asset('rules.png')], embeds: [embed({ title: '📜 القوانين واللوائح', desc: T.rules, image: 'attachment://rules.png' })] }); posted.push('القوانين'); }
  const sr = ch('supportRules');
  if (sr) { await sr.send({ files: [asset('support_rules.png')], embeds: [embed({ title: '📘 قوانين الدعم الفني', desc: T.supportRules, image: 'attachment://support_rules.png' })] }); posted.push('قوانين الدعم'); }
  const to = ch('ticketOpen');
  if (to) { await to.send(ticketPanel()); g.config.ticket.panelChannel = to.id; posted.push('فتح تذكرة'); }
  const ar = ch('applyRules');
  if (ar) { await ar.send({ embeds: [embed({ title: '📌 شروط التقديم', desc: T.applyRules })] }); posted.push('شروط التقديم'); }
  const ap = ch('applyPanel');
  if (ap) { await ap.send(applyPanel(g)); posted.push('التقديم'); }
  for (const s of Object.values(g.sectors)) { await postIntro(c, s); posted.push('قطاع ' + s.name); }
  c.save();
  return posted;
}
function ticketPanel() {
  const menu = new StringSelectMenuBuilder().setCustomId('tk:cat').setPlaceholder('اختر نوع التذكرة')
    .addOptions(TICKET_CATS.map(([l, e, d]) => ({ label: l, emoji: e, description: d, value: l })));
  return {
    files: [asset('ticket.png')],
    embeds: [embed({ title: '🎫 مركز الدعم الفني', desc: 'الدعم الفني واحد لجميع القطاعات.\nاختر نوع تذكرتك من القائمة وسيُفتح لك روم خاص مع الفريق المختص.', image: 'attachment://ticket.png' })],
    components: [new ActionRowBuilder().addComponents(menu)],
  };
}
function applyPanel() {
  return {
    files: [asset('applications.png')],
    embeds: [embed({ title: '📝 التقديم العسكري', desc: 'اضغط الزر بالأسفل وعبّئ النموذج. سيتم مراجعة طلبك ثم دعوتك للمقابلة الشخصية.', image: 'attachment://applications.png' })],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ap:open').setLabel('تقديم الآن').setEmoji('📝').setStyle(ButtonStyle.Success))],
  };
}

// ============ منسّق التقدم ============
function progressor(c, title) {
  const p = { errors: [], last: 0, async tick(text) {
    if (Date.now() - p.last < 2500) return;
    p.last = Date.now();
    await c.i.editReply({ embeds: [embed({ title: `⏳ ${title}`, desc: text, ts: false })] }).catch(() => {});
  } };
  return p;
}
const errBlock = (p) => (p.errors.length ? `\n\n⚠️ **تنبيهات (${p.errors.length}):**\n${p.errors.slice(0, 6).map((e) => '• ' + e).join('\n')}\nتأكد أن رول البوت أعلى رولات السيرفر وأن لديه صلاحيات إدارة الرولات والرومات.` : '');

async function checkBot(c) {
  const me = c.guild.members.me;
  if (!me?.permissions.has([P.ManageRoles, P.ManageChannels])) { await c.err('البوت يحتاج صلاحيتي **إدارة الرولات** و**إدارة القنوات**.'); return false; }
  return true;
}

module.exports = category('setup', 'إعداد السيرفر: الرتب والرومات واللوحات التلقائية', [
  cmd('all', 'إنشاء كل الرولات والرومات واللوحات دفعة واحدة', [], 'admin', async (c) => {
    if (!(await checkBot(c))) return;
    await c.defer();
    ensureDefaultSectors(c.g);
    const p = progressor(c, 'إعداد السيرفر بالكامل');
    const r = await createRoles(c, p);
    let made = await buildPlan(c, S.generalPlan(), null, p, 'الأقسام العامة');
    for (const s of Object.values(c.g.sectors)) made += await buildPlan(c, S.sectorPlan(s), s, p, `قطاع ${s.name}`);
    made += await buildPlan(c, S.sharedPlan(), null, p, 'الأقسام المشتركة');
    if (c.g.config.channels.systemLog) c.g.config.logChannel = c.g.config.channels.systemLog;
    const posted = await postPanels(c).catch((e) => { p.errors.push('اللوحات: ' + e.message); return []; });
    c.save();
    await c.send({ embeds: [embed({ title: '✅ اكتمل الإعداد', desc: `**الرولات:** أُنشئ ${r.made} وتم ربط ${r.found} موجود.\n**الرومات والأقسام:** أُنشئ ${made}.\n**اللوحات:** ${posted.join('، ') || '—'}${errBlock(p)}\n\nالخطوة التالية: عيّن رولاتك بـ \`/member enlist\` وابدأ الدوام.` })] });
  }),
  cmd('roles', 'إنشاء كل الرولات فقط (رتب، قيادة، تنظيمية، تخصصات)', [], 'admin', async (c) => {
    if (!(await checkBot(c))) return;
    await c.defer(); ensureDefaultSectors(c.g);
    const p = progressor(c, 'إنشاء الرولات');
    const r = await createRoles(c, p);
    await c.send({ embeds: [embed({ title: '✅ الرولات', desc: `أُنشئ ${r.made}، موجود مسبقاً ${r.found} من ${r.total}.${errBlock(p)}` })] });
  }),
  cmd('ranks', 'إنشاء الرتب العسكرية ووسوم القطاعات فقط', [], 'admin', async (c) => {
    if (!(await checkBot(c))) return;
    await c.defer(); ensureDefaultSectors(c.g);
    const p = progressor(c, 'إنشاء الرتب');
    const specs = roleSpecs(c.g).filter((x) => x.key.startsWith('rank_') || x.tag || x.officer);
    let made = 0;
    for (const sp of [...specs].reverse()) {
      let role = c.guild.roles.cache.get(c.g.config.roles[sp.key]) || c.guild.roles.cache.find((x) => x.name === sp.name);
      if (!role) { role = await c.guild.roles.create({ name: sp.name, color: sp.color, hoist: sp.hoist, permissions: [] }).catch((e) => { p.errors.push(e.message); return null; }); if (role) made++; }
      if (!role) continue;
      c.g.config.roles[sp.key] = role.id;
      if (sp.sector) { const s = c.g.sectors[sp.sector]; s.roles = s.roles || {}; if (sp.tag) s.roles.tag = role.id; if (sp.officer) s.roles.officer = role.id; }
    }
    c.save();
    await c.send({ embeds: [embed({ title: '✅ الرتب', desc: `أُنشئ ${made} رول من ${specs.length}.${errBlock(p)}` })] });
  }),
  cmd('rooms', 'إنشاء كل الأقسام والرومات (عام + قطاعات + مشترك)', [], 'admin', async (c) => {
    if (!(await checkBot(c))) return;
    await c.defer(); ensureDefaultSectors(c.g);
    const p = progressor(c, 'إنشاء الرومات');
    let made = await buildPlan(c, S.generalPlan(), null, p, 'الأقسام العامة');
    for (const s of Object.values(c.g.sectors)) made += await buildPlan(c, S.sectorPlan(s), s, p, `قطاع ${s.name}`);
    made += await buildPlan(c, S.sharedPlan(), null, p, 'الأقسام المشتركة');
    if (c.g.config.channels.systemLog) c.g.config.logChannel = c.g.config.channels.systemLog;
    await c.send({ embeds: [embed({ title: '✅ الرومات', desc: `أُنشئ ${made} (قسم/روم).${errBlock(p)}` })] });
  }),
  cmd('general', 'إنشاء الأقسام العامة فقط', [], 'admin', async (c) => {
    if (!(await checkBot(c))) return;
    await c.defer(); const p = progressor(c, 'الأقسام العامة');
    const made = await buildPlan(c, S.generalPlan(), null, p, 'الأقسام العامة');
    await c.send({ embeds: [embed({ title: '✅ الأقسام العامة', desc: `أُنشئ ${made}.${errBlock(p)}` })] });
  }),
  cmd('shared', 'إنشاء الأقسام المشتركة (عمليات، أكاديمية، قيادة، إدارة)', [], 'admin', async (c) => {
    if (!(await checkBot(c))) return;
    await c.defer(); const p = progressor(c, 'الأقسام المشتركة');
    const made = await buildPlan(c, S.sharedPlan(), null, p, 'الأقسام المشتركة');
    if (c.g.config.channels.systemLog) c.g.config.logChannel = c.g.config.channels.systemLog;
    await c.send({ embeds: [embed({ title: '✅ الأقسام المشتركة', desc: `أُنشئ ${made}.${errBlock(p)}` })] });
  }),
  cmd('sector', 'إنشاء رولات ورومات قطاع واحد (افتراضي أو مخصص)', [o.sector(true)], 'admin', async (c) => {
    if (!(await checkBot(c))) return;
    ensureDefaultSectors(c.g);
    const s = c.sector();
    if (!s) return c.err('القطاع غير موجود. أنشئه أولاً بـ `/sector create`.');
    await c.defer(); const p = progressor(c, `إعداد قطاع ${s.name}`);
    const r = await createRoles(c, p, s);
    const made = await buildPlan(c, S.sectorPlan(s), s, p, `قطاع ${s.name}`);
    await postIntro(c, s).catch(() => {});
    await c.send({ embeds: [embed({ title: `✅ قطاع ${s.name}`, desc: `رولات: أُنشئ ${r.made}. رومات: أُنشئ ${made}.${errBlock(p)}`, color: s.color })] });
  }),
  cmd('panels', 'نشر اللوحات (الترحيب، القوانين، التذاكر، التقديم، الدوام)', [], 'admin', async (c) => {
    await c.defer();
    const posted = await postPanels(c).catch((e) => { throw e; });
    await c.send({ embeds: [embed({ title: '✅ اللوحات', desc: posted.join('\n') || 'لا توجد رومات مربوطة. نفّذ `/setup rooms` أولاً.' })] });
  }),
  cmd('status', 'حالة الإعداد: ما تم ربطه من رولات ورومات', [], 'admin', async (c) => {
    const roles = Object.keys(c.g.config.roles).length;
    const chans = Object.keys(c.g.config.channels).length + Object.values(c.g.sectors).reduce((n, s) => n + Object.keys(s.channels || {}).length, 0);
    const miss = (ids) => ids.filter((id) => !c.guild.roles.cache.has(id)).length;
    return c.info('📊 حالة الإعداد', null, [
      ['الرولات المربوطة', String(roles), true], ['الرومات المربوطة', String(chans), true],
      ['القطاعات', Object.values(c.g.sectors).map((s) => `${s.emoji} ${s.name}`).join('\n') || '—', true],
      ['رولات محذوفة', String(miss(Object.values(c.g.config.roles))), true],
      ['روم السجل العام', c.g.config.logChannel ? `<#${c.g.config.logChannel}>` : 'غير محدد', true],
      ['رتب الإدارة', String(c.g.config.adminRoles.length), true],
    ]);
  }),
  cmd('bind', 'إعادة ربط الرولات الموجودة بالاسم (بعد استعادة البيانات)', [], 'admin', async (c) => {
    await c.defer(); ensureDefaultSectors(c.g);
    await c.guild.roles.fetch();
    let n = 0;
    for (const sp of roleSpecs(c.g)) {
      const role = c.guild.roles.cache.find((r) => r.name === sp.name);
      if (!role) continue;
      c.g.config.roles[sp.key] = role.id; n++;
      if (sp.sector) { const s = c.g.sectors[sp.sector]; s.roles = s.roles || {}; s.leaderRoleIds = s.leaderRoleIds || []; if (sp.tag) s.roles.tag = role.id; if (sp.officer) s.roles.officer = role.id; if (sp.leader && !s.leaderRoleIds.includes(role.id)) s.leaderRoleIds.push(role.id); }
      if (sp.key.startsWith('org_')) { const org = R.ORG.find((x) => 'org_' + x.key === sp.key); if (org?.admin && !c.g.config.adminRoles.includes(role.id)) c.g.config.adminRoles.push(role.id); }
    }
    c.save();
    return c.ok(`تم ربط ${n} رول بالاسم.`);
  }),
  cmd('cleanup', 'حذف كل ما أنشأه البوت من رولات ورومات (خطر!)', [o.str('confirm', 'اكتب: تأكيد', true)], 'admin', async (c) => {
    if (c.str('confirm') !== 'تأكيد') return c.err('اكتب كلمة `تأكيد` بالضبط لتنفيذ الحذف.');
    await c.defer();
    let d = 0;
    const ids = new Set([...Object.values(c.g.config.channels), ...Object.values(c.g.sectors).flatMap((s) => Object.values(s.channels || {}))]);
    for (const id of ids) { const ch = c.guild.channels.cache.get(id); if (ch) { await ch.delete('تنظيف النظام').catch(() => {}); d++; } }
    for (const cat of c.guild.channels.cache.filter((x) => x.type === ChannelType.GuildCategory && x.name.includes('❰') && x.children.cache.size === 0).values()) { await cat.delete().catch(() => {}); d++; }
    for (const id of Object.values(c.g.config.roles)) { const r = c.guild.roles.cache.get(id); if (r) { await r.delete('تنظيف النظام').catch(() => {}); d++; await sleep(300); } }
    c.g.config.roles = {}; c.g.config.channels = {}; c.g.config.adminRoles = []; c.g.config.staffRoles = [];
    for (const s of Object.values(c.g.sectors)) { s.channels = {}; s.roles = {}; s.leaderRoleIds = []; }
    c.save();
    return c.ok(`تم حذف ${d} عنصر.`);
  }),
]);
module.exports.helpers = { createRoles, buildPlan, postIntro, ensureDefaultSectors, dutyPanel, dutyButtons, ticketPanel, applyPanel, TICKET_CATS, roleSpecs };
