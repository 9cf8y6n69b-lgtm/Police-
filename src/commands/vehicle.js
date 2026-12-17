const { cmd, category, o } = require('../framework');
const { addHistory, sendTo } = require('../core');
const { embed, list, ts, COLORS, clip } = require('../util');
const { VEH_LICENSES } = require('../ranks');

const ST = { available: '🟢 متاحة', issued: '🔵 مستلمة', maintenance: '🛠️ صيانة', destroyed: '💥 مدمّرة' };
const LICENSES = VEH_LICENSES.map((n) => [n, n]);
const find = (c) => c.g.records.vehicles.find((v) => v.id === c.int('id'));
const log = (v, text, by) => { v.logs.push({ text, by, at: Date.now() }); if (v.logs.length > 30) v.logs.shift(); };
const guard = async (c, v) => {
  if (!v) { await c.err('مركبة غير موجودة.'); return false; }
  if (!c.isCommand() && c.homeSector() !== v.sector) { await c.err('المركبة تتبع قطاعاً آخر.'); return false; }
  return true;
};

module.exports = category('vehicle', 'أسطول المركبات والآليات العسكرية وتراخيصها', [
  cmd('add', 'إضافة مركبة/آلية للأسطول', [o.str('name', 'اسم المركبة', true), o.str('plate', 'رقم اللوحة', true), o.choice('class', 'الفئة', true, [['عادية', 'عادية'], ['عسكرية', 'عسكرية']]), o.sector()], 'leader', async (c) => {
    const s = await c.needSector(); if (!s) return;
    if (!c.isLeader(s.id)) return c.err('هذا ليس قطاعك.');
    if (c.g.records.vehicles.some((v) => v.plate === c.str('plate'))) return c.err('اللوحة مسجلة لمركبة أخرى.');
    const v = { id: c.nextId('vehicle'), name: clip(c.str('name'), 50), plate: c.str('plate').slice(0, 12), cls: c.str('class'), sector: s.id, status: 'available', holder: null, logs: [] };
    log(v, 'إضافة للأسطول', c.uid); c.g.records.vehicles.push(v); c.save();
    return c.ok(`أُضيفت **${v.name}** (\`${v.plate}\`) برقم **#${v.id}** إلى أسطول ${s.name}.`);
  }),
  cmd('remove', 'حذف مركبة من الأسطول', [o.int('id', 'رقم المركبة', true)], 'leader', async (c) => {
    const v = find(c); if (!(await guard(c, v))) return;
    if (!c.isLeader(v.sector)) return c.err('هذا ليس قطاعك.');
    c.g.records.vehicles = c.g.records.vehicles.filter((x) => x.id !== v.id); c.save(); return c.ok(`حُذفت المركبة #${v.id}.`);
  }),
  cmd('list', 'أسطول القطاع', [o.sector(), o.choice('status', 'الحالة', false, Object.entries(ST).map(([k, v]) => [v, k]))], 'viewer', async (c) => {
    const s = c.sector(); let rows = c.g.records.vehicles.filter((v) => !s || v.sector === s.id);
    if (c.str('status')) rows = rows.filter((v) => v.status === c.str('status'));
    return c.info(`🚙 الأسطول (${rows.length})`, list(rows, (v) => `**#${v.id}** ${v.cls === 'عسكرية' ? '🪖' : '🚓'} ${v.name} \`${v.plate}\` — ${ST[v.status]}${v.holder ? ` — <@${v.holder}>` : ''}`, 20), null, { color: s?.color });
  }),
  cmd('info', 'بطاقة مركبة وسجلها', [o.int('id', 'رقم المركبة', true)], 'viewer', async (c) => {
    const v = find(c); if (!(await guard(c, v))) return;
    return c.info(`${v.cls === 'عسكرية' ? '🪖' : '🚓'} ${v.name}`, null, [['اللوحة', v.plate, true], ['الفئة', v.cls, true], ['الحالة', ST[v.status], true], ['المستلم', v.holder ? `<@${v.holder}>` : '—', true], ['القطاع', c.g.sectors[v.sector]?.name ?? '—', true], ['السجل', list([...v.logs].reverse(), (l) => `• ${ts(l.at, 'd')} ${l.text}`, 5)]]);
  }),
  cmd('issue', 'تسليم مركبة لمنسوب', [o.int('id', 'رقم المركبة', true), o.user('member', 'المستلم', true)], 'officer', async (c) => {
    const v = find(c); if (!(await guard(c, v))) return;
    const t = await c.target(); if (!t) return;
    if (v.status !== 'available') return c.err(`المركبة ${ST[v.status]}.`);
    if (v.cls === 'عسكرية' && !t.rec.licenses.length) return c.err('الآليات العسكرية تتطلب **رخصة آليات عسكرية**. تُمنح بعد اختبار الأكاديمية (`/vehicle grant`).');
    if (!c.g.duty[t.rec.id]) return c.err('المستلم ليس على رأس العمل.');
    v.status = 'issued'; v.holder = t.rec.id; log(v, `تسليم إلى <@${t.rec.id}>`, c.uid); c.save();
    await sendTo(c.guild, c.g, v.sector, 'duty', { embeds: [embed({ title: '🔑 استلام مركبة', color: COLORS.blue, fields: [['المركبة', `${v.name} \`${v.plate}\``, true], ['المستلم', `${t.user}`, true], ['سلّمها', `<@${c.uid}>`, true]] })] });
    return c.ok(`سُلّمت **${v.name}** إلى ${t.user}.`);
  }),
  cmd('return', 'إرجاع مركبة للأسطول', [o.int('id', 'رقم المركبة', true), o.choice('condition', 'حالتها', false, [['سليمة', 'ok'], ['تحتاج صيانة', 'maint']])], 'member', async (c) => {
    const v = find(c); if (!(await guard(c, v))) return;
    if (v.status !== 'issued') return c.err('المركبة ليست مستلمة.');
    if (v.holder !== c.uid && !c.isOfficer()) return c.err('لست مستلم هذه المركبة.');
    v.status = c.str('condition') === 'maint' ? 'maintenance' : 'available'; log(v, `إرجاع (${v.status === 'available' ? 'سليمة' : 'تحتاج صيانة'})`, c.uid); v.holder = null; c.save();
    return c.ok(`أُرجعت المركبة #${v.id} — ${ST[v.status]}.`);
  }),
  cmd('maintenance', 'تحويل مركبة للصيانة أو إعادتها', [o.int('id', 'رقم المركبة', true)], 'leader', async (c) => {
    const v = find(c); if (!(await guard(c, v))) return;
    v.status = v.status === 'maintenance' ? 'available' : 'maintenance'; if (v.status === 'maintenance') v.holder = null; log(v, v.status === 'maintenance' ? 'دخول الصيانة' : 'خروج من الصيانة', c.uid); c.save();
    return c.ok(`المركبة #${v.id} الآن: ${ST[v.status]}.`);
  }),
  cmd('destroy', 'تسجيل تدمير مركبة', [o.int('id', 'رقم المركبة', true), o.str('reason', 'السبب', true)], 'leader', async (c) => {
    const v = find(c); if (!(await guard(c, v))) return;
    v.status = 'destroyed'; v.holder = null; log(v, `تدمير: ${clip(c.str('reason'), 100)}`, c.uid); c.save();
    return c.ok(`سُجّلت المركبة #${v.id} كمدمّرة.`);
  }),
  cmd('grant', 'منح رخصة آليات عسكرية', [o.user('member', 'العضو', true), o.choice('license', 'مستوى الرخصة', true, LICENSES)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const l = c.str('license'); if (t.rec.licenses.includes(l)) return c.err('يحملها بالفعل.');
    t.rec.licenses.push(l); addHistory(t.rec, 'license', `منح رخصة ${l}`, c.uid);
    const role = c.guild.roles.cache.get(c.g.config.roles['veh_' + VEH_LICENSES.indexOf(l)]); if (role && t.gm) await t.gm.roles.add(role).catch(() => {});
    c.save(); return c.ok(`مُنح ${t.user} رخصة **${l}**.`);
  }),
  cmd('revoke', 'سحب رخصة آليات', [o.user('member', 'العضو', true), o.choice('license', 'الرخصة', true, LICENSES)], 'leader', async (c) => {
    const t = await c.target('member', { manage: true }); if (!t) return;
    const l = c.str('license'); t.rec.licenses = t.rec.licenses.filter((x) => x !== l); addHistory(t.rec, 'license', `سحب رخصة ${l}`, c.uid);
    const role = c.guild.roles.cache.get(c.g.config.roles['veh_' + VEH_LICENSES.indexOf(l)]); if (role && t.gm) await t.gm.roles.remove(role).catch(() => {});
    c.save(); return c.ok(`سُحبت رخصة **${l}** من ${t.user}.`);
  }),
  cmd('licenses', 'حاملو رخصة معينة', [o.choice('license', 'الرخصة', true, LICENSES), o.sector()], 'viewer', async (c) => {
    const s = c.str('sector') ? c.sector() : null;
    const rows = Object.values(c.g.members).filter((m) => m.licenses.includes(c.str('license')) && (!s || m.sector === s.id));
    return c.info(`⚙️ حاملو «${c.str('license')}» (${rows.length})`, list(rows, (m) => `<@${m.id}> — ${c.g.sectors[m.sector]?.name ?? '—'}`, 25));
  }),
]);
