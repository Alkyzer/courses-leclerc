// Logique pure du script Drive : lecture des pages de recherche, formats, choix du produit.
// Ce fichier est aussi inclus tel quel dans le script Tampermonkey (voir drive/build.mjs) :
// pas d'import, que des fonctions.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&(\w+);/g, (m, n) => (n in ENTITIES ? ENTITIES[n] : m));
}

/** Texte sans accents, en minuscules, espaces simples — pour comparer. */
export function simplify(s) {
  return decodeEntities(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function normalizeProduct(p) {
  return {
    id: p.iIdProduit,
    nom: decodeEntities(p.sLibelleLigne1).trim(),
    detail: decodeEntities(p.sLibelleLigne2).trim(),
    prix: Number(p.nrPVUnitaireTTC) || 0,
    prixUnite: decodeEntities(p.sPrixParUniteDeMesure || ''),
    dispo: p.eDisponibilite === 0 && (p.iQteDisponible ?? 1) > 0,
    enPanier: Number(p.iQuantitePanier) || 0,
  };
}

/** Produits intégrés dans le HTML d'une page de recherche du Drive. */
export function parseSearchHtml(html) {
  const m = String(html).match(/initOptions\('[^']*pnlElementProduit',(\{.*?\})\);\s*Utilitaires/s);
  if (!m) return [];
  try {
    const o = JSON.parse(m[1]);
    return (o.objContenu?.lstElements || [])
      .map((e) => e.objElement)
      .filter((p) => p && p.sType === 'Produit')
      .map(normalizeProduct);
  } catch {
    return [];
  }
}

const UNIT = { kg: ['g', 1000], g: ['g', 1], gr: ['g', 1], l: ['ml', 1000], cl: ['ml', 10], ml: ['ml', 1] };
const num = (s) => parseFloat(String(s).replace(',', '.'));

/** Format d'un produit : « 2x200g » → { size: 400, unit: 'g' } ; « x12 » → 12 pièces ; inconnu → null. */
export function parseFormat(detail) {
  const s = simplify(detail);
  const U = '(kg|gr|g|cl|ml|l)(?![a-z])';
  let m = s.match(new RegExp(`(\\d+)\\s*x\\s*(\\d+(?:[.,]\\d+)?)\\s*${U}`));
  if (m) { const [u, f] = UNIT[m[3]]; return { size: Math.round(num(m[1]) * num(m[2]) * f), unit: u }; }
  m = s.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${U}`));
  if (m) { const [u, f] = UNIT[m[2]]; return { size: Math.round(num(m[1]) * f), unit: u }; }
  m = s.match(/(?:^|[\s-])x\s*(\d+)\b/);
  if (m) return { size: Number(m[1]), unit: 'pièce' };
  m = s.match(/(?:^|[\s-])(\d+)\s*p\b/);
  if (m) return { size: Number(m[1]), unit: 'pièce' };
  return null;
}

export function isLeclercBrand(nom, brands) {
  const n = ` ${simplify(nom)} `;
  return brands.some((b) => n.includes(` ${simplify(b)} `) || n.endsWith(` ${simplify(b)}`) || n.includes(` ${simplify(b)}`));
}

/** Nombre d'unités du produit à mettre au panier pour couvrir la quantité voulue. */
export function unitsNeeded(item, format) {
  const qty = Number(item.qty) || 1;
  if (item.unit === 'paquet' || item.unit === 'boîte') return Math.max(1, Math.ceil(qty - 1e-9));
  if (format && item.unit && format.unit === item.unit && format.size > 0) return Math.max(1, Math.ceil(qty / format.size - 1e-9));
  return 1;
}

const round2 = (x) => Math.round(x * 100) / 100;
const fullName = (p) => (p.detail ? `${p.nom} — ${p.detail}` : p.nom);

/**
 * Choisit le produit pour une ligne de la liste.
 * item : { qty, unit, exclure?: string[], exact?: string }
 * @returns {{product, units, total}|null}
 */
export function pickProduct(item, products, { brands = [], rememberedId = null } = {}) {
  const avail = products.filter((p) => p.dispo);
  const result = (p) => { const units = unitsNeeded(item, parseFormat(p.detail)); return { product: p, units, total: round2(units * p.prix) }; };

  if (rememberedId != null) {
    const p = avail.find((x) => x.id === rememberedId);
    if (p) return result(p);
  }
  if (item.exact) {
    const target = simplify(item.exact);
    const p = avail.find((x) => simplify(fullName(x)) === target) || avail.find((x) => simplify(x.nom) === simplify(item.exact.split(' — ')[0]));
    if (p) return result(p);
  }
  const excl = (item.exclure || []).map(simplify);
  const incl = (item.inclure || []).map(simplify);
  const cand = avail.filter((p) => {
    const t = simplify(fullName(p));
    if (excl.some((w) => t.includes(w)) || !incl.every((w) => t.includes(w))) return false;
    // Un article compté (citron, oignon…) ne se remplace pas par un liquide (jus).
    if (item.unit === 'pièce' && parseFormat(p.detail)?.unit === 'ml') return false;
    return true;
  });
  if (!cand.length) return null;
  const byCost = (a, b) => a.total - b.total || a.units - b.units;
  const best = cand.map(result).sort(byCost)[0];
  const bestLeclerc = cand.filter((p) => isLeclercBrand(p.nom, brands)).map(result).sort(byCost)[0];
  // Marques Leclerc d'abord… sauf si une autre marque coûte au moins 30 % de moins pour la quantité voulue.
  if (bestLeclerc && !(best.total < bestLeclerc.total * 0.7)) return bestLeclerc;
  return best;
}

export { fullName };
