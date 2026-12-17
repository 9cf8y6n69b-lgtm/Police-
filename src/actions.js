const { sendTo, syncRoles, addHistory } = require('./core');
const { embed, COLORS, weekKey, fmtDur, ts } = require('./util');
const { RANKS } = require('./ranks');
const { STATUS } = require('./views');

const rname = (i) => RANKS[i]?.name ?? '—';

async function dm(user, payload) { try { await user.send(payload); return true; } catch { return false; } }

async function applyRank({ guild, g, gm, rec, newRank, reason, by, kind }) {
  const old = rec.rank;
  rec.rank = newRank; rec.rankSince = Date.now();
  addHistory(rec, 'rank', `${kind === 'promote' ? 'ترقية' : kind === 'demote' ? 'تخفيض' : 'تعديل رتبة'}: ${rname(old)} ← ${rname(newRank)}${reason ? ' — ' + reason : ''}`, by);
  const res = await syncRoles(guild, gm, rec, g);
  const e = embed({
    title: kind === 'promote' ? '🎖️ ترقية' : kind === 'demote' ? '🔻 تخفيض رتبة' : '🔁 تعديل رتبة',
    color: kind === 'promote' ? COLORS.green : kind === 'demote' ? COLORS.red : COLORS.gold,
    fields: [['العضو', `<@${rec.id}>`, true], ['من', rname(old), true], ['إلى', rname(newRank), true], ['السبب', reason || '—', false], ['بواسطة', by ? `<@${by}>` : '—', true]],
  });
  await sendTo(guild, g, rec.sector, 'promotions', { content: `<@${rec.id}>`, embeds: [e] });
  if (gm) await dm(gm.user, { embeds: [e] });
  return res;
}

async function changeStatus({ guild, g, gm, rec, status, reason, by, title }) {
  const old = rec.status;
  rec.status = status;
  addHistory(rec, 'status', `${title || 'تغيير حالة'}: ${STATUS[old] || old} ← ${STATUS[status] || status}${reason ? ' — ' + reason : ''}`, by);
  const res = await syncRoles(guild, gm, rec, g);
  const e = embed({
    title: `⚖️ ${title || 'تغيير حالة'}`, color: ['suspended', 'discharged'].includes(status) ? COLORS.red : COLORS.orange,
    fields: [['العضو', `<@${rec.id}>`, true], ['الحالة الجديدة', STATUS[status] || status, true], ['السبب', reason || '—', false], ['بواسطة', by ? `<@${by}>` : '—', true]],
  });
  await sendTo(guild, g, rec.sector, 'discipline', { embeds: [e] });
  if (gm) await dm(gm.user, { embeds: [e] });
  return res;
}

// ---- الدوام ----
function dutyStart(g, rec) {
  if (g.duty[rec.id]) return false;
  g.duty[rec.id] = { start: Date.now(), sector: rec.sector, breakStart: null, breakMs: 0 };
  return true;
}
function dutyElapsed(d, now = Date.now()) {
  return Math.max(0, now - d.start - d.breakMs - (d.breakStart ? now - d.breakStart : 0));
}
function dutyEnd(g, rec, now = Date.now()) {
  const d = g.duty[rec.id];
  if (!d) return null;
  const ms = dutyElapsed(d, now);
  rec.dutyMs += ms;
  const wk = weekKey(now);
  rec.weekly[wk] = (rec.weekly[wk] || 0) + ms;
  rec.sessions.push({ s: d.start, e: now, ms });
  if (rec.sessions.length > 50) rec.sessions.shift();
  delete g.duty[rec.id];
  return { ms, start: d.start };
}

module.exports = { applyRank, changeStatus, dutyStart, dutyEnd, dutyElapsed, dm, rname };

// ---- مسارات الدوام (تُستخدم من الأوامر ومن الأزرار) ----
async function startDutyFlow({ guild, g, rec, user }) {
  if (!rec) return { ok: false, text: 'أنت غير مسجل في نظام القطاعات.' };
  if (['suspended', 'discharged', 'retired', 'leave'].includes(rec.status)) return { ok: false, text: `لا يمكنك الدوام وحالتك: ${STATUS[rec.status]}.` };
  const s = g.sectors[rec.sector];
  if (s?.locked) return { ok: false, text: 'القطاع مقفل حالياً.' };
  if (!dutyStart(g, rec)) return { ok: false, text: 'أنت على رأس العمل بالفعل.' };
  await sendTo(guild, g, rec.sector, 'login', { embeds: [embed({ title: '🟢 تسجيل دخول', color: COLORS.green, fields: [['المنسوب', `<@${rec.id}>`, true], ['الرتبة', rname(rec.rank), true], ['الوقت', ts(Date.now(), 'T'), true]] })] });
  return { ok: true, text: 'تم تسجيل دخولك. بالتوفيق في الخدمة! 🫡' };
}
async function endDutyFlow({ guild, g, rec }) {
  if (!rec || !g.duty[rec.id]) return { ok: false, text: 'أنت لست على رأس العمل.' };
  const r = dutyEnd(g, rec);
  const e = embed({ title: '🔴 تسجيل خروج', color: COLORS.red, fields: [['المنسوب', `<@${rec.id}>`, true], ['مدة الدوام', fmtDur(r.ms), true], ['إجمالي الأسبوع', fmtDur(rec.weekly[weekKey()] || 0), true]] });
  await sendTo(guild, g, rec.sector, 'logout', { embeds: [e] });
  await sendTo(guild, g, rec.sector, 'duty', { embeds: [e] });
  return { ok: true, text: `تم تسجيل خروجك. مدة الدوام: **${fmtDur(r.ms)}**.`, ms: r.ms };
}
function breakFlow(g, rec) {
  const d = rec && g.duty[rec.id];
  if (!d) return { ok: false, text: 'أنت لست على رأس العمل.' };
  if (d.breakStart) return { ok: false, text: 'أنت في استراحة بالفعل.' };
  d.breakStart = Date.now();
  return { ok: true, text: 'بدأت الاستراحة ☕ — لن تُحتسب من الدوام.' };
}
function resumeFlow(g, rec) {
  const d = rec && g.duty[rec.id];
  if (!d) return { ok: false, text: 'أنت لست على رأس العمل.' };
  if (!d.breakStart) return { ok: false, text: 'أنت لست في استراحة.' };
  d.breakMs += Date.now() - d.breakStart; d.breakStart = null;
  return { ok: true, text: 'عدت للخدمة ▶️' };
}
module.exports.startDutyFlow = startDutyFlow;
module.exports.endDutyFlow = endDutyFlow;
module.exports.breakFlow = breakFlow;
module.exports.resumeFlow = resumeFlow;
