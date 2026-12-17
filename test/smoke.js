// تجربة تشغيلية بمحاكاة ديسكورد: سيناريو كامل من التسجيل حتى التقارير
require('./stub');
process.chdir(require('path').join(__dirname, '..'));
const fs = require('fs'); fs.rmSync('data', { recursive: true, force: true });
const fw = require('../src/framework');
const db = require('../src/db');
const { Ctx } = require('../src/core');
const { route } = require('../src/interactions');
const setup = require('../src/commands/setup');

// ---------- مجسّمات ----------
class Coll extends Map { find(f) { for (const v of this.values()) if (f(v)) return v; } filter(f) { const o = new Coll(); for (const [k, v] of this) if (f(v)) o.set(k, v); return o; } map(f) { return [...this.values()].map(f); } }
const sent = [];
const mkChannel = (id, name) => ({ id, name, isTextBased: () => true, send: async (p) => { sent.push({ ch: name, p }); return { id: 'm' + sent.length, edit: async () => {}, delete: async () => {} }; }, permissionOverwrites: { edit: async () => {}, delete: async () => {} }, delete: async () => {}, setName: async () => {}, setRateLimitPerUser: async () => {}, messages: { fetch: async () => new Coll() } });
const roleStore = new Coll(); let rid = 1000;
const guild = {
  id: 'G1', name: 'Test', ownerId: 'OWNER', memberCount: 5, client: null,
  roles: { cache: roleStore, everyone: { id: 'G1' }, fetch: async () => {}, create: async (o) => { const r = { id: 'R' + rid++, name: o.name, position: 1, setColor: async () => {}, members: new Coll() }; roleStore.set(r.id, r); return r; } },
  channels: { cache: new Coll(), create: async (o) => { const ch = mkChannel('C' + rid++, o.name); ch.type = o.type; ch.parentId = o.parent; guild.channels.cache.set(ch.id, ch); return ch; }, fetch: async (id) => guild.channels.cache.get(id) },
  members: { me: { permissions: { has: () => true } }, cache: new Coll(), fetch: async (id) => (id && typeof id === 'string' ? members[id] : new Coll()), search: async () => new Coll() },
  iconURL: () => null,
};
const members = {};
const mkMember = (id, perms = false) => {
  const roles = new Coll();
  const m = { id, user: { id, username: 'u' + id, tag: 'u' + id + '#0', bot: false, displayAvatarURL: () => 'http://x/a.png', send: async (p) => { sent.push({ dm: id, p }); } },
    roles: { cache: Object.assign(roles, {}), highest: { position: 5 }, add: async (r) => { roles.set(r.id || r, { id: r.id || r }); }, remove: async (r) => { roles.delete(r.id || r); } },
    permissions: { has: () => perms }, setNickname: async () => {}, timeout: async () => {}, joinedTimestamp: Date.now() };
  roles.has = (id2) => Map.prototype.has.call(roles, id2);
  members[id] = m; guild.members.cache.set(id, m); return m;
};
const client = { ws: { ping: 42 }, guilds: { cache: new Coll() }, user: { displayAvatarURL: () => 'x' }, users: { fetch: async (id) => members[id]?.user || null } };
guild.client = client;

function mkInteraction(actor, cat, sub, opts = {}) {
  const replies = []; const get = (k) => (opts[k] === undefined ? null : opts[k]);
  const i = {
    guild, member: actor, user: actor.user, client, commandName: cat, channel: mkChannel('CH', 'cur'), channelId: 'CH', deferred: false, replied: false,
    isChatInputCommand: () => true, isAutocomplete: () => false, isButton: () => false, isStringSelectMenu: () => false, isModalSubmit: () => false,
    options: { getSubcommand: () => sub, getString: get, getInteger: get, getNumber: get, getBoolean: get, getUser: (k) => (opts[k] ? members[opts[k]].user : null), getRole: get, getChannel: get, getAttachment: get },
    deferReply: async () => { i.deferred = true; }, reply: async (p) => { i.replied = true; replies.push(p); return { id: 'r' }; }, editReply: async (p) => { replies.push(p); return { id: 'r' }; }, followUp: async (p) => { replies.push(p); return { id: 'r' }; },
  };
  i.replies = replies; return i;
}
let pass = 0; let fail = 0; const log = [];
async function run(label, actor, cat, sub, opts, expect) {
  const i = mkInteraction(actor, cat, sub, opts);
  const before = console.error; let crashed = null; console.error = (...a) => { crashed = a.join(' '); };
  await route(i, client); console.error = before;
  const last = i.replies.at(-1); const text = last?.embeds?.[0]?.data?.description ?? last?.embeds?.[0]?.description ?? JSON.stringify(last)?.slice(0, 120) ?? '';
  const txt = i.replies.map((r) => JSON.stringify(r)).join(' ');
  const isErr = i.replies.some((r) => (r.embeds || []).some((e) => String(e.data?.description || '').startsWith('⛔'))); const ok = !crashed && (expect === 'err' ? isErr : expect === 'any' ? true : !isErr);
  if (ok) pass++; else { fail++; log.push(`✗ ${label}: ${crashed || txt.slice(0, 200)}`); }
  return i;
}

