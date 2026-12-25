// Stock: what a booking probably used, and how much is left at each lab. Pure functions, unit-tested.
//
// Each stock item may carry a use_key (which tube or container it is) and for_tests (rapid kits:
// one per listed test). The costs window starts from suggestUse() and the admin corrects it.

export const KINDS = [
  ['tube', 'Tubes & bottles'],
  ['container', 'Containers'],
  ['needle', 'Needles & syringes'],
  ['consumable', 'Consumables'],
  ['kit', 'Rapid kits'],
];
export const kindName = (k) => (KINDS.find(([x]) => x === k) || [k, 'Other'])[1];

/** use_key values the suggestion understands. */
export const USE_KEYS = [
  ['', 'Not suggested'],
  ['edta', 'EDTA tube (blood counts, HbA1c)'],
  ['serum', 'Serum tube (most blood tests)'],
  ['plain', 'Plain tube'],
  ['citrate', 'Citrate tube (clotting tests)'],
  ['fluoride', 'Fluoride tube (blood sugar)'],
  ['heparin', 'Heparin tube'],
  ['esr', 'ESR tube'],
  ['culture', 'Blood culture bottle'],
  ['urine', 'Urine container'],
  ['urine24', '24-hour urine container'],
  ['stool', 'Stool container'],
  ['sputum', 'Sputum container'],
  ['needle', 'Needle (one per blood draw)'],
  ['swab', 'Swab (one per blood draw)'],
];

const SUGAR = /blood sugar|glucose|\b(fbs|ppbs|rbs)\b/i;

/**
 * Which tubes/containers one catalogue item needs (keys from USE_KEYS).
 * A guess from the sample type, category and name: good enough to start the form.
 */
export function needsFor(item) {
  if (!item) return [];
  const s = String(item.sample_type || '').toLowerCase();
  const name = String(item.name || '');
  const cat = String(item.category || '');
  const out = new Set();
  if (item.type === 'package') {
    if (s.includes('blood')) { out.add('edta'); out.add('serum'); if (/fasting/i.test(item.preparation || '')) out.add('fluoride'); }
    if (s.includes('urine')) out.add('urine');
    return [...out];
  }
  if (s === '24-hour urine') return ['urine24'];
  if (s === 'urine') return ['urine'];
  if (s === 'stool') return ['stool'];
  if (s === 'sputum') return ['sputum'];
  if (s !== 'blood' && !/blood culture/i.test(name)) return []; // tissue, swabs, fluids: brought in
  if (/culture/i.test(name)) return ['culture'];
  if (/\besr\b/i.test(name) || item.id === 'esr') return ['esr'];
  if (/hba1c/i.test(name)) return ['edta'];
  if (cat === 'Haematology') return ['edta'];
  if (cat === 'Blood Clotting') return ['citrate'];
  if (cat === 'Diabetes' && SUGAR.test(name)) return ['fluoride'];
  return ['serum'];
}

/**
 * The starting "materials used" for a booking: one of each tube/container its tests need,
 * a needle and a swab when blood is drawn, and one rapid kit per test that has one.
 * lines: the booking's items [{id, qty?}]; catalog: id → catalogue item; stock: inventory items.
 * Returns [{ item_id, qty }].
 */
export function suggestUse(lines = [], catalog = () => null, stock = []) {
  const active = stock.filter((s) => s.active !== false);
  const byKey = (k) => active.filter((s) => s.use_key === k).sort((a, b) => (a.sort || 0) - (b.sort || 0))[0];
  const keys = new Set();
  const counts = new Map();
  const add = (id, n = 1) => counts.set(id, (counts.get(id) || 0) + n);
  for (const l of lines) {
    const id = l.id || l.item_id;
    const it = catalog(id) || l;
    needsFor(it).forEach((k) => keys.add(k));
    const kit = active.find((s) => (s.for_tests || []).includes(id));
    if (kit) add(kit.id, Math.max(1, Number(l.qty) || 1));
  }
  const blood = [...keys].some((k) => ['edta', 'serum', 'plain', 'citrate', 'fluoride', 'heparin', 'esr', 'culture'].includes(k));
  if (blood) { keys.add('needle'); keys.add('swab'); }
  for (const k of keys) { const s = byKey(k); if (s) add(s.id, 1); }
  // in the order of the stock list
  return active.filter((s) => counts.has(s.id)).map((s) => ({ item_id: s.id, qty: counts.get(s.id) }));
}

/** Stock of one item at one lab. */
export const stockOf = (moves, itemId, labId) =>
  moves.reduce((n, m) => (m.item_id === itemId && m.lab_id === labId ? n + Number(m.qty || 0) : n), 0);

/**
 * One row per item: stock at each lab, and the labs where it is at or below its low mark.
 * Reminders start at a lab once its stock has been entered (any record there): before that every count
 * is 0 and every item would be "running low", which says nothing.
 * labs: [{id, name}]. Inactive items are left out unless they still have stock, or `all` is set
 * (the Stock page lists everything, so a hidden item can be shown again or deleted).
 */
export function stockTable(stock = [], moves = [], labs = [], { all = false } = {}) {
  const counted = new Set(moves.map((m) => m.lab_id));
  return stock
    .map((s) => {
      const byLab = Object.fromEntries(labs.map((l) => [l.id, stockOf(moves, s.id, l.id)]));
      const low = s.active !== false && Number(s.low_at) > 0 ? labs.filter((l) => counted.has(l.id) && byLab[l.id] <= Number(s.low_at)).map((l) => l.id) : [];
      return { item: s, byLab, low, total: Object.values(byLab).reduce((a, b) => a + b, 0) };
    })
    .filter((r) => all || r.item.active !== false || r.total !== 0)
    .sort((a, b) => (a.item.sort || 0) - (b.item.sort || 0) || a.item.name.localeCompare(b.item.name));
}

/** Labs whose stock has never been entered (no reminders there yet). */
export const uncountedLabs = (moves, labs) => { const c = new Set(moves.map((m) => m.lab_id)); return labs.filter((l) => !c.has(l.id)); };

/** What is running low: [{ item, lab, left }]. */
export function lowStock(stock, moves, labs) {
  return stockTable(stock, moves, labs).flatMap((r) => r.low.map((lab) => ({ item: r.item, lab, left: r.byLab[lab] })));
}
