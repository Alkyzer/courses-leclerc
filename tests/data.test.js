import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECETTES } from '../js/data/recettes.js';
import { RAYONS, BASES, QUOTIDIEN } from '../js/data/courant.js';

test('30 à 40 recettes, ids uniques', () => {
  assert.ok(RECETTES.length >= 30 && RECETTES.length <= 40, `${RECETTES.length} recettes`);
  assert.equal(new Set(RECETTES.map((r) => r.id)).size, RECETTES.length);
});

test('recettes simples : prépa ≤ 15 min, total ≤ 45 min, 2–8 ingrédients, ≤ 6 étapes', () => {
  for (const r of RECETTES) {
    assert.ok(r.prep > 0 && r.prep <= 15, `${r.id} prep`);
    assert.ok(r.cuisson >= 0 && r.prep + r.cuisson <= 45, `${r.id} total`);
    assert.equal(r.minutes, r.prep + r.cuisson, r.id);
    assert.ok(r.ingredients.length >= 2 && r.ingredients.length <= 8, r.id);
    assert.ok(r.etapes.length >= 1 && r.etapes.length <= 6, r.id);
  }
});

test('chaque ingrédient a un rayon connu, une quantité et une unité valide', () => {
  const units = new Set(['g', 'ml', 'pièce', 'paquet', 'boîte', '']);
  for (const r of RECETTES) for (const i of r.ingredients) {
    assert.ok(RAYONS.includes(i.rayon), `${r.id}/${i.key}: ${i.rayon}`);
    assert.ok(units.has(i.unit), `${r.id}/${i.key}: ${i.unit}`);
    assert.ok(i.qty > 0, `${r.id}/${i.key}`);
  }
});

test('une même clé d\'ingrédient garde le même nom et le même rayon', () => {
  const seen = new Map();
  for (const r of RECETTES) for (const i of r.ingredients) {
    const prev = seen.get(i.key);
    if (prev) assert.deepEqual([i.name, i.rayon], prev, `${r.id}/${i.key}`);
    else seen.set(i.key, [i.name, i.rayon]);
  }
  for (const b of BASES) {
    const prev = seen.get(b.key);
    if (prev) assert.deepEqual([b.name, b.rayon], prev, `base ${b.key}`);
    assert.ok(RAYONS.includes(b.rayon), b.key);
  }
});

test('Quotidien : rayon en dernier, ids uniques, au moins 15 articles', () => {
  assert.equal(RAYONS.at(-1), 'Quotidien');
  assert.equal(new Set(QUOTIDIEN.map((q) => q.id)).size, QUOTIDIEN.length);
  assert.ok(QUOTIDIEN.length >= 15);
});

test('repères des étapes : chaque {cle} est un ingrédient de la recette avec une unité', () => {
  for (const r of RECETTES) {
    const keys = new Map(r.ingredients.map((i) => [i.key, i.unit]));
    let n = 0;
    for (const e of r.etapes) for (const [, k, forms] of e.matchAll(/\{(\w+)(?::([^}]*))?\}/g)) {
      n++;
      assert.ok(keys.has(k), `${r.id}: {${k}} inconnu`);
      assert.ok(keys.get(k) !== '', `${r.id}: {${k}} sans unité`);
      if (keys.get(k) === 'pièce') assert.ok(forms && forms.includes('|'), `${r.id}: {${k}} doit donner singulier|pluriel`);
    }
    assert.ok(n >= 2, `${r.id}: au moins 2 quantités dans les étapes`);
    if (r.four) assert.match(r.four, /^\d{3} °C$/, r.id);
  }
});

test('formats magasin : clés connues, tailles positives', async () => {
  const { PACKS, INGREDIENTS } = await import('../js/data/courant.js');
  for (const [k, p] of Object.entries(PACKS)) {
    assert.ok(INGREDIENTS[k], k);
    assert.ok(p.size > 0 && p.one && p.many, k);
  }
  assert.ok(Object.keys(PACKS).length >= 20);
});
