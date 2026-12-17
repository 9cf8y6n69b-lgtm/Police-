// خطط الرومات: ([الاسم، المفتاح، خيارات])
// خيارات: v=صوتي، ro=قراءة فقط، off=للضباط والقيادة فقط، staff=للإدارة فقط
const ch = (n, key, f = {}) => ({ n, key, ...f });

function generalPlan() {
  return [
    {
      name: '✦ ❰ مركز الفريق ❱ ✦', vis: 'all', ro: true,
      ch: [ch('👋┃الترحيب', 'welcome'), ch('📜┃القوانين', 'rules'), ch('📢┃الإعلانات', 'announce'), ch('🎮┃تحديثات اللعبة', 'updates'),
        ch('🪪┃دليل الرتب', 'rankguide'), ch('🏛️┃الهيكل التنظيمي', 'structure'), ch('🏆┃لوحة الشرف', 'honor')],
    },
    {
      name: '✦ ❰ الخدمات ❱ ✦', vis: 'all',
      ch: [ch('🎫┃فتح تذكرة', 'ticketOpen', { ro: true }), ch('🚨┃البلاغات', 'pubReports'), ch('📣┃الشكاوى', 'complaints'),
        ch('🏖️┃طلب إجازة', 'leaveInfo', { ro: true }), ch('💡┃الاقتراحات', 'suggestions')],
    },
    {
      name: '✦ ❰ الدعم الفني ❱ ✦', vis: 'all',
      ch: [ch('📘┃قوانين الدعم', 'supportRules', { ro: true }), ch('🛠️┃الدعم', 'support'), ch('🗃️┃سجل التذاكر', 'ticketLog', { staff: true })],
    },
    {
      name: '✦ ❰ التوظيف ❱ ✦', vis: 'all',
      ch: [ch('📌┃شروط التقديم', 'applyRules', { ro: true }), ch('📝┃تقديم عسكري', 'applyPanel', { ro: true }),
        ch('🗂️┃تقديم إدارة', 'applyStaff', { ro: true }), ch('📊┃نتائج التقديمات', 'applyResults', { ro: true }),
        ch('📥┃طلبات التقديم', 'applyInbox', { staff: true }), ch('🎤┃قاعة المقابلات', 'interviewHall', { v: true })],
    },
    {
      name: '✦ ❰ المجتمع ❱ ✦', vis: 'all',
      ch: [ch('💬┃الشات العام', 'chat'), ch('📸┃صور وتوثيق', 'photos'), ch('🎬┃مقاطع', 'clips'), ch('🤖┃أوامر البوت', 'botCmds'),
        ch('🔊 الصوتي العام ١', 'voice1', { v: true }), ch('🔊 الصوتي العام ٢', 'voice2', { v: true }), ch('⏳ انتظار الدعم', 'supportWait', { v: true })],
    },
  ];
}

const FIELD = {
  public: {
    text: [ch('📝┃تقارير الدوريات', 'patrols'), ch('🚔┃سجل القبض', 'arrests'), ch('🗂️┃سجل القضايا', 'cases'), ch('📻┃بلاغات العمليات', 'ops')],
    voice: ['📡 لاسلكي ١', '📡 لاسلكي ٢', '🆘 لاسلكي الطوارئ', '🎯 غرفة العمليات', '🔎 غرفة التحقيق'],
    codes: [],
  },
  roads: {
    text: [ch('🗺️┃خطط الدوريات', 'patrolplans'), ch('🚧┃نقاط التفتيش', 'checkpoints'), ch('📝┃تقارير الدوريات', 'patrols'),
      ch('🚨┃بلاغات الطرق', 'roadreports'), ch('📦┃سجل الضبطيات', 'seizures'), ch('📻┃بلاغات العمليات', 'ops')],
    voice: ['📡 لاسلكي الدوريات ١', '📡 لاسلكي الدوريات ٢', '🚧 لاسلكي نقاط التفتيش', '🎯 غرفة العمليات'],
  },
  traffic: {
    text: [ch('🧾┃سجل المخالفات المرورية', 'fines'), ch('🚗┃سجل الحوادث', 'accidents'), ch('🏗️┃سجل سحب المركبات', 'tows'),
      ch('📈┃تقارير الرصد', 'radar'), ch('📝┃تقارير الدوريات', 'patrols'), ch('📻┃بلاغات العمليات', 'ops')],
    voice: ['📡 لاسلكي المرور ١', '📡 لاسلكي المرور ٢', '🚑 غرفة الحوادث', '🎯 غرفة العمليات'],
  },
  narcotics: {
    text: [ch('🔍┃البحث والتحري', 'investigations'), ch('📦┃سجل الضبطيات', 'seizures'), ch('🗂️┃سجل القضايا', 'cases'),
      ch('🕶️┃المهام السرية', 'secret', { off: true }), ch('🕵️┃تقارير المصادر', 'sources', { off: true }), ch('📻┃بلاغات العمليات', 'ops')],
    voice: ['📡 لاسلكي ١', '📡 لاسلكي ٢', ['🔐 لاسلكي سري', { off: true }], '🔎 غرفة التحقيق', '🎯 غرفة العمليات'],
  },
};

