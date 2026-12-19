const path = require('path');
const { ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, MessageFlags } = require('discord.js');
class UserError extends Error {}
const ASSETS = path.join(__dirname, '..', 'assets');

// ---- ايموجيات البوت (Application Emojis) تنقرأ بالاسم ----
const emojis = new Map();
async function loadEmojis(client) {
  // الايموجيات البيضاء ترتفع تلقائياً من assets/emojis
  try {
    const have = await client.application.emojis.fetch(), dir = path.join(ASSETS, 'emojis');
    // حذف الايموجيات القديمة (w_) من التطبيق لاستبدالها بالجديدة (tl_)
    for (const old of have.filter(x => x.name.startsWith('w_')).values()) await client.application.emojis.delete(old.id).catch(() => {});
    for (const f of require('fs').readdirSync(dir)) {
      const name = f.replace('.png', '');
      const e = have.find(x => x.name === name) || await client.application.emojis.create({ attachment: path.join(dir, f), name })
        .catch(err => console.error('emoji', name, err.message));
      if (e) emojis.set(name, { id: e.id, name, animated: false });
    }
  } catch (err) { console.error('emojis', err.message); }
}
const emo = k => emojis.get('tl_' + k);
const react = (msg, k) => { const e = emo(k); return e ? msg.react(`${e.name}:${e.id}`).catch(() => {}) : Promise.resolve(); };
const icon = k => { const e = emo(k); return e ? `<:${e.name}:${e.id}>` : ''; };
function btn(id, label, key, disabled = false) {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Secondary).setDisabled(disabled);
  const e = emo(key); if (e) b.setEmoji(e);
  return b;
}
const row = (...c) => new ActionRowBuilder().addComponents(...c);
const asset = (name, as = name) => ({ file: new AttachmentBuilder(path.join(ASSETS, name), { name: as }), url: `attachment://${as}` });

// ---- بطاقات v2 ----
function card(text, { media = [], rows = [], files = [], mediaFirst = false, allow = { parse: [] }, flags = 0 } = {}) {
  const c = new ContainerBuilder();
  const addMedia = () => media.length && c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(media.map(u => new MediaGalleryItemBuilder().setURL(u))));
  if (mediaFirst) addMedia();
  if (text) c.addTextDisplayComponents(new TextDisplayBuilder().setContent(String(text).slice(0, 3800)));
  if (!mediaFirst) addMedia();
  rows.forEach(r => c.addActionRowComponents(r));
  return { flags: MessageFlags.IsComponentsV2 | flags, components: [c], files, allowedMentions: allow };
}
const v2 = t => card(t);
const eph = t => card(t, { flags: MessageFlags.Ephemeral });

