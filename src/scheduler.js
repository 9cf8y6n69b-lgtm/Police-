// مهام دورية: تعاميم مجدولة، انتهاء الإيقاف/التجربة/الإجازة
const db = require('./db');
const { deliver } = require('./commands/circular');
const { changeStatus } = require('./actions');

async function tick(client) {
  const now = Date.now();
  for (const guild of client.guilds.cache.values()) {
    const g = db.guild(guild.id);
    try {
      for (const circ of g.records.circulars.filter((x) => x.status === 'scheduled' && x.sendAt <= now)) {
        await deliver(guild, g, circ); db.save();
      }
      for (const rec of Object.values(g.members)) {
        const due = (rec.status === 'suspended' && rec.suspendUntil && rec.suspendUntil <= now)
          || (rec.status === 'probation' && rec.probationUntil && rec.probationUntil <= now)
          || (rec.status === 'leave' && rec.leaveUntil && rec.leaveUntil <= now);
        if (!due) continue;
        const title = rec.status === 'suspended' ? 'انتهاء الإيقاف' : rec.status === 'probation' ? 'انتهاء التجربة' : 'انتهاء الإجازة';
        rec.suspendUntil = rec.probationUntil = rec.leaveUntil = null;
        const gm = await guild.members.fetch(rec.id).catch(() => null);
        await changeStatus({ guild, g, gm, rec, status: 'active', reason: 'تلقائي', by: null, title }); db.save();
      }
    } catch (e) { console.error('[scheduler]', e.message); }
  }
}
module.exports = { start(client) { setInterval(() => tick(client), 30000); }, tick };
