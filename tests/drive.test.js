import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeEntities, parseSearchHtml, parseFormat, isLeclercBrand, unitsNeeded, pickProduct, normalizeProduct } from '../js/drive-core.js';

const raw = JSON.parse(readFileSync(new URL('./fixtures/recherche-creme.json', import.meta.url)));
const fakeHtml = (els) => `<script>Utilitaires.widget.initOptions('ctl00_ctl00_mainMutiUnivers_main_ctl04_pnlElementProduit',${JSON.stringify({ objContenu: { lstElements: els.map((e) => ({ objElement: e })) } })});Utilitaires.widget.initOptions('x',{});</script>`;
const BRANDS = ['Délisse', 'Bio Village', 'Eco+', 'Tradilège'];

test('decodeEntities', () => {
  assert.equal(decodeEntities('Cr&#232;me fra&#238;che &amp; co'), 'Crème fraîche & co');
});

test('parseSearchHtml lit les produits intégrés à la page', () => {
  const ps = parseSearchHtml(fakeHtml(raw));
  assert.equal(ps.length, 6);
  assert.deepEqual(ps[0], { id: 1013, nom: 'Crème fraîche entière Délisse', detail: 'Epaisse - 30% MG - 20cl', prix: 0.85, prixUnite: '4,25 € / l', dispo: true, enPanier: 0 });
  assert.deepEqual(parseSearchHtml('<html>rien</html>'), []);
});

test('parseFormat comprend les formats courants', () => {
  assert.deepEqual(parseFormat('Epaisse - 30% MG - 20cl'), { size: 200, unit: 'ml' });
  assert.deepEqual(parseFormat('Enti&#232;re - 2x25cl'), { size: 500, unit: 'ml' });
  assert.deepEqual(parseFormat('Fumés maxi format 2x200g'), { size: 400, unit: 'g' });
  assert.deepEqual(parseFormat('Sélection Riz long - 1kg'), { size: 1000, unit: 'g' });
  assert.deepEqual(parseFormat('1.5 Kg'), { size: 1500, unit: 'g' });
  assert.deepEqual(parseFormat('Brique - 6x1L'), { size: 6000, unit: 'ml' });
  assert.deepEqual(parseFormat('Soda 1,5L'), { size: 1500, unit: 'ml' });
  assert.deepEqual(parseFormat('Plein Air - x12'), { size: 12, unit: 'pièce' });
  assert.deepEqual(parseFormat('L\'Atelier Boucherie x10 - 440g'), { size: 440, unit: 'g' });
  assert.deepEqual(parseFormat('1p'), { size: 1, unit: 'pièce' });
  assert.equal(parseFormat('Panier du Primeur'), null);
});

test('isLeclercBrand reconnaît les marques maison', () => {
  assert.ok(isLeclercBrand('Crème fraîche entière Délisse', BRANDS));
  assert.ok(isLeclercBrand('Crème fraiche bio Bio village', BRANDS));
  assert.ok(isLeclercBrand('Iceberg Eco+', BRANDS));
  assert.ok(!isLeclercBrand('Crème Fraîche Elle&Vire', BRANDS));
});

test('unitsNeeded calcule le nombre d\'unités', () => {
  assert.equal(unitsNeeded({ qty: 600, unit: 'ml' }, { size: 200, unit: 'ml' }), 3);
  assert.equal(unitsNeeded({ qty: 300, unit: 'ml' }, { size: 500, unit: 'ml' }), 1);
  assert.equal(unitsNeeded({ qty: 13, unit: 'pièce' }, { size: 12, unit: 'pièce' }), 2);
  assert.equal(unitsNeeded({ qty: 2, unit: 'paquet' }, { size: 400, unit: 'g' }), 2);
  assert.equal(unitsNeeded({ qty: 1, unit: '' }, null), 1);
  assert.equal(unitsNeeded({ qty: 300, unit: 'g' }, null), 1);
});

