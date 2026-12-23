// كارد العقوبات (تحذير / تايم أوت / باند / طرد / سجن وفكها) في روم لوق "punish"
const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const cards = require('./cards');
const { sendLog } = require('./logsend');

const KINDS = {
  warn: ['تحذير', 0xd9a21b], timeout: ['تايم أوت', 0x4f5bd5], untimeout: ['فك تايم أوت', 0x3ba776],
  ban: ['باند', 0xd64545], unban: ['فك باند', 0x3ba776], kick: ['طرد', 0xe0782b], jail: ['سجن', 0x8a5bd6], release: ['إفراج', 0x3ba776],
};
// كل نوع له روم لحاله (punish_warn ...)، وإذا ما انحدد يروح للروم العام punish
const ROOM = { warn: 'warn', timeout: 'timeout', untimeout: 'timeout', ban: 'ban', unban: 'ban', kick: 'kick', jail: 'jail', release: 'jail' };
function dur(ms) {
  const s = Math.max(0, Math.round(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return [d && `${d} يوم`, h && `${h} ساعة`, m && `${m} دقيقة`].filter(Boolean).join(' و ') || `${s} ثانية`;
}

// kind, mod (id أو user أو member), targetId, reason, ms (للتايم/السجن), link, extra[] (أسطر إضافية)
async function post(guild, { kind, mod, targetId, reason, ms, link, extra = [] }) {
  try {
    const [title, color] = KINDS[kind]; const modId = mod?.id || mod;
    const mu = await guild.client.users.fetch(modId).catch(() => null);
    const timed = ms && (kind === 'timeout' || kind === 'jail');
    const lines = [
      `**إلى :** <@${targetId}>`,
      `**بواسطة :** <@${modId}>`,
      link ? `**الرسالة :** [اضغط هنا](${link})` : '',
      ...(kind === 'ban' ? ['**المدة :** دائم'] : []),
      ...(timed ? [`**المدة :** ${dur(ms)}`, `**ينتهي في :** <t:${Math.floor((Date.now() + ms) / 1000)}:f>`] : []),
      ...extra.filter(Boolean),
    ].filter(Boolean);
    const clean = String(reason || 'بدون سبب').replace(/`/g, "'").slice(0, 600);
    const file = new AttachmentBuilder(cards.punishIcon(kind), { name: 'p.png' });
    const e = new EmbedBuilder().setColor(color).setTitle(title)
      .setAuthor({ name: guild.name, iconURL: guild.iconURL() || undefined })
      .setDescription(`${lines.join('\n')}\n\`\`\`السبب : ${clean}\`\`\``)
      .setThumbnail('attachment://p.png')
      .setFooter({ text: mu?.username || 'النظام', iconURL: mu?.displayAvatarURL() }).setTimestamp();
    const g = require('./db').guild(guild.id), own = `punish_${ROOM[kind]}`;
    await sendLog(guild, g.logs[own] ? own : 'punish', { embeds: [e], files: [file] });
  } catch (e) { console.error('[punish]', e.message); }
}

module.exports = { post, dur, KINDS };
