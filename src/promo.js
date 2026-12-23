// نظام الترقيات: سلم رتب بالنقاط. كل درجة = (نقاط، رتبة، مصدر)
// المصدر: all = كل النقاط المكتسبة (ما تنقص لو صرفتها بالمتجر) • tickets = نقاط التكت فقط (للإداريين)
const db = require('./db');
const eco = require('./eco');
const ui = require('./ui');
const { E } = require('./icons');
const { BRAND } = require('./config');

const SRC = { all: 'كل النقاط المكتسبة', tickets: 'نقاط التكت فقط' };
const P = gid => db.guild(gid).promo;
const valueOf = (u, src) => (src === 'tickets' ? u.tkPts || 0 : u.earned ?? u.points);
const steps = (p, src) => p.ladder.filter(s => (s.source || 'all') === src).sort((a, b) => a.points - b.points);
const note = (t, good = true) => ui.msg(ui.box({ body: `${E(good ? 'check' : 'cross')} ${t}` }), { eph: true });

// سطر "الترقية القادمة" يظهر في /balance
function nextLine(gid, uid) {
  const p = P(gid); if (!p.ladder.length) return '';
  const u = eco.U(gid, uid), out = [];
  for (const src of ['all', 'tickets']) {
    const st = steps(p, src); if (!st.length) continue;
    const v = valueOf(u, src), nx = st.find(s => s.points > v);
    if (nx) out.push(`${E('up')} الترقية القادمة (${SRC[src]}): <@&${nx.roleId}> بعد **${(nx.points - v).toLocaleString('en')}** نقطة (${v.toLocaleString('en')}/${nx.points.toLocaleString('en')})`);
    else out.push(`${E('trophy')} وصلت لأعلى رتبة في سلم ${SRC[src]}.`);
  }
  return out.join('\n');
}

async function grant(client, guild, p, uid, u, src, target, track) {
  u.promo ||= {};
  if (u.pf && Date.now() - u.pf < 30 * 60e3) return;                   // فشل قريب: ننتظر نصف ساعة
  const role = guild.roles.cache.get(target.roleId);
  if (!role) { u.promo[src] = target.roleId; eco.touch(); return; }    // الرتبة انحذفت
  const member = await guild.members.fetch(uid).catch(() => null);
  if (!member) { u.promo[src] = target.roleId; eco.touch(); return; }  // العضو طلع
  const had = member.roles.cache.has(target.roleId);
  try {
    if (!had) await member.roles.add(target.roleId, 'ترقية بالنقاط');
    if (p.replace) {
      const lower = track.filter(s => s.roleId !== target.roleId && member.roles.cache.has(s.roleId)).map(s => s.roleId);
      if (lower.length) await member.roles.remove(lower, 'ترقية بالنقاط');
    }
  } catch (e) {
    u.pf = Date.now(); eco.touch();
    console.error('[promo]', `ما قدرت أعطي الرتبة ${role.name}:`, e.message, '— تأكد إن رتبة البوت أعلى من الرتبة');
    return;
  }
  u.promo[src] = target.roleId; u.pf = null; eco.touch();
  if (had) return;                                                      // كان عنده الرتبة من قبل: بدون إعلان
  const v = valueOf(u, src);
  const text = `${E('up')} ترقية! <@${uid}> وصل لرتبة <@&${target.roleId}> (${v.toLocaleString('en')} نقطة)`;
  const ch = p.log && guild.channels.cache.get(p.log);
  ch?.send({ ...ui.msg(ui.box({ title: 'ترقية جديدة', body: text, footer: BRAND })), allowedMentions: { parse: [] } }).catch(() => {});
  member.send(ui.msg(ui.box({ title: `${E('up')} مبروك الترقية!`, body: `وصلت لرتبة **${role.name}** في **${guild.name}** (${v.toLocaleString('en')} نقطة).`, footer: BRAND }))).catch(() => {});
}

// يفحص كل دقيقة. حد أقصى 25 عضو لكل سيرفر بالدورة عشان ما نضغط الـ API
async function tick(client) {
  for (const guild of client.guilds.cache.values()) {
    const p = P(guild.id); if (!p.ladder.length) continue;
    const users = eco.G(guild.id).users;
    let budget = 25;
    for (const src of ['all', 'tickets']) {
      const track = steps(p, src); if (!track.length) continue;
      for (const [uid, u] of Object.entries(users)) {
        if (budget <= 0) break;
        const v = valueOf(u, src); let target = null;
        for (const s of track) if (v >= s.points) target = s;
        if (!target || u.promo?.[src] === target.roleId) continue;
        budget--;
        await grant(client, guild, p, uid, u, src, target, track);
      }
    }
  }
}

function start(client) {
  client.once('ready', () => setInterval(() => tick(client).catch(e => console.error('[promo]', e.message)), 60000));
}

async function command(i) {
  const p = P(i.guildId), sub = i.options.getSubcommand();
  if (sub === 'add') {
    const points = i.options.getInteger('points'), role = i.options.getRole('role'), source = i.options.getString('source') || 'all';
    p.ladder = p.ladder.filter(s => s.roleId !== role.id);
    p.ladder.push({ points, roleId: role.id, source }); db.save();
    const me = i.guild.members.me;
    const warn = role.managed || (me && role.position >= me.roles.highest.position) ? `\n${E('cross')} تنبيه: رتبة البوت لازم تكون **أعلى** من ${role} وإلا ما يقدر يعطيها.` : '';
    return i.reply(note(`تمت إضافة درجة: **${points.toLocaleString('en')}** نقطة (${SRC[source]}) ← ${role}${warn}`));
  }
  if (sub === 'remove') {
    const role = i.options.getRole('role'), n = p.ladder.length;
    p.ladder = p.ladder.filter(s => s.roleId !== role.id); db.save();
    return i.reply(note(n === p.ladder.length ? 'هذي الرتبة مو بالسلم.' : 'تم حذف الدرجة.', n !== p.ladder.length));
  }
  if (sub === 'log') { p.log = i.options.getChannel('channel').id; db.save(); return i.reply(note(`روم إعلان الترقيات: <#${p.log}>`)); }
  if (sub === 'mode') { p.replace = i.options.getBoolean('replace'); db.save(); return i.reply(note(p.replace ? 'عند الترقية تُسحب رتبة الدرجة السابقة.' : 'رتب الدرجات السابقة تبقى مع العضو.')); }
  if (sub === 'progress') {
    const u = i.options.getUser('user') || i.user;
    return i.reply(ui.msg(ui.box({ title: `تقدّم ${u.displayName || u.username}`, body: nextLine(i.guildId, u.id) || 'ما فيه سلم ترقيات بعد.', footer: BRAND }), { eph: true }));
  }
  // list
  const lines = ['all', 'tickets'].flatMap(src => steps(p, src).map(s => `**${s.points.toLocaleString('en')}** نقطة ← <@&${s.roleId}> • ${SRC[src]}`));
  return i.reply(ui.msg(ui.box({
    title: `${E('up')} سلم الترقيات`,
    body: `${lines.join('\n') || 'ما فيه درجات. أضف بـ `/promo add`.'}\n\n**سحب الرتبة السابقة:** ${p.replace ? 'نعم' : 'لا'} • **روم الإعلان:** ${p.log ? `<#${p.log}>` : '—'}`,
    footer: BRAND,
  }), { eph: true }));
}

module.exports = { start, command, nextLine, tick };
