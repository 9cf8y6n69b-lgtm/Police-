const { cmd, category, o } = require('../framework');
const { sendTo } = require('../core');
const { embed, list, ts, rel, fmtDur, COLORS, clip } = require('../util');
const { RANKS } = require('../ranks');
const T = require('../texts');
const { dutyElapsed } = require('../actions');

const STATUSES = [['10-8 متاح', '🟢 10-8 متاح'], ['10-6 مشغول', '🟠 10-6 مشغول'], ['10-23 في الموقع', '📍 10-23 في الموقع'], ['10-80 مطاردة', '🚨 10-80 مطاردة'], ['10-7 خارج الخدمة', '⚫ 10-7 خارج الخدمة']];
const PRI = [['كود 1 - عادي', 1], ['كود 2 - عاجل', 2], ['كود 3 - طارئ', 3]];
const pingTag = (c, sid) => (c.g.sectors[sid]?.roles?.tag ? `<@&${c.g.sectors[sid].roles.tag}>` : '');
const needDuty = async (c) => { if (!c.g.duty[c.uid]) { await c.err('سجّل دخولك للخدمة أولاً بـ `/duty start`.'); return false; } return true; };

module.exports = category('ops', 'غرفة العمليات: بلاغات ولاسلكي ومطاردات ونقاط تفتيش', [
  cmd('status', 'تحديث حالتك اللاسلكية', [o.choice('code', 'الحالة', true, STATUSES.map(([v, n]) => [n, v]))], 'member', async (c) => {
    if (!(await needDuty(c))) return;
    const rec = c.me(); rec.mood = c.str('code'); c.save(); return c.ok(`حالتك الآن: **${STATUSES.find((s) => s[0] === rec.mood)[1]}**`);
  }),
  cmd('units', 'الوحدات المتاحة وحالاتها', [o.sector()], 'viewer', async (c) => {
    const s = c.str('sector') ? c.sector() : c.sector();
    const rows = Object.entries(c.g.duty).filter(([, d]) => !s || d.sector === s.id);
    return c.info(`📡 الوحدات (${rows.length})`, list(rows, ([id, d]) => { const m = c.g.members[id]; return `${m?.callsign ? `\`${m.callsign}\`` : ''} <@${id}> — ${RANKS[m?.rank ?? 17].name} — ${m?.mood ? STATUSES.find((x) => x[0] === m.mood)?.[1] : '🟢 متاح'} — ${fmtDur(dutyElapsed(d))}`; }, 25), null, { color: s?.color });
  }),
  cmd('dispatch', 'إنشاء بلاغ/نداء عمليات جديد', [o.str('description', 'وصف البلاغ', true), o.str('location', 'الموقع', true), o.int('priority', 'الأولوية', false, { choices: PRI.map(([name, value]) => ({ name, value })) }), o.sector()], 'member', async (c) => {
    const s = c.str('sector') ? c.sector() : c.sector(); if (!s) return c.err('حدد قطاعاً.');
    const call = { id: c.nextId('call'), sector: s.id, desc: clip(c.str('description'), 400), loc: clip(c.str('location'), 100), priority: c.int('priority') || 1, by: c.uid, at: Date.now(), status: 'open', units: [] };
    c.g.records.calls.push(call); c.save();
    const col = [0, COLORS.blue, COLORS.orange, COLORS.red][call.priority];
    await sendTo(c.guild, c.g, s.id, 'ops', { content: call.priority >= 2 ? pingTag(c, s.id) : undefined, embeds: [embed({ title: `📟 بلاغ #${call.id} — كود ${call.priority}`, color: col, fields: [['الوصف', call.desc], ['الموقع', call.loc, true], ['المُبلِّغ', `<@${c.uid}>`, true]] })] });
    return c.ok(`تم إنشاء البلاغ **#${call.id}**. للاستجابة: \`/ops respond id:${call.id}\``);
  }),
  cmd('calls', 'البلاغات المفتوحة', [o.sector()], 'viewer', async (c) => {
    const s = c.str('sector') ? c.sector() : c.sector();
    const rows = c.g.records.calls.filter((x) => x.status !== 'closed' && (!s || x.sector === s.id));
    return c.info(`📟 بلاغات مفتوحة (${rows.length})`, list(rows, (x) => `**#${x.id}** كود ${x.priority} — ${x.desc.slice(0, 50)} — 📍${x.loc} — وحدات: ${x.units.length}`, 15));
  }),
  cmd('respond', 'الاستجابة لبلاغ', [o.int('id', 'رقم البلاغ', true)], 'member', async (c) => {
    if (!(await needDuty(c))) return;
    const call = c.g.records.calls.find((x) => x.id === c.int('id') && x.status !== 'closed'); if (!call) return c.err('بلاغ غير موجود أو مغلق.');
    if (!call.units.includes(c.uid)) call.units.push(c.uid); call.status = 'responding'; c.me().mood = '10-23 في الموقع'; c.save();
    await sendTo(c.guild, c.g, call.sector, 'ops', { embeds: [embed({ title: `🚓 استجابة للبلاغ #${call.id}`, color: COLORS.green, desc: `<@${c.uid}> في الطريق • الوحدات: ${call.units.length}` })] });
    return c.ok(`أنت الآن مسجّل على البلاغ #${call.id}.`);
  }),
  cmd('clear', 'إغلاق بلاغ بنتيجة', [o.int('id', 'رقم البلاغ', true), o.str('result', 'النتيجة', true)], 'member', async (c) => {
    const call = c.g.records.calls.find((x) => x.id === c.int('id') && x.status !== 'closed'); if (!call) return c.err('بلاغ غير موجود أو مغلق.');
    if (!call.units.includes(c.uid) && !c.isOfficer()) return c.err('لست من وحدات البلاغ.');
    call.status = 'closed'; call.result = clip(c.str('result'), 300); call.closed = Date.now(); c.save();
    await sendTo(c.guild, c.g, call.sector, 'ops', { embeds: [embed({ title: `✅ إغلاق البلاغ #${call.id}`, color: COLORS.gray, fields: [['النتيجة', call.result], ['المدة', fmtDur(call.closed - call.at), true]] })] });
    return c.ok(`تم إغلاق البلاغ #${call.id}.`);
  }),
  cmd('backup', 'طلب دعم عاجل (10-32)', [o.str('location', 'الموقع', true), o.str('reason', 'السبب', true)], 'member', async (c) => {
    if (!(await needDuty(c))) return;
    const rec = c.me(); const e = embed({ title: '🆘 طلب دعم عاجل — 10-32', color: COLORS.red, fields: [['الوحدة', `<@${c.uid}> ${rec.callsign ? `\`${rec.callsign}\`` : ''}`, true], ['الموقع', c.str('location'), true], ['السبب', clip(c.str('reason'), 400)]] });
    await sendTo(c.guild, c.g, rec.sector, 'ops', { content: pingTag(c, rec.sector), embeds: [e] });
    const ch = c.g.config.channels.backup && c.guild.channels.cache.get(c.g.config.channels.backup);
    if (ch) await ch.send({ content: Object.values(c.g.sectors).map((s) => pingTag(c, s.id)).filter(Boolean).join(' '), embeds: [e] }).catch(() => {});
    return c.ok('أُرسل طلب الدعم لكل الوحدات.');
  }),
  cmd('pursuit', 'إعلان مطاردة (10-80)', [o.str('target', 'وصف المركبة/المطلوب', true), o.str('location', 'الموقع الحالي', true), o.str('direction', 'اتجاه السير')], 'member', async (c) => {
    if (!(await needDuty(c))) return;
    const rec = c.me(); if (c.g.records.pursuits.some((p) => p.sector === rec.sector && !p.ended)) return c.err('توجد مطاردة نشطة في قطاعك. انضم عبر اللاسلكي أو أنهِها بـ `/ops endpursuit`.');
    const p = { id: c.nextId('pursuit'), sector: rec.sector, by: c.uid, target: clip(c.str('target'), 150), at: Date.now(), ended: false }; c.g.records.pursuits.push(p); rec.mood = '10-80 مطاردة'; c.save();
    await sendTo(c.guild, c.g, rec.sector, 'ops', { content: pingTag(c, rec.sector), embeds: [embed({ title: `🚨 مطاردة نشطة #${p.id} — 10-80`, color: COLORS.red, fields: [['المطلوب', p.target], ['الموقع', c.str('location'), true], ['الاتجاه', c.str('direction') || '—', true], ['القائد', `<@${c.uid}>`, true]] })] });
    return c.ok(`تم إعلان المطاردة #${p.id}. أخلوا القناة اللاسلكية!`);
  }),
  cmd('endpursuit', 'إنهاء المطاردة الحالية', [o.str('result', 'النتيجة', true)], 'member', async (c) => {
    const rec = c.me(); const p = c.g.records.pursuits.find((x) => x.sector === rec.sector && !x.ended); if (!p) return c.err('لا توجد مطاردة نشطة.');
    p.ended = true; p.result = clip(c.str('result'), 200); p.endedAt = Date.now(); c.save();
    await sendTo(c.guild, c.g, rec.sector, 'ops', { embeds: [embed({ title: `🏁 انتهاء المطاردة #${p.id}`, color: COLORS.gray, fields: [['النتيجة', p.result], ['المدة', fmtDur(p.endedAt - p.at), true], ['أنهاها', `<@${c.uid}>`, true]] })] });
    return c.ok('تم إنهاء المطاردة وعادت القناة للوضع الطبيعي.');
  }),
  cmd('roadblock', 'إعلان حاجز طريق', [o.str('location', 'موقع الحاجز', true), o.str('reason', 'السبب', true)], 'officer', async (c) => {
    const rec = c.me() || { sector: c.sector()?.id }; if (!rec.sector) return c.err('حدد قطاعاً.');
    await sendTo(c.guild, c.g, rec.sector, 'ops', { content: pingTag(c, rec.sector), embeds: [embed({ title: '🚧 حاجز طريق', color: COLORS.orange, fields: [['الموقع', c.str('location'), true], ['السبب', c.str('reason'), true], ['المسؤول', `<@${c.uid}>`, true]] })] });
    return c.ok('تم إعلان الحاجز.');
  }),
  cmd('code', 'معنى كود لاسلكي', [o.str('code', 'الكود مثل 10-32', true)], 'any', async (c) => {
    const q = c.str('code').trim(); const hit = T.codes.find(([k]) => k === q || k.replace(/\s/g, '') === q.replace(/\s/g, ''));
    return hit ? c.info(`📻 ${hit[0]}`, hit[1]) : c.err('كود غير موجود. شاهد `/ops codes`.');
  }),
  cmd('codes', 'قائمة الأكواد اللاسلكية', [], 'any', async (c) => c.info('📻 الأكواد اللاسلكية', T.codes.map(([a, b]) => `**${a}** — ${b}`).join('\n'))),
  cmd('checkpoint-open', 'فتح نقطة تفتيش', [o.str('name', 'اسم النقطة', true), o.str('location', 'الموقع', true), o.str('notes', 'تعليمات')], 'officer', async (c) => {
    const rec = c.me(); const sid = rec?.sector || c.sector()?.id; if (!sid) return c.err('حدد قطاعاً.');
    const cp = { id: c.nextId('checkpoint'), sector: sid, name: clip(c.str('name'), 60), loc: clip(c.str('location'), 100), notes: clip(c.str('notes') || '', 200), by: c.uid, at: Date.now(), open: true };
    c.g.records.checkpoints.push(cp); c.save();
    await sendTo(c.guild, c.g, sid, 'checkpoints', { embeds: [embed({ title: `🚧 فتح نقطة تفتيش #${cp.id}`, color: COLORS.orange, fields: [['الاسم', cp.name, true], ['الموقع', cp.loc, true], ['المسؤول', `<@${c.uid}>`, true], ['تعليمات', cp.notes || '—']] })] });
    return c.ok(`فُتحت نقطة التفتيش **#${cp.id}**.`);
  }),
  cmd('checkpoint-close', 'إغلاق نقطة تفتيش', [o.int('id', 'رقم النقطة', true)], 'officer', async (c) => {
    const cp = c.g.records.checkpoints.find((x) => x.id === c.int('id') && x.open); if (!cp) return c.err('نقطة غير موجودة أو مغلقة.');
    if (!c.isLeader(cp.sector) && cp.by !== c.uid) return c.err('تغلق نقاطك أو نقاط قطاعك فقط.');
    cp.open = false; cp.closed = Date.now(); c.save();
    await sendTo(c.guild, c.g, cp.sector, 'checkpoints', { embeds: [embed({ title: `✅ إغلاق نقطة التفتيش #${cp.id}`, color: COLORS.gray, desc: `${cp.name} — استمرت ${fmtDur(cp.closed - cp.at)}` })] });
    return c.ok(`أُغلقت النقطة #${cp.id}.`);
  }),
  cmd('checkpoints', 'نقاط التفتيش المفتوحة', [o.sector()], 'viewer', async (c) => {
    const s = c.sector(); const rows = c.g.records.checkpoints.filter((x) => x.open && (!s || x.sector === s.id));
    return c.info(`🚧 نقاط مفتوحة (${rows.length})`, list(rows, (x) => `**#${x.id}** ${x.name} — 📍${x.loc} — ${rel(x.at)}`, 15));
  }),
  cmd('patrol-plan', 'نشر خطة دوريات', [o.str('area', 'المنطقة', true), o.str('units', 'الوحدات المكلّفة', true), o.str('time', 'الوقت/المدة', true), o.str('notes', 'ملاحظات')], 'officer', async (c) => {
    const rec = c.me(); const sid = rec?.sector || c.sector()?.id; if (!sid) return c.err('حدد قطاعاً.');
    await sendTo(c.guild, c.g, sid, 'patrolplans', { embeds: [embed({ title: '🗺️ خطة دوريات', color: c.g.sectors[sid]?.color, fields: [['المنطقة', c.str('area'), true], ['الوقت', c.str('time'), true], ['الوحدات', c.str('units')], ['ملاحظات', c.str('notes') || '—'], ['القائد', `<@${c.uid}>`, true]] })] });
    return c.ok('تم نشر الخطة.');
  }),
]);
