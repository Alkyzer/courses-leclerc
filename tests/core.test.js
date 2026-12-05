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

import { fillStep, packHint } from '../js/core.js';

test('personnes : 3 personnes → quantités × 1,5 ; + midi double encore', () => {
  const recipesById = { a: R('a', [ing('riz', 150, 'g', 'Épicerie salée')]) };
  assert.equal(allLines(list({ dinners: [{ recipeId: 'a', midi: false }], recipesById, personnes: 3 }))[0].label, 'Riz — 250 g');
  assert.equal(allLines(list({ dinners: [{ recipeId: 'a', midi: true }], recipesById, personnes: 3 }))[0].label, 'Riz — 450 g');
});

test('fillStep remplace les repères par la quantité adaptée', () => {
  const r = R('a', [ing('creme', 200, 'ml', 'Crèmerie & œufs', 'Crème'), ing('oeuf', 2, 'pièce', 'Crèmerie & œufs', 'Œufs')]);
  assert.equal(fillStep('Ajouter {creme} de crème et {oeuf} œufs.', r, 4), 'Ajouter 400 ml de crème et 4 œufs.');
  assert.equal(fillStep('Sans repère.', r, 2), 'Sans repère.');
});

test('packHint donne le format magasin', () => {
  const packs = { riz: { size: 500, unit: 'g', one: 'paquet de 500 g', many: 'paquets de 500 g' } };
  assert.equal(packHint('riz', 300, 'g', packs), '1 paquet de 500 g');
  assert.equal(packHint('riz', 800, 'g', packs), '2 paquets de 500 g');
  assert.equal(packHint('riz', 2, 'pièce', packs), '');
  assert.equal(packHint('pates', 300, 'g', packs), '');
});

test('la liste affiche le format magasin quand il est connu', () => {
  const recipesById = { a: R('a', [ing('riz', 150, 'g', 'Épicerie salée')]) };
  const packs = { riz: { size: 500, unit: 'g', one: 'paquet de 500 g', many: 'paquets de 500 g' } };
  const l = list({ dinners: [{ recipeId: 'a', midi: true }], recipesById, packs });
  assert.equal(allLines(l)[0].label, 'Riz — 300 g → 1 paquet de 500 g');
});

test('unités comptées : la liste arrondit recette par recette (jamais moins que les recettes)', () => {
  const recipesById = { a: R('a', [ing('oeuf', 3, 'pièce', 'Crèmerie & œufs', 'Œufs')]), b: R('b', [ing('oeuf', 5, 'pièce', 'Crèmerie & œufs', 'Œufs')]) };
  const l = list({ dinners: [{ recipeId: 'a', midi: false }, { recipeId: 'b', midi: false }], recipesById, personnes: 1 });
  assert.equal(allLines(l)[0].label, 'Œufs — 5');
});

test('fillStep accorde le nom avec le nombre', () => {
  const r = R('a', [ing('oeuf', 2, 'pièce', 'Crèmerie & œufs', 'Œufs'), ing('oignon', 1, 'pièce')]);
  assert.equal(fillStep('Battre {oeuf:œuf|œufs} et {oignon:oignon|oignons}.', r, 1), 'Battre 1 œuf et 1 oignon.');
  assert.equal(fillStep('Battre {oeuf:œuf|œufs} et {oignon:oignon|oignons}.', r, 4), 'Battre 4 œufs et 2 oignons.');
});

test('fillStep adapte les quantités écrites dans le texte ({~…})', () => {
  const r = R('a', [ing('riz', 150, 'g', 'Épicerie salée')]);
  assert.equal(fillStep('Verser {~75 cl} d\'eau et {~2 c. à café} de curry.', r, 4), 'Verser 150 cl d\'eau et 4 c. à café de curry.');
  assert.equal(fillStep('{~2 c. à café}', r, 3), '3 c. à café');
  assert.equal(fillStep('{~1 L}', r, 3), '1,5 L');
});

import { buildDriveItems } from '../js/core.js';

test('produits habituels cochés : ligne dans leur rayon, avec le nom exact', () => {
  const habituelItems = [{ id: 'h1', nom: 'Yaourts Délisse — Nature - 12x125g', rayon: 'Crèmerie & œufs', prix: 1.85 }, { id: 'h2', nom: 'Autre', rayon: 'Quotidien' }];
  const l = list({ dinners: [], recipesById: {}, habituels: { h1: true }, habituelItems });
  assert.deepEqual(l, [{ rayon: 'Crèmerie & œufs', lines: [{ lineKey: 'h:h1', label: 'Yaourts Délisse — Nature - 12x125g' }] }]);
});

test('buildDriveItems : une entrée par ligne, avec recherche et quantités', () => {
  const recipesById = { a: R('a', [ing('creme', 200, 'ml', 'Crèmerie & œufs', 'Crème'), ing('oeuf', 3, 'pièce', 'Crèmerie & œufs', 'Œufs')]) };
  const items = buildDriveItems({
    dinners: [{ recipeId: 'a', midi: true }], recipesById, pantry: { oeuf: 'have' }, personnes: 2,
    extras: { e1: { name: 'Piles AA', rayon: 'Quotidien' } }, quotidien: { cafe: true }, quotidienItems: [{ id: 'cafe', name: 'Café', q: 'café moulu' }],
    habituels: { h1: true }, habituelItems: [{ id: 'h1', nom: 'Yaourts Délisse — Nature - 12x125g', rayon: 'Crèmerie & œufs' }],
    recherche: { creme: { q: 'crème fraîche épaisse', exclure: ['légère'] } },
  });
  assert.deepEqual(items, [
    { lineKey: 'creme|ml', name: 'Crème', qty: 400, unit: 'ml', q: 'crème fraîche épaisse', exclure: ['légère'] },
    { lineKey: 'q:cafe', name: 'Café', qty: 1, unit: '', q: 'café moulu' },
    { lineKey: 'h:h1', name: 'Yaourts Délisse — Nature - 12x125g', qty: 1, unit: '', q: 'Yaourts Délisse', exact: 'Yaourts Délisse — Nature - 12x125g' },
    { lineKey: 'x:e1', name: 'Piles AA', qty: 1, unit: '', q: 'Piles AA' },
  ]);
});
