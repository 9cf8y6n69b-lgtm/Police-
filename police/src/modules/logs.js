const { AuditLogEvent: AE } = require('discord.js');
const db = require('../db');
const { card, usage, UserError, findChannel, send } = require('../utils');

const TYPES = {
  ban: 'حظر عضو', unban: 'فك حظر', kick: 'طرد عضو', timeout: 'تايم أوت (إعطاء/فك)', command: 'استخدام أمر إشراف', warn: 'تحذير', automod: 'مخالفة الحماية',
  channelCreate: 'إنشاء روم', channelDelete: 'حذف روم', channelPerms: 'تعديل صلاحيات روم', thread: 'إنشاء ثريد',
  roleCreate: 'إنشاء رتبة', roleDelete: 'حذف رتبة', roleUpdate: 'تعديل رتبة', roleAdd: 'إعطاء رتبة', roleRemove: 'سحب رتبة',
  guild: 'تعديل السيرفر', invite: 'دعوات السيرفر', msgDelete: 'حذف رسالة', imgDelete: 'حذف صورة', msgEdit: 'تعديل رسالة',
  join: 'دخول عضو', leave: 'خروج عضو', nick: 'تغيير لقب', voiceJoin: 'دخول روم صوتي', voiceLeave: 'خروج من روم صوتي',
  voiceMove: 'تبديل روم صوتي', voiceMute: 'ميوت صوتي', voiceDeaf: 'كتم/دفن صوتي', voicePull: 'سحب عضو بين الرومات',
};
const isImg = a => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name || '');

async function L(guild, type, title, text, media = []) {
  const g = db.guild(guild.id);
  const id = g.logs.types[type] || g.logs.all; if (!id) return;
  const ch = guild.channels.cache.get(id); if (!ch?.isTextBased()) return;
  ch.send(card(`### ${title}\n${text}\n-# <t:${Math.floor(Date.now() / 1e3)}:F>`, { media, allow: { parse: [] } })).catch(() => {});
}
async function who(guild, type, targetId) {
  try {
    const a = await guild.fetchAuditLogs({ type, limit: 6 });
    const e = a.entries.find(e => (!targetId || e.targetId === targetId) && Date.now() - e.createdTimestamp < 8000);
    return e ? { by: e.executor, reason: e.reason, entry: e } : null;
  } catch { return null; }
}
const U = u => u ? `<@${u.id}> (\`${u.id}\`)` : 'غير معروف';
const permSig = c => JSON.stringify([...c.permissionOverwrites.cache.values()].map(x => [x.id, x.allow.bitfield.toString(), x.deny.bitfield.toString()]).sort());

const commands = [{
  name: 'setlog', aliases: ['لوق', 'تحديد-لوق'], category: 'settings',
  async run({ msg, args, g }) {
    const [t, c] = args;
    if (t === 'list' || t === 'انواع') {
      await send(msg, '### أنواع اللوقات\n' + Object.entries(TYPES).map(([k, v]) => `\`${k}\` — ${v}`).join('\n')); return { silent: true };
    }
    if (!t || (t !== 'all' && !TYPES[t])) throw usage(g, 'setlog <النوع|all> <#روم|off>   (setlog list لعرض الأنواع)');
    const ch = findChannel(msg.guild, c);
    if (c === 'off') { if (t === 'all') g.logs.all = null; else delete g.logs.types[t]; }
    else if (ch) { if (t === 'all') g.logs.all = ch.id; else g.logs.types[t] = ch.id; }
    else throw usage(g, 'setlog <النوع|all> <#روم|off>');
    db.save();
  },
}];

