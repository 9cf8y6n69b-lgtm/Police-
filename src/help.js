// /help أو /الاوامر: كل الأوامر مقسمة أقسام (قائمة اختيار)
const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const ui = require('./ui');
const { E, X } = require('./icons');
const { BRAND } = require('./config');

const SECTIONS = [
  { k: 'voice', t: 'الرومات المؤقتة', i: 'speaker', lines: [
    '`/setup voice` تفعيل النظام ونشر اللوحة', '`/setup image` صورة اللوحة', '`/setup report` روم البلاغات ورتبتها',
    '`/music add|remove|list` بوتات الموسيقى', '`/tempban add|remove|list` منع/تايم من إنشاء الرومات',
    'زر **إبلاغ عن تخريب** في اللوحة: السالفة ← قبول/رفض ← إجراءات (حذف الروم، باند، تايم أوت...)'] },
  { k: 'jail', t: 'السجن', i: 'lock', lines: [
    '`/jail setup` تجهيز السجن', '`/jail add` سجن عضو (مدة + سبب)', '`/jail release` إفراج', '`/jail list` السجناء', '`/jail history` سوابق عضو',
    '`/jail immune` رتبة مستثناة • `/jail keep` رتبة تبقى مع السجين', '`/jail quran` مصدر القرآن • `/jail durations` مدد المخالفات'] },
  { k: 'mod', t: 'الإدارة', i: 'hammer', lines: [
    '`/ban` `/unban` `/kick` `/timeout` `/untimeout` `/warn` `/warns`', '`/mod warn-roles` رتب التحذيرات • `/mod clear-warns`',
    'كلها بلوق الإدارة. نصياً: ban/باند • kick/طرد • timeout/تايم • warn/تحذير • jail/سجن • release/افراج'] },
  { k: 'eco', t: 'النقاط والستريك', i: 'flame', lines: [
    '`/eco streak` روم الستريك • `/eco streak-panel` لوحة الستريك', '`/top send` أو `-توب`: صورة التوب + أزرار (ستريك / شات / فويس / تفاعلي / نقاط) وتتحدث لحالها', '`/eco config` الأسعار والحدود، ونقاط الستريك اليومي والتكت والتقييم • `/eco milestone` جوائز المراحل • `/eco stats`',
    '`/points give|remove|set` • `/balance` رصيدك'] },
  { k: 'ticket', t: 'التكت وتقييم الإداريين', i: 'ticket', lines: [
    '`/ticket setup` الكاتجوري وروم اللوق ورتبة الإدارة وتفعيل التقييم', '`/ticket cat-add|cat-remove|cat-list` أقسام التكت (لكل قسم رتبة إداريين)', '`/ticket panel` نشر لوحة فتح التكت',
    '`/ticket points claim:20 per_star:5` نقاط الاستلام ونقاط كل نجمة', '`/ticket stats` إحصائيات إداري • `/ticket staff-top` أفضل الإداريين',
    'الإداري يستلم بزر **استلام** (ياخذ نقاط). عند **الإغلاق** صاحب التكت يقيّم الإداري من 1 إلى 5 (أو يتخطى) وينحفظ التقييم في اللوق.'] },
  { k: 'rank', t: 'رتب الإداريين', i: 'up', lines: [
    '`/myrank` أو `-رتبتي`: بطاقة تبين كم باقي للترقية (نقاط • تكت • أيام) + زر **طلب الترقية**',
    '`/rank setup` اللوق وروم الطلبات ورتبة المراجعين وAdmin • `/rank role` ربط رتب السلم • `/rank req` تعديل الشروط • `/rank panel` نشر لوحة الشرح',
    '`/rank enroll|check|promote|demote|admin|warn|unwarn|excuse` إدارة الأعضاء',
    'النقاط = تكت×10 + كل 100 رسالة×5 + كل ساعة فويس×3. العدّادات تبدأ من صفر بعد كل ترقية، وكل إنذار يأخر الترقية 7 أيام.'] },
  { k: 'promo', t: 'الترقيات بالنقاط', i: 'up', lines: [
    '`/promo add points:500 role:@رتبة source:` درجة بالسلم (كل النقاط المكتسبة، أو نقاط التكت فقط للإداريين)', '`/promo remove|list|log|mode|progress`',
    'الرتبة تنعطى تلقائياً أول ما توصل النقاط (فحص كل دقيقة)، والعضو يشوف ترقيته القادمة في `/balance`.'] },
  { k: 'shop', t: 'المتجر والمهام', i: 'cart', lines: [
    '`/shop add-role|add-shield|add-code|add-manual` إضافة منتج', '`/shop remove|list|panel|log`', '`/task add|remove|list|panel` مهام رابط تعطي نقاط'] },
  { k: 'auto', t: 'الردود والأرشيف والرتب', i: 'chat', lines: [
    '`/autoreply add|edit|list|remove|channels` ردود تلقائية (كلمة ← رد، بجملة أو نفس الكلمة، رومات وسماح برتبة)',
    '`/archive channel|mode|role|save|show` أرشيف: رد على رسالة واكتب **ارشيف** (أو آيدي/رابط الرسالة + ارشيف)',
    '`/rolecmd add|list|remove` أمر رتبة: مثل **صور @عضو** يعطيه الرتبة'] },
  { k: 'social', t: 'السوشل', i: 'link', lines: ['`/social add` ربط حساب (تيك توك/يوتيوب/تويتش/كيك/انستقرام/X/RSS)', '`/social list` • `/social test` إشعار تجريبي • `/social remove`'] },
  { k: 'apply', t: 'التقديمات', i: 'doc', lines: ['`/apply create` • `/apply question-add|question-remove`', '`/apply panel` نشر اللوحة • `/apply toggle` فتح/قفل • `/apply list|delete`'] },
  { k: 'content', t: 'التعليمات والخريطة', i: 'rename', lines: ['`/sticky set|remove|list` تعليمات ثابتة تنزل تحت كل رسالة', '`/map add|remove|list|publish` خريطة السيرفر'] },
  { k: 'setup', t: 'اللوقات والإعدادات', i: 'gear', lines: [
    '`/setup logs` تحديد روم لوق • `/setup logs-auto` ينشئ قنوات اللوقات', '`/prefix set|mode|show` البريفكس: بريفكس / بدون / الاثنين',
    '**الداشبورد** تقدر تضبط منه كل شي (تبويب الضبط).'] },
  { k: 'host', t: 'الاستضافة والنسخ', i: 'bot', lines: [
    '`/تشغيل` تشغيل بوت مستضاف • `/host upload|list|stop|restart|logs|remove`', '`/حالة` التحكم بالحالة (Teem Leo والمستضافة)',
    '`/backup` نسخة الحين • `/restore` استرجاع من ملف'] },
];

function payload(key) {
  const sec = SECTIONS.find(s => s.k === key);
  const body = sec ? sec.lines.map(l => `• ${l}`).join('\n')
    : SECTIONS.map(s => `${E(s.i)} **${s.t}** — ${s.lines.length}`).join('\n') + '\n\nاختر قسم من القائمة تحت عشان تشوف أوامره.';
  const menu = new StringSelectMenuBuilder().setCustomId('hp:sel').setPlaceholder('اختر قسم').addOptions([
    { label: 'كل الأقسام', value: 'all' },
    ...SECTIONS.map(s => ({ label: s.t, value: s.k, ...(X(s.i) ? { emoji: X(s.i) } : {}) })),
  ]);
  return ui.msg(ui.box({ title: sec ? `${E(sec.i)} ${sec.t}` : `${E('list')} الأوامر`, body, rows: [new ActionRowBuilder().addComponents(menu)], footer: `${BRAND} • /help` }));
}
const command = i => i.reply({ ...payload(null), flags: ui.V2 | ui.EPH });
const handle = i => i.isStringSelectMenu() && i.update(payload(i.values[0] === 'all' ? null : i.values[0]));

module.exports = { payload, command, handle };
