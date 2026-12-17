const { PermissionFlagsBits } = require('discord.js');
const db = require('./db');
const cfg = require('../config.json');
const { embed, COLORS } = require('./util');
const { RANKS, OFFICER_MAX } = require('./ranks');

const EPH = 64; // MessageFlags.Ephemeral

function newRec(userId, sector, rank) {
  return {
    id: userId, sector, rank, callsign: '', badge: '', bio: '', points: 0, status: 'active',
    joined: Date.now(), rankSince: Date.now(), dutyMs: 0, weekly: {}, sessions: [],
    warnings: [], medals: [], notes: [], history: [], licenses: [], specialties: [],
    leaveUntil: null, probationUntil: null, mood: null, unit: null,
  };
}
function addHistory(rec, type, text, by) {
  rec.history.push({ type, text, by: by || null, at: Date.now() });
  if (rec.history.length > 100) rec.history.shift();
}

class Ctx {
  constructor(i, client) {
    this.i = i; this.client = client; this.guild = i.guild;
    this.g = db.guild(i.guild.id); this.actor = i.member; this.uid = i.user.id;
    this.sent = false;
  }
  // ---- خيارات ----
  str(n) { return this.i.options.getString(n); }
  int(n) { return this.i.options.getInteger(n); }
  num(n) { return this.i.options.getNumber(n); }
  bool(n) { return this.i.options.getBoolean(n); }
  user(n) { return this.i.options.getUser(n); }
  chan(n) { return this.i.options.getChannel(n); }
  role(n) { return this.i.options.getRole(n); }
  file(n) { return this.i.options.getAttachment(n); }
  async gm(n) { const u = this.user(n); return u ? this.guild.members.fetch(u.id).catch(() => null) : null; }
  save() { db.save(); }
  nextId(k) { return db.nextId(this.g, k); }

  // ---- بيانات ----
  rec(id) { return this.g.members[id]; }
  me() { return this.g.members[this.uid]; }
  // قطاع المنفّذ: من ملفه، أو من رول القيادة إن لم يكن مسجلاً
  homeSector() {
    const r = this.me();
    if (r && this.g.sectors[r.sector]) return r.sector;
    const hit = Object.values(this.g.sectors).find((s) => (s.leaderRoleIds || []).some((id) => this.actor.roles.cache.has(id)));
    return hit ? hit.id : null;
  }
  sector(n = 'sector') {
    const id = this.str(n);
    if (id) return this.g.sectors[id] || null;
    const h = this.homeSector();
    return h ? this.g.sectors[h] || null : null;
  }
  sectorOfRec(rec) { return this.g.sectors[rec.sector] || null; }

  // ---- الصلاحيات ----
  isAdmin() {
    const m = this.actor;
    return this.guild.ownerId === this.uid || cfg.ownerIds.includes(this.uid)
      || m.permissions.has(PermissionFlagsBits.Administrator)
      || this.g.config.adminRoles.some((r) => m.roles.cache.has(r));
  }
  isCommand() {
    if (this.isAdmin()) return true;
    const R = this.g.config.roles;
    return Object.keys(R).some((k) => k.startsWith('cmd_') && this.actor.roles.cache.has(R[k]));
  }
  isStaff() { return this.isAdmin() || this.g.config.staffRoles.some((r) => this.actor.roles.cache.has(r)); }
  isLeader(sectorId = null) {
    if (this.isCommand()) return true;
    const ids = sectorId ? [sectorId] : Object.keys(this.g.sectors);
    return ids.some((id) => (this.g.sectors[id]?.leaderRoleIds || []).some((r) => this.actor.roles.cache.has(r)));
  }
  isOfficer() {
    if (this.isLeader()) return true;
    const me = this.me();
    return !!me && me.rank <= OFFICER_MAX && me.status !== 'discharged';
  }
  canManage(rec) { return this.isCommand() || this.isLeader(rec.sector); }

