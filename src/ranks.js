// الرتب الموحدة + الرتب التنظيمية + القطاعات (نفس ما في ملف الهيكلة)
const sym = (i) => (i <= 1 ? '✪' : i <= 5 ? '✦' : i <= 9 ? '◈' : i <= 13 ? '◆' : i <= 16 ? '▪' : '▫');
const deco = (s, n) => `${s} ❰ ${n} ❱ ${s}`;

const RANK_NAMES = [
  'فريق أول', 'فريق', 'لواء', 'عميد', 'عقيد', 'مقدم', 'رائد', 'نقيب', 'ملازم أول', 'ملازم',
  'رئيس رقباء', 'رقيب أول', 'رقيب', 'وكيل رقيب', 'عريف', 'جندي أول', 'جندي', 'مرشح',
];
const tierOf = (i) => (i <= 1 ? 'كبار القادة' : i <= 5 ? 'كبار الضباط' : i <= 9 ? 'ضباط' : i <= 13 ? 'صف ضباط' : i <= 16 ? 'أفراد' : 'تحت التدريب');
const tierColor = (i) => (i <= 1 ? 0xc9a24b : i <= 5 ? 0xa8832f : i <= 9 ? 0x1f6b3d : i <= 13 ? 0x3d7d57 : i <= 16 ? 0x6b7f73 : 0x9aa5a0);

const RANKS = RANK_NAMES.map((name, i) => ({ i, name, tier: tierOf(i), role: deco(sym(i), name), color: tierColor(i) }));
const OFFICER_MAX = 7;   // نقيب فما فوق = ضباط
const CANDIDATE = 17;    // مرشح
const ENTRY_RANK = 16;   // جندي

const ORG = [
  { key: 'owner', name: 'المالك', sym: '♛', color: 0xe3b23c, hoist: true, admin: true, desc: 'صلاحيات كاملة والقرار النهائي' },
  { key: 'founder', name: 'المؤسس', sym: '♛', color: 0xe3b23c, hoist: true, admin: true, desc: 'الإشراف العام على الفريق' },
  { key: 'chair', name: 'رئيس مجلس الإدارة', sym: '✦', color: 0xc9a24b, hoist: true, admin: true, desc: 'يرأس الاجتماعات ويعتمد التعيين والفصل' },
  { key: 'vice', name: 'نائب رئيس المجلس', sym: '✦', color: 0xc9a24b, hoist: true, admin: true, desc: 'يستلم مهام الرئيس عند غيابه' },
  { key: 'board', name: 'عضو مجلس الإدارة', sym: '✦', color: 0xc9a24b, hoist: true, admin: true, desc: 'التصويت على القرارات الكبرى' },
  { key: 'adm_mgr', name: 'مدير الشؤون الإدارية', sym: '❖', color: 0xb08d3c, hoist: true, admin: true, desc: 'متابعة الإداريين وتقاريرهم' },
  { key: 'hr', name: 'مدير التوظيف', sym: '❖', color: 0xb08d3c, hoist: true, admin: true, desc: 'التقديمات والمقابلات والقبول' },
  { key: 'disc', name: 'مدير الانضباط والتفتيش', sym: '❖', color: 0xb08d3c, hoist: true, admin: true, desc: 'الشكاوى والإنذارات ومتابعة الالتزام' },
  { key: 'academy', name: 'مدير الأكاديمية', sym: '❖', color: 0xb08d3c, hoist: true, admin: true, desc: 'الدورات والاختبارات والخريجين' },
  { key: 'media', name: 'مدير الإعلام', sym: '❖', color: 0xb08d3c, hoist: true, admin: true, desc: 'الإعلانات والأخبار والتوثيق' },
  { key: 'dev', name: 'مدير التطوير', sym: '❖', color: 0xb08d3c, hoist: true, admin: true, desc: 'البوتات والأنظمة وإعدادات السيرفر' },
  { key: 'support_head', name: 'رئيس الدعم الفني', sym: '◈', color: 0x8c7a4a, hoist: true, desc: 'التذاكر والبلاغات' },
  { key: 'apps_head', name: 'رئيس التقديمات', sym: '◈', color: 0x8c7a4a, hoist: true, desc: 'فرز التقديمات ورفعها للمدير' },
  { key: 'monitor', name: 'مراقب', sym: '◈', color: 0x8c7a4a, hoist: false, desc: 'مراقبة الشات والصوتيات' },
  { key: 'admin', name: 'إداري', sym: '◈', color: 0x8c7a4a, hoist: false, desc: 'تنفيذ القوانين والتعامل مع الأعضاء' },
  { key: 'mod', name: 'مشرف', sym: '◈', color: 0x8c7a4a, hoist: false, desc: 'متابعة الشات وفتح التذاكر' },
  { key: 'trainee', name: 'متدرب إدارة', sym: '▪', color: 0x8a8a8a, hoist: false, desc: 'تحت التجربة' },
];