test('pickProduct : marque Leclerc, coût le plus bas pour la quantité, mots exclus', () => {
  const ps = raw.map(normalizeProduct);
  const item = { qty: 200, unit: 'ml', exclure: ['légère', 'fleurette', 'UHT'] };
  assert.equal(pickProduct(item, ps, { brands: BRANDS }).product.id, 1013);
  const big = { qty: 500, unit: 'ml', exclure: ['légère', 'fleurette', 'UHT'] };
  const r = pickProduct(big, ps, { brands: BRANDS });
  assert.equal(r.product.id, 1014);
  assert.equal(r.units, 1);
  assert.equal(r.total, 1.91);
});

test('pickProduct : choix retenu prioritaire s\'il est disponible, ignore les indisponibles', () => {
  const ps = raw.map(normalizeProduct);
  assert.equal(pickProduct({ qty: 200, unit: 'ml' }, ps, { brands: BRANDS, rememberedId: 71531 }).product.id, 71531);
  ps.find((p) => p.id === 1013).dispo = false;
  assert.equal(pickProduct({ qty: 200, unit: 'ml', exclure: ['légère', 'fleurette', 'UHT'] }, ps, { brands: BRANDS }).product.id, 1014);
  assert.equal(pickProduct({ qty: 1, unit: '' }, [], { brands: BRANDS }), null);
});

test('pickProduct : produit habituel = nom exact', () => {
  const ps = raw.map(normalizeProduct);
  const r = pickProduct({ qty: 1, unit: '', exact: 'Crème fraiche bio Bio village — Epaisse - 30% MG  - 50cl' }, ps, { brands: BRANDS });
  assert.equal(r.product.id, 71531);
});

const P = (id, nom, detail, prix) => ({ id, nom, detail, prix, prixUnite: '', dispo: true });

test('pickProduct : mots obligatoires (inclure)', () => {
  const ps = [P(1, "Gressins Tokapi", "Huile d'olive romarin - 125g", 1.31), P(2, "Huile d'olive vierge extra Rustica", '1L', 7.5)];
  assert.equal(pickProduct({ qty: 1, unit: '', inclure: ['huile', 'olive'], exclure: ['gressins'] }, ps, { brands: ['Rustica', 'Tokapi'] }).product.id, 2);
});

test('pickProduct : un article compté ne prend pas un produit liquide (citron ≠ jus de citron)', () => {
  const ps = [P(1, 'Citron jaune Rustica', '200ml', 0.84), P(2, 'Citrons jaunes', 'Filet 500g', 1.99)];
  assert.equal(pickProduct({ qty: 1, unit: 'pièce' }, ps, { brands: ['Rustica'] }).product.id, 2);
});

test('pickProduct : une autre marque passe devant si elle coûte au moins 30 % de moins', () => {
  const ps = [P(1, 'Filets de poulet Eco+', 'Blanc - 1kg', 9.49), P(2, 'Filets poulet blanc Volandrie', '300g', 3.79)];
  assert.equal(pickProduct({ qty: 300, unit: 'g' }, ps, { brands: ['Eco+'] }).product.id, 2);
  const ps2 = [P(1, 'Crème Délisse', '20cl', 0.85), P(2, 'Crème Elle&Vire', '20cl', 0.7)];
  assert.equal(pickProduct({ qty: 200, unit: 'ml' }, ps2, { brands: ['Délisse'] }).product.id, 1);
});

test('normalizeProduct garde la quantité déjà au panier (le site attend la nouvelle quantité totale)', () => {
  const p = normalizeProduct({ iIdProduit: 5, sLibelleLigne1: 'A', sLibelleLigne2: '', nrPVUnitaireTTC: 1, eDisponibilite: 0, iQteDisponible: 3, iQuantitePanier: 2 });
  assert.equal(p.enPanier, 2);
});

test('isLeclercBrand : mot entier seulement', () => {
  assert.ok(!isLeclercBrand('Cahier Clairefontaine', ['Clair']));
  assert.ok(isLeclercBrand('Lingettes nettoyantes Clair', ['Clair']));
  assert.ok(isLeclercBrand("Pain de mie Epi d'Or", ["Epi d'Or"]));
});
