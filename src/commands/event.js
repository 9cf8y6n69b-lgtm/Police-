const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { cmd, category, o } = require('../framework');
const { sendTo } = require('../core');
const { embed, list, ts, rel, COLORS, clip } = require('../util');

const find = (c) => c.g.records.events.find((x) => x.id === c.int('id'));
const joinBtn = (id) => new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`ev:join:${id}`).setLabel('تسجيل حضور').setEmoji('✅').setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId(`ev:leave:${id}`).setLabel('اعتذار').setEmoji('❌').setStyle(ButtonStyle.Secondary));
const view = (c, ev) => embed({ title: `📅 ${ev.title}`, desc: ev.desc || undefined, color: ev.status === 'cancelled' ? COLORS.red : COLORS.gold, fields: [['الموعد', `${ts(ev.at, 'F')}\n${rel(ev.at)}`, true], ['المنظّم', `<@${ev.by}>`, true], ['القطاع', ev.sector === 'all' ? 'الجميع' : c.g.sectors[ev.sector]?.name ?? '—', true], ['الحضور', `${ev.attendees.length}${ev.max ? `/${ev.max}` : ''}`, true], ['الحالة', { open: '🟢 مفتوحة', started: '▶️ بدأت', ended: '🏁 انتهت', cancelled: '❌ ملغاة' }[ev.status], true]] });

module.exports = category('event', 'الفعاليات والاجتماعات: تنظيم وتسجيل حضور', [
  cmd('create', 'إنشاء فعالية أو اجتماع', [o.str('title', 'العنوان', true), o.int('minutes', 'تبدأ بعد كم دقيقة', true, { min_value: 5, max_value: 20160 }), o.str('desc', 'الوصف'), o.int('max', 'الحد الأقصى للحضور', false, { min_value: 1, max_value: 200 }), o.str('sector', 'القطاع أو all', false, { autocomplete: true })], 'officer', async (c) => {
    const sid = c.str('sector') || c.homeSector() || 'all'; if (sid !== 'all' && !c.g.sectors[sid]) return c.err('قطاع غير صحيح.');
    if (sid === 'all' && !c.isCommand()) return c.err('الفعاليات العامة للقيادة العليا فقط.');
    const ev = { id: c.nextId('event'), title: clip(c.str('title'), 80), desc: clip(c.str('desc') || '', 400), sector: sid, at: Date.now() + c.int('minutes') * 6e4, max: c.int('max') || 0, attendees: [], status: 'open', by: c.uid };
    c.g.records.events.push(ev); c.save();
    const payload = { embeds: [view(c, ev)], components: [joinBtn(ev.id)] };
    if (sid === 'all') { const ch = c.guild.channels.cache.get(c.g.config.channels.announce); if (ch) await ch.send(payload).catch(() => {}); } else await sendTo(c.guild, c.g, sid, 'circulars', payload);
    return c.ok(`أُنشئت الفعالية **#${ev.id}** (${ts(ev.at, 'R')}).`);
  }),
  cmd('list', 'الفعاليات القادمة', [], 'viewer', async (c) => {
    const me = c.homeSector(); const rows = c.g.records.events.filter((e) => ['open', 'started'].includes(e.status) && (e.sector === 'all' || e.sector === me || c.isCommand())).sort((a, b) => a.at - b.at);
    return c.info(`📅 الفعاليات (${rows.length})`, list(rows, (e) => `**#${e.id}** ${e.title} — ${ts(e.at, 'f')} — ${e.attendees.length} حضور`, 12));
  }),
  cmd('join', 'تسجيل حضور فعالية', [o.int('id', 'رقم الفعالية', true)], 'member', async (c) => {
    const ev = find(c); if (!ev || ev.status !== 'open') return c.err('فعالية غير متاحة.');
    if (ev.attendees.includes(c.uid)) return c.err('أنت مسجل بالفعل.'); if (ev.max && ev.attendees.length >= ev.max) return c.err('اكتمل العدد.');
    ev.attendees.push(c.uid); c.save(); return c.ok(`تم تسجيلك في **${ev.title}**.`);
  }),
  cmd('leave', 'الاعتذار عن فعالية', [o.int('id', 'رقم الفعالية', true)], 'member', async (c) => {
    const ev = find(c); if (!ev) return c.err('فعالية غير موجودة.'); ev.attendees = ev.attendees.filter((x) => x !== c.uid); c.save(); return c.ok('تم الاعتذار.');
  }),
  cmd('start', 'بدء الفعالية ومنشن الحضور', [o.int('id', 'رقم الفعالية', true)], 'officer', async (c) => {
    const ev = find(c); if (!ev || ev.status !== 'open') return c.err('فعالية غير متاحة.'); if (ev.by !== c.uid && !c.isLeader(ev.sector === 'all' ? null : ev.sector)) return c.err('للمنظّم أو القيادة فقط.');
    ev.status = 'started'; c.save();
    await c.send({ content: ev.attendees.map((id) => `<@${id}>`).join(' ') || undefined, embeds: [embed({ title: `▶️ بدأت: ${ev.title}`, color: COLORS.green, desc: 'تفضلوا بالانضمام الآن!' })] });
  }),
  cmd('end', 'إنهاء الفعالية', [o.int('id', 'رقم الفعالية', true), o.int('points', 'نقاط حضور لكل مشارك', false, { min_value: 0, max_value: 50 })], 'officer', async (c) => {
    const ev = find(c); if (!ev || !['open', 'started'].includes(ev.status)) return c.err('فعالية غير متاحة.');
    if (ev.by !== c.uid && !c.isLeader(ev.sector === 'all' ? null : ev.sector)) return c.err('للمنظّم أو القيادة فقط.');
    ev.status = 'ended'; const p = c.int('points') || 0; if (p) ev.attendees.forEach((id) => { if (c.g.members[id]) c.g.members[id].points += p; }); c.save();
    return c.ok(`انتهت الفعالية. حضر ${ev.attendees.length}${p ? ` ومُنح كل منهم ${p} نقطة` : ''}.`);
  }),
  cmd('cancel', 'إلغاء فعالية', [o.int('id', 'رقم الفعالية', true), o.str('reason', 'السبب')], 'officer', async (c) => {
    const ev = find(c); if (!ev) return c.err('فعالية غير موجودة.'); if (ev.by !== c.uid && !c.isLeader(ev.sector === 'all' ? null : ev.sector)) return c.err('للمنظّم أو القيادة فقط.');
    ev.status = 'cancelled'; c.save(); return c.ok(`أُلغيت الفعالية #${ev.id}.`);
  }),
]);
module.exports.joinBtn = joinBtn; module.exports.view = view;
