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

/**
 * Liste de courses groupée par rayon.
 * @returns {Array<{rayon:string, lines:Array<{lineKey:string,label:string}>}>}
 */
export function buildShoppingList({ dinners, recipesById, pantry = {}, extras = {}, quotidien = {}, quotidienItems = [], rayons = [] }) {
  const merged = new Map();
  for (const d of dinners) {
    const recipe = recipesById[d.recipeId];
    if (!recipe) continue;
    for (const i of scaleIngredients(recipe, d.midi ? PORTIONS_BASE * 2 : PORTIONS_BASE)) {
      if (pantry[i.key] === 'have') continue;
      const lineKey = `${i.key}|${i.unit}`;
      const cur = merged.get(lineKey);
      if (cur) cur.qty += i.qty;
      else merged.set(lineKey, { ...i, lineKey });
    }
  }

  const groups = new Map();
  const add = (rayon, line) => {
    if (!groups.has(rayon)) groups.set(rayon, []);
    groups.get(rayon).push(line);
  };
  for (const i of merged.values()) {
    const q = formatQty(i.qty, i.unit);
    add(i.rayon, { lineKey: i.lineKey, label: q ? `${i.name} — ${q}` : i.name });
  }
  for (const item of quotidienItems) {
    if (quotidien[item.id]) add(RAYON_QUOTIDIEN, { lineKey: `q:${item.id}`, label: item.name });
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
