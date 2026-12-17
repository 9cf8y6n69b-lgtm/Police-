const { cmd, category, o } = require('../framework');
const { addHistory, sendTo } = require('../core');
const { dm } = require('../actions');
const { embed, list, ts, COLORS } = require('../util');
const { RANKS } = require('../ranks');

const DEFAULT_MEDALS = [
  { name: 'وسام الشرف', emoji: '🏅', points: 50, desc: 'لمن قدّم عملاً بطولياً' },
  { name: 'وسام الانضباط', emoji: '🎖️', points: 20, desc: 'لأصحاب الالتزام المثالي' },
  { name: 'وسام الخدمة المتميزة', emoji: '⭐', points: 30, desc: 'للأداء المتميز المستمر' },
  { name: 'وسام الشجاعة', emoji: '🛡️', points: 40, desc: 'لمن واجه الخطر بثبات' },
];
const medals = (g) => {
  if (!g.records.medals.length) DEFAULT_MEDALS.forEach((m) => g.records.medals.push({ id: g.records.medals.length + 1, ...m }));
  return g.records.medals;
};

module.exports = category('award', 'الأوسمة والنقاط والمكافآت', [
  cmd('create', 'إنشاء وسام جديد', [o.str('name', 'اسم الوسام', true), o.str('emoji', 'الإيموجي'), o.int('points', 'نقاط الوسام', false, { min_value: 0, max_value: 500 }), o.str('desc', 'الوصف')], 'command', async (c) => {
    const ms = medals(c.g);
    if (ms.some((m) => m.name === c.str('name'))) return c.err('الوسام موجود.');
    ms.push({ id: c.nextId('medal') + 100, name: c.str('name'), emoji: c.str('emoji') || '🎖️', points: c.int('points') ?? 10, desc: c.str('desc') || '' }); c.save();
    return c.ok(`تم إنشاء وسام **${c.str('name')}**.`);
  }),
  cmd('list', 'قائمة الأوسمة المتاحة', [], 'any', async (c) => c.info('🎖️ الأوسمة', list(medals(c.g), (m) => `${m.emoji} **${m.name}** — ${m.points} نقطة\n└ ${m.desc || '—'}`, 25), null, { color: COLORS.gold })),
  cmd('delete', 'حذف وسام', [o.str('medal', 'اسم الوسام', true)], 'command', async (c) => {
    const ms = medals(c.g); const i = ms.findIndex((m) => m.name === c.str('medal'));
    if (i < 0) return c.err('وسام غير موجود.'); ms.splice(i, 1); c.save(); return c.ok('تم حذف الوسام.');
  }),
  cmd('give', 'منح وسام لمنسوب', [o.user('member', 'العضو', true), o.str('medal', 'اسم الوسام', true), o.str('reason', 'السبب')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const m = medals(c.g).find((x) => x.name === c.str('medal')); if (!m) return c.err('وسام غير موجود. شاهد `/award list`.');
    if (t.rec.medals.some((x) => x.name === m.name)) return c.err('العضو يحمل هذا الوسام مسبقاً.');
    t.rec.medals.push({ name: m.name, by: c.uid, at: Date.now(), reason: c.str('reason') || '' }); t.rec.points += m.points;
    addHistory(t.rec, 'medal', `وسام ${m.name}${c.str('reason') ? ' — ' + c.str('reason') : ''}`, c.uid); c.save();
    const e = embed({ title: `${m.emoji} تكريم`, color: COLORS.gold, fields: [['المكرَّم', `${t.user}`, true], ['الوسام', m.name, true], ['النقاط', `+${m.points}`, true], ['السبب', c.str('reason') || '—']] });
    await sendTo(c.guild, c.g, t.rec.sector, 'rewards', { content: `${t.user}`, embeds: [e] });
    await dm(t.user, { embeds: [e] });
    return c.ok(`تم منح ${t.user} وسام **${m.name}**.`);
  }),
  cmd('revoke', 'سحب وسام من منسوب', [o.user('member', 'العضو', true), o.str('medal', 'اسم الوسام', true)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const i = t.rec.medals.findIndex((x) => x.name === c.str('medal')); if (i < 0) return c.err('لا يحمل هذا الوسام.');
    const m = medals(c.g).find((x) => x.name === c.str('medal')); if (m) t.rec.points -= m.points;
    t.rec.medals.splice(i, 1); addHistory(t.rec, 'medal', `سحب وسام ${c.str('medal')}`, c.uid); c.save(); return c.ok('تم سحب الوسام.');
  }),
  cmd('medals', 'أوسمة منسوب', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'viewer', async (c) => {
    const id = c.user('member')?.id || c.uid; const r = c.g.members[id]; if (!r) return c.err('غير مسجل.');
    return c.info(`🎖️ أوسمة <@${id}>`, list(r.medals, (m) => `• **${m.name}** — ${ts(m.at, 'd')}${m.reason ? `\n└ ${m.reason}` : ''}`, 15), null, { color: COLORS.gold });
  }),
  cmd('add-points', 'إضافة نقاط لمنسوب', [o.user('member', 'العضو', true), o.int('points', 'النقاط', true, { min_value: 1, max_value: 1000 }), o.str('reason', 'السبب')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    t.rec.points += c.int('points'); addHistory(t.rec, 'points', `+${c.int('points')} نقطة${c.str('reason') ? ' — ' + c.str('reason') : ''}`, c.uid); c.save();
    return c.ok(`أُضيفت ${c.int('points')} نقطة لـ ${t.user} (الرصيد: ${t.rec.points}).`);
  }),
  cmd('remove-points', 'خصم نقاط من منسوب', [o.user('member', 'العضو', true), o.int('points', 'النقاط', true, { min_value: 1, max_value: 1000 }), o.str('reason', 'السبب')], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    t.rec.points -= c.int('points'); addHistory(t.rec, 'points', `-${c.int('points')} نقطة${c.str('reason') ? ' — ' + c.str('reason') : ''}`, c.uid); c.save();
    return c.ok(`خُصمت ${c.int('points')} نقطة من ${t.user} (الرصيد: ${t.rec.points}).`);
  }),
  cmd('points', 'رصيد النقاط', [o.user('member', 'العضو (اتركه فارغاً لنفسك)')], 'viewer', async (c) => {
    const id = c.user('member')?.id || c.uid; const r = c.g.members[id]; if (!r) return c.err('غير مسجل.');
    return c.info('⭐ النقاط', `<@${id}> — **${r.points}** نقطة`);
  }),
  cmd('top', 'أعلى المنسوبين نقاطاً', [o.sector()], 'viewer', async (c) => {
    const s = c.str('sector') ? c.sector() : null;
    const rows = Object.values(c.g.members).filter((m) => !s || m.sector === s.id).sort((a, b) => b.points - a.points).slice(0, 10);
    const md = ['🥇', '🥈', '🥉'];
    return c.info('🏆 لوحة النقاط', list(rows, (m, i) => `${md[i] || `**${i + 1}.**`} <@${m.id}> — ${RANKS[m.rank].name} — **${m.points}**`, 10), null, { color: COLORS.gold });
  }),
  cmd('month', 'إعلان ضابط/فرد الشهر', [o.user('member', 'العضو', true), o.str('reason', 'سبب الاختيار', true)], 'command', async (c) => {
    const t = await c.target(); if (!t) return;
    const role = c.guild.roles.cache.get(c.g.config.roles.medal_2); if (role && t.gm) await t.gm.roles.add(role).catch(() => {});
    t.rec.points += 30; addHistory(t.rec, 'medal', `ضابط الشهر — ${c.str('reason')}`, c.uid); c.save();
    const e = embed({ title: '🏆 المنسوب المتميز لهذا الشهر', color: COLORS.gold, thumb: t.user.displayAvatarURL(), fields: [['المكرَّم', `${t.user}`, true], ['القطاع', c.g.sectors[t.rec.sector]?.name ?? '—', true], ['السبب', c.str('reason')]] });
    await sendTo(c.guild, c.g, t.rec.sector, 'rewards', { content: `${t.user}`, embeds: [e] });
    const honor = c.g.config.channels.honor && c.guild.channels.cache.get(c.g.config.channels.honor); if (honor) await honor.send({ embeds: [e] }).catch(() => {});
    return c.ok(`تم إعلان ${t.user} منسوب الشهر (+30 نقطة).`);
  }),
  cmd('bonus', 'مكافأة نقاط لكل من على رأس العمل في قطاع', [o.sector(true), o.int('points', 'النقاط', true, { min_value: 1, max_value: 100 }), o.str('reason', 'السبب')], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('هذا ليس قطاعك.');
    const ids = Object.entries(c.g.duty).filter(([, d]) => d.sector === s.id).map(([id]) => id);
    ids.forEach((id) => { const r = c.g.members[id]; if (r) { r.points += c.int('points'); addHistory(r, 'points', `مكافأة +${c.int('points')}${c.str('reason') ? ' — ' + c.str('reason') : ''}`, c.uid); } });
    c.save();
    return c.ok(ids.length ? `مُنح ${ids.length} منسوب على رأس العمل ${c.int('points')} نقطة.` : 'لا يوجد أحد على رأس العمل في القطاع حالياً.');
  }),
]);
