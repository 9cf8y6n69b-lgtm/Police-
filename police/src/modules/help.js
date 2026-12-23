// قائمة المساعدة: قسم -> أمر -> شرح وطريقة وتعديل
const { StringSelectMenuBuilder, RoleSelectMenuBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const db = require('../db');
const { card, row, eph, isHigh, icon } = require('../utils');
const { CATS, optsUsage } = require('../meta');
const SAMPLE = { user: '@عضو', role: '@رتبة', channel: '#شات', int: '5' };

function page(client, key, p) {
  const all = [...client.commands.values()].filter(c => c.category === key).sort((a, b) => a.name.localeCompare(b.name));
  const total = Math.max(1, Math.ceil(all.length / 25)), list = all.slice(p * 25, p * 25 + 25);
  const rows = [row(new StringSelectMenuBuilder().setCustomId('h:cmd').setPlaceholder('اختر أمر')
    .addOptions(list.map(c => ({ label: c.name, value: c.name, description: (c.desc || '-').slice(0, 100) }))))];
  if (total > 1) rows.push(row(...[['السابق', p - 1], ['التالي', p + 1]].map(([t, n]) =>
    new ButtonBuilder().setCustomId(`h:page:${key}:${n}`).setLabel(t).setStyle(ButtonStyle.Secondary).setDisabled(n < 0 || n >= total))));
  return card(`## ${icon('c_' + key)} ${CATS[key]}\n${list.map(c => `• \`${c.name}\` — ${c.desc || '-'}`).join('\n')}\n-# صفحة ${p + 1}/${total} • اختر أمر من القائمة لعرضه وتعديله`, { rows });
}
const EXAMPLES = {
  setstatus: 'streaming Norv', say: '#شات هلا والله', embed: '#شات هلا والله', timeout: '@عضو 10m', prison: '@عضو 30m',
  setclear: '#شات 10s', slowmode: '5s', setecolor: '#ff0000', setprefix: '?', rename: 'اسم-جديد', protect: 'spam on',
  badword: 'add كلمة', autoreply: 'add السلام | وعليكم السلام', autoreact: '#شات all <ايموجي>', alias: 'باند ban', perm: 'ban @رتبة',
  welcomepos: '196 306 292', setspecial: 'images @رتبة', ticketset: 'requests #شات', setlog: 'all #شات',
};
function exampleOf(c, g) {
  const rest = EXAMPLES[c.name] ?? (c.opts || []).filter(o => o.r).map(o => SAMPLE[o.t] || o.ch?.[0][0] || o.d.split(' ')[0]).join(' ');
  return `${g.prefix}${c.name} ${rest}`.trim();
}
function details(client, g, name, edit) {
  const c = client.commands.get(name), roles = g.perms[name] || [];
  const al = [...(c.aliases || []), ...Object.keys(g.aliases).filter(k => g.aliases[k] === name)];
  const text = `## ${name}\n${c.desc || ''}\n\n**الطريقة**\n\`${optsUsage(name, g.prefix).trim()}\`\n**مثال**\n\`${exampleOf(c, g)}\`\n**الاختصارات:** ${al.join('، ') || 'لا يوجد'}\n**يستخدمه:** ${c.public ? 'الكل' : roles.length ? roles.map(r => `<@&${r}>`).join(' ') : 'الأدمن فقط'}`;
  const rows = edit && !c.public ? [
    row(new RoleSelectMenuBuilder().setCustomId(`h:roles:${name}`).setPlaceholder('حدد الرتب المسموح لها').setMinValues(0).setMaxValues(10)),
    row(new ButtonBuilder().setCustomId(`h:alias:${name}`).setLabel('إضافة اختصار').setStyle(ButtonStyle.Secondary)),
  ] : [];
  return card(text, { rows });
}
async function interaction(i) {
  if (!i.customId?.startsWith('h:') && i.customId !== 'help:cat') return false;
  const [, act, a, b] = i.customId.split(':'), g = db.guild(i.guildId), client = i.client;
  const edit = isHigh(i.member, g) || i.member.permissions.has('Administrator');
  const hidden = o => ({ ...o, flags: o.flags | 64 });
  if (i.customId === 'help:cat') await i.reply(hidden(page(client, i.values[0], 0)));
  else if (act === 'page') await i.update(page(client, a, +b));
  else if (act === 'cmd') await i.reply(hidden(details(client, g, i.values[0], edit)));
  else if (!edit) await i.reply(eph('ما عندك صلاحية للتعديل.'));
  else if (act === 'roles') { g.perms[a] = i.values; if (!i.values.length) delete g.perms[a]; db.save(); await i.update(details(client, g, a, edit)); }
  else if (act === 'alias') await i.showModal(new ModalBuilder().setCustomId(`h:save:${a}`).setTitle(`اختصار لـ ${a}`)
    .addComponents(row(new TextInputBuilder().setCustomId('v').setLabel('الاختصار (كلمة وحدة)').setStyle(TextInputStyle.Short).setMaxLength(20))));
  else if (act === 'save') {
    const v = i.fields.getTextInputValue('v').trim().toLowerCase();
    if (!v || /\s/.test(v) || client.commands.has(v) || client.aliasMap.has(v)) await i.reply(eph('الاختصار غير صالح أو مستخدم.'));
    else { g.aliases[v] = a; db.save(); await i.reply(eph(`تم، الحين \`${g.prefix}${v}\` يشغل \`${a}\``)); }
  }
  return true;
}
module.exports = { interaction, exampleOf };
