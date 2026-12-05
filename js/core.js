// Logique pure de l'appli : quantités, liste de courses, proposition de semaine.

export const PORTIONS_BASE = 2;
export const RAYON_QUOTIDIEN = 'Quotidien';

/** Ingrédients d'une recette pour `portions` personnes (les recettes sont écrites pour 2). */
export function scaleIngredients(recipe, portions) {
  const f = portions / PORTIONS_BASE;
  return recipe.ingredients.map((i) => ({ ...i, qty: i.qty * f }));
}

const COUNT_UNITS = { 'pièce': ['', ''], paquet: ['paquet', 'paquets'], 'boîte': ['boîte', 'boîtes'] };

/** Quantité lisible : « 350 g », « 2 », « 2 paquets ». */
export function formatQty(qty, unit) {
  if (!unit) return '';
  if (unit in COUNT_UNITS) {
    const n = Math.max(1, Math.ceil(qty - 1e-9));
    const [one, many] = COUNT_UNITS[unit];
    const word = n > 1 ? many : one;
    return word ? `${n} ${word}` : String(n);
  }
  const step = qty > 100 ? 50 : 10;
  const n = Math.max(step, Math.ceil(qty / step - 1e-9) * step);
  return `${n} ${unit}`;
}

/** Ingrédients des dîners, additionnés (unités comptées arrondies par recette), sans ce qu'on a déjà. */
function collectRecipeLines({ dinners, recipesById, pantry = {}, personnes = PORTIONS_BASE }) {
  const merged = new Map();
  for (const d of dinners) {
    const recipe = recipesById[d.recipeId];
    if (!recipe) continue;
    for (const i of scaleIngredients(recipe, d.midi ? personnes * 2 : personnes)) {
      if (pantry[i.key] === 'have') continue;
      // Unités comptées : arrondi par recette, comme dans le détail de chaque recette.
      if (i.unit in COUNT_UNITS) i.qty = Math.max(1, Math.ceil(i.qty - 1e-9));
      const lineKey = `${i.key}|${i.unit}`;
      const cur = merged.get(lineKey);
      if (cur) cur.qty += i.qty;
      else merged.set(lineKey, { ...i, lineKey });
    }
  }
  return [...merged.values()];
}

const habituelSearch = (nom) => nom.split(' — ')[0].trim();

/**
 * Liste de courses groupée par rayon.
 * @returns {Array<{rayon:string, lines:Array<{lineKey:string,label:string}>}>}
 */
export function buildShoppingList({ dinners, recipesById, pantry = {}, extras = {}, quotidien = {}, quotidienItems = [], habituels = {}, habituelItems = [], rayons = [], personnes = PORTIONS_BASE, packs = {} }) {
  const groups = new Map();
  const add = (rayon, line) => {
    if (!groups.has(rayon)) groups.set(rayon, []);
    groups.get(rayon).push(line);
  };
  for (const i of collectRecipeLines({ dinners, recipesById, pantry, personnes })) {
    const q = formatQty(i.qty, i.unit);
    const pack = packHint(i.key, i.qty, i.unit, packs);
    add(i.rayon, { lineKey: i.lineKey, label: (q ? `${i.name} — ${q}` : i.name) + (pack ? ` → ${pack}` : '') });
  }
  for (const item of quotidienItems) {
    if (quotidien[item.id]) add(RAYON_QUOTIDIEN, { lineKey: `q:${item.id}`, label: item.name });
  }
  for (const h of habituelItems) {
    if (habituels[h.id]) add(h.rayon || RAYON_QUOTIDIEN, { lineKey: `h:${h.id}`, label: h.nom });
  }
  for (const [id, e] of Object.entries(extras)) {
    if (e && e.name) add(e.rayon || RAYON_QUOTIDIEN, { lineKey: `x:${id}`, label: e.name });
  }

  const order = (r) => {
    if (r === RAYON_QUOTIDIEN) return Infinity;
    const i = rayons.indexOf(r);
    return i === -1 ? rayons.length : i;
  };
  return [...groups.entries()]
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([rayon, lines]) => ({ rayon, lines: lines.sort((a, b) => a.label.localeCompare(b.label, 'fr')) }));
}

