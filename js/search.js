// Friendly test search: matches names, codes, categories, descriptions and common words people use.
const SYNONYMS = {
  sugar: ['diabetes', 'glucose', 'blood sugar', 'hba1c'],
  glucose: ['diabetes', 'blood sugar'],
  cholesterol: ['lipid'],
  heart: ['lipid', 'heart', 'cardiac', 'troponin'],
  jaundice: ['bilirubin', 'liver'],
  kidney: ['kidney', 'creatinine', 'urea', 'kft'],
  rft: ['kidney'],
  liver: ['liver', 'lft', 'sgpt', 'sgot'],
  vitamin: ['vitamin', 'b12', 'vitamin d'],
  'vit d': ['vitamin d'],
  'vit b12': ['vitamin b12'],
  blood: ['cbc', 'haemoglobin', 'blood'],
  hb: ['haemoglobin'],
  hemoglobin: ['haemoglobin'],
  anemia: ['cbc', 'iron', 'haemoglobin', 'ferritin'],
  anaemia: ['cbc', 'iron', 'haemoglobin', 'ferritin'],
  fever: ['fever', 'dengue', 'malaria', 'widal', 'typhoid'],
  typhoid: ['widal', 'typhidot'],
  pregnancy: ['pregnancy', 'hcg', 'anc'],
  pcos: ['lh', 'fsh', 'prolactin', 'testosterone', 'insulin', 'amh'],
  'full body': ['full body'],
  checkup: ['package', 'checkup'],
  urine: ['urine'],
  stool: ['stool'],
  joint: ['arthritis', 'ra factor', 'uric'],
  gout: ['uric'],
  thyroid: ['thyroid', 'tsh', 't3', 't4'],
  allergy: ['allergy', 'ige'],
  cancer: ['cancer', 'psa', 'cea', 'ca-125', 'afp'],
  prostate: ['psa'],
};

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9.\- ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Returns items ordered by relevance; empty query returns items unchanged. */
export function searchItems(items, query, byId = () => null) {
  const q = norm(query);
  if (!q) return items;
  const terms = new Set([q, ...q.split(' ').filter((w) => w.length > 1)]);
  for (const [k, vals] of Object.entries(SYNONYMS)) if (q.includes(k)) vals.forEach((v) => terms.add(v));
  const scored = [];
  for (const it of items) {
    const name = norm(it.name), code = norm(it.code), cat = norm(it.category), desc = norm(it.description), tag = norm(it.tag);
    const inc = it.type === 'package' ? norm((it.includes || []).map((id) => byId(id)?.name).join(' ')) : '';
    let score = 0;
    for (const t of terms) {
      const w = t === q ? 3 : 1;
      if (name.startsWith(t)) score += 12 * w;
      else if (name.includes(t)) score += 8 * w;
      if (code === t) score += 10 * w;
      if (cat.includes(t)) score += 4 * w;
      if (tag.includes(t)) score += 3 * w;
      if (desc.includes(t)) score += 2 * w;
      if (inc.includes(t)) score += 1 * w;
    }
    if (score) scored.push([score + (it.popular ? 1 : 0), it]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map(([, it]) => it);
}
