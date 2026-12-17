const { cmd, category, o } = require('../framework');
const { applyRank } = require('../actions');
const { embed, list, ts, fmtDur, COLORS } = require('../util');
const { RANKS, CANDIDATE } = require('../ranks');

const LEADER_TOP = 4; // القادة (غير القيادة العليا) لا يرقّون فوق عقيد

// متطلبات الوصول لرتبة (target) — افتراضية أو مخصصة
function reqFor(g, target) {
  const custom = g.rankReq[target];
  if (custom) return custom;
  const d = 17 - target;
  return { days: Math.max(3, d * 2), hours: Math.round(d * 1.5), points: d * 5 };
}
function checkEligible(g, rec) {
  const target = rec.rank - 1;
  if (target < 0) return { ok: false, lines: ['وصل لأعلى رتبة.'], target };
  const rq = reqFor(g, target);
  const days = Math.floor((Date.now() - rec.rankSince) / 864e5);
  const hours = rec.dutyMs / 36e5;
  const lines = [
    `${days >= rq.days ? '✅' : '❌'} المدة في الرتبة: ${days}/${rq.days} يوم`,
    `${hours >= rq.hours ? '✅' : '❌'} ساعات الدوام: ${hours.toFixed(1)}/${rq.hours} ساعة`,
    `${rec.points >= rq.points ? '✅' : '❌'} النقاط: ${rec.points}/${rq.points}`,
    `${rec.warnings.length === 0 ? '✅' : '❌'} بدون إنذارات: ${rec.warnings.length}`,
    `${rec.status === 'active' ? '✅' : '❌'} الحالة نشطة`,
  ];
  return { ok: !lines.some((l) => l.startsWith('❌')), lines, target };
}

async function move(c, kind) {
  const t = await c.target('member', { manage: true }); if (!t) return;
  if (['discharged', 'retired'].includes(t.rec.status)) return c.err('لا يمكن تغيير رتبة عضو غير فعّال.');
  let n;
  if (kind === 'set') n = c.int('rank');
  else n = t.rec.rank + (kind === 'promote' ? -1 : 1);
  if (n < 0 || n > CANDIDATE) return c.err(kind === 'promote' ? 'العضو في أعلى رتبة.' : 'العضو في أدنى رتبة.');
  if (n === t.rec.rank) return c.err('العضو بهذه الرتبة بالفعل.');
  if (!c.isCommand() && n < LEADER_TOP) return c.err(`الرتب من الفريق أول حتى ${RANKS[LEADER_TOP - 1].name} تُمنح من القيادة العليا فقط.`);
  if (!c.isCommand() && t.rec.rank < LEADER_TOP) return c.err('لا تملك صلاحية تعديل رتبة بهذا المستوى.');
  await c.defer();
  const res = await applyRank({ guild: c.guild, g: c.g, gm: t.gm, rec: t.rec, newRank: n, reason: c.str('reason'), by: c.uid, kind });
  c.save();
  return c.ok(`${kind === 'promote' ? '🎖️ تمت ترقية' : kind === 'demote' ? '🔻 تم تخفيض' : '🔁 تم ضبط رتبة'} ${t.user} إلى **${RANKS[n].name}**.${res.errors.length ? '\n⚠️ ' + res.errors[0] : ''}`);
}

