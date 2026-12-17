const fs = require('fs');
const path = require('path');
const { cmd, category, o } = require('../framework');
const { embed, list, fmtDur, weekKey, parseColor, hex, COLORS } = require('../util');
const { RANKS } = require('../ranks');
const { STATUS } = require('../views');

const KEYS = [['تعاميم', 'circulars'], ['الشروط', 'conditions'], ['تعليمات', 'instructions'], ['الأكواد اللاسلكية', 'codes'], ['نتائج المقابلات', 'interviewResults'],
  ['المخالفات', 'violations'], ['الإنذارات والتأديب', 'discipline'], ['التظلمات', 'appeals'], ['تسجيل الدخول', 'login'], ['تسجيل الخروج', 'logout'],
  ['سجل الدوام', 'duty'], ['طلبات الإجازة', 'leave'], ['الترقيات', 'promotions'], ['المكافآت', 'rewards'], ['الاستقالات', 'resign'],
  ['تقارير الدوريات', 'patrols'], ['سجل القبض', 'arrests'], ['سجل القضايا', 'cases'], ['بلاغات العمليات', 'ops'], ['الشات', 'chat'], ['أوامر القيادة', 'commands']];

const membersOf = (g, id) => Object.values(g.members).filter((m) => m.sector === id && m.status !== 'discharged');

