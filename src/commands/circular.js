const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { cmd, category, o } = require('../framework');
const { embed, list, ts, COLORS, asset, mention } = require('../util');
const T = require('../texts');
const { RANKS } = require('../ranks');
const { dm } = require('../actions');

const readBtn = (id) => new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`ci:read:${id}`).setLabel('تم الاطلاع').setEmoji('✅').setStyle(ButtonStyle.Success));

// إرسال التعميم فعلياً إلى قنوات القطاعات
async function deliver(guild, g, circ) {
  const targets = circ.sector === 'all' ? Object.values(g.sectors) : [g.sectors[circ.sector]].filter(Boolean);
  const urgent = circ.urgent;
  const e = embed({
    title: `${urgent ? '🚨 تعميم عاجل' : '📢 تعميم رسمي'} #${circ.id}`, desc: circ.body, color: urgent ? COLORS.red : COLORS.main,
    image: 'attachment://circular.png', fields: [['المرسل', `<@${circ.by}>`, true], ['الرقم', `#${circ.id}`, true], ['التاريخ', ts(Date.now(), 'F'), true], ...(circ.title ? [['الموضوع', circ.title, false]] : [])],
  });
  let sent = 0; circ.messages = [];
  for (const s of targets) {
    const chId = s.channels?.circulars || g.config.channels.announce;
    const ch = chId && (guild.channels.cache.get(chId) || await guild.channels.fetch(chId).catch(() => null));
    if (!ch?.isTextBased()) continue;
    const ping = circ.ping ? (urgent || circ.ping === 'sector' ? (s.roles?.tag ? `<@&${s.roles.tag}>` : '') : '') : '';
    const m = await ch.send({ content: ping || undefined, embeds: [e], files: [asset('circular.png')], components: [readBtn(circ.id)] }).catch(() => null);
    if (m) { sent++; circ.messages.push({ ch: ch.id, msg: m.id, sector: s.id }); }
  }
  if (circ.sector === 'all' && g.config.channels.announce) {
    const ch = guild.channels.cache.get(g.config.channels.announce);
    if (ch) { const m = await ch.send({ embeds: [e], files: [asset('circular.png')] }).catch(() => null); if (m) circ.messages.push({ ch: ch.id, msg: m.id, sector: 'all' }); }
  }
  circ.sentAt = Date.now(); circ.status = 'sent';
  return sent;
}

function targetMembers(g, circ) {
  return Object.values(g.members).filter((m) => ['active', 'probation'].includes(m.status) && (circ.sector === 'all' || m.sector === circ.sector));
}
const scopeOpt = () => o.str('sector', 'القطاع (اتركه فارغاً لقطاعك، أو اكتب all للجميع)', false, { autocomplete: true });
function resolveScope(c) {
  const v = c.str('sector');
  if (v === 'all') return c.isCommand() ? 'all' : null;
  if (v) return c.g.sectors[v] ? v : null;
  return c.homeSector();
}

async function create(c, extra = {}) {
  const sector = resolveScope(c);
  if (!sector) { await c.err('حدد قطاعاً صحيحاً. (التعميم للجميع `all` للقيادة العليا فقط)'); return null; }
  if (sector !== 'all' && !c.isLeader(sector)) { await c.err('تستطيع إرسال التعاميم لقطاعك فقط.'); return null; }
  const circ = { id: c.nextId('circular'), title: c.str('title') || '', body: c.str('body') || extra.body, by: c.uid, sector, urgent: !!extra.urgent, ping: c.bool('ping') ? 'sector' : null, status: 'draft', created: Date.now(), readers: [] };
  c.g.records.circulars.push(circ);
  return circ;
}

