import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, validateCode, encodeKey, decodeKey } from '../js/store.js';
import { createMemoryBackend, createOfflineBackend } from '../js/memory-backend.js';

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
const tick = () => new Promise((r) => setTimeout(r, 5));
function latest(store) {
  let s = null;
  store.onChange((x) => { s = x; });
  return () => s;
}

test('validateCode refuse les codes vides ou trop courts', () => {
  assert.equal(validateCode(''), false);
  assert.equal(validateCode('abc'), false);
  assert.equal(validateCode('mai son'), false);
  assert.equal(validateCode('maison-42'), true);
  assert.equal(validateCode('  maison-42  '), true);
});

test('createStore refuse un code invalide', () => {
  assert.throws(() => createStore(createMemoryBackend(), 'ab', { storage: memStorage() }));
});

test('deux téléphones cochent en même temps : aucune coche perdue', async () => {
  const backend = createMemoryBackend();
  const a = createStore(backend, 'maison-42', { storage: memStorage() });
  const b = createStore(backend, 'maison-42', { storage: memStorage() });
  const sa = latest(a);
  a.toggleChecked('oignon|pièce');
  b.toggleChecked('riz|g');
  await tick();
  assert.deepEqual(Object.keys(sa().checked).sort(), ['oignon|pièce', 'riz|g']);
});