function init(client) {
  client.on('guildBanAdd', async b => { const w = await who(b.guild, AE.MemberBanAdd, b.user.id);
    L(b.guild, 'ban', 'حظر عضو', `العضو: ${U(b.user)}\nبواسطة: ${U(w?.by)}\nالسبب: ${w?.reason || b.reason || 'بدون'}`); });
  client.on('guildBanRemove', async b => { const w = await who(b.guild, AE.MemberBanRemove, b.user.id);
    L(b.guild, 'unban', 'فك حظر', `العضو: ${U(b.user)}\nبواسطة: ${U(w?.by)}\nالسبب: ${w?.reason || 'بدون'}`); });
  client.on('guildMemberAdd', m => L(m.guild, 'join', 'دخول عضو', `${U(m.user)}\nإنشاء الحساب: <t:${Math.floor(m.user.createdTimestamp / 1e3)}:R>`));
  client.on('guildMemberRemove', async m => {
    const w = await who(m.guild, AE.MemberKick, m.id);
    if (w) L(m.guild, 'kick', 'طرد عضو', `العضو: ${U(m.user)}\nبواسطة: ${U(w.by)}\nالسبب: ${w.reason || 'بدون'}`);
    else L(m.guild, 'leave', 'خروج عضو', U(m.user));
  });
  client.on('guildMemberUpdate', async (o, n) => {
    if (o.partial) return;
    if (o.nickname !== n.nickname) L(n.guild, 'nick', 'تغيير لقب', `${U(n.user)}\nقبل: ${o.nickname || 'لا يوجد'}\nبعد: ${n.nickname || 'لا يوجد'}`);
    if (o.communicationDisabledUntilTimestamp !== n.communicationDisabledUntilTimestamp) {
      const on = n.communicationDisabledUntilTimestamp > Date.now(), w = await who(n.guild, AE.MemberUpdate, n.id);
      L(n.guild, 'timeout', on ? 'إعطاء تايم أوت' : 'فك تايم أوت', `العضو: ${U(n.user)}\nبواسطة: ${U(w?.by)}${on ? `\nينتهي: <t:${Math.floor(n.communicationDisabledUntilTimestamp / 1e3)}:R>` : ''}\nالسبب: ${w?.reason || 'بدون'}`);
    }
    const add = n.roles.cache.filter(r => !o.roles.cache.has(r.id)), rem = o.roles.cache.filter(r => !n.roles.cache.has(r.id));
    if (add.size || rem.size) {
      const w = await who(n.guild, AE.MemberRoleUpdate, n.id);
      if (add.size) L(n.guild, 'roleAdd', 'إعطاء رتبة', `العضو: ${U(n.user)}\nالرتبة: ${add.map(r => `<@&${r.id}>`).join(' ')}\nبواسطة: ${U(w?.by)}`);
      if (rem.size) L(n.guild, 'roleRemove', 'سحب رتبة', `العضو: ${U(n.user)}\nالرتبة: ${rem.map(r => `<@&${r.id}>`).join(' ')}\nبواسطة: ${U(w?.by)}`);
    }
  });
  client.on('channelCreate', async c => { if (!c.guild) return; const w = await who(c.guild, AE.ChannelCreate, c.id);
    L(c.guild, 'channelCreate', 'إنشاء روم', `الروم: <#${c.id}> (${c.name})\nبواسطة: ${U(w?.by)}`); });
  client.on('channelDelete', async c => { if (!c.guild) return; const w = await who(c.guild, AE.ChannelDelete, c.id);
    L(c.guild, 'channelDelete', 'حذف روم', `الروم: ${c.name}\nبواسطة: ${U(w?.by)}`); });
  client.on('channelUpdate', async (o, n) => {
    if (!n.guild || permSig(o) === permSig(n)) return;
    const w = await who(n.guild, AE.ChannelOverwriteUpdate, null);
    L(n.guild, 'channelPerms', 'تعديل صلاحيات روم', `الروم: <#${n.id}>\nبواسطة: ${U(w?.by)}`);
  });
  client.on('threadCreate', t => t.guild && L(t.guild, 'thread', 'إنشاء ثريد', `الثريد: <#${t.id}> (${t.name})\nبواسطة: <@${t.ownerId}>`));
  client.on('roleCreate', async r => { const w = await who(r.guild, AE.RoleCreate, r.id); L(r.guild, 'roleCreate', 'إنشاء رتبة', `الرتبة: <@&${r.id}> (${r.name})\nبواسطة: ${U(w?.by)}`); });
  client.on('roleDelete', async r => { const w = await who(r.guild, AE.RoleDelete, r.id); L(r.guild, 'roleDelete', 'حذف رتبة', `الرتبة: ${r.name}\nبواسطة: ${U(w?.by)}`); });
  client.on('roleUpdate', async (o, n) => {
    const d = []; if (o.name !== n.name) d.push(`الاسم: ${o.name} ← ${n.name}`);
    if (o.color !== n.color) d.push(`اللون: #${o.color.toString(16)} ← #${n.color.toString(16)}`);
    if (o.permissions.bitfield !== n.permissions.bitfield) d.push('تم تعديل الصلاحيات');
    if (!d.length) return; const w = await who(n.guild, AE.RoleUpdate, n.id);
    L(n.guild, 'roleUpdate', 'تعديل رتبة', `الرتبة: <@&${n.id}>\n${d.join('\n')}\nبواسطة: ${U(w?.by)}`);
  });
  client.on('guildUpdate', async (o, n) => {
    const d = []; if (o.name !== n.name) d.push(`الاسم: ${o.name} ← ${n.name}`); if (o.icon !== n.icon) d.push('تغيير الصورة');
    if (o.vanityURLCode !== n.vanityURLCode) d.push('تغيير الرابط المخصص'); if (!d.length) d.push('تعديل إعدادات');
    const w = await who(n, AE.GuildUpdate, null); L(n, 'guild', 'تعديل السيرفر', `${d.join('\n')}\nبواسطة: ${U(w?.by)}`);
  });
  client.on('inviteCreate', i => i.guild && L(i.guild, 'invite', 'إنشاء دعوة', `الكود: \`${i.code}\`\nبواسطة: ${U(i.inviter)}\nالروم: <#${i.channel?.id}>`));
  client.on('inviteDelete', i => i.guild && L(i.guild, 'invite', 'حذف دعوة', `الكود: \`${i.code}\``));
  client.on('messageDelete', m => {
    if (!m.guild || m.author?.bot) return;
    const imgs = m.attachments ? [...m.attachments.values()].filter(isImg) : [];
    const head = `الكاتب: ${m.author ? U(m.author) : 'غير معروف'}\nالروم: <#${m.channelId}>`;
    if (m.content || !imgs.length) L(m.guild, 'msgDelete', 'حذف رسالة', `${head}\n\n${m.content || '*(غير محفوظة)*'}`);
    if (imgs.length) L(m.guild, 'imgDelete', 'حذف صورة', head, imgs.map(a => a.proxyURL || a.url));
  });
  client.on('messageUpdate', (o, n) => {
    if (!n.guild || n.author?.bot || o.partial || o.content === n.content) return;
    L(n.guild, 'msgEdit', 'تعديل رسالة', `الكاتب: ${U(n.author)}\nالروم: <#${n.channelId}>\n[الذهاب للرسالة](${n.url})\n\n**قبل:** ${o.content || '-'}\n**بعد:** ${n.content || '-'}`);
  });
  client.on('voiceStateUpdate', async (o, n) => {
    const m = n.member, g = n.guild; if (!m) return;
    if (!o.channelId && n.channelId) L(g, 'voiceJoin', 'دخول روم صوتي', `${U(m.user)}\nالروم: <#${n.channelId}>`);
    else if (o.channelId && !n.channelId) L(g, 'voiceLeave', 'خروج من روم صوتي', `${U(m.user)}\nالروم: <#${o.channelId}>`);
    else if (o.channelId !== n.channelId) {
      const w = await who(g, AE.MemberMove, null);
      if (w && w.by.id !== m.id) L(g, 'voicePull', 'سحب عضو بين الرومات', `العضو: ${U(m.user)}\nمن <#${o.channelId}> إلى <#${n.channelId}>\nبواسطة: ${U(w.by)}`);
      else L(g, 'voiceMove', 'تبديل روم صوتي', `${U(m.user)}\nمن <#${o.channelId}> إلى <#${n.channelId}>`);
    }
    if (o.serverMute !== n.serverMute) L(g, 'voiceMute', n.serverMute ? 'ميوت صوتي' : 'فك ميوت صوتي', U(m.user));
    if (o.serverDeaf !== n.serverDeaf) L(g, 'voiceDeaf', n.serverDeaf ? 'دفن صوتي' : 'فك دفن صوتي', U(m.user));
  });
  client.on('cmdUsed', e => L(e.guild, 'command', 'استخدام أمر إشراف', `المستخدم: ${U(e.user)}\nالأمر: \`${e.cmd}\`\nالروم: <#${e.channel.id}>\n${e.args ? `المدخلات: ${e.args.slice(0, 300)}` : ''}`));
  client.on('modAction', e => {
    if (e.type === 'warn') L(e.guild, 'warn', 'تحذير', `العضو: <@${e.targetId}>\nبواسطة: <@${e.modId}>\nالسبب: ${e.reason}`);
    if (e.type === 'automod') L(e.guild, 'automod', 'مخالفة الحماية', `العضو: <@${e.targetId}>\nالسبب: ${e.reason}`);
  });
}
module.exports = { commands, init, TYPES };
