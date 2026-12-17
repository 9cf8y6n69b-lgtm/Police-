const { AttachmentBuilder } = require('discord.js');
const { cmd, category, o } = require('../framework');
const { embed, list } = require('../util');

const CH_KEYS = [['الإعلانات', 'announce'], ['القوانين', 'rules'], ['الترحيب', 'welcome'], ['سجل التذاكر', 'ticketLog'], ['نتائج التقديمات', 'applyResults'], ['لوحة الشرف', 'honor'],
  ['الدعم العاجل المشترك', 'backup'], ['سجل النظام', 'systemLog'], ['سجل الحظر', 'adminBans'], ['الدورات', 'courses'], ['الخريجين', 'graduates'], ['لوق الدخول والخروج', 'logJoin']];

module.exports = category('config', 'إعدادات البوت العامة', [
  cmd('logchannel', 'ضبط روم السجل العام', [o.chan('channel', 'الروم', true, [0])], 'admin', async (c) => { c.g.config.logChannel = c.chan('channel').id; c.save(); return c.ok(`روم السجل العام: ${c.chan('channel')}`); }),
  cmd('admin-role-add', 'إضافة رول بصلاحيات إدارة البوت', [o.role('role', 'الرول', true)], 'admin', async (c) => { const id = c.role('role').id; if (!c.g.config.adminRoles.includes(id)) c.g.config.adminRoles.push(id); c.save(); return c.ok(`${c.role('role')} أصبح رول إدارة.`); }),
  cmd('admin-role-remove', 'إزالة رول من إدارة البوت', [o.role('role', 'الرول', true)], 'admin', async (c) => { c.g.config.adminRoles = c.g.config.adminRoles.filter((x) => x !== c.role('role').id); c.save(); return c.ok('تمت الإزالة.'); }),
  cmd('staff-role', 'إضافة/إزالة رول فريق الدعم والإشراف', [o.role('role', 'الرول', true), o.choice('action', 'الإجراء', true, [['إضافة', 'add'], ['إزالة', 'remove']])], 'admin', async (c) => {
    const id = c.role('role').id; c.g.config.staffRoles = c.g.config.staffRoles.filter((x) => x !== id); if (c.str('action') === 'add') c.g.config.staffRoles.push(id); c.save(); return c.ok('تم التحديث.');
  }),
  cmd('welcome', 'ضبط رسالة الترحيب بالأعضاء الجدد', [o.chan('channel', 'روم الترحيب', true, [0]), o.str('message', 'النص (استخدم {user} للمنشن)', true)], 'admin', async (c) => {
    c.g.config.welcome = { channel: c.chan('channel').id, text: c.str('message') }; c.g.config.channels.welcome = c.chan('channel').id; c.save(); return c.ok('تم ضبط رسالة الترحيب.');
  }),
  cmd('autorole', 'رول يُعطى تلقائياً لكل عضو جديد', [o.role('role', 'الرول (مواطن مثلاً)', true)], 'admin', async (c) => { c.g.config.autorole = c.role('role').id; c.save(); return c.ok(`سيُعطى ${c.role('role')} لكل عضو جديد.`); }),
  cmd('channel', 'ربط روم بوظيفة عامة', [o.choice('key', 'الوظيفة', true, CH_KEYS), o.chan('channel', 'الروم', true, [0])], 'admin', async (c) => { c.g.config.channels[c.str('key')] = c.chan('channel').id; c.save(); return c.ok(`ربطت ${c.chan('channel')} بوظيفة **${CH_KEYS.find((k) => k[1] === c.str('key'))[0]}**.`); }),
  cmd('role', 'ربط رول موجود بمفتاح (مثال rank_7 أو cmd_leader)', [o.str('key', 'المفتاح', true), o.role('role', 'الرول', true)], 'admin', async (c) => { c.g.config.roles[c.str('key')] = c.role('role').id; c.save(); return c.ok(`رُبط المفتاح \`${c.str('key')}\` بـ ${c.role('role')}.`); }),
  cmd('view', 'عرض الإعدادات الحالية', [], 'admin', async (c) => {
    const g = c.g.config; return c.info('⚙️ الإعدادات', null, [['السجل العام', g.logChannel ? `<#${g.logChannel}>` : '—', true], ['رول تلقائي', g.autorole ? `<@&${g.autorole}>` : '—', true], ['الترحيب', g.welcome ? `<#${g.welcome.channel}>` : '—', true], ['رولات الإدارة', String(g.adminRoles.length), true], ['رولات الدعم', String(g.staffRoles.length), true], ['الحد الأسبوعي', `${g.dutyMin || 0} ساعة`, true], ['الرومات المربوطة', list(Object.entries(g.channels), ([k, v]) => `${k}: <#${v}>`, 12), false]]);
  }),
  cmd('backup', 'تصدير نسخة احتياطية من بيانات السيرفر', [], 'admin', async (c) => {
    await c.defer(true); return c.send({ files: [new AttachmentBuilder(Buffer.from(JSON.stringify(c.g, null, 1), 'utf8'), { name: `backup-${c.guild.id}-${Date.now()}.json` })] });
  }),
]);