/** Liste pour le script Drive : une entrée par ligne, avec la recherche à lancer sur le site. */
export function buildDriveItems({ dinners, recipesById, pantry = {}, extras = {}, quotidien = {}, quotidienItems = [], habituels = {}, habituelItems = [], personnes = PORTIONS_BASE, recherche = {} }) {
  const out = [];
  for (const i of collectRecipeLines({ dinners, recipesById, pantry, personnes })) {
    const r = recherche[i.key];
    const item = { lineKey: i.lineKey, name: i.name, qty: i.qty, unit: i.unit, q: r?.q || i.name };
    if (r?.exclure?.length) item.exclure = r.exclure;
    if (r?.inclure?.length) item.inclure = r.inclure;
    out.push(item);
  }
  for (const it of quotidienItems) {
    if (!quotidien[it.id]) continue;
    const item = { lineKey: `q:${it.id}`, name: it.name, qty: 1, unit: '', q: it.q || it.name };
    if (it.exclure?.length) item.exclure = it.exclure;
    out.push(item);
  }
  for (const h of habituelItems) {
    if (habituels[h.id]) out.push({ lineKey: `h:${h.id}`, name: h.nom, qty: 1, unit: '', q: habituelSearch(h.nom), exact: h.nom });
  }
  for (const [id, e] of Object.entries(extras)) {
    if (e && e.name) out.push({ lineKey: `x:${id}`, name: e.name, qty: 1, unit: '', q: e.name });
  }
  return out;
}

/**
 * Remplace les repères d'une étape pour `portions` personnes :
 * {cle} → quantité (« 200 ml »), {cle:œuf|œufs} → « 2 œufs », {~75 cl} → quantité du texte adaptée.
 */
export function fillStep(text, recipe, portions) {
  const byKey = Object.fromEntries(scaleIngredients(recipe, portions).map((i) => [i.key, i]));
  const f = portions / PORTIONS_BASE;
  return text.replace(/\{(~[^}]+|\w+(?::[^}]*)?)\}/g, (m, body) => {
    if (body.startsWith('~')) {
      const [, num, rest] = body.match(/^~\s*([\d.,]+)\s*(.*)$/) || [];
      if (!num) return m;
      const n = Math.round(parseFloat(num.replace(',', '.')) * f * 2) / 2;
      return `${String(n).replace('.', ',')}${rest ? ` ${rest}` : ''}`;
    }
    const [key, forms] = body.split(':');
    const i = byKey[key];
    if (!i) return m;
    if (forms && forms.includes('|')) {
      const [one, many] = forms.split('|');
      const n = Math.max(1, Math.ceil(i.qty - 1e-9));
      return `${n} ${n > 1 ? many : one}`;
    }
    return formatQty(i.qty, i.unit) || m;
  });
}

/** Format magasin : « 1 paquet de 500 g ». Vide si le format est inconnu ou l'unité différente. */
export function packHint(key, qty, unit, packs = {}) {
  const p = packs[key];
  if (!p || p.unit !== unit) return '';
  const n = Math.max(1, Math.ceil(qty / p.size - 1e-9));
  return `${n} ${n > 1 ? p.many : p.one}`;
}

// ---- Proposition de semaine ----

function pick(pool, rng) {
  const i = Math.floor(rng() * pool.length);
  return pool.splice(i, 1)[0];
}

/** Ordre de préférence : pools successifs dans lesquels piocher. */
function pools(recipes, favorites, recentIds, exclude) {
  const ok = recipes.map((r) => r.id).filter((id) => !exclude.has(id));
  const fresh = ok.filter((id) => !recentIds.has(id));
  return {
    favFresh: fresh.filter((id) => favorites.has(id)),
    otherFresh: fresh.filter((id) => !favorites.has(id)),
    recent: ok.filter((id) => recentIds.has(id)),
  };
}

/** 5 dîners (par défaut), surtout des favoris, en évitant les plats récents. */
export function proposeWeek({ recipes, favorites, recentIds, count = 5, rng = Math.random }) {
  const p = pools(recipes, favorites, recentIds, new Set());
  const n = Math.min(count, recipes.length);
  const wantFav = Math.max(0, n - 1); // ~4 sur 5 : laisse une place à la nouveauté
  const out = [];
  while (out.length < wantFav && p.favFresh.length) out.push(pick(p.favFresh, rng));
  while (out.length < n && p.otherFresh.length) out.push(pick(p.otherFresh, rng));
  while (out.length < n && p.favFresh.length) out.push(pick(p.favFresh, rng));
  while (out.length < n && p.recent.length) out.push(pick(p.recent, rng));
  return out;
}

/** Un autre dîner pour la case `index`, jamais déjà présent dans la semaine. */
export function swapDinner({ recipes, currentIds, index, favorites, recentIds, rng = Math.random }) {
  const p = pools(recipes, favorites, recentIds, new Set(currentIds));
  const preferFav = rng() < 0.7;
  const order = preferFav ? [p.favFresh, p.otherFresh, p.recent] : [p.otherFresh, p.favFresh, p.recent];
  for (const pool of order) if (pool.length) return pick(pool, rng);
  return currentIds[index];
}

/** Ids des plats des `weeks` dernières semaines de l'historique. */
export function recentFromHistory(history, weeks = 2) {
  const entries = Object.values(history || {}).filter(Boolean).sort((a, b) => b.at - a.at).slice(0, weeks);
  return new Set(entries.flatMap((e) => e.recipeIds || []));
}
