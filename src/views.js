const { embed, fmtDur, ts, weekKey, COLORS, list } = require('./util');
const { RANKS } = require('./ranks');

const STATUS = {
  active: 'نشط ✅', suspended: 'موقوف ⛔', probation: 'تحت التجربة ⚠️', leave: 'في إجازة 🏖️', retired: 'متقاعد 📤', discharged: 'مفصول ❌',
};

function profileEmbed(g, rec, user, full = false) {
  const s = g.sectors[rec.sector];
  const wk = rec.weekly?.[weekKey()] || 0;
  const rank = RANKS[rec.rank];
  const fields = [
    ['الرتبة', `${rank?.name ?? '—'}\n*${rank?.tier ?? ''}*`, true],
    ['القطاع', s ? `${s.emoji} ${s.name}` : '—', true],
    ['الحالة', STATUS[rec.status] || rec.status, true],
    ['الاسم الكودي', rec.callsign || '—', true],
    ['الرقم العسكري', rec.badge || '—', true],
    ['النقاط', String(rec.points), true],
    ['الدوام', `الإجمالي: ${fmtDur(rec.dutyMs)}\nهذا الأسبوع: ${fmtDur(wk)}`, true],
    ['الإنذارات', String(rec.warnings.length), true],
    ['الأوسمة', rec.medals.length ? rec.medals.map((m) => m.name).join('، ') : '—', true],
    ['الانضمام', ts(rec.joined, 'D'), true],
    ['آخر تغيير رتبة', ts(rec.rankSince, 'D'), true],
  ];
  if (rec.licenses.length) fields.push(['رخص الآليات', rec.licenses.join('، '), true]);
  if (rec.specialties.length) fields.push(['التخصصات', rec.specialties.join('، '), true]);
  if (rec.bio) fields.push(['نبذة', rec.bio, false]);
  if (full && rec.history.length) fields.push(['آخر السجلات', list(rec.history.slice(-5).reverse(), (h) => `• ${h.text}`, 5), false]);
  return embed({
    title: `🪪 ${user?.username ?? rec.id}`, color: s?.color ?? COLORS.main,
    thumb: user?.displayAvatarURL?.(), fields,
  });
}

module.exports = { profileEmbed, STATUS };
