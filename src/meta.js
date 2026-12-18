// وصف كل أمر + تصنيفه + خياراته (تستخدم في help والداشبورد وأوامر السلاش)
const o = (n, t, d, r = false, x = {}) => ({ n, t, d, r, ...x });
const U = (n, d, r = true) => o(n, 'user', d, r), Ro = (n, d, r = true) => o(n, 'role', d, r), Ch = (n, d, r = false) => o(n, 'channel', d, r);
const S = (n, d, r = true, x) => o(n, 'string', d, r, x), I = (n, d, r = true, x) => o(n, 'int', d, r, x), B = (n, d) => o(n, 'bool', d), F = (n, d) => o(n, 'file', d);
const reason = S('reason', 'السبب', false);
const mt = { user: id => `<@${id}>`, role: id => `<@&${id}>`, channel: id => `<#${id}>` };

const CATS = {
  admin: '🛡️ الإدارة', roles: '🏷️ الرتب', channels: '💬 الرومات', voice: '🎙️ الصوتيات', messages: '✉️ الرسائل', protection: '🔒 الحماية',
  jail: '⛓️ السجن والبلاك ليست', welcome: '👋 الترحيب', tickets: '🎫 التكت', auto: '⚙️ الأنظمة التلقائية', logs: '📜 اللوقات', settings: '🛠️ الإعدادات', info: 'ℹ️ عام',
};
const ST = ['badwords', 'spam', 'invites', 'links', 'repeat', 'imgmulti'].map(v => [v, v]);
const META = {
  // الإدارة
  ban: ['admin', 'حظر عضو من السيرفر', [U('user', 'العضو'), reason]],
  unban: ['admin', 'فك الحظر عن عضو', [S('id', 'ايدي العضو'), reason]],
  timeout: ['admin', 'إعطاء تايم أوت لعضو', [U('user', 'العضو'), S('duration', 'المدة مثل 10m أو 2h أو 1d'), reason]],
  untimeout: ['admin', 'فك التايم أوت', [U('user', 'العضو'), reason]],
  kick: ['admin', 'طرد عضو من السيرفر', [U('user', 'العضو'), reason]],
  warn: ['admin', 'تحذير عضو وإعطاؤه رتبة التحذير', [U('user', 'العضو'), reason]],
  warnings: ['admin', 'عرض تحذيرات عضو أو تحذيرات السيرفر', [U('user', 'العضو (فاضي = كل السيرفر)', false)]],
  clearwarns: ['admin', 'مسح كل تحذيرات عضو أو كل السيرفر', [U('user', 'العضو', false), B('all', 'مسح كل تحذيرات السيرفر')], o => o.all ? ['all'] : o.user ? [mt.user(o.user)] : []],
  delwarn: ['admin', 'مسح تحذير واحد برقمه', [I('number', 'رقم التحذير')]],
  nick: ['admin', 'تغيير اسم عضو (بدون اسم = يرجع الأصلي)', [U('user', 'العضو'), S('name', 'الاسم الجديد', false)]],
  slowmode: ['admin', 'تفعيل السلومود في الروم', [S('time', 'المدة مثل 5s أو 1m أو off')]],
  blockimg: ['admin', 'منع عضو من إرسال الصور نهائياً (مرة تفعل ومرة تفك)', [U('user', 'العضو')]],
  blockvoice: ['admin', 'منع عضو من دخول الفويسات نهائياً (مرة تفعل ومرة تفك)', [U('user', 'العضو')]],
  // الرتب
  addrole: ['roles', 'إعطاء رتبة لعضو', [U('user', 'العضو'), Ro('role', 'الرتبة')]],
  removerole: ['roles', 'سحب رتبة من عضو', [U('user', 'العضو'), Ro('role', 'الرتبة')]],
  createrole: ['roles', 'إنشاء رتبة جديدة', [S('name', 'اسم الرتبة')]],
  deleterole: ['roles', 'حذف رتبة', [Ro('role', 'الرتبة')]],
  images: ['roles', 'إعطاء/سحب رتبة الصور (تسمح بإرسال الصور)', [U('user', 'العضو')]],
  here: ['roles', 'إعطاء/سحب رتبة الهير (تسمح بالمنشن)', [U('user', 'العضو')]],
  live: ['roles', 'إعطاء/سحب رتبة اللايف (تسمح بالشير واللايف)', [U('user', 'العضو')]],
  customrole: ['roles', 'إنشاء رتبة مخصصة لعضو', [U('user', 'العضو'), S('name', 'اسم الرتبة')]],
  delcustomrole: ['roles', 'حذف الرتبة المخصصة لعضو', [U('user', 'العضو')]],
  // الرومات
  lock: ['channels', 'قفل الروم (يمنع الكتابة)', [Ch('channel', 'الروم (فاضي = الحالي)')]],
  ochat: ['channels', 'فتح الروم', [Ch('channel', 'الروم (فاضي = الحالي)')]],
  rename: ['channels', 'تغيير اسم روم', [S('name', 'الاسم الجديد'), Ch('channel', 'الروم (فاضي = الحالي)')], o => [...(o.channel ? [mt.channel(o.channel)] : []), ...o.name.split(/\s+/)]],
  // الصوتيات
  vkick: ['voice', 'طرد عضو من الروم الصوتي', [U('user', 'العضو')]],
  vmute: ['voice', 'ميوت صوتي لعضو (مرة تفعل ومرة تفك)', [U('user', 'العضو')]],
  vdeafen: ['voice', 'دفن عضو صوتياً (مرة تفعل ومرة تفك)', [U('user', 'العضو')]],
  vpull: ['voice', 'سحب عضو إلى الروم الصوتي اللي أنت فيه', [U('user', 'العضو')]],
  // الرسائل
  clear: ['messages', 'مسح رسائل من الروم', [I('count', 'العدد من 1 إلى 100', true, { min: 1, max: 100 }), U('user', 'مسح رسائل عضو فقط', false)]],
  say: ['messages', 'إرسال رسالة في روم بلسان البوت', [Ch('channel', 'الروم', true), S('text', 'الكلام')]],
  // الحماية
  protect: ['protection', 'تشغيل أو إيقاف نوع حماية', [S('feature', 'نوع الحماية', true, { ch: ST }), S('state', 'التشغيل', true, { ch: [['on', 'تشغيل'], ['off', 'إيقاف']] })]],
  badword: ['protection', 'إضافة/حذف/عرض الكلمات الممنوعة', [S('action', 'الإجراء', true, { ch: [['add', 'إضافة'], ['remove', 'حذف'], ['list', 'عرض']] }), S('word', 'الكلمة', false)]],
  exempt: ['protection', 'استثناء رتبة أو روم من الحماية (مرة تضيف ومرة تحذف)', [Ro('role', 'الرتبة', false), Ch('channel', 'الروم')]],
  // السجن والبلاك ليست
  setblacklist: ['jail', 'تجهيز رتبة البلاك ليست وإخفاء كل الرومات عنها', [Ro('role', 'رتبة موجودة (فاضي = ينشئ جديدة)', false)]],
  blacklist: ['jail', 'إضافة عضو للبلاك ليست (ما يشوف أي روم)', [U('user', 'العضو'), reason]],
  unblacklist: ['jail', 'فك عضو من البلاك ليست', [U('user', 'العضو')]],
  blexempt: ['jail', 'إعفاء عضو أو رتبة من البلاك ليست', [U('user', 'العضو', false), Ro('role', 'الرتبة', false)]],
  setprison: ['jail', 'تجهيز نظام السجن وتحديد الروم الصوتي', [Ch('channel', 'الروم الصوتي للسجن', true)]],
  prison: ['jail', 'سجن عضو لمدة (المدة تنحسب وهو داخل روم السجن)', [U('user', 'العضو'), S('duration', 'المدة مثل 30m أو 2h'), reason]],
  unprison: ['jail', 'إخراج عضو من السجن', [U('user', 'العضو')]],
  prisoners: ['jail', 'عرض المسجونين والمدة المتبقية', []],
  // الترحيب
  setwelcome: ['welcome', 'تحديد روم الترحيب (بدون روم = إيقاف)', [Ch('channel', 'الروم')], o => [o.channel ? mt.channel(o.channel) : 'off']],
  welcomepos: ['welcome', 'تحديد مكان صورة العضو داخل صورة الترحيب', [I('x', 'مركز الدائرة أفقي'), I('y', 'مركز الدائرة عمودي'), I('size', 'قطر الدائرة')]],
  testwelcome: ['welcome', 'تجربة رسالة الترحيب عليك', []],
  welcomedm: ['welcome', 'رسالة خاصة تنرسل للعضو عند دخوله ({user} {server})', [S('text', 'النص أو off')]],
  autorole: ['welcome', 'رتبة تلقائية عند الدخول (مرة تضيف ومرة تحذف)', [Ro('role', 'الرتبة')]],
  // التكت
  ticketpanel: ['tickets', 'إرسال لوحة فتح التكت', [Ch('channel', 'الروم (فاضي = الحالي)')]],
  ticketcat: ['tickets', 'إدارة أقسام التكت (الأسهل من الداشبورد)', [S('action', 'الإجراء', true, { ch: [['add', 'إضافة'], ['remove', 'حذف'], ['list', 'عرض']] }), S('name', 'اسم القسم', false), Ro('role', 'رتبة القسم', false), S('desc', 'الوصف', false), S('emoji', 'الايموجي', false)],
    o => o.action === 'add' ? ['add', o.name || '', '|', o.desc || '', '|', o.emoji || '', '|', o.role ? mt.role(o.role) : ''].join(' ').split(/\s+/) : [o.action, ...(o.name || '').split(/\s+/)].filter(Boolean)],
  ticketset: ['tickets', 'إعدادات التكت (روم الطلبات/اللوق/الكاتيجوري/النوع)', [S('key', 'الإعداد', true, { ch: [['requests', 'روم الطلبات'], ['log', 'روم النسخ'], ['category', 'ايدي الكاتيجوري'], ['mode', 'النوع select/button'], ['panelimage', 'صورة اللوحة'], ['insideimage', 'صورة داخل التكت'], ['requestimage', 'صورة الطلبات']] }), S('value', 'القيمة (روم أو رابط أو ايدي)')],
    o => [o.key, /^\d{15,20}$/.test(o.value) && ['requests', 'log'].includes(o.key) ? mt.channel(o.value) : o.value]],
  // الأنظمة التلقائية
  autoreply: ['channels', 'الردود التلقائية (مثل بروبوت)', [S('action', 'الإجراء', true, { ch: [['add', 'إضافة رد نصي'], ['addreact', 'إضافة رياكشن'], ['wildcard', 'تبديل: يرد لو الكلمة داخل الرسالة'], ['remove', 'حذف'], ['list', 'عرض']] }), S('trigger', 'الكلمة', false), S('response', 'الرد أو الايموجيات', false)],
    o => [o.action, ...[o.trigger, o.response].filter(Boolean).join(' | ').split(/\s+/)]],
  autoline: ['channels', 'تفعيل الخط التلقائي في روم (مرة تفعل ومرة تعطل)', [Ch('channel', 'الروم', true)]],
  setline: ['channels', 'تغيير صورة الخط (رابط أو default)', [S('url', 'الرابط أو default')]],
  autoreact: ['channels', 'رياكشن تلقائي في روم', [Ch('channel', 'الروم', true), S('type', 'متى يتفاعل', true, { ch: [['text', 'رسائل نصية'], ['image', 'صور'], ['all', 'الكل'], ['off', 'إيقاف']] }), S('emojis', 'الايموجيات', false)],
    o => o.type === 'off' ? [mt.channel(o.channel), 'off'] : [mt.channel(o.channel), o.type, ...(o.emojis || '').split(/\s+/).filter(Boolean)]],
  colors: ['auto', 'إرسال لوحة اختيار الألوان (الرتب 1-15)', []],
  setcustomroom: ['auto', 'روم الرتب المخصصة (العضو يكتب "رولي")', [Ch('channel', 'الروم')], o => [o.channel ? mt.channel(o.channel) : 'off']],
  setcustomanchor: ['auto', 'رتبة المرجع: الرتب المخصصة تنحط تحتها', [Ro('role', 'الرتبة')]],
  // اللوقات
  setlog: ['logs', 'تحديد روم لنوع لوق أو لكل اللوقات (بدون روم = إيقاف)', [S('type', 'النوع أو all', true, { ac: 'logs' }), Ch('channel', 'الروم')], o => [o.type, o.channel ? mt.channel(o.channel) : 'off']],
  // الإعدادات
  setprefix: ['settings', 'تغيير بادئة الأوامر', [S('prefix', 'البادئة')]],
  highrole: ['settings', 'الرتبة العليا: كل من فيها أو أعلى يستخدم كل الأوامر', [Ro('role', 'الرتبة')]],
  setwarnrole: ['settings', 'رتبة تنعطى تلقائياً عند التحذير', [Ro('role', 'الرتبة')]],
  setspecial: ['settings', 'تحديد رتب الصور والهير واللايف', [S('type', 'النوع', true, { ch: [['images', 'صور'], ['here', 'هير'], ['live', 'لايف']] }), Ro('role', 'الرتبة')]],
  perm: ['settings', 'تحديد الرتبة اللي تستخدم أمر (مرة تضيف ومرة تحذف)', [S('command', 'الأمر', true, { ac: 'cmds' }), Ro('role', 'الرتبة', false), B('clear', 'مسح كل رتب هذا الأمر')],
    o => [o.command, o.clear ? 'clear' : o.role ? mt.role(o.role) : ''].filter(Boolean)],
  alias: ['settings', 'إضافة اختصار لأمر', [S('short', 'الاختصار'), S('command', 'الأمر', true, { ac: 'cmds' })]],
  unalias: ['settings', 'حذف اختصار', [S('short', 'الاختصار')]],
  aliases: ['settings', 'عرض كل الاختصارات', []],
  setstatus: ['settings', 'تغيير حالة البوت (يلعب/بث/..)', [S('type', 'النوع', true, { ch: [['playing', 'يلعب'], ['streaming', 'بث'], ['watching', 'يشاهد'], ['listening', 'يستمع'], ['competing', 'يتنافس'], ['off', 'إزالة']] }), S('text', 'النص', false), S('url', 'رابط البث', false)],
    o => [o.type, ...(o.text || '').split(/\s+/).filter(Boolean), ...(o.url ? [o.url] : [])]],
  backup: ['settings', 'إرسال نسخة كاملة من نظام البوت والإعدادات', []],
  restore: ['settings', 'استرجاع الإعدادات من آخر نسخة', []],
  addemoji: ['settings', 'إضافة ايموجي للسيرفر من أي مكان', [S('emoji', 'الايموجي أو رابط', false), S('name', 'الاسم', false), F('file', 'صورة')]],
  rules: ['settings', 'إرسال القوانين بصورها', [Ch('channel', 'الروم (فاضي = الحالي)')]],
  id: ['info', 'بطاقة الـ XP حقتك أو حقت عضو', [U('user', 'العضو', false)]],
  hide: ['channels', 'إخفاء شات', [Ch('channel', 'الشات')]],
  show: ['channels', 'إظهار شات', [Ch('channel', 'الشات')]],
  hideall: ['channels', 'إخفاء كل الشاتات', []],
  mhide: ['channels', 'إخفاء عدة شاتات', [S('list', '#شات #شات')]],
  mshow: ['channels', 'إظهار عدة شاتات', [S('list', '#شات #شات')]],
  line: ['channels', 'إرسال خط الفاصل', []],
  cline: ['channels', 'مسح الخط التلقائي من شات', [Ch('channel', 'الشات')]],
  dautoreply: ['channels', 'حذف رد تلقائي بالكلمة', [S('word', 'الكلمة')]],
  dreply: ['channels', 'حذف رد برقمه', [I('number', 'رقم الرد')]],
  setrchat: ['channels', 'تعيين شات الردود (مرة تضيف ومرة تحذف)', [Ch('channel', 'الشات')]],
  dltrchat: ['channels', 'حذف شات الردود', [Ch('channel', 'الشات')]],
  setpic: ['channels', 'شات صور فقط (مرة تفعل ومرة تعطل)', [Ch('channel', 'الشات')]],
  avtchats: ['channels', 'شات أفتارات: صور فقط مع خط', [Ch('channel', 'الشات')]],
  avtclear: ['channels', 'مسح كل شاتات الأفتارات', []],
  feedrate: ['channels', 'شات التقييم: نجمة على كل رسالة', [Ch('channel', 'الشات')]],
  feel: ['channels', 'روم القصايد: بطاقة باسم الشاعر مع خط (مرة تفعل ومرة تعطل)', [Ch('channel', 'الشات')]],
  absrooms: ['channels', 'روم الغياب: قبول ورفض على كل طلب', [Ch('channel', 'الشات')]],
  setclear: ['channels', 'مسح تلقائي للرسائل بعد مدة', [Ch('channel', 'الشات'), S('time', '10s أو 5m أو off')]],
  setecolor: ['channels', 'لون الإمبد وبطاقة XP', [S('color', '#ff0000')]],
  embed: ['channels', 'إرسال إمبد', [Ch('channel', 'الشات'), S('text', 'الكلام')]],
  dashboard: ['settings', 'يرسل لك رابط دخول اللوحة بالخاص', []],
  // عام
  help: ['info', 'قائمة الأوامر مصنفة مع الشرح', []],
};
const optsUsage = (name, prefix = '!') => { const m = META[name]; return `${prefix}${name} ` + (m?.[2] || []).filter(x => x.t !== 'file').map(x => x.r ? `<${x.d}>` : `[${x.d}]`).join(' '); };
module.exports = { META, CATS, optsUsage };

// بناء مصفوفة args من الخيارات (يستخدمها السلاش والداشبورد)
function buildArgs(name, o) {
  const m = META[name]; if (!m) return [];
  if (m[3]) return m[3](o).filter(x => x !== undefined && x !== '');
  const a = [];
  for (const x of m[2]) {
    const v = o[x.n]; if (v === undefined || v === null || v === '' || x.t === 'file' || x.t === 'bool') continue;
    if (mt[x.t]) a.push(mt[x.t](v)); else a.push(...String(v).split(/\s+/).filter(Boolean));
  }
  return a;
}
module.exports.buildArgs = buildArgs;
