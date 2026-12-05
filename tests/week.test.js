import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposeWeek, swapDinner, recentFromHistory } from '../js/core.js';

function seeded(seed = 42) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const recipes = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }));

test('avec 10 favoris, au moins 3 des 5 dîners sont des favoris', () => {
  const rs = recipes(30);
  const favorites = new Set(rs.slice(0, 10).map((r) => r.id));
  for (let seed = 1; seed < 20; seed++) {
    const ids = proposeWeek({ recipes: rs, favorites, recentIds: new Set(), rng: seeded(seed) });
    assert.equal(ids.length, 5);
    assert.ok(ids.filter((id) => favorites.has(id)).length >= 3);
  }
});

test('sans favoris, 5 dîners distincts', () => {
  const ids = proposeWeek({ recipes: recipes(30), favorites: new Set(), recentIds: new Set(), rng: seeded() });
  assert.equal(new Set(ids).size, 5);
});

test('catalogue de 3 recettes → 3 dîners, sans doublon', () => {
  const ids = proposeWeek({ recipes: recipes(3), favorites: new Set(['r0']), recentIds: new Set(['r1', 'r2']), rng: seeded() });
  assert.deepEqual([...ids].sort(), ['r0', 'r1', 'r2']);
});

test('évite les plats récents quand c\'est possible', () => {
  const rs = recipes(12);
  const recent = new Set(rs.slice(0, 6).map((r) => r.id));
  for (let seed = 1; seed < 10; seed++) {
    const ids = proposeWeek({ recipes: rs, favorites: new Set(['r0', 'r1']), recentIds: recent, rng: seeded(seed) });
    assert.ok(ids.every((id) => !recent.has(id)));
  }
});

test('remplacer ne redonne jamais un plat déjà dans la semaine', () => {
  const rs = recipes(7);
  const current = ['r0', 'r1', 'r2', 'r3', 'r4'];
  for (let seed = 1; seed < 20; seed++) {
    const id = swapDinner({ recipes: rs, currentIds: current, index: 2, favorites: new Set(), recentIds: new Set(), rng: seeded(seed) });
    assert.ok(!current.includes(id));
  }
});

test('recentFromHistory prend les 2 dernières semaines', () => {
  const history = { a: { at: 1, recipeIds: ['x'] }, b: { at: 3, recipeIds: ['z'] }, c: { at: 2, recipeIds: ['y'] } };
  assert.deepEqual([...recentFromHistory(history)].sort(), ['y', 'z']);
});
