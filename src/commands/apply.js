const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { cmd, category, o } = require('../framework');
const { newRec, addHistory, sendTo, syncRoles } = require('../core');
const { dm } = require('../actions');
const { embed, list, ts, COLORS, clip } = require('../util');
const { RANKS, CANDIDATE } = require('../ranks');
const setup = require('./setup');

const ST = { pending: '⏳ قيد المراجعة', interview: '🎤 مقابلة', accepted: '✅ مقبول', rejected: '❌ مرفوض', passed: '🟢 اجتاز المقابلة', failed: '🔴 لم يجتز' };
const find = (c) => c.g.records.applications.find((x) => x.id === c.int('id'));
const hr = async (c) => { if (c.isStaff() || c.isLeader()) return true; await c.err('هذا الأمر للقيادة وإدارة التوظيف فقط.'); return false; };

const reviewButtons = (id) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(`ap:acc:${id}`).setLabel('قبول').setEmoji('✅').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId(`ap:int:${id}`).setLabel('دعوة لمقابلة').setEmoji('🎤').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId(`ap:rej:${id}`).setLabel('رفض').setEmoji('❌').setStyle(ButtonStyle.Danger),
);
const appEmbed = (c, a) => embed({
  title: `📝 طلب تقديم #${a.id}`, color: a.status === 'accepted' ? COLORS.green : a.status === 'rejected' ? COLORS.red : COLORS.blue,
  fields: [['المتقدم', `<@${a.user}>`, true], ['الحالة', ST[a.status], true], ['القطاع المطلوب', c.g.sectors[a.sector]?.name ?? a.sectorText ?? '—', true],
    ['الاسم/المعرّف في اللعبة', a.name, true], ['العمر', a.age, true], ['الخبرة السابقة', a.exp || '—', false], ['سبب التقديم', a.why, false], ...(a.note ? [['ملاحظة المراجعة', a.note, false]] : [])],
});

// قبول الطلب: ينشئ ملف منسوب برتبة مرشح (يُستخدم من الأمر ومن الزر)
async function accept({ guild, g, app, sectorId, rank, by }) {
  if (['accepted', 'rejected'].includes(app.status)) return { ok: false, text: 'تم البت في هذا الطلب مسبقاً.' };
  const s = g.sectors[sectorId || app.sector];
  if (!s) return { ok: false, text: 'القطاع غير محدد. حدده بالأمر `/apply accept`.' };
  if (g.members[app.user] && g.members[app.user].status !== 'discharged') return { ok: false, text: 'المتقدم مسجل بالفعل في قطاع.' };
  const rec = newRec(app.user, s.id, rank ?? CANDIDATE);
  rec.callsign = app.name.slice(0, 24); addHistory(rec, 'enlist', `قبول طلب التقديم #${app.id} في ${s.name}`, by);
  g.members[app.user] = rec; app.status = 'accepted'; app.by = by; app.sector = s.id;
  const gm = await guild.members.fetch(app.user).catch(() => null);
  const res = await syncRoles(guild, gm, rec, g);
  if (gm) { const pend = guild.roles.cache.get(g.config.roles.gen_pending); if (pend) await gm.roles.remove(pend).catch(() => {}); }
  const e = embed({ title: '✅ تم قبول طلبك', color: COLORS.green, desc: `مبروك! قُبلت في **${s.name}** برتبة **${RANKS[rec.rank].name}**.\nابدأ بحضور دورة الأكاديمية ثم سجّل دوامك بـ \`/duty start\`.` });
  const u = await guild.client.users.fetch(app.user).catch(() => null); if (u) await dm(u, { embeds: [e] });
  await sendTo(guild, g, s.id, 'promotions', { content: `<@${app.user}>`, embeds: [embed({ title: '🪖 منسوب جديد من التقديم', color: s.color, fields: [['المنسوب', `<@${app.user}>`, true], ['الرتبة', RANKS[rec.rank].name, true], ['قبله', `<@${by}>`, true]] })] });
  await announceResult(guild, g, app);
  return { ok: true, text: `قُبل <@${app.user}> في ${s.name}.`, errors: res.errors };
}
async function reject({ guild, g, app, by, reason }) {
  if (['accepted', 'rejected'].includes(app.status)) return { ok: false, text: 'تم البت في هذا الطلب مسبقاً.' };
  app.status = 'rejected'; app.by = by; app.note = reason || '';
  const u = await guild.client.users.fetch(app.user).catch(() => null);
  if (u) await dm(u, { embeds: [embed({ title: '❌ نأسف، لم يُقبل طلبك', color: COLORS.red, desc: `السبب: ${reason || 'لم يستوفِ الشروط'}\nيمكنك التقديم مجدداً لاحقاً.` })] });
  await announceResult(guild, g, app);
  return { ok: true, text: `رُفض طلب <@${app.user}>.` };
}
async function announceResult(guild, g, app) {
  const ch = guild.channels.cache.get(g.config.channels.applyResults);
  if (ch) await ch.send({ content: `<@${app.user}>`, embeds: [embed({ title: `📊 نتيجة التقديم #${app.id}`, color: app.status === 'accepted' ? COLORS.green : COLORS.red, fields: [['المتقدم', `<@${app.user}>`, true], ['النتيجة', ST[app.status], true]] })] }).catch(() => {});
}