const COMMAND = [
  { key: 'cmd_leader', name: 'قائد الفريق', sym: '♛', color: 0xd4af37 },
  { key: 'cmd_deputy', name: 'نائب القائد', sym: '♚', color: 0xd4af37 },
  { key: 'cmd_assist', name: 'مساعد القائد', sym: '✯', color: 0xc9a24b },
  { key: 'cmd_chief', name: 'رئيس الأركان', sym: '❖', color: 0xc9a24b },
  { key: 'cmd_academy', name: 'مسؤول الأكاديمية', sym: '❖', color: 0xb08d3c },
  { key: 'cmd_discipline', name: 'الانضباط العسكري', sym: '❖', color: 0xb08d3c },
  { key: 'cmd_admin', name: 'الشؤون الإدارية', sym: '❖', color: 0xb08d3c },
];

// القطاعات الافتراضية + قيادة كل قطاع
const SECTORS = [
  {
    id: 'public', name: 'الأمن العام', en: 'PUBLIC SECURITY', emoji: '🚔', color: 0x164a8c, banner: 'sector_public.png', kind: 'public',
    lead: ['مدير الأمن العام', 'نائب مدير الأمن العام', 'مساعد المدير للعمليات', 'مساعد المدير للشؤون الإدارية', 'قائد الدوريات', 'قائد قوة الطوارئ'],
  },
  {
    id: 'roads', name: 'أمن الطرق', en: 'ROAD SECURITY', emoji: '🛣️', color: 0x2e6e2e, banner: 'sector_roads.png', kind: 'roads',
    lead: ['قائد أمن الطرق', 'نائب قائد أمن الطرق', 'قائد الدوريات الميدانية', 'قائد نقاط التفتيش', 'الشؤون الإدارية للقطاع'],
  },
  {
    id: 'traffic', name: 'المرور', en: 'TRAFFIC', emoji: '🚦', color: 0xbe6e1e, banner: 'sector_traffic.png', kind: 'traffic',
    lead: ['مدير المرور', 'نائب مدير المرور', 'قائد دوريات المرور', 'رئيس قسم الحوادث', 'رئيس قسم الرصد والرادار'],
  },
  {
    id: 'narcotics', name: 'مكافحة المخدرات', en: 'NARCOTICS CONTROL', emoji: '🕵️', color: 0x46484e, banner: 'sector_narcotics.png', kind: 'narcotics',
    lead: ['مدير مكافحة المخدرات', 'نائب مدير المكافحة', 'رئيس قسم التحريات', 'رئيس قسم العمليات الميدانية', 'مسؤول المصادر'],
  },
];

const SPECIALTIES = ['مدرب معتمد', 'محقق', 'قناص', 'قائد دورية', 'دوريات الدراجات', 'وحدة الكلاب', 'الطيران', 'وحدة الإسناد', 'مفتش'];
const VEH_LICENSES = ['سائق آلية', 'رامي آلية', 'قائد آلية', 'قائد رتل', 'مدرب آليات'];
const GENERAL = [
  { key: 'citizen', name: 'مواطن' }, { key: 'pending', name: 'قيد الانتظار' }, { key: 'verified', name: 'موثّق' },
];
const MEDAL_ROLES = ['خريج الأكاديمية', 'وسام الشرف', 'ضابط الشهر', 'داعم السيرفر'];

const rankLabel = (i) => RANKS[i]?.name ?? '—';
const tag = (name) => `❮ ✦ ${name} ✦ ❯`;

module.exports = {
  RANKS, RANK_NAMES, OFFICER_MAX, CANDIDATE, ENTRY_RANK, ORG, COMMAND, SECTORS,
  SPECIALTIES, VEH_LICENSES, GENERAL, MEDAL_ROLES, deco, sym, rankLabel, tag,
};