module.exports = category('sector', 'إدارة القطاعات: كل قطاع نظام مستقل بإعداداته', [
  cmd('create', 'إنشاء قطاع جديد مستقل', [o.str('id', 'معرف إنجليزي قصير مثل: border', true), o.str('name', 'اسم القطاع', true), o.str('emoji', 'إيموجي القطاع'), o.str('color', 'لون HEX مثل 1f6b3d'),
    o.choice('template', 'قالب رومات الميدان', false, [['أمن عام', 'public'], ['أمن طرق', 'roads'], ['مرور', 'traffic'], ['مكافحة', 'narcotics']])], 'admin', async (c) => {
    const id = c.str('id').toLowerCase();
    if (!/^[a-z0-9_-]{2,20}$/.test(id)) return c.err('المعرف يجب أن يكون إنجليزياً (حروف وأرقام و - _) من 2 إلى 20 حرفاً.');
    if (c.g.sectors[id]) return c.err('يوجد قطاع بهذا المعرف.');
    const name = c.str('name');
    c.g.sectors[id] = { id, name, en: name, emoji: c.str('emoji') || '🛡️', color: parseColor(c.str('color')) ?? 0x1f6b3d, banner: null, kind: c.str('template') || 'public',
      lead: [`مدير ${name}`, `نائب مدير ${name}`], desc: '', channels: {}, roles: {}, leaderRoleIds: [], locked: false, created: Date.now() };
    c.save();
    return c.ok(`تم إنشاء قطاع **${name}** (\`${id}\`).\nلإنشاء رولاته ورومات نظامه المستقل نفّذ: \`/setup sector sector:${id}\``);
  }),
  cmd('delete', 'حذف قطاع من النظام (بدون حذف رومات ديسكورد)', [o.sector(true), o.str('confirm', 'اكتب: تأكيد', true)], 'admin', async (c) => {
    const s = c.sector();
    if (!s) return c.err('قطاع غير موجود.');
    if (c.str('confirm') !== 'تأكيد') return c.err('اكتب `تأكيد` لإتمام الحذف.');
    if (membersOf(c.g, s.id).length) return c.err('القطاع فيه منسوبون. انقلهم أولاً بـ `/member transfer`.');
    delete c.g.sectors[s.id]; c.save();
    return c.ok(`تم حذف قطاع **${s.name}** من النظام.`);
  }),
  cmd('list', 'عرض كل القطاعات', [], 'any', async (c) => {
    const rows = Object.values(c.g.sectors);
    return c.info('🛡️ القطاعات', list(rows, (s) => `${s.emoji} **${s.name}** (\`${s.id}\`) — ${membersOf(c.g, s.id).length} منسوب${s.locked ? ' 🔒' : ''}`, 25));
  }),
  cmd('info', 'بطاقة معلومات قطاع', [o.sector()], 'any', async (c) => {
    const s = await c.needSector(); if (!s) return;
    const mem = membersOf(c.g, s.id);
    const onDuty = Object.values(c.g.duty).filter((d) => d.sector === s.id).length;
    return c.info(`${s.emoji} ${s.name}`, s.desc || 'لا يوجد وصف.', [
      ['المنسوبون', String(mem.length), true], ['على رأس العمل', String(onDuty), true], ['الحالة', s.locked ? '🔒 مقفل' : '🔓 مفتوح', true],
      ['القيادة', (s.leaderRoleIds || []).map((r) => `<@&${r}>`).join(' ') || '—', false],
      ['اللون', hex(s.color), true],
    ], { color: s.color });
  }),
  cmd('rename', 'تغيير اسم القطاع', [o.sector(true), o.str('name', 'الاسم الجديد', true)], 'admin', async (c) => {
    const s = await c.needSector(); if (!s) return;
    s.name = c.str('name'); c.save(); return c.ok(`تم تغيير الاسم إلى **${s.name}**. (أسماء الرولات والرومات تُعدَّل يدوياً)`);
  }),
  cmd('color', 'تغيير لون القطاع', [o.sector(true), o.str('hex', 'مثل 1f6b3d', true)], 'admin', async (c) => {
    const s = await c.needSector(); if (!s) return;
    const col = parseColor(c.str('hex')); if (col === null) return c.err('لون غير صالح.');
    s.color = col; c.save();
    const roles = [s.roles?.tag, ...(s.leaderRoleIds || [])].filter(Boolean);
    for (const id of roles) await c.guild.roles.cache.get(id)?.setColor(col).catch(() => {});
    return c.ok(`تم ضبط لون القطاع إلى ${hex(col)} وتحديث رولاته.`);
  }),
  cmd('desc', 'ضبط وصف القطاع', [o.sector(true), o.str('text', 'الوصف', true)], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('هذا ليس قطاعك.');
    s.desc = c.str('text').slice(0, 500); c.save(); return c.ok('تم تحديث الوصف.');
  }),
  cmd('emoji', 'ضبط إيموجي القطاع', [o.sector(true), o.str('emoji', 'الإيموجي', true)], 'admin', async (c) => {
    const s = await c.needSector(); if (!s) return;
    s.emoji = c.str('emoji').slice(0, 8); c.save(); return c.ok(`تم ضبط الإيموجي ${s.emoji}`);
  }),
  cmd('banner', 'رفع بنر مخصص للقطاع', [o.sector(true), o.file('image', 'صورة البنر', true)], 'admin', async (c) => {
    const s = await c.needSector(); if (!s) return;
    const f = c.file('image');
    if (!f.contentType?.startsWith('image/') || f.size > 8e6) return c.err('أرسل صورة أقل من 8MB.');
    await c.defer();
    const buf = Buffer.from(await (await fetch(f.url)).arrayBuffer());
    const name = `custom_${s.id}.png`;
    fs.writeFileSync(path.join(__dirname, '..', '..', 'assets', name), buf);
    s.banner = name; c.save();
    return c.ok('تم حفظ البنر وسيُستخدم في تعاميم وتقارير القطاع.');
  }),
  cmd('channel', 'ربط روم بوظيفة داخل نظام القطاع', [o.sector(true), o.choice('key', 'الوظيفة', true, KEYS), o.chan('channel', 'الروم', true, [0])], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('هذا ليس قطاعك.');
    s.channels = s.channels || {}; s.channels[c.str('key')] = c.chan('channel').id; c.save();
    return c.ok(`تم ربط ${c.chan('channel')} بوظيفة **${KEYS.find((k) => k[1] === c.str('key'))[0]}** في ${s.name}.`);
  }),
  cmd('leader-role', 'إضافة/إزالة رول قيادة للقطاع', [o.sector(true), o.role('role', 'الرول', true), o.choice('action', 'الإجراء', true, [['إضافة', 'add'], ['إزالة', 'remove']])], 'admin', async (c) => {
    const s = await c.needSector(); if (!s) return;
    s.leaderRoleIds = s.leaderRoleIds || [];
    const id = c.role('role').id;
    if (c.str('action') === 'add') { if (!s.leaderRoleIds.includes(id)) s.leaderRoleIds.push(id); }
    else s.leaderRoleIds = s.leaderRoleIds.filter((x) => x !== id);
    c.save(); return c.ok('تم تحديث رولات القيادة.');
  }),
  cmd('leaders', 'عرض قيادة القطاع الحاليين', [o.sector()], 'any', async (c) => {
    const s = await c.needSector(); if (!s) return;
    await c.guild.members.fetch().catch(() => {});
    const rows = (s.leaderRoleIds || []).map((rid) => {
      const r = c.guild.roles.cache.get(rid);
      return r ? `**${r.name}**\n${r.members.map((m) => `<@${m.id}>`).join(' ') || '— شاغر —'}` : null;
    }).filter(Boolean);
    return c.info(`⚜ قيادة ${s.name}`, rows.join('\n\n') || 'لا توجد رولات قيادة مربوطة.', null, { color: s.color });
  }),
  cmd('members', 'قائمة منسوبي القطاع حسب الرتبة', [o.sector()], 'viewer', async (c) => {
    const s = await c.needSector(); if (!s) return;
    const mem = membersOf(c.g, s.id).sort((a, b) => a.rank - b.rank);
    return c.info(`👥 منسوبو ${s.name} (${mem.length})`, list(mem, (m) => `${RANKS[m.rank].name} — <@${m.id}>${m.callsign ? ` \`${m.callsign}\`` : ''}`, 30), null, { color: s.color });
  }),
  cmd('stats', 'إحصائيات القطاع', [o.sector()], 'viewer', async (c) => {
    const s = await c.needSector(); if (!s) return;
    const mem = membersOf(c.g, s.id); const wk = weekKey();
    const hours = mem.reduce((n, m) => n + (m.weekly[wk] || 0), 0);
    const byStatus = {}; mem.forEach((m) => { byStatus[m.status] = (byStatus[m.status] || 0) + 1; });
    return c.info(`📊 إحصائيات ${s.name}`, null, [
      ['المنسوبون', String(mem.length), true], ['ساعات الأسبوع', fmtDur(hours), true],
      ['الضباط', String(mem.filter((m) => m.rank <= 7).length), true],
      ['الحالات', Object.entries(byStatus).map(([k, v]) => `${STATUS[k] || k}: ${v}`).join('\n') || '—', false],
    ], { color: s.color });
  }),
  cmd('lock', 'قفل القطاع (يمنع تسجيل الدوام مؤقتاً)', [o.sector(true)], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('هذا ليس قطاعك.');
    s.locked = true; c.save(); return c.ok(`تم قفل قطاع **${s.name}**.`);
  }),
  cmd('unlock', 'فتح القطاع بعد القفل', [o.sector(true)], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('هذا ليس قطاعك.');
    s.locked = false; c.save(); return c.ok(`تم فتح قطاع **${s.name}**.`);
  }),
]);
