const db = require('./db');
const { exec } = require('./exec');

module.exports = client => client.on('messageCreate', async msg => {
  if (msg.author.bot || !msg.guild || !msg.member) return;
  const g = db.guild(msg.guildId);
  if (!msg.content.startsWith(g.prefix)) return;
  const [first, ...args] = msg.content.slice(g.prefix.length).trim().split(/\s+/);
  if (!first) return;
  let n = first.toLowerCase();
  n = g.aliases[n] || n;
  const cmd = client.commands.get(n) || client.aliasMap.get(n);
  if (cmd) exec(client, cmd, msg, args, g);
});