// خطة قطاع كاملة (تتكرر لكل قطاع بحسب نوعه)
function sectorPlan(s) {
  const f = FIELD[s.kind] || FIELD.public;
  const head = `✦ ❰ ${s.name} ❱ ✦ ┃ `;
  const circ = [ch('📢┃تعاميم', 'circulars', { ro: true }), ch('📋┃الشروط', 'conditions', { ro: true }), ch('📜┃تعليمات', 'instructions', { ro: true })];
  if (s.kind === 'traffic') circ.push(ch('📊┃جدول المخالفات المرورية', 'fineTable', { ro: true }));
  circ.push(ch('📻┃الأكواد اللاسلكية', 'codes', { ro: true }));
  return [
    { name: head + 'التعاميم والتعليمات', vis: 'sector', ch: circ },
    {
      name: head + 'المقابلات الشخصية', vis: 'sector',
      ch: [ch('🎤 المقابلات الشخصية', 'interviews', { v: true }), ch('🪑 انتظار المقابلات', 'interviewWait', { v: true }), ch('📊┃نتائج المقابلات', 'interviewResults')],
    },
    {
      name: head + 'قسم المخالفات', vis: 'sector',
      ch: [ch('🚫┃المخالفات', 'violations'), ch('⚠️┃الإنذارات والتأديب', 'discipline'), ch('⚖️┃التظلمات', 'appeals')],
    },
    {
      name: head + 'الدوام والسجلات', vis: 'sector',
      ch: [ch('🟢┃تسجيل الدخول', 'login'), ch('🔴┃تسجيل الخروج', 'logout'), ch('📋┃سجل الدوام', 'duty'), ch('🏖️┃طلبات الإجازة', 'leave'),
        ch('🏅┃الترقيات', 'promotions'), ch('🎖️┃المكافآت', 'rewards'), ch('📤┃الاستقالات', 'resign')],
    },
    {
      name: head + 'الميدان والعمليات', vis: 'sector',
      ch: [...f.text, ...f.voice.map((v) => (Array.isArray(v) ? ch(v[0], 'v_' + v[0], { v: true, ...v[1] }) : ch(v, 'v_' + v, { v: true })))],
    },
    {
      name: head + 'الشات والقيادة', vis: 'sector',
      ch: [ch('💬┃شات ' + s.name, 'chat'), ch('📸┃صور وتوثيق', 'photos'), ch('🔒┃أوامر القيادة', 'commands', { off: true }),
        ch('🏛️ اجتماع القيادة', 'meeting', { v: true, off: true })],
    },
  ];
}

function sharedPlan() {
  return [
    {
      name: '✦ ❰ العمليات المشتركة ❱ ✦', vis: 'allsectors',
      ch: [ch('🔊 عمليات مشتركة ١', 'joint1', { v: true }), ch('🔊 عمليات مشتركة ٢', 'joint2', { v: true }), ch('📞┃تنسيق بين القطاعات', 'coord'),
        ch('🆘┃طلب دعم عاجل', 'backup'), ch('🗂️┃تقارير العمليات الكبرى', 'bigOps')],
    },
    {
      name: '✦ ❰ الأكاديمية العسكرية ❱ ✦', vis: 'allsectors',
      ch: [ch('📚┃المناهج', 'curriculum', { ro: true }), ch('📅┃جدول الدورات', 'courses', { ro: true }), ch('🧪┃الاختبارات', 'exams'),
        ch('🛠️┃اختبار الآليات العسكرية', 'vehicleExam'), ch('🎓┃الخريجين', 'graduates', { ro: true }),
        ch('🎙️ قاعة المحاضرات', 'lectureHall', { v: true }), ch('🎯 ميدان التدريب', 'trainField', { v: true })],
    },
    {
      name: '✦ ❰ القيادة العليا ❱ ✦', vis: 'command',
      ch: [ch('💬┃شات القيادة', 'leadChat'), ch('📑┃قرارات القيادة', 'leadDecisions'), ch('🗳️┃تصويت الترقيات', 'leadVotes'),
        ch('🗄️┃الأرشيف', 'leadArchive'), ch('🏛️ اجتماع القيادة العليا', 'leadMeeting', { v: true })],
    },
    {
      name: '✦ ❰ الإدارة ❱ ✦', vis: 'admin',
      ch: [ch('💬┃شات الإدارة', 'adminChat'), ch('⚖️┃القضايا والعقوبات', 'adminCases'), ch('🧾┃سجل الحظر', 'adminBans'),
        ch('📊┃تقارير الإداريين', 'adminReports'), ch('🔧┃أوامر الإدارة', 'adminCmds'), ch('🖥️┃سجل النظام', 'systemLog'),
        ch('📥┃لوق الدخول والخروج', 'logJoin'), ch('🗑️┃لوق الرسائل', 'logMsg')],
    },
  ];
}

module.exports = { generalPlan, sectorPlan, sharedPlan };