const cat = category('circular', 'التعاميم الرسمية: إرسال وجدولة ومتابعة الاطلاع', [
  cmd('send', 'إرسال تعميم رسمي لقطاع أو للجميع', [o.str('title', 'عنوان التعميم', true), o.str('body', 'نص التعميم', true), scopeOpt(), o.bool('ping', 'منشن لمنسوبي القطاع')], 'leader', async (c) => {
    await c.defer(); const circ = await create(c); if (!circ) return;
    const n = await deliver(c.guild, c.g, circ); c.save();
    return c.ok(`تم إرسال التعميم **#${circ.id}** إلى ${n} قناة.`);
  }),
  cmd('urgent', 'تعميم عاجل بمنشن إلزامي', [o.str('title', 'العنوان', true), o.str('body', 'النص', true), scopeOpt()], 'leader', async (c) => {
    await c.defer(); const circ = await create(c, { urgent: true }); if (!circ) return; circ.ping = 'sector';
    const n = await deliver(c.guild, c.g, circ); c.save();
    return c.ok(`🚨 تم إرسال التعميم العاجل **#${circ.id}** إلى ${n} قناة.`);
  }),
  cmd('rank', 'تعميم لمنسوبي رتبة معينة (خاص + منشن)', [o.rank('rank', 'الرتبة', true), o.str('title', 'العنوان', true), o.str('body', 'النص', true), scopeOpt()], 'leader', async (c) => {
    await c.defer(); const circ = await create(c); if (!circ) return;
    const role = c.guild.roles.cache.get(c.g.config.roles['rank_' + c.int('rank')]);
    circ.rank = c.int('rank'); circ.ping = 'sector';
    const n = await deliver(c.guild, c.g, circ);
    let d = 0;
    for (const m of targetMembers(c.g, circ).filter((x) => x.rank === circ.rank)) { const u = await c.client.users.fetch(m.id).catch(() => null); if (u && await dm(u, { embeds: [embed({ title: `📢 تعميم لرتبة ${RANKS[circ.rank].name}`, desc: circ.body, color: COLORS.main })] })) d++; }
    c.save();
    return c.ok(`أُرسل التعميم **#${circ.id}** (${n} قناة) وخاص إلى ${d} منسوب برتبة ${role ? role.name : RANKS[circ.rank].name}.`);
  }),
  cmd('dm', 'إرسال تعميم خاص لكل منسوبي قطاع', [o.str('title', 'العنوان', true), o.str('body', 'النص', true), scopeOpt()], 'leader', async (c) => {
    await c.defer(); const circ = await create(c); if (!circ) return;
    let d = 0; const mem = targetMembers(c.g, circ);
    for (const m of mem) { const u = await c.client.users.fetch(m.id).catch(() => null); if (u && await dm(u, { embeds: [embed({ title: `📢 ${circ.title}`, desc: circ.body })] })) d++; }
    circ.status = 'sent'; circ.sentAt = Date.now(); c.save();
    return c.ok(`وصل التعميم **#${circ.id}** خاصاً إلى ${d} من ${mem.length} منسوب.`);
  }),
  cmd('schedule', 'جدولة تعميم ليُرسل بعد مدة', [o.str('title', 'العنوان', true), o.str('body', 'النص', true), o.int('minutes', 'بعد كم دقيقة', true, { min_value: 1, max_value: 10080 }), scopeOpt()], 'leader', async (c) => {
    const circ = await create(c); if (!circ) return;
    circ.status = 'scheduled'; circ.sendAt = Date.now() + c.int('minutes') * 6e4; c.save();
    return c.ok(`تمت جدولة التعميم **#${circ.id}** ليُرسل ${ts(circ.sendAt, 'R')}.`);
  }),
  cmd('list', 'آخر التعاميم', [o.sector()], 'viewer', async (c) => {
    const s = c.str('sector');
    const rows = c.g.records.circulars.filter((x) => (!s || x.sector === s || x.sector === 'all')).slice(-12).reverse();
    return c.info('📚 التعاميم', list(rows, (x) => `**#${x.id}** ${x.title || x.body.slice(0, 40)} — ${x.sector === 'all' ? 'الجميع' : c.g.sectors[x.sector]?.name ?? x.sector} — ${x.status === 'scheduled' ? '⏳ مجدول' : ts(x.sentAt || x.created, 'd')}`, 12));
  }),
  cmd('view', 'عرض تعميم برقمه', [o.int('id', 'رقم التعميم', true)], 'viewer', async (c) => {
    const x = c.g.records.circulars.find((y) => y.id === c.int('id')); if (!x) return c.err('تعميم غير موجود.');
    return c.info(`📢 تعميم #${x.id}`, x.body, [['العنوان', x.title || '—', true], ['المرسل', `<@${x.by}>`, true], ['المطّلعون', `${x.readers.length} / ${targetMembers(c.g, x).length}`, true]]);
  }),
  cmd('delete', 'حذف تعميم ورسائله', [o.int('id', 'رقم التعميم', true)], 'leader', async (c) => {
    const x = c.g.records.circulars.find((y) => y.id === c.int('id')); if (!x) return c.err('تعميم غير موجود.');
    if (x.sector !== 'all' ? !c.isLeader(x.sector) : !c.isCommand()) return c.err('لا تملك صلاحية.');
    for (const m of x.messages || []) { const ch = c.guild.channels.cache.get(m.ch); const msg = ch && await ch.messages.fetch(m.msg).catch(() => null); if (msg) await msg.delete().catch(() => {}); }
    c.g.records.circulars = c.g.records.circulars.filter((y) => y.id !== x.id); c.save(); return c.ok(`تم حذف التعميم #${x.id}.`);
  }),
  cmd('readers', 'من اطّلع على التعميم', [o.int('id', 'رقم التعميم', true)], 'leader', async (c) => {
    const x = c.g.records.circulars.find((y) => y.id === c.int('id')); if (!x) return c.err('تعميم غير موجود.');
    return c.info(`✅ المطّلعون على #${x.id} (${x.readers.length})`, list(x.readers, (id) => `<@${id}>`, 40));
  }),
  cmd('pending', 'من لم يطّلع على التعميم بعد', [o.int('id', 'رقم التعميم', true), o.bool('remind', 'إرسال تذكير خاص لهم')], 'leader', async (c) => {
    const x = c.g.records.circulars.find((y) => y.id === c.int('id')); if (!x) return c.err('تعميم غير موجود.');
    const rows = targetMembers(c.g, x).filter((m) => !x.readers.includes(m.id));
    let n = 0;
    if (c.bool('remind')) { await c.defer(); for (const m of rows) { const u = await c.client.users.fetch(m.id).catch(() => null); if (u && await dm(u, { embeds: [embed({ title: `🔔 تذكير بالتعميم #${x.id}`, desc: x.body })] })) n++; } }
    return c.info(`⏳ لم يطّلعوا (${rows.length})`, list(rows, (m) => `<@${m.id}>`, 40) + (c.bool('remind') ? `\n\nتم تذكير ${n} منسوب.` : ''), null, { color: COLORS.orange });
  }),
  cmd('templates', 'قوالب التعاميم الجاهزة', [], 'leader', async (c) => c.info('🗂️ قوالب جاهزة', Object.entries(T.circularTemplates).map(([k, v]) => `\`${k}\` — **${v.title}**`).join('\n') + '\n\nاستخدمها بـ `/circular template`')),
  cmd('template', 'إرسال تعميم من قالب جاهز', [o.choice('name', 'القالب', true, Object.keys(T.circularTemplates)), scopeOpt(), o.str('extra', 'سطر إضافي يُلحق بالنص')], 'leader', async (c) => {
    const tpl = T.circularTemplates[c.str('name')]; await c.defer();
    const sector = resolveScope(c); if (!sector) return c.err('حدد قطاعاً صحيحاً.');
    if (sector !== 'all' && !c.isLeader(sector)) return c.err('تستطيع الإرسال لقطاعك فقط.');
    const circ = { id: c.nextId('circular'), title: tpl.title, body: tpl.body + (c.str('extra') ? `\n\n${c.str('extra')}` : ''), by: c.uid, sector, urgent: c.str('name') === 'alert', ping: c.str('name') === 'alert' ? 'sector' : null, status: 'draft', created: Date.now(), readers: [] };
    c.g.records.circulars.push(circ); const n = await deliver(c.guild, c.g, circ); c.save();
    return c.ok(`تم إرسال تعميم **${tpl.title}** (#${circ.id}) إلى ${n} قناة.`);
  }),
]);
cat.deliver = deliver;
module.exports = cat;
