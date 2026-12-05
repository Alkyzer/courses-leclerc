import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scaleIngredients, formatQty, buildShoppingList } from '../js/core.js';

const RAYONS = ['Fruits & légumes', 'Crèmerie & œufs', 'Épicerie salée', 'Quotidien'];
const R = (id, ingredients) => ({ id, nom: id, minutes: 20, etapes: [], ingredients });
const ing = (key, qty, unit, rayon = 'Fruits & légumes', name) =>
  ({ key, name: name || key[0].toUpperCase() + key.slice(1), qty, unit, rayon });

function list(opts) {
  return buildShoppingList({ pantry: {}, extras: {}, quotidien: {}, quotidienItems: [], rayons: RAYONS, ...opts });
}
const allLines = (l) => l.flatMap((g) => g.lines);

test('scaleIngredients double les quantités pour 4 portions', () => {
  const out = scaleIngredients(R('a', [ing('riz', 150, 'g', 'Épicerie salée')]), 4);
  assert.equal(out[0].qty, 300);
});

test('le même ingrédient dans deux dîners est additionné', () => {
  const recipesById = { a: R('a', [ing('oignon', 1, 'pièce')]), b: R('b', [ing('oignon', 1, 'pièce')]) };
  const l = list({ dinners: [{ recipeId: 'a', midi: false }, { recipeId: 'b', midi: false }], recipesById });
  const lines = allLines(l);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].label, 'Oignon — 2');
});

test('même ingrédient, unités différentes → deux lignes', () => {
  const recipesById = {
    a: R('a', [ing('creme', 200, 'ml', 'Crèmerie & œufs', 'Crème')]),
    b: R('b', [ing('creme', 1, 'pièce', 'Crèmerie & œufs', 'Crème')]),
  };
  const l = list({ dinners: [{ recipeId: 'a', midi: false }, { recipeId: 'b', midi: false }], recipesById });
  assert.deepEqual(allLines(l).map((x) => x.lineKey).sort(), ['creme|ml', 'creme|pièce']);
});

test('ce qu\'on a dans les placards n\'apparaît pas', () => {
  const recipesById = { a: R('a', [ing('oignon', 1, 'pièce'), ing('riz', 150, 'g', 'Épicerie salée')]) };
  const l = list({ dinners: [{ recipeId: 'a', midi: false }], recipesById, pantry: { oignon: 'have' } });
  assert.deepEqual(allLines(l).map((x) => x.lineKey), ['riz|g']);
});

test('+ midi double les quantités du dîner', () => {
  const recipesById = { a: R('a', [ing('riz', 150, 'g', 'Épicerie salée')]) };
  const l = list({ dinners: [{ recipeId: 'a', midi: true }], recipesById });
  assert.equal(allLines(l)[0].label, 'Riz — 300 g');
});

test('extras et quotidien vont dans « Quotidien », en dernier', () => {
  const recipesById = { a: R('a', [ing('oignon', 1, 'pièce')]) };
  const l = list({
    dinners: [{ recipeId: 'a', midi: false }], recipesById,
    extras: { e1: { name: 'Piles', rayon: 'Quotidien' } },
    quotidien: { cafe: true }, quotidienItems: [{ id: 'cafe', name: 'Café' }, { id: 'the', name: 'Thé' }],
  });
  assert.deepEqual(l.map((g) => g.rayon), ['Fruits & légumes', 'Quotidien']);
  assert.deepEqual(l[1].lines.map((x) => x.lineKey).sort(), ['q:cafe', 'x:e1']);
});

test('dîner dont la recette n\'existe plus est ignoré', () => {
  const l = list({ dinners: [{ recipeId: 'disparue', midi: false }], recipesById: {} });
  assert.deepEqual(l, []);
});

test('formatQty arrondit lisiblement', () => {
  assert.equal(formatQty(340, 'g'), '350 g');
  assert.equal(formatQty(1.5, 'pièce'), '2');
  assert.equal(formatQty(80, 'g'), '80 g');
  assert.equal(formatQty(2, 'paquet'), '2 paquets');
  assert.equal(formatQty(1, ''), '');
});