const ok = msg => react(msg, 'success');
async function fail(msg, text, secs = 8) {
  const m = await msg.reply({ ...v2(icon('decline') + ' ' + text), allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
  if (m) setTimeout(() => m.delete().catch(() => {}), secs * 1000);
}
const send = (msg, text) => msg.reply({ ...v2(text), allowedMentions: { parse: [], repliedUser: false } });
const usage = (g, u) => new UserError(`الأمر ناقص. الاستخدام الصحيح:\n\`${g.prefix}${u}\``);
const idOf = s => { const m = /^<@!?(\d{15,20})>$|^(\d{15,20})$/.exec(s || ''); return m ? (m[1] || m[2]) : null; };
const getMember = (guild, id) => guild.members.fetch(id).catch(() => null);
function findRole(guild, s) {
  if (!s) return null;
  const m = /^<@&(\d{15,20})>$|^(\d{15,20})$/.exec(s);
  if (m) return guild.roles.cache.get(m[1] || m[2]) || null;
  const n = s.replace(/^@/, '').toLowerCase();
  return guild.roles.cache.find(r => r.name.toLowerCase() === n) || null;
}
function findChannel(guild, s) {
  const m = /^<#(\d{15,20})>$|^(\d{15,20})$/.exec(s || '');
  return m ? guild.channels.cache.get(m[1] || m[2]) || null : null;
}
function parseDuration(s) {
  // 10 = عشر دقايق ، وتقبل 10m / 10M / 10د / 2س / 1يوم
  const m = /^(\d+)\s*(s|m|h|d|w|ث|د|دقيقة|دقيقه|س|ساعة|ساعه|ي|يوم)?$/i.exec(s || '');
  if (!m) return null;
  const k = (m[2] || 'm').toLowerCase();
  const unit = { s: 1e3, ث: 1e3, m: 6e4, د: 6e4, دقيقة: 6e4, دقيقه: 6e4, h: 36e5, س: 36e5, ساعة: 36e5, ساعه: 36e5, d: 864e5, ي: 864e5, يوم: 864e5, w: 6048e5 }[k];
  return +m[1] * unit;
}
const fmtDur = ms => { const m = Math.ceil(ms / 60000); return m >= 1440 ? `${Math.floor(m / 1440)} يوم` : m >= 60 ? `${Math.floor(m / 60)} ساعة` : `${m} دقيقة`; };
function checkHierarchy(msg, t) {
  const me = msg.guild.members.me;
  if (t.id === msg.guild.ownerId) throw new UserError('ما أقدر على مالك السيرفر.');
  if (t.id === msg.author.id) throw new UserError('ما تقدر تسويها على نفسك.');
  if (msg.author.id !== msg.guild.ownerId && t.roles.highest.position >= msg.member.roles.highest.position)
    throw new UserError('رتبة العضو أعلى منك أو مثلك.');
  if (t.roles.highest.position >= me.roles.highest.position) throw new UserError('رتبة العضو أعلى مني.');
}
function checkRole(msg, role) {
  if (role.managed || role.id === msg.guild.id) throw new UserError('هذي الرتبة ما تنعدل.');
  if (msg.author.id !== msg.guild.ownerId && role.position >= msg.member.roles.highest.position)
    throw new UserError('الرتبة أعلى منك أو مثلك.');
  if (role.position >= msg.guild.members.me.roles.highest.position) throw new UserError('الرتبة أعلى مني.');
}
const dm = (user, text) => user.send(v2(text)).catch(() => {});
const log = (msg, type, targetId, reason, extra = {}) =>
  msg.client.emit('modAction', { guild: msg.guild, type, modId: msg.author.id, targetId, reason, ...extra });
const owners = (process.env.OWNER_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
function isHigh(member, g) {
  if (owners.includes(member.id) || member.id === member.guild.ownerId) return true;
  const hr = g.highRole && member.guild.roles.cache.get(g.highRole);
  return !!(hr && member.roles.highest.position >= hr.position);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// يطبق صلاحيات رتبة على كل رومات السيرفر (مع مهلة بسيطة لتفادي الريت ليمت)
async function applyOverwrite(guild, role, perms, skip = []) {
  for (const ch of guild.channels.cache.values()) {
    if (skip.includes(ch.id) || ch.isThread()) continue;
    await ch.permissionOverwrites.edit(role, perms).catch(() => {});
    await sleep(250);
  }
}
module.exports = { UserError, v2, eph, card, btn, row, asset, emo, loadEmojis, ok, fail, react, icon, send, usage, idOf, getMember, findRole, findChannel,
  parseDuration, fmtDur, checkHierarchy, checkRole, dm, log, isHigh, sleep, applyOverwrite, owners };
// صورة (من ملف داخلي او رابط) تنرسل كمرفق عادي بدون ايمبيد
const { AttachmentBuilder: _AB } = require('discord.js');
module.exports.imgFile = (urlOrName, name) => new _AB(/^https?:/.test(urlOrName) ? urlOrName : path.join(ASSETS, urlOrName), { name });
module.exports.ASSETS = ASSETS;
