const { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');
const db = require('./db');
const fw = require('./framework');
const { Ctx, newRec, addHistory } = require('./core');
const { embed, COLORS, ts, clip } = require('./util');
const { startDutyFlow, endDutyFlow, breakFlow, resumeFlow } = require('./actions');
const T = require('./commands/ticket');
const AP = require('./commands/apply');
const LV = require('./commands/leave');
const EV = require('./commands/event');

const EPH = 64;

function allowed(c, perm) {
  switch (perm) {
    case 'any': return true;
    case 'member': return !!c.me() && c.me().status !== 'discharged';
    case 'viewer': return (!!c.me() && c.me().status !== 'discharged') || c.isLeader();
    case 'officer': return c.isOfficer();
    case 'leader': return c.isLeader();
    case 'command': return c.isCommand();
    case 'staff': return c.isStaff();
    case 'admin': return c.isAdmin();
    default: return false;
  }
}
const DENY = { viewer: 'هذا الأمر للمنسوبين المسجلين وقيادة القطاعات.', member: 'هذا الأمر للمنسوبين المسجلين فقط. اطلب من قائدك تسجيلك بـ `/member enlist`.', officer: 'هذا الأمر للضباط (نقيب فما فوق) وقيادة القطاعات.', leader: 'هذا الأمر لقيادة القطاعات.', command: 'هذا الأمر للقيادة العليا.', staff: 'هذا الأمر للإدارة والإشراف.', admin: 'هذا الأمر لإدارة السيرفر فقط.' };

async function onCommand(i, client) {
  const cat = fw.all().find((x) => x.name === i.commandName); if (!cat) return;
  const def = cat.cmds.find((x) => x.name === i.options.getSubcommand()); if (!def) return;
  const c = new Ctx(i, client);
  if (!allowed(c, def.perm)) return c.err(DENY[def.perm] || 'لا تملك صلاحية.');
  try { await def.run(c); } catch (e) {
    console.error(`[/${i.commandName} ${def.name}]`, e);
    const msg = e?.code === 50013 ? 'ينقص البوت صلاحية أو أن رتبة رول البوت أدنى من الهدف.' : 'حدث خطأ غير متوقع أثناء التنفيذ.';
    await c.err(msg).catch(() => {});
  }
}

async function onAutocomplete(i) {
  const f = i.options.getFocused(true); const g = db.guild(i.guild.id);
  if (f.name !== 'sector') return i.respond([]);
  const q = String(f.value).toLowerCase();
  const rows = Object.values(g.sectors).map((s) => ({ name: `${s.emoji} ${s.name}`, value: s.id }));
  if (['circular', 'event'].includes(i.commandName)) rows.unshift({ name: '🌐 الجميع (all)', value: 'all' });
  await i.respond(rows.filter((r) => r.name.toLowerCase().includes(q) || r.value.includes(q)).slice(0, 25));
}

const eph = (text, ok = true) => ({ embeds: [embed({ desc: `${ok ? '✅' : '⛔'} ${text}`, color: ok ? COLORS.green : COLORS.red, ts: false })], flags: EPH });
const canReview = (c, sectorId) => c.isStaff() || c.isLeader(sectorId);

const field = (id, label, style, opts = {}) => new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(opts.required !== false).setMaxLength(opts.max || 200).setPlaceholder(opts.ph || ''));