test('les clés avec | ou . font l\'aller-retour', () => {
  for (const k of ['creme|ml', 'x:-Nab.c', 'q:cafe']) assert.equal(decodeKey(encodeKey(k)), k);
  assert.ok(!/[.#$\[\]\/]/.test(encodeKey('a.b/c#d$e[f]')));
});

test('hors ligne : signal reçu et dernier état connu affiché', async () => {
  const storage = memStorage();
  const backend = createMemoryBackend();
  const s1 = createStore(backend, 'maison-42', { storage });
  s1.toggleFavorite('carbonara');
  await tick();

  const offline = createMemoryBackend({ online: false, silent: true });
  const s2 = createStore(offline, 'maison-42', { storage });
  const st = latest(s2);
  let online = null;
  s2.onOnline((o) => { online = o; });
  await tick();
  assert.equal(online, false);
  assert.equal(st().favorites.carbonara, true);
});

test('Nouvelle semaine : garde les favoris, archive, garde 4 semaines max', async () => {
  const backend = createMemoryBackend();
  const s = createStore(backend, 'maison-42', { storage: memStorage() });
  const st = latest(s);
  s.toggleFavorite('chili');
  for (let w = 0; w < 6; w++) {
    s.setWeek([`r${w}`, 'chili']);
    s.setPantry('oignon', 'have');
    s.toggleChecked('riz|g');
    s.addExtra('Piles', 'Quotidien');
    s.toggleQuotidien('cafe');
    s.toggleHabituel('h1');
    await tick();
    s.newWeek();
    await tick();
  }
  const state = st();
  assert.equal(state.favorites.chili, true);
  assert.deepEqual(state.dinners, []);
  assert.deepEqual(state.pantry, {});
  assert.deepEqual(state.checked, {});
  assert.deepEqual(state.extras, {});
  assert.deepEqual(state.quotidien, {});
  assert.deepEqual(state.habituels, {});
  const hist = Object.values(state.history).sort((x, y) => x.at - y.at);
  assert.equal(hist.length, 4);
  assert.deepEqual(hist.at(-1).recipeIds, ['r5', 'chili']);
});

test('dîners : ajouter, + midi, retirer', async () => {
  const s = createStore(createMemoryBackend(), 'maison-42', { storage: memStorage() });
  const st = latest(s);
  s.setWeek(['a', 'b']);
  await tick();
  s.toggleMidi(1);
  s.setDinner(2, 'c');
  await tick();
  assert.deepEqual(st().dinners.map((d) => [d.slot, d.recipeId, d.midi]), [[0, 'a', false], [1, 'b', true], [2, 'c', false]]);
  s.removeDinner(0);
  await tick();
  assert.deepEqual(st().dinners.map((d) => d.recipeId), ['b', 'c']);
});

test('code foyer mis en minuscules : Maison-42 et maison-42 = même foyer', () => {
  const s = createStore(createMemoryBackend(), '  Maison-42 ', { storage: memStorage() });
  assert.equal(s.code, 'maison-42');
});

test('démarrage à froid hors ligne : le backend hors ligne montre la copie locale', async () => {
  const storage = memStorage();
  const s1 = createStore(createMemoryBackend(), 'maison-42', { storage });
  s1.toggleFavorite('chili');
  await tick();
  const s2 = createStore(createOfflineBackend(), 'maison-42', { storage });
  const st = latest(s2);
  let online = null;
  s2.onOnline((o) => { online = o; });
  await tick();
  assert.equal(online, false);
  assert.equal(st().favorites.chili, true);
});

test('une écriture refusée par la base est signalée', async () => {
  const s = createStore(createMemoryBackend({ failWrites: true }), 'maison-42', { storage: memStorage() });
  let err = null;
  s.onError((e) => { err = e; });
  s.toggleChecked('riz|g');
  await tick();
  assert.ok(err, 'onError appelé');
});

test('personnes : 2 par défaut, réglable de 1 à 8', async () => {
  const s = createStore(createMemoryBackend(), 'maison-42', { storage: memStorage() });
  const st = latest(s);
  assert.equal(st().personnes, 2);
  s.setPersonnes(4); await tick();
  assert.equal(st().personnes, 4);
  s.setPersonnes(12); await tick();
  assert.equal(st().personnes, 8);
  s.setPersonnes(0); await tick();
  assert.equal(st().personnes, 1);
});

test('habituels, liste Drive publiée et prix renvoyés par le script', async () => {
  const backend = createMemoryBackend();
  const s = createStore(backend, 'maison-42', { storage: memStorage() });
  const st = latest(s);
  s.toggleHabituel('h1');
  await tick(); // données du serveur reçues
  s.publishDriveList([{ lineKey: 'creme|ml', name: 'Crème', qty: 200, unit: 'ml', q: 'crème' }]);
  backend.set('households/maison-42/drive/prix/creme%7Cml', { prix: 0.85, total: 0.85, units: 1, produit: 'Crème Délisse' });
  await tick();
  assert.equal(st().habituels.h1, true);
  assert.equal(st().driveListe.length, 1);
  assert.equal(st().drivePrix['creme|ml'].total, 0.85);
});

test('publishDriveList n\'écrit pas si la liste n\'a pas changé', async () => {
  const backend = createMemoryBackend();
  let writes = 0;
  const orig = backend.set; backend.set = (...a) => { writes++; return orig(...a); };
  const s = createStore(backend, 'maison-42', { storage: memStorage() });
  const items = [{ lineKey: 'a', name: 'A', qty: 1, unit: '', q: 'a' }];
  await tick();
  s.publishDriveList(items); await tick();
  s.publishDriveList(items); await tick();
  assert.equal(writes, 1);
});

test('Nouvelle semaine vide aussi les habituels cochés et les prix du Drive', async () => {
  const backend = createMemoryBackend();
  const s = createStore(backend, 'maison-42', { storage: memStorage() });
  const st = latest(s);
  s.toggleHabituel('h1');
  backend.set('households/maison-42/drive/prix/a', { total: 1 });
  await tick();
  s.newWeek();
  await tick();
  assert.deepEqual(st().habituels, {});
  assert.deepEqual(st().drivePrix, {});
});

test('publishDriveList attend les données du serveur (pas de liste vide ou périmée au démarrage)', async () => {
  const backend = createMemoryBackend({ silent: true });
  let writes = 0;
  const orig = backend.set; backend.set = (...a) => { writes++; return orig(...a); };
  const s = createStore(backend, 'maison-42', { storage: memStorage() });
  s.publishDriveList([{ lineKey: 'a', name: 'A', qty: 1, unit: '', q: 'a' }]);
  await tick();
  assert.equal(writes, 0);
});