const cat = category('apply', 'نظام التقديم والتوظيف: طلبات ومقابلات وقبول', [
  cmd('panel', 'نشر لوحة التقديم في روم', [o.chan('channel', 'الروم (الافتراضي الحالي)', false, [0])], 'leader', async (c) => {
    const ch = c.chan('channel') || c.i.channel; await ch.send(setup.helpers.applyPanel(c.g)); return c.ok(`نُشرت لوحة التقديم في ${ch}.`);
  }),
  cmd('pending', 'الطلبات المعلّقة', [o.sector()], 'any', async (c) => {
    if (!(await hr(c))) return; const s = c.str('sector') ? c.sector() : null;
    const rows = c.g.records.applications.filter((a) => ['pending', 'interview', 'passed'].includes(a.status) && (!s || a.sector === s.id));
    return c.info(`📥 طلبات معلّقة (${rows.length})`, list(rows, (a) => `**#${a.id}** <@${a.user}> — ${c.g.sectors[a.sector]?.name ?? '؟'} — ${ST[a.status]}`, 20));
  }),
  cmd('view', 'عرض طلب تقديم', [o.int('id', 'رقم الطلب', true)], 'any', async (c) => {
    if (!(await hr(c))) return; const a = find(c); if (!a) return c.err('طلب غير موجود.'); return c.send({ embeds: [appEmbed(c, a)], components: ['pending', 'interview', 'passed'].includes(a.status) ? [reviewButtons(a.id)] : [] });
  }),
  cmd('accept', 'قبول طلب تقديم', [o.int('id', 'رقم الطلب', true), o.sector(false, 'القطاع (الافتراضي المطلوب)'), o.rank('rank', 'الرتبة (الافتراضي مرشح)')], 'any', async (c) => {
    if (!(await hr(c))) return; const a = find(c); if (!a) return c.err('طلب غير موجود.');
    const sid = c.str('sector') || a.sector; if (!c.isStaff() && !c.isLeader(sid)) return c.err('تقبل في قطاعك فقط.');
    await c.defer(); const r = await accept({ guild: c.guild, g: c.g, app: a, sectorId: sid, rank: c.int('rank') ?? undefined, by: c.uid }); c.save();
    return r.ok ? c.ok(r.text) : c.err(r.text);
  }),
  cmd('reject', 'رفض طلب تقديم', [o.int('id', 'رقم الطلب', true), o.str('reason', 'السبب')], 'any', async (c) => {
    if (!(await hr(c))) return; const a = find(c); if (!a) return c.err('طلب غير موجود.');
    await c.defer(); const r = await reject({ guild: c.guild, g: c.g, app: a, by: c.uid, reason: c.str('reason') }); c.save(); return r.ok ? c.ok(r.text) : c.err(r.text);
  }),
  cmd('interview', 'دعوة متقدم لمقابلة شخصية', [o.int('id', 'رقم الطلب', true), o.int('minutes', 'بعد كم دقيقة', true, { min_value: 5, max_value: 10080 }), o.str('note', 'تعليمات المقابلة')], 'any', async (c) => {
    if (!(await hr(c))) return; const a = find(c); if (!a) return c.err('طلب غير موجود.');
    a.status = 'interview'; a.interviewAt = Date.now() + c.int('minutes') * 6e4; a.by = c.uid; c.save();
    const u = await c.client.users.fetch(a.user).catch(() => null);
    const ok = u && await dm(u, { embeds: [embed({ title: '🎤 دعوة لمقابلة شخصية', color: COLORS.blue, desc: `تمت دعوتك للمقابلة ${ts(a.interviewAt, 'F')} (${ts(a.interviewAt, 'R')}).\nالمكان: روم **قاعة المقابلات** الصوتي.${c.str('note') ? `\n\n${c.str('note')}` : ''}` })] });
    return c.ok(`دُعي <@${a.user}> للمقابلة ${ts(a.interviewAt, 'R')}.${ok ? '' : ' (تعذّر إرسال خاص، أبلغه يدوياً)'}`);
  }),
  cmd('result', 'تسجيل نتيجة المقابلة', [o.int('id', 'رقم الطلب', true), o.bool('passed', 'هل اجتاز المقابلة؟', true), o.str('note', 'ملاحظة')], 'any', async (c) => {
    if (!(await hr(c))) return; const a = find(c); if (!a) return c.err('طلب غير موجود.');
    a.status = c.bool('passed') ? 'passed' : 'failed'; a.note = c.str('note') || ''; c.save();
    const ch = c.guild.channels.cache.get(c.g.sectors[a.sector]?.channels?.interviewResults); if (ch) await ch.send({ embeds: [appEmbed(c, a)] }).catch(() => {});
    return c.ok(`نتيجة المقابلة: ${ST[a.status]}.${c.bool('passed') ? `\nللقبول: \`/apply accept id:${a.id}\`` : ''}`);
  }),
  cmd('stats', 'إحصائيات التقديمات', [], 'any', async (c) => {
    if (!(await hr(c))) return; const rows = c.g.records.applications; const by = {}; rows.forEach((a) => { by[a.status] = (by[a.status] || 0) + 1; });
    return c.info('📊 إحصائيات التقديم', null, [['الإجمالي', String(rows.length), true], ['التقديم', c.g.config.apply.open ? '🟢 مفتوح' : '🔴 مغلق', true], ['الحالات', Object.entries(by).map(([k, v]) => `${ST[k]}: ${v}`).join('\n') || '—']]);
  }),
  cmd('toggle', 'فتح أو إغلاق باب التقديم', [], 'any', async (c) => {
    if (!c.isStaff()) return c.err('للإدارة فقط.'); c.g.config.apply.open = !c.g.config.apply.open; c.save(); return c.ok(`باب التقديم الآن: ${c.g.config.apply.open ? '🟢 مفتوح' : '🔴 مغلق'}`);
  }),
  cmd('mine', 'حالة طلب تقديمك', [], 'any', async (c) => {
    const a = [...c.g.records.applications].reverse().find((x) => x.user === c.uid); if (!a) return c.err('ليس لديك طلبات.');
    return c.send({ embeds: [appEmbed(c, a)] }, true);
  }),
]);
Object.assign(cat, { accept, reject, reviewButtons, appEmbed, ST });
module.exports = cat;