module.exports = category('rank', 'نظام الرتب الموحد: ترقية وتخفيض ومتطلبات', [
  cmd('promote', 'ترقية عضو رتبة واحدة', [o.user('member', 'العضو', true), o.str('reason', 'السبب')], 'leader', (c) => move(c, 'promote')),
  cmd('demote', 'تخفيض عضو رتبة واحدة', [o.user('member', 'العضو', true), o.str('reason', 'السبب')], 'leader', (c) => move(c, 'demote')),
  cmd('set', 'ضبط رتبة عضو مباشرة', [o.user('member', 'العضو', true), o.rank('rank', 'الرتبة', true), o.str('reason', 'السبب')], 'leader', (c) => move(c, 'set')),
  cmd('ladder', 'سلم الرتب الموحد مع عدد المنسوبين', [o.sector()], 'any', async (c) => {
    const s = c.sector();
    const mem = Object.values(c.g.members).filter((m) => m.status !== 'discharged' && (!s || m.sector === s.id));
    return c.info(`🎖️ سلم الرتب${s ? ' — ' + s.name : ''}`, RANKS.map((r) => `\`${String(r.i + 1).padStart(2, '0')}\` ${r.role} — **${mem.filter((m) => m.rank === r.i).length}**`).join('\n'));
  }),
  cmd('info', 'تفاصيل رتبة ومتطلباتها', [o.rank('rank', 'الرتبة', true)], 'any', async (c) => {
    const i = c.int('rank'); const r = RANKS[i]; const rq = reqFor(c.g, i);
    const holders = Object.values(c.g.members).filter((m) => m.rank === i && m.status !== 'discharged');
    return c.info(`${r.role}`, `الفئة: **${r.tier}**`, [
      ['متطلبات الوصول', `${rq.days} يوم في الرتبة السابقة\n${rq.hours} ساعة دوام\n${rq.points} نقطة`, true],
      ['عدد الحاملين', String(holders.length), true],
      ['الحاملون', list(holders, (m) => `<@${m.id}>`, 10), false],
    ], { color: r.color });
  }),
  cmd('eligible', 'هل العضو مؤهل للترقية القادمة؟', [o.user('member', 'العضو', true)], 'officer', async (c) => {
    const t = await c.target(); if (!t) return;
    const r = checkEligible(c.g, t.rec);
    return c.info(`${r.ok ? '✅ مؤهل' : '⏳ غير مؤهل بعد'} — ${t.user.username}`, r.lines.join('\n'), [['الرتبة القادمة', r.target >= 0 ? RANKS[r.target].name : '—', true]], { color: r.ok ? COLORS.green : COLORS.orange });
  }),
  cmd('req-set', 'ضبط متطلبات الوصول لرتبة', [o.rank('rank', 'الرتبة المستهدفة', true), o.int('days', 'الأيام في الرتبة السابقة', true), o.int('hours', 'ساعات الدوام', true), o.int('points', 'النقاط', true)], 'command', async (c) => {
    c.g.rankReq[c.int('rank')] = { days: c.int('days'), hours: c.int('hours'), points: c.int('points') }; c.save();
    return c.ok(`تم ضبط متطلبات **${RANKS[c.int('rank')].name}**.`);
  }),
  cmd('req-view', 'عرض متطلبات كل الرتب', [], 'any', async (c) => {
    return c.info('📋 متطلبات الترقية', RANKS.slice(0, 17).map((r) => { const q = reqFor(c.g, r.i); return `**${r.name}**: ${q.days}ي • ${q.hours}س • ${q.points}ن${c.g.rankReq[r.i] ? ' ✎' : ''}`; }).join('\n'));
  }),
  cmd('count', 'عدد المنسوبين لكل فئة', [o.sector()], 'any', async (c) => {
    const s = c.sector();
    const mem = Object.values(c.g.members).filter((m) => m.status !== 'discharged' && (!s || m.sector === s.id));
    const tiers = {}; mem.forEach((m) => { const t = RANKS[m.rank].tier; tiers[t] = (tiers[t] || 0) + 1; });
    return c.info(`🔢 الفئات${s ? ' — ' + s.name : ''}`, Object.entries(tiers).map(([k, v]) => `**${k}**: ${v}`).join('\n') || 'لا يوجد منسوبون.');
  }),
  cmd('who', 'من يحمل رتبة معينة؟', [o.rank('rank', 'الرتبة', true), o.sector()], 'viewer', async (c) => {
    const s = c.sector('sector') && c.str('sector') ? c.sector() : null;
    const rows = Object.values(c.g.members).filter((m) => m.rank === c.int('rank') && m.status !== 'discharged' && (!s || m.sector === s.id));
    return c.info(`${RANKS[c.int('rank')].name} (${rows.length})`, list(rows, (m) => `<@${m.id}> — ${c.g.sectors[m.sector]?.name ?? '—'}`, 30));
  }),
  cmd('bulk', 'ترقية كل المؤهلين في رتبة معينة دفعة واحدة', [o.rank('rank', 'الرتبة الحالية', true), o.sector(true)], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('هذا ليس قطاعك.');
    const from = c.int('rank');
    if (from - 1 < LEADER_TOP && !c.isCommand()) return c.err('الترقية لهذه الرتب من صلاحية القيادة العليا.');
    await c.defer();
    const rows = Object.values(c.g.members).filter((m) => m.sector === s.id && m.rank === from && checkEligible(c.g, m).ok).slice(0, 25);
    for (const m of rows) {
      const gm = await c.guild.members.fetch(m.id).catch(() => null);
      await applyRank({ guild: c.guild, g: c.g, gm, rec: m, newRank: from - 1, reason: 'ترقية جماعية للمؤهلين', by: c.uid, kind: 'promote' });
    }
    c.save();
    return c.ok(rows.length ? `تمت ترقية ${rows.length} منسوب إلى **${RANKS[from - 1].name}**:\n${rows.map((m) => `<@${m.id}>`).join(' ')}` : 'لا يوجد مؤهلون في هذه الرتبة حالياً.');
  }),
  cmd('history', 'تاريخ ترقيات عضو', [o.user('member', 'العضو', true)], 'officer', async (c) => {
    const t = await c.target(); if (!t) return;
    const rows = t.rec.history.filter((h) => h.type === 'rank');
    return c.info(`📈 مسيرة ${t.user.username}`, list([...rows].reverse(), (h) => `• ${ts(h.at, 'd')} — ${h.text}`, 15));
  }),
]);
module.exports.checkEligible = checkEligible;
