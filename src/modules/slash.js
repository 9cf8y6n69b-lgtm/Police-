const { ApplicationCommandOptionType: T, Collection, MessageFlags, Events } = require('discord.js');
const db = require('../db');
const { exec } = require('../exec');
const { card, UserError } = require('../utils');
const { buildArgs } = require('../meta');

const TYPE = { user: T.User, role: T.Role, channel: T.Channel, string: T.String, int: T.Integer, bool: T.Boolean, file: T.Attachment };
const MT = { user: id => `<@${id}>`, role: id => `<@&${id}>`, channel: id => `<#${id}>` };

function build(client) {
  const out = [];
  for (const c of client.commands.values()) {
    if (c.noSlash || !c.opts || !c.desc) continue;
    const opts = [...c.opts.filter(x => x.r), ...c.opts.filter(x => !x.r)].map(x => {
      const d = { type: TYPE[x.t], name: x.n, description: (x.d || x.n).slice(0, 100), required: !!x.r };
      if (x.ch) d.choices = x.ch.map(([value, name]) => ({ name, value }));
      if (x.ac) d.autocomplete = true;
      if (x.min !== undefined) { d.min_value = x.min; d.max_value = x.max; }
      return d;
    });
    out.push({ name: c.name, description: c.desc.slice(0, 100), options: opts });
  }
  return out.slice(0, 100);
}

function argsOf(i, cmd) {
  const o = {};
  for (const x of cmd.opts) { const v = i.options.get(x.n)?.value; if (v !== undefined) o[x.n] = v; }
  return buildArgs(cmd.name, o);
}

function adapter(i) {
  let replied = false;
  const a = {
    id: i.id, guild: i.guild, guildId: i.guildId, member: i.member, author: i.user, client: i.client,
    channel: i.channel || i.guild.channels.cache.get(i.channelId), channelId: i.channelId, content: '', attachments: new Collection(),
    delete: async () => {}, isSlash: true,
    reply: async o => {
      const p = { ...o };
      if (!replied) { replied = true; await i.editReply(p); } else await i.followUp({ ...p, flags: (p.flags || 0) | MessageFlags.Ephemeral });
      return { delete: async () => {} };
    },
    react: async e => { if (replied) return; const s = String(e); await a.reply(card(`${s.includes(':') ? `<:${s}>` : s} تم`)); },
    done: () => replied,
  };
  return a;
}

async function interaction(i) {
  if (i.isAutocomplete()) {
    const cmd = i.client.commands.get(i.commandName), f = i.options.getFocused(true), opt = cmd?.opts?.find(x => x.n === f.name);
    let list = [];
    if (opt?.ac === 'cmds') list = [...i.client.commands.keys()].map(k => [k, k]);
    if (opt?.ac === 'logs') { const { TYPES } = require('./logs'); list = [['all', 'كل اللوقات'], ...Object.entries(TYPES)]; }
    const q = String(f.value).toLowerCase();
    await i.respond(list.filter(([k, v]) => k.toLowerCase().includes(q) || v.includes(q)).slice(0, 25).map(([k, v]) => ({ name: (k === v ? k : `${v} (${k})`).slice(0, 100), value: k }))).catch(() => {});
    return true;
  }
  if (!i.isChatInputCommand() || !i.guild) return false;
  const cmd = i.client.commands.get(i.commandName); if (!cmd) return false;
  await i.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
  const msg = adapter(i), args = argsOf(i, cmd);
  msg.content = args.join(' ');
  for (const x of cmd.opts) if (x.t === 'file') { const f = i.options.getAttachment(x.n); if (f) msg.attachments.set(f.id, f); }
  await exec(i.client, cmd, msg, args, db.guild(i.guildId));
  if (!msg.done()) await i.editReply(card('تم')).catch(() => {});
  return true;
}

function init(client) {
  const reg = async guild => { try { await guild.commands.set(build(client)); } catch (e) { console.error('slash register', guild.name, e.message); } };
  client.once(Events.ClientReady, () => client.guilds.cache.forEach(reg));
  client.on(Events.GuildCreate, reg);
}
module.exports = { init, interaction };
