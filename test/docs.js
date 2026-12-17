// يولّد COMMANDS.md من تعريفات الأوامر الفعلية
require('./stub');
const fw = require('../src/framework');
const fs = require('fs'); const path = require('path');
const PERM = { any: 'الجميع', member: 'منسوب', viewer: 'منسوب/قائد', officer: 'ضابط', leader: 'قائد قطاع', command: 'قيادة عليا', staff: 'إدارة/دعم', admin: 'إدارة السيرفر' };
const AR = { setup: 'الإعداد التلقائي', sector: 'القطاعات', member: 'المنسوبون', rank: 'الرتب', duty: 'الدوام', discipline: 'الانضباط', award: 'الأوسمة والنقاط', leave: 'الإجازات', circular: 'التعاميم', case: 'القضايا', report: 'التقارير الميدانية', ops: 'العمليات واللاسلكي', vehicle: 'المركبات والآليات', academy: 'الأكاديمية', apply: 'التقديم والتوظيف', ticket: 'الدعم الفني', event: 'الفعاليات', mod: 'الإدارة', info: 'المعلومات', config: 'الإعدادات', stats: 'الإحصائيات' };
let md = `# قائمة أوامر بوت قطاع الشعلة الأمني\n\n**الإجمالي: ${fw.total()} أمراً في ${fw.all().length} قسماً.**\n\n`;
for (const c of fw.all()) {
  md += `## /${c.name} — ${AR[c.name] || ''} (${c.cmds.length})\n\n| الأمر | الوظيفة | الصلاحية |\n| --- | --- | --- |\n`;
  for (const x of c.cmds) md += `| \`/${c.name} ${x.name}\` | ${x.description} | ${PERM[x.perm]} |\n`;
  md += '\n';
}
fs.writeFileSync(path.join(__dirname, '..', 'COMMANDS.md'), md); console.log('COMMANDS.md', md.length);