async function onButton(i, client) {
  const [kind, action, arg] = i.customId.split(':');
  const c = new Ctx(i, client); const g = c.g;

  if (kind === 'du') {
    const rec = c.me(); let r;
    if (action === 'start') { if (rec && arg && rec.sector !== arg) return i.reply(eph('هذه لوحة قطاع آخر.', false)); r = await startDutyFlow({ guild: c.guild, g, rec }); }
    else if (action === 'end') r = await endDutyFlow({ guild: c.guild, g, rec });
    else if (action === 'break') r = breakFlow(g, rec);
    else if (action === 'resume') r = resumeFlow(g, rec);
    c.save(); return i.reply(eph(r.text, r.ok));
  }
  if (kind === 'tk') {
    const t = T.byChannel(g, i.channelId); if (!t) return i.reply(eph('هذه التذكرة غير مفتوحة.', false));
    if (action === 'claim') {
      if (!c.isStaff()) return i.reply(eph('للدعم الفني فقط.', false));
      if (t.claimedBy) return i.reply(eph(`مستلمة من <@${t.claimedBy}>.`, false));
      t.claimedBy = c.uid; c.save(); await i.update({ components: [T.ticketButtons(true)] });
      return i.followUp({ embeds: [embed({ desc: `🙋 استلم ${i.user} التذكرة.`, ts: false })] });
    }
    if (action === 'close') {
      if (t.user !== c.uid && !c.isStaff()) return i.reply(eph('لا تملك صلاحية إغلاقها.', false));
      await i.reply({ embeds: [embed({ desc: '🔒 سيتم إغلاق التذكرة وحفظ النسخة خلال ثوانٍ…', ts: false })] });
      await T.closeTicket({ guild: c.guild, g, ticket: t, by: c.uid, reason: 'أُغلقت من الزر' }); c.save(); return;
    }
  }
  if (kind === 'ap') {
    if (action === 'open') {
      if (!g.config.apply.open) return i.reply(eph('باب التقديم مغلق حالياً.', false));
      if (g.records.blacklist[c.uid]) return i.reply(eph('لا يمكنك التقديم حالياً.', false));
      if (g.members[c.uid] && g.members[c.uid].status !== 'discharged') return i.reply(eph('أنت مسجل في قطاع بالفعل.', false));
      if (g.records.applications.some((a) => a.user === c.uid && ['pending', 'interview', 'passed'].includes(a.status))) return i.reply(eph('لديك طلب قيد المراجعة بالفعل.', false));
      const names = Object.values(g.sectors).map((s) => s.name).join(' / ');
      const m = new ModalBuilder().setCustomId('ap:modal').setTitle('التقديم العسكري').addComponents(
        field('name', 'اسمك/معرّفك في اللعبة', TextInputStyle.Short, { max: 40 }),
        field('age', 'عمرك', TextInputStyle.Short, { max: 3 }),
        field('sector', 'القطاع المطلوب', TextInputStyle.Short, { max: 40, ph: names.slice(0, 100) }),
        field('exp', 'خبراتك السابقة', TextInputStyle.Paragraph, { required: false, max: 500 }),
        field('why', 'لماذا تريد الانضمام؟', TextInputStyle.Paragraph, { max: 500 }),
      );
      return i.showModal(m);
    }
    const app = g.records.applications.find((a) => a.id === Number(arg)); if (!app) return i.reply(eph('طلب غير موجود.', false));
    if (!canReview(c, app.sector)) return i.reply(eph('لا تملك صلاحية مراجعة هذا الطلب.', false));
    if (action === 'acc') {
      await i.deferUpdate(); const r = await AP.accept({ guild: c.guild, g, app, sectorId: app.sector, by: c.uid }); c.save();
      await i.message.edit({ embeds: [AP.appEmbed(c, app)], components: [] }).catch(() => {});
      return i.followUp(eph(r.text, r.ok));
    }
    if (action === 'rej') return i.showModal(new ModalBuilder().setCustomId(`ap:rejm:${app.id}`).setTitle('رفض الطلب').addComponents(field('reason', 'سبب الرفض', TextInputStyle.Paragraph, { required: false, max: 300 })));
    if (action === 'int') return i.showModal(new ModalBuilder().setCustomId(`ap:intm:${app.id}`).setTitle('دعوة لمقابلة').addComponents(field('minutes', 'بعد كم دقيقة؟', TextInputStyle.Short, { max: 5, ph: '60' }), field('note', 'تعليمات المقابلة', TextInputStyle.Paragraph, { required: false, max: 300 })));
  }
  if (kind === 'lv') {
    const l = g.records.leaves.find((x) => x.id === Number(arg)); if (!l) return i.reply(eph('طلب غير موجود.', false));
    if (!c.isLeader(l.sector)) return i.reply(eph('لا تملك صلاحية.', false));
    await i.deferUpdate(); const r = await LV.decide({ guild: c.guild, g, leave: l, approved: action === 'ok', by: c.uid }); c.save();
    if (r.ok) await i.message.edit({ embeds: [r.embed], components: [] }).catch(() => {});
    return i.followUp(eph(r.text, r.ok));
  }
  if (kind === 'ci') {
    const circ = g.records.circulars.find((x) => x.id === Number(arg)); if (!circ) return i.reply(eph('التعميم غير موجود.', false));
    if (!g.members[c.uid]) return i.reply(eph('الاطلاع مسجّل للمنسوبين فقط.', false));
    if (!circ.readers.includes(c.uid)) circ.readers.push(c.uid); c.save(); return i.reply(eph('تم تسجيل اطلاعك على التعميم. شكراً لالتزامك 🫡'));
  }
  if (kind === 'ev') {
    const ev = g.records.events.find((x) => x.id === Number(arg)); if (!ev || ev.status !== 'open') return i.reply(eph('الفعالية غير متاحة.', false));
    if (!g.members[c.uid]) return i.reply(eph('للمنسوبين فقط.', false));
    if (action === 'join') { if (ev.attendees.includes(c.uid)) return i.reply(eph('أنت مسجل بالفعل.', false)); if (ev.max && ev.attendees.length >= ev.max) return i.reply(eph('اكتمل العدد.', false)); ev.attendees.push(c.uid); }
    else ev.attendees = ev.attendees.filter((x) => x !== c.uid);
    c.save(); await i.update({ embeds: [EV.view(c, ev)] }); return;
  }
}

