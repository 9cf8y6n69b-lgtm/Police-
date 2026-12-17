const { cmd, category, o } = require('../framework');
const { embed, list, fmtDur, weekKey, COLORS } = require('../util');
const { RANKS } = require('../ranks');
const { STATUS } = require('../views');

const active = (g) => Object.values(g.members).filter((m) => m.status !== 'discharged');
const bar = (v, max, n = 10) => '█'.repeat(Math.round((v / Math.max(1, max)) * n)).padEnd(n, '░');

module.exports = category('stats', 'إحصائيات وتقارير عامة', [
  cmd('overview', 'نظرة عامة على كل القطاعات', [], 'officer', async (c) => {
    const wk = weekKey(); const mem = active(c.g);
    const rows = Object.values(c.g.sectors).map((s) => { const m = mem.filter((x) => x.sector === s.id); return `${s.emoji} **${s.name}** — ${m.length} منسوب — ${Object.values(c.g.duty).filter((d) => d.sector === s.id).length} على رأس العمل — ${fmtDur(m.reduce((n, x) => n + (x.weekly[wk] || 0), 0))} هذا الأسبوع`; });
    return c.info('📊 نظرة عامة', rows.join('\n') || 'لا توجد قطاعات.', [['إجمالي المنسوبين', String(mem.length), true], ['على رأس العمل', String(Object.keys(c.g.duty).length), true], ['القضايا المفتوحة', String(c.g.records.cases.filter((x) => x.status === 'open').length), true]]);
  }),
  cmd('sector', 'مقارنة القطاعات بالأرقام', [], 'officer', async (c) => {
    const mem = active(c.g); const max = Math.max(1, ...Object.values(c.g.sectors).map((s) => mem.filter((x) => x.sector === s.id).length));
    return c.info('🏛️ حجم القطاعات', Object.values(c.g.sectors).map((s) => { const n = mem.filter((x) => x.sector === s.id).length; return `${s.emoji} ${s.name}\n\`${bar(n, max)}\` ${n}`; }).join('\n\n'));
  }),
  cmd('ranks', 'توزيع الرتب', [o.sector()], 'officer', async (c) => {
    const s = c.str('sector') ? c.sector() : null; const mem = active(c.g).filter((m) => !s || m.sector === s.id); const max = Math.max(1, ...RANKS.map((r) => mem.filter((m) => m.rank === r.i).length));
    return c.info(`🎖️ توزيع الرتب${s ? ' — ' + s.name : ''}`, RANKS.map((r) => { const n = mem.filter((m) => m.rank === r.i).length; return `${r.name.padEnd(10, ' ')} \`${bar(n, max, 8)}\` ${n}`; }).join('\n'));
  }),
  cmd('discipline', 'ملخص الانضباط', [], 'leader', async (c) => {
    const mem = active(c.g);
    return c.info('⚖️ ملخص الانضباط', null, [['إجمالي الإنذارات', String(mem.reduce((n, m) => n + m.warnings.length, 0)), true], ['موقوفون', String(mem.filter((m) => m.status === 'suspended').length), true], ['تحت التجربة', String(mem.filter((m) => m.status === 'probation').length), true],
      ['الأكثر إنذارات', list([...mem].sort((a, b) => b.warnings.length - a.warnings.length).filter((m) => m.warnings.length).slice(0, 5), (m) => `<@${m.id}> — ${m.warnings.length}`, 5), false], ['تظلمات معلّقة', String(c.g.records.appeals.filter((a) => a.status === 'pending').length), true]], { color: COLORS.orange });
  }),
  cmd('activity', 'توزيع الحالات والنشاط', [], 'officer', async (c) => {
    const by = {}; Object.values(c.g.members).forEach((m) => { by[m.status] = (by[m.status] || 0) + 1; });
    return c.info('📈 النشاط', Object.entries(by).map(([k, v]) => `${STATUS[k] || k}: **${v}**`).join('\n') || '—', [['تقارير هذا الأسبوع', String(c.g.records.reports.filter((r) => Date.now() - r.at < 6048e5).length), true], ['بلاغات مفتوحة', String(c.g.records.calls.filter((x) => x.status !== 'closed').length), true]]);
  }),
  cmd('growth', 'الانضمامات خلال آخر 30 يوماً', [], 'officer', async (c) => {
    const lim = Date.now() - 30 * 864e5; const rows = active(c.g).filter((m) => m.joined > lim);
    return c.info(`🌱 انضمامات 30 يوماً (${rows.length})`, Object.values(c.g.sectors).map((s) => `${s.emoji} ${s.name}: **${rows.filter((m) => m.sector === s.id).length}**`).join('\n'));
  }),
]);