(async () => {
  const owner = mkMember('OWNER', true); const lead = mkMember('LEAD'); const u1 = mkMember('U1'); const u2 = mkMember('U2'); const outsider = mkMember('X1');
  const g = db.guild('G1'); setup.helpers.ensureDefaultSectors(g);
  // رولات وقنوات وهمية
  const progress = { errors: [], tick: async () => {} };
  const c0 = new Ctx(mkInteraction(owner, 'setup', 'all'), client);
  const r = await setup.helpers.createRoles(c0, progress); console.log('roles created:', r.made, 'errors:', progress.errors.length);
  const S = require('../src/structure');
  let made = await setup.helpers.buildPlan(c0, S.generalPlan(), null, progress, 'g');
  for (const s of Object.values(g.sectors)) made += await setup.helpers.buildPlan(c0, S.sectorPlan(s), s, progress, s.name);
  made += await setup.helpers.buildPlan(c0, S.sharedPlan(), null, progress, 'sh');
  console.log('channels created:', made, 'errors:', progress.errors.slice(0, 3));
  g.config.logChannel = g.config.channels.systemLog;
  // قائد القطاع (رول قيادة)
  const pub = g.sectors.public; lead.roles.cache.set(pub.leaderRoleIds[0], { id: pub.leaderRoleIds[0] });

  await run('enlist u1', lead, 'member', 'enlist', { member: 'U1', sector: 'public', rank: 16, callsign: 'ALPHA' });
  await run('enlist u2', lead, 'member', 'enlist', { member: 'U2', sector: 'public' });
  await run('enlist dup', lead, 'member', 'enlist', { member: 'U1', sector: 'public' }, 'err');
  await run('enlist other sector denied', lead, 'member', 'enlist', { member: 'X1', sector: 'traffic' }, 'err');
  await run('promote', lead, 'rank', 'promote', { member: 'U1', reason: 'اجتهاد' });
  await run('demote', lead, 'rank', 'demote', { member: 'U1' });
  await run('set rank top denied', lead, 'rank', 'set', { member: 'U1', rank: 2 }, 'err');
  await run('set rank cmd', owner, 'rank', 'set', { member: 'U1', rank: 2 });
  await run('set back', owner, 'rank', 'set', { member: 'U1', rank: 16 });
  await run('ladder', u1, 'rank', 'ladder', {});
  await run('eligible', lead, 'rank', 'eligible', { member: 'U1' });
  await run('duty start', u1, 'duty', 'start', {});
  await run('duty start twice', u1, 'duty', 'start', {}, 'err');
  await run('duty break', u1, 'duty', 'break', {});
  await run('duty resume', u1, 'duty', 'resume', {});
  await run('duty active', u1, 'duty', 'active', {});
  await run('ops status', u1, 'ops', 'status', { code: '10-8 متاح' });
  await run('ops dispatch', u1, 'ops', 'dispatch', { description: 'سرقة', location: 'الحي', priority: 2 });
  await run('ops respond', u1, 'ops', 'respond', { id: 1 });
  await run('ops clear', u1, 'ops', 'clear', { id: 1, result: 'تم' });
  await run('ops backup', u1, 'ops', 'backup', { location: 'x', reason: 'y' });
  await run('ops pursuit', u1, 'ops', 'pursuit', { target: 'سيارة', location: 'x' });
  await run('ops endpursuit', u1, 'ops', 'endpursuit', { result: 'قبض' });
  await run('ops code', u1, 'ops', 'code', { code: '10-32' });
  await run('duty end', u1, 'duty', 'end', {});
  await run('duty mine', u1, 'duty', 'mine', {});
  await run('duty top', u1, 'duty', 'top', {});
  await run('duty add', lead, 'duty', 'add', { member: 'U1', minutes: 90 });
  await run('duty weekly', lead, 'duty', 'weekly', {});
  await run('duty status', u1, 'duty', 'status', {});
  await run('warn', lead, 'discipline', 'warn', { member: 'U1', reason: 'تأخر' });
  await run('warns', lead, 'discipline', 'warns', { member: 'U1' });
  await run('appeal', u1, 'discipline', 'appeal', { text: 'أعترض', warn_id: 1 });
  await run('appeal review', lead, 'discipline', 'appeal-review', { id: 1, decision: 'accepted' });
  await run('suspend', lead, 'discipline', 'suspend', { member: 'U1', reason: 'مخالفة', days: 2 });
  await run('duty blocked when suspended', u1, 'duty', 'start', {}, 'err');
  await run('unsuspend', lead, 'discipline', 'unsuspend', { member: 'U1' });
  await run('probation', lead, 'discipline', 'probation', { member: 'U1', days: 3 });
  await run('endprobation', lead, 'discipline', 'endprobation', { member: 'U1' });
  await run('deduct', lead, 'discipline', 'deduct', { member: 'U1', points: 2, reason: 'x' });
  await run('record', lead, 'discipline', 'record', { member: 'U1' });
  await run('award list', u1, 'award', 'list', {});
  await run('award give', lead, 'award', 'give', { member: 'U1', medal: 'وسام الانضباط', reason: 'ممتاز' });
  await run('award medals', u1, 'award', 'medals', {});
  await run('award points', u1, 'award', 'points', {});
  await run('award top', u1, 'award', 'top', {});
  await run('award month', owner, 'award', 'month', { member: 'U1', reason: 'تميز' });
  await run('leave request', u1, 'leave', 'request', { days: 3, reason: 'سفر' });
  await run('leave approve', lead, 'leave', 'approve', { id: 1 });
  await run('leave active', u1, 'leave', 'active', {});
  await run('leave return', u1, 'leave', 'return', {});
  await run('circular send', lead, 'circular', 'send', { title: 'اجتماع', body: 'حضور إلزامي', ping: true });
  await run('circular all denied', lead, 'circular', 'send', { title: 'x', body: 'y', sector: 'all' }, 'err');
  await run('circular all owner', owner, 'circular', 'send', { title: 'عام', body: 'للجميع', sector: 'all' });
  await run('circular urgent', lead, 'circular', 'urgent', { title: 'عاجل', body: 'استنفار' });
  await run('circular template', lead, 'circular', 'template', { name: 'duty' });
  await run('circular schedule', lead, 'circular', 'schedule', { title: 'لاحقاً', body: 'نص', minutes: 5 });
  await run('circular list', u1, 'circular', 'list', {});
  await run('circular view', u1, 'circular', 'view', { id: 1 });
  await run('circular pending', lead, 'circular', 'pending', { id: 1 });
  await run('circular rank', lead, 'circular', 'rank', { rank: 16, title: 'للجنود', body: 'نص' });
  await run('case open', u1, 'case', 'open', { title: 'سطو', type: 'criminal', details: 'تفاصيل' });
  await run('case note', u1, 'case', 'note', { id: 1, text: 'ملاحظة' });
  await run('case suspect', u1, 'case', 'suspect', { id: 1, name: 'أحمد' });
  await run('case evidence', u1, 'case', 'evidence', { id: 1, text: 'بصمات' });
  await run('case view', u1, 'case', 'view', { id: 1 });
  await run('case list', u1, 'case', 'list', {});
  await run('case search', u1, 'case', 'search', { query: 'سطو' });
  await run('case close denied (u1 not officer)', u1, 'case', 'close', { id: 1, result: 'x' }, 'err');
  await run('case close lead', lead, 'case', 'close', { id: 1, result: 'أُحيلت' });
  await run('case stats', lead, 'case', 'stats', {});
  await run('report patrol', u1, 'report', 'patrol', { area: 'وسط', summary: 'هادئة' });
  await run('report arrest', u1, 'report', 'arrest', { suspect: 'س', charge: 'سرقة', location: 'ش' });
  await run('report violation', u1, 'report', 'violation', { plate: 'ABC123', type: 'سرعة', fine: 500 });
  await run('report list', lead, 'report', 'list', {});
  await run('vehicle add', lead, 'vehicle', 'add', { name: 'دورية', plate: 'P-1', class: 'عادية' });
  await run('vehicle add mil', lead, 'vehicle', 'add', { name: 'آلية', plate: 'M-1', class: 'عسكرية' });
  await run('duty start again', u1, 'duty', 'start', {});
  await run('vehicle issue', lead, 'vehicle', 'issue', { id: 1, member: 'U1' });
  await run('vehicle mil without license', lead, 'vehicle', 'issue', { id: 2, member: 'U1' }, 'err');
  await run('vehicle grant', lead, 'vehicle', 'grant', { member: 'U1', license: 'سائق آلية' });
  await run('vehicle issue mil', lead, 'vehicle', 'issue', { id: 2, member: 'U1' });
  await run('vehicle return', u1, 'vehicle', 'return', { id: 2 });
  await run('vehicle list', u1, 'vehicle', 'list', {});
  await run('academy course', lead, 'academy', 'course-create', { title: 'دورة أساسية', minutes: 60, seats: 5 });
  await run('academy enroll', u1, 'academy', 'enroll', { id: 1 });
  await run('academy grade', lead, 'academy', 'exam-grade', { id: 1, member: 'U1', score: 80 });
  await run('academy graduate', lead, 'academy', 'graduate', { member: 'U2' });
  await run('academy certificate', u1, 'academy', 'certificate', { member: 'U2' });
  await run('event create', lead, 'event', 'create', { title: 'اجتماع', minutes: 30 });
  await run('event join', u1, 'event', 'join', { id: 1 });
  await run('event end', lead, 'event', 'end', { id: 1, points: 2 });
  await run('sector create', owner, 'sector', 'create', { id: 'border', name: 'الحدود', template: 'roads' });
  await run('sector list', u1, 'sector', 'list', {});
  await run('sector info', u1, 'sector', 'info', {});
  await run('sector stats', u1, 'sector', 'stats', {});
  await run('sector members', u1, 'sector', 'members', {});
  await run('member whois', u1, 'member', 'whois', {});
  await run('member card', u1, 'member', 'card', {});
  await run('member roster', u1, 'member', 'roster', {});
  await run('member transfer', owner, 'member', 'transfer', { member: 'U2', sector: 'traffic' });
  await run('member search', u1, 'member', 'search', { query: 'ALPHA' });
  await run('member retire', lead, 'member', 'retire', { member: 'U1' });
  await run('discharge', owner, 'discipline', 'discharge', { member: 'U2', reason: 'تجربة', blacklist: true });
  await run('blacklisted', owner, 'discipline', 'blacklisted', {});
  await run('apply stats', owner, 'apply', 'stats', {});
  await run('ticket list', owner, 'ticket', 'list', {});
  await run('stats overview', lead, 'stats', 'overview', {});
  await run('stats ranks', lead, 'stats', 'ranks', {});
  await run('stats sector', lead, 'stats', 'sector', {});
  await run('info help', u1, 'info', 'help', {});
  await run('info commands', u1, 'info', 'commands', { section: 'duty' });
  await run('info server', u1, 'info', 'server', {});
  await run('config view', owner, 'config', 'view', {});
  await run('setup status', owner, 'setup', 'status', {});
  await run('perm: citizen calls admin cmd', outsider, 'config', 'view', {}, 'err');
  await run('perm: unregistered calls member cmd', outsider, 'duty', 'start', {}, 'err');

  // ---------- الأزرار والقوائم والنماذج ----------
  const mkComp = (actor, type, customId, extra = {}) => {
    const replies = []; const i = Object.assign({
      guild, member: actor, user: actor.user, client, customId, channelId: extra.channelId || 'CH', channel: mkChannel('CH', 'cur'), deferred: false, replied: false, replies,
      isChatInputCommand: () => false, isAutocomplete: () => false, isButton: () => type === 'button', isStringSelectMenu: () => type === 'select', isModalSubmit: () => type === 'modal', isRepliable: () => true,
      message: { edit: async () => {}, components: [], embeds: [] },
      reply: async (p) => { i.replied = true; replies.push(p); }, update: async (p) => { replies.push(p); }, deferUpdate: async () => { i.deferred = true; }, deferReply: async () => { i.deferred = true; },
      editReply: async (p) => replies.push(p), followUp: async (p) => replies.push(p), showModal: async (m) => { i.modal = m; },
    }, extra); return i;
  };
  const runC = async (label, i, expectErr = false) => {
    const before = console.error; let crashed = null; console.error = (...a) => { crashed = a.join(' '); };
    await route(i, client); console.error = before;
    const isErr = i.replies.some((r) => (r.embeds || []).some((e) => String(e.data?.description || '').startsWith('⛔')));
    const ok = !crashed && (expectErr ? isErr : !isErr); if (ok) pass++; else { fail++; log.push(`✗ ${label}: ${crashed || JSON.stringify(i.replies).slice(0, 160)}`); } return i;
  };
  const u3 = mkMember('U3'); await run('enlist u3', lead, 'member', 'enlist', { member: 'U3', sector: 'public', rank: 16 });
  await runC('button duty start', mkComp(u3, 'button', 'du:start:public'));
  await runC('button duty start wrong sector', mkComp(u3, 'button', 'du:start:traffic'), true);
  await runC('button duty break', mkComp(u3, 'button', 'du:break'));
  await runC('button duty resume', mkComp(u3, 'button', 'du:resume'));
  await runC('button duty end', mkComp(u3, 'button', 'du:end'));
  await runC('select ticket open', Object.assign(mkComp(outsider, 'select', 'tk:cat'), { values: ['دعم فني'] }));
  const tk = db.guild('G1').records.tickets[1]; console.log('ticket created:', !!tk);
  await runC('ticket claim by non staff', mkComp(outsider, 'button', 'tk:claim', { channelId: tk.channelId }), true);
  await runC('ticket claim by owner', mkComp(owner, 'button', 'tk:claim', { channelId: tk.channelId }));
  await runC('ticket close by owner', mkComp(owner, 'button', 'tk:close', { channelId: tk.channelId }));
  // التقديم
  const ap = await runC('apply open', mkComp(outsider, 'button', 'ap:open')); if (!ap.modal) { fail++; log.push('✗ apply modal not shown'); } else pass++;
  const fields = { name: 'خالد', age: '20', sector: 'المرور', exp: 'لا', why: 'أحب الخدمة' };
  await runC('apply modal submit', Object.assign(mkComp(outsider, 'modal', 'ap:modal'), { fields: { getTextInputValue: (k) => fields[k] } }));
  await runC('apply accept button', mkComp(owner, 'button', 'ap:acc:1'));
  const im = await runC('apply int button (modal)', mkComp(owner, 'button', 'ap:int:1'), false).catch(() => {}); if (im?.modal) pass++; else { fail++; log.push('✗ interview modal not shown'); }
  // الإجازة والتعميم والفعالية
  const gg = db.guild('G1');
  await run('leave request u3', u3, 'leave', 'request', { days: 2, reason: 'ظرف' });
  const lvId = gg.records.leaves.at(-1).id;
  await runC('leave button ok', mkComp(lead, 'button', `lv:ok:${lvId}`));
  await runC('circular read', mkComp(u3, 'button', 'ci:read:1'));
  await run('event create 2', lead, 'event', 'create', { title: 'اجتماع 2', minutes: 30 });
  const evId = gg.records.events.at(-1).id;
  await runC('event button join', mkComp(u3, 'button', `ev:join:${evId}`));
  // المجدول
  const circ = gg.records.circulars.find((x) => x.status === 'scheduled'); circ.sendAt = Date.now() - 1000;
  const sch = require('../src/scheduler'); client.guilds.cache.set('G1', guild); await sch.tick(client);
  console.log('scheduled circular status:', circ.status);
  gg.members.U3.status = 'suspended'; gg.members.U3.suspendUntil = Date.now() - 1; await sch.tick(client); console.log('suspend expiry ->', gg.members.U3.status);

  console.log(`\nنجح: ${pass} | فشل: ${fail}`); log.forEach((l) => console.log(l));
  console.log('رسائل أُرسلت للقنوات:', sent.length);
  process.exit(fail ? 1 : 0);
})();
