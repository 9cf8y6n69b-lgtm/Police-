const { cmd, category, o } = require('../framework');
const { embed, fmtDur, ts, COLORS } = require('../util');
const fw = require('../framework');

const CAT_AR = { setup: 'الإعداد', sector: 'القطاعات', member: 'المنسوبون', rank: 'الرتب', duty: 'الدوام', discipline: 'الانضباط', award: 'الأوسمة والنقاط', leave: 'الإجازات', circular: 'التعاميم', case: 'القضايا', report: 'التقارير', ops: 'العمليات', vehicle: 'المركبات', academy: 'الأكاديمية', apply: 'التقديم', ticket: 'الدعم الفني', event: 'الفعاليات', mod: 'الإدارة', info: 'المعلومات', config: 'الإعدادات', stats: 'الإحصائيات' };
const started = Date.now();

module.exports = category('info', 'معلومات البوت والسيرفر والمساعدة', [
  cmd('help', 'دليل كل أقسام الأوامر', [], 'any', async (c) => {
    const cats = fw.all();
    return c.send({ embeds: [embed({ title: '📖 دليل أوامر قطاع الشعلة الأمني', desc: `**${fw.total()} أمراً** في ${cats.length} قسماً. اكتب \`/\` ثم اسم القسم.\nلتفاصيل قسم: \`/info commands section:اسم_القسم\``, fields: cats.map((x) => [`/${x.name} — ${CAT_AR[x.name] || ''}`, `${x.cmds.length} أمر`, true]) })] });
  }),
  cmd('commands', 'أوامر قسم معين', [o.choice('section', 'القسم', true, Object.keys(CAT_AR).map((k) => [`${k} — ${CAT_AR[k]}`, k]).slice(0, 25))], 'any', async (c) => {
    const x = fw.all().find((y) => y.name === c.str('section')); if (!x) return c.err('قسم غير موجود.');
    return c.info(`/${x.name} — ${CAT_AR[x.name] || ''}`, x.cmds.map((y) => `\`/${x.name} ${y.name}\` — ${y.description}`).join('\n'));
  }),
  cmd('ping', 'سرعة استجابة البوت', [], 'any', async (c) => c.info('🏓 Pong', `زمن الاتصال: **${Math.round(c.client.ws.ping)}ms**`)),
  cmd('uptime', 'مدة تشغيل البوت', [], 'any', async (c) => c.info('⏱️ مدة التشغيل', fmtDur(Date.now() - started))),
  cmd('bot', 'معلومات البوت', [], 'any', async (c) => c.info('🤖 قطاع الشعلة الأمني', 'نظام عسكري متكامل لإدارة القطاعات الأمنية.', [['الأوامر', String(fw.total()), true], ['الأقسام', String(fw.all().length), true], ['السيرفرات', String(c.client.guilds.cache.size), true], ['التشغيل', fmtDur(Date.now() - started), true]], { thumb: c.client.user.displayAvatarURL() })),
  cmd('server', 'معلومات السيرفر', [], 'any', async (c) => {
    const g = c.guild; return c.info(`🛡️ ${g.name}`, null, [['الأعضاء', String(g.memberCount), true], ['الرومات', String(g.channels.cache.size), true], ['الرولات', String(g.roles.cache.size), true], ['المالك', `<@${g.ownerId}>`, true], ['الإنشاء', ts(g.createdTimestamp, 'D'), true], ['القطاعات', String(Object.keys(c.g.sectors).length), true]], { thumb: g.iconURL() });
  }),
  cmd('user', 'معلومات حساب', [o.user('member', 'العضو (الافتراضي أنت)')], 'any', async (c) => {
    const u = c.user('member') || c.i.user; const gm = await c.guild.members.fetch(u.id).catch(() => null);
    return c.info(`👤 ${u.username}`, null, [['الآيدي', u.id, true], ['الحساب', ts(u.createdTimestamp, 'D'), true], ['الانضمام', gm ? ts(gm.joinedTimestamp, 'D') : '—', true], ['أعلى رول', gm ? `${gm.roles.highest}` : '—', true]], { thumb: u.displayAvatarURL() });
  }),
  cmd('avatar', 'صورة حساب', [o.user('member', 'العضو (الافتراضي أنت)')], 'any', async (c) => {
    const u = c.user('member') || c.i.user; return c.send({ embeds: [embed({ title: `🖼️ ${u.username}`, image: u.displayAvatarURL({ size: 1024 }) })] });
  }),
  cmd('membercount', 'عدد الأعضاء والمنسوبين', [], 'any', async (c) => {
    const mem = Object.values(c.g.members).filter((m) => m.status !== 'discharged').length; return c.info('👥 الأعداد', null, [['أعضاء السيرفر', String(c.guild.memberCount), true], ['المنسوبون', String(mem), true], ['على رأس العمل', String(Object.keys(c.g.duty).length), true]]);
  }),
  cmd('roles', 'رولات الإدارة والقيادة المربوطة', [], 'any', async (c) => {
    const R = c.g.config.roles; const f = (p) => Object.keys(R).filter((k) => k.startsWith(p)).map((k) => `<@&${R[k]}>`).join(' ') || '—';
    return c.info('🏷️ الرولات المربوطة', null, [['القيادة العليا', f('cmd_'), false], ['التنظيمية', f('org_'), false], ['صلاحية الإدارة', c.g.config.adminRoles.map((id) => `<@&${id}>`).join(' ') || '—', false]]);
  }),
]);
