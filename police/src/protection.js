const db = require('./db');
const { v2 } = require('./utils');

const norm = s => s.toLowerCase().replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/(.)\1{2,}/g, '$1');
const INVITE = /(discord\.gg|discord(app)?\.com\/invite)\/[\w-]+/i, LINK = /https?:\/\/[^\s]+/gi;
const spam = new Map(), last = new Map(), imgs = new Map();
const owners = (process.env.OWNER_IDS || '').split(',').map(s => s.trim());
setInterval(() => { const n = Date.now(); for (const [k, v] of imgs) if (n - v.t > 60000) imgs.delete(k); }, 30000).unref();

async function punish(msg, why, timeoutMin = 0) {
  msg.delete().catch(() => {});
  msg.author.send(v2(`تمت مخالفة في **${msg.guild.name}**\nالسبب: ${why}`)).catch(() => {});
  const n = await msg.channel.send(v2(`${msg.author} ${why}`)).catch(() => null);
  if (n) setTimeout(() => n.delete().catch(() => {}), 5000);
  if (timeoutMin) msg.member.timeout(timeoutMin * 60000, 'حماية السبام').catch(() => {});
  msg.client.emit('modAction', { guild: msg.guild, type: 'automod', modId: msg.client.user.id, targetId: msg.author.id, reason: why });
}
const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');

module.exports = client => {
  client.on('messageCreate', async msg => {
    if (!msg.guild || msg.author.bot || !msg.member) return;
    const g = db.guild(msg.guildId), p = g.protect;
    if (g.blockedImg.includes(msg.author.id) && msg.attachments.some(isImg)) return punish(msg, 'ممنوع عليك إرسال الصور.');
    if (msg.member.permissions.has('Administrator') || owners.includes(msg.author.id)) return;
    if (p.exemptChannels.includes(msg.channelId) || msg.member.roles.cache.some(r => p.exemptRoles.includes(r.id))) return;
    const text = msg.content || '', key = msg.guildId + msg.author.id, now = Date.now();

    if (p.invites.on && INVITE.test(text)) return punish(msg, 'ممنوع نشر روابط الدعوات.');
    if (p.links.on) {
      const ls = text.match(LINK) || [];
      if (ls.some(l => !p.links.allow.some(d => l.includes(d)))) return punish(msg, 'ممنوع إرسال الروابط الخارجية.');
    }
    if (p.badwords.on && p.badwords.list.length) {
      const t = norm(text);
      if (p.badwords.list.some(w => t.includes(norm(w)))) return punish(msg, 'ممنوع استخدام الألفاظ المسيئة.');
    }
    if (p.imgmulti.on) {
      for (const a of [...msg.attachments.values()].filter(isImg)) {
        const k = `${key}:${a.size}:${a.name}`, e = imgs.get(k);
        if (e && e.ch !== msg.channelId && now - e.t < 60000) return punish(msg, 'ممنوع نشر نفس الصورة في أكثر من روم.');
        imgs.set(k, { ch: msg.channelId, t: now });
      }
    }
    if (p.repeat.on && text) {
      const t = norm(text), e = last.get(key);
      if (e && e.t === t && now - e.at < 60000) { e.c++; e.at = now; if (e.c >= p.repeat.count) { last.delete(key); return punish(msg, 'ممنوع تكرار نفس الكلام.'); } }
      else last.set(key, { t, c: 1, at: now });
    }
    if (p.spam.on) {
      const arr = (spam.get(key) || []).filter(x => now - x < p.spam.secs * 1000); arr.push(now); spam.set(key, arr);
      if (arr.length >= p.spam.count) { spam.delete(key); return punish(msg, 'ممنوع السبام.', p.spam.timeoutMin); }
    }
  });

  client.on('voiceStateUpdate', (_, s) => {
    if (s.channelId && db.guild(s.guild.id).blockedVoice.includes(s.id)) s.disconnect().catch(() => {});
  });
};
