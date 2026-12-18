// تسهيل كتابة الأوامر: بدون حساسية لحالة الحروف، بالاسم بدل المنشن، أو بالرد على الشخص
const { idOf } = require('./utils');

const WORDS = { تشغيل: 'on', شغل: 'on', ايقاف: 'off', إيقاف: 'off', وقف: 'off', اضافة: 'add', إضافة: 'add', اضف: 'add', حذف: 'remove', عرض: 'list', الكل: 'all', صور: 'images', هير: 'here', لايف: 'live' };
const clean = s => String(s || '').replace(/^[@#]/, '').toLowerCase();

async function easy(msg, cmd, args) {
  const opts = cmd.opts || [], out = [...args], first = opts[0];
  // رد على رسالة العضو بدل المنشن
  if (first?.t === 'user' && msg.reference && !idOf(out[0])) {
    const r = await msg.fetchReference().catch(() => null);
    if (r) out.unshift(`<@${r.author.id}>`);
  }
  // اسم بدل المنشن (لازم الاسم كامل عشان ما ينفذ على الشخص الغلط)
  if (first && out[0] && !idOf(out[0])) {
    const n = clean(out[0]);
    if (first.t === 'user') {
      const found = await msg.guild.members.search({ query: n, limit: 10 }).catch(() => null);
      const hit = [...(found?.values() || [])].filter(m => [m.user.username, m.displayName].some(x => x.toLowerCase() === n));
      if (hit.length === 1) out[0] = `<@${hit[0].id}>`;
    } else if (first.t === 'channel') {
      const c = msg.guild.channels.cache.find(c => c.name.toLowerCase() === n);
      if (c) out[0] = `<#${c.id}>`;
    }
  }
  // الخيارات الثابتة: ON / On / تشغيل كلها تمشي
  opts.forEach((o, i) => {
    if (!o.ch || !out[i]) return;
    const v = WORDS[out[i]] || out[i].toLowerCase();
    if (o.ch.some(([x]) => x === v)) out[i] = v;
  });
  return out;
}
module.exports = { easy };