async function onSelect(i, client) {
  if (i.customId !== 'tk:cat') return;
  const c = new Ctx(i, client);
  await i.deferReply({ flags: EPH });
  const r = await T.openTicket({ guild: c.guild, g: c.g, user: i.user, cat: i.values[0] }); c.save();
  // أعد ضبط القائمة
  i.message.edit({ components: i.message.components }).catch(() => {});
  return i.editReply({ embeds: [embed({ desc: `${r.ok ? '✅' : '⛔'} ${r.text}`, color: r.ok ? COLORS.green : COLORS.red, ts: false })] });
}

async function onModal(i, client) {
  const c = new Ctx(i, client); const g = c.g; const [kind, action, arg] = i.customId.split(':');
  if (kind !== 'ap') return;
  if (action === 'modal') {
    const txt = (k) => i.fields.getTextInputValue(k).trim();
    const want = txt('sector').toLowerCase();
    const s = Object.values(g.sectors).find((x) => x.id === want || x.name.toLowerCase() === want || x.name.includes(txt('sector')));
    const app = { id: c.nextId('application'), user: c.uid, name: clip(txt('name'), 40), age: clip(txt('age'), 3), exp: clip(txt('exp'), 500), why: clip(txt('why'), 500), sector: s?.id || null, sectorText: txt('sector'), status: 'pending', at: Date.now() };
    g.records.applications.push(app); c.save();
    const inbox = g.config.channels.applyInbox && c.guild.channels.cache.get(g.config.channels.applyInbox);
    const target = inbox || (s && c.guild.channels.cache.get(s.channels?.interviewResults));
    if (target) await target.send({ embeds: [AP.appEmbed(c, app)], components: [AP.reviewButtons(app.id)] }).catch(() => {});
    const pend = c.guild.roles.cache.get(g.config.roles.gen_pending); if (pend) await c.actor.roles.add(pend).catch(() => {});
    return i.reply(eph(`تم استلام طلبك رقم **#${app.id}**. ستصلك النتيجة في الخاص — فعّل رسائل الخاص.`));
  }
  const app = g.records.applications.find((a) => a.id === Number(arg)); if (!app) return i.reply(eph('طلب غير موجود.', false));
  if (!canReview(c, app.sector)) return i.reply(eph('لا تملك صلاحية.', false));
  if (action === 'rejm') {
    await i.deferReply({ flags: EPH }); const r = await AP.reject({ guild: c.guild, g, app, by: c.uid, reason: i.fields.getTextInputValue('reason') }); c.save();
    await i.message?.edit?.({ embeds: [AP.appEmbed(c, app)], components: [] }).catch(() => {}); return i.editReply(eph(r.text, r.ok));
  }
  if (action === 'intm') {
    const mins = Math.max(5, parseInt(i.fields.getTextInputValue('minutes'), 10) || 60);
    app.status = 'interview'; app.interviewAt = Date.now() + mins * 6e4; c.save();
    const u = await client.users.fetch(app.user).catch(() => null);
    const ok = u && await u.send({ embeds: [embed({ title: '🎤 دعوة لمقابلة شخصية', color: COLORS.blue, desc: `تمت دعوتك للمقابلة ${ts(app.interviewAt, 'F')}.\nالمكان: روم **قاعة المقابلات** الصوتي.\n${i.fields.getTextInputValue('note') || ''}` })] }).then(() => true).catch(() => false);
    return i.reply(eph(`دُعي <@${app.user}> للمقابلة.${ok ? '' : ' (خاصه مغلق، أبلغه يدوياً)'}`));
  }
}

async function route(i, client) {
  if (!i.guild) return;
  try {
    if (i.isChatInputCommand()) return await onCommand(i, client);
    if (i.isAutocomplete()) return await onAutocomplete(i);
    if (i.isButton()) return await onButton(i, client);
    if (i.isStringSelectMenu()) return await onSelect(i, client);
    if (i.isModalSubmit()) return await onModal(i, client);
  } catch (e) {
    console.error('[interaction]', e);
    try { if (i.deferred || i.replied) await i.followUp(eph('حدث خطأ غير متوقع.', false)); else if (i.isRepliable()) await i.reply(eph('حدث خطأ غير متوقع.', false)); } catch { /* تجاهل */ }
  }
}

module.exports = { route };
