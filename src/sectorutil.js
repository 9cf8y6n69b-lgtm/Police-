const sectorSlug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
module.exports = { sectorSlug };