  // ---- الردود ----
  async defer(ephemeral = false) {
    if (this.i.deferred || this.i.replied) return;
    await this.i.deferReply(ephemeral ? { flags: EPH } : {});
  }
  async send(payload, ephemeral = false) {
    if (typeof payload === 'string') payload = { content: payload };
    if (this.i.deferred && !this.sent) { this.sent = true; return this.i.editReply(payload); }
    if (this.i.replied || this.sent) { this.sent = true; return this.i.followUp({ ...payload, ...(ephemeral ? { flags: EPH } : {}) }); }
    this.sent = true;
    return this.i.reply({ ...payload, ...(ephemeral ? { flags: EPH } : {}) });
  }
  ok(text, extra = {}) { return this.send({ embeds: [embed({ desc: `✅ ${text}`, color: COLORS.green, ts: false, ...extra })] }); }
  err(text) { return this.send({ embeds: [embed({ desc: `⛔ ${text}`, color: COLORS.red, ts: false })] }, true); }
  info(title, desc, fields, extra = {}) { return this.send({ embeds: [embed({ title, desc, fields, ...extra })] }); }

  // ---- مساعد: جلب هدف مسجل ----
  async target(name = 'member', { need = true, manage = false } = {}) {
    const user = this.user(name);
    if (!user) { await this.err('حدد العضو.'); return null; }
    const gm = await this.guild.members.fetch(user.id).catch(() => null);
    const rec = this.g.members[user.id] || null;
    if (need && !rec) { await this.err(`${user} غير مسجل في نظام القطاعات. استخدم \`/member enlist\` أولاً.`); return null; }
    if (rec && manage && !this.canManage(rec)) { await this.err('هذا العضو خارج نطاق قطاعك، لا تملك صلاحية التصرف معه.'); return null; }
    return { user, gm, rec };
  }
  async needSector(name = 'sector') {
    const s = this.sector(name);
    if (!s) { await this.err('حدد قطاعاً صحيحاً (أو سجّل نفسك في قطاع أولاً).'); return null; }
    return s;
  }
}

// ---- إرسال للقناة المناسبة (قناة القطاع ثم السجل العام) ----
async function sendTo(guild, g, sectorId, key, payload) {
  const ids = [];
  const s = sectorId ? g.sectors[sectorId] : null;
  if (s?.channels?.[key]) ids.push(s.channels[key]);
  if (g.config.channels[key]) ids.push(g.config.channels[key]);
  if (g.config.logChannel) ids.push(g.config.logChannel);
  for (const id of ids) {
    const ch = guild.channels.cache.get(id) || await guild.channels.fetch(id).catch(() => null);
    if (ch?.isTextBased()) {
      try { return await ch.send(payload); } catch { /* جرّب التالي */ }
    }
  }
  return null;
}

// ---- مزامنة رولات العضو (الرتبة + وسم القطاع + رول الضباط) ----
async function syncRoles(guild, gm, rec, g) {
  const out = { added: 0, removed: 0, errors: [] };
  if (!gm) return out;
  const R = g.config.roles;
  const rankIds = RANKS.map((r) => R['rank_' + r.i]).filter(Boolean);
  const tagIds = Object.values(g.sectors).map((s) => s.roles?.tag).filter(Boolean);
  const offIds = Object.values(g.sectors).map((s) => s.roles?.officer).filter(Boolean);
  const managed = new Set([...rankIds, ...tagIds, ...offIds, R.pun_suspended].filter(Boolean));
  const want = new Set();
  const gone = rec.status === 'discharged' || rec.status === 'retired';
  if (!gone) {
    if (R['rank_' + rec.rank]) want.add(R['rank_' + rec.rank]);
    const s = g.sectors[rec.sector];
    if (s?.roles?.tag) want.add(s.roles.tag);
    if (rec.rank <= OFFICER_MAX && s?.roles?.officer) want.add(s.roles.officer);
    if (rec.status === 'suspended' && R.pun_suspended) want.add(R.pun_suspended);
  }
  for (const id of managed) {
    const has = gm.roles.cache.has(id);
    try {
      if (has && !want.has(id)) { await gm.roles.remove(id, 'مزامنة نظام القطاعات'); out.removed++; }
      else if (!has && want.has(id)) { await gm.roles.add(id, 'مزامنة نظام القطاعات'); out.added++; }
    } catch (e) { out.errors.push(e.message); }
  }
  if (gone && R.gen_citizen && !gm.roles.cache.has(R.gen_citizen)) { await gm.roles.add(R.gen_citizen).catch(() => {}); }
  return out;
}

module.exports = { Ctx, newRec, addHistory, sendTo, syncRoles, EPH };
