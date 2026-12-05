import { buildShoppingList, buildDriveItems, scaleIngredients, formatQty, fillStep, proposeWeek, swapDinner, recentFromHistory, RAYON_QUOTIDIEN } from './core.js';
import { RECETTES } from './data/recettes.js';
import { RAYONS, BASES, QUOTIDIEN, PACKS, RECHERCHE_DRIVE } from './data/courant.js';
import { HABITUELS } from './data/habituels.js';
import { createStore, validateCode } from './store.js';
import { createMemoryBackend, createOfflineBackend } from './memory-backend.js';
import { FIREBASE_CONFIG } from './config.js';

const recipesById = Object.fromEntries(RECETTES.map((r) => [r.id, r]));
const CODE_KEY = 'courses:code';
const $ = (id) => document.getElementById(id);

// ---------- petit utilitaire DOM (toujours textContent, jamais innerHTML) ----------
function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}

let store = null;
let state = null;
const ui = { tab: 'semaine', open: {}, confirm: null, sheet: null, search: '', showQuotidien: false, error: '' };

// ---------- démarrage ----------
async function boot() {
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) return start(createMemoryBackend(), 'demo-foyer', { demo: true });

  if (!FIREBASE_CONFIG) return renderSetup('config');
  const code = safeGet(CODE_KEY);
  if (!code || !validateCode(code)) return renderSetup('code');
  try {
    const { createFirebaseBackend } = await import('./firebase-backend.js');
    start(await createFirebaseBackend(FIREBASE_CONFIG), code);
  } catch (e) {
    // Pas de réseau au démarrage : on affiche la dernière copie connue, en lecture seule.
    start(createOfflineBackend(), code);
  }
}

function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch { /* navigation privée */ } }

function start(backend, code, { demo = false } = {}) {
  store = createStore(backend, code, { storage: demo ? null : globalThis.localStorage });
  ui.demo = demo;
  $('setup').hidden = true;
  $('tabs').hidden = false;
  store.onOnline((online) => { $('offline').hidden = online; });
  store.onError(() => {
    const b = $('dberror');
    b.textContent = 'La base de données refuse l\'accès : les changements ne sont pas enregistrés. Vérifiez les règles Firebase (README, étape 1.4).';
    b.hidden = false;
  });
  store.onChange((s) => { state = s; render(); });
  for (const b of document.querySelectorAll('#tabs button')) {
    b.addEventListener('click', () => { ui.tab = b.dataset.tab; ui.confirm = null; window.scrollTo(0, 0); render(); });
  }
}

function renderSetup(kind, error = '') {
  const s = $('setup');
  s.hidden = false;
  s.replaceChildren();
  s.append(el('h1', { text: 'Repas & Courses' }), el('p', { class: 'sub', text: 'Les dîners de la semaine et la liste du Drive, à deux.' }));
  if (kind === 'config') {
    s.append(el('div', { class: 'notice' },
      el('p', { text: 'L\'appli n\'est pas encore reliée à sa base de données.' }),
      el('p', { text: 'Suivez le guide du README (création du projet Firebase), puis rechargez la page.' })),
      el('button', { class: 'btn secondaire', onclick: () => { location.search = '?demo=1'; }, text: 'Essayer en mode démo' }));
    return;
  }
  const input = el('input', { class: 'search', placeholder: 'ex. maison-arthur', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
  const err = el('p', { class: 'error', text: error });
  s.append(
    el('p', { text: 'Choisissez un code foyer et tapez le même sur vos deux téléphones (6 caractères minimum, lettres, chiffres et tirets).' }),
    input,
    el('button', { class: 'btn', text: 'Rejoindre', onclick: () => {
      const v = input.value.trim();
      if (!validateCode(v)) { err.textContent = 'Code trop court ou caractères non autorisés (lettres, chiffres, tirets ; 6 minimum).'; return; }
      safeSet(CODE_KEY, v.toLowerCase());
      location.reload();
    } }),
    err,
  );
}

// ---------- rendu ----------
function render() {
  if (!state) return;
  for (const t of ['semaine', 'placards', 'liste']) $(t).hidden = ui.tab !== t;
  for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('active', b.dataset.tab === ui.tab);
  ({ semaine: renderSemaine, placards: renderPlacards, liste: renderListe })[ui.tab]();
  if (!ui.demo) store.publishDriveList(buildDriveItems({ ...listInputs(), recherche: RECHERCHE_DRIVE }));
  renderSheet();
}

const favSet = () => new Set(Object.keys(state.favorites));
const recentSet = () => recentFromHistory(state.history);

function confirmBox(key, message, label, action) {
  if (ui.confirm !== key) return document.createTextNode('');
  return el('div', { class: 'confirm' }, el('p', { text: message }),
    el('div', { class: 'row-btns' },
      el('button', { class: 'btn secondaire', text: 'Annuler', onclick: () => { ui.confirm = null; render(); } }),
      el('button', { class: 'btn danger', text: label, onclick: () => { ui.confirm = null; action(); } })));
}

function renderSemaine() {
  const s = $('semaine');
  const dinners = state.dinners;
  const midis = dinners.filter((d) => d.midi).length;
  s.replaceChildren(
    el('h1', { text: 'Semaine' }),
    el('p', { class: 'sub', text: dinners.length
      ? `${dinners.length} dîner${dinners.length > 1 ? 's' : ''}${midis ? ` · ${midis} midi${midis > 1 ? 's' : ''} Tupperware` : ''}`
      : 'Aucun dîner prévu pour l\'instant.' }),
    el('div', { class: 'personnes' },
      el('span', { text: 'Pour' }),
      el('button', { class: 'icon-btn', 'aria-label': 'Une personne de moins', text: '−', disabled: state.personnes <= 1, onclick: () => store.setPersonnes(state.personnes - 1) }),
      el('strong', { text: `${state.personnes} personne${state.personnes > 1 ? 's' : ''}` }),
      el('button', { class: 'icon-btn', 'aria-label': 'Une personne de plus', text: '+', disabled: state.personnes >= 8, onclick: () => store.setPersonnes(state.personnes + 1) })),
    el('button', { class: 'btn', text: '✨ Proposer ma semaine', onclick: () => {
      if (dinners.length) { ui.confirm = 'propose'; render(); } else doPropose();
    } }),
    confirmBox('propose', 'Remplacer les dîners actuels par une nouvelle proposition ?', 'Remplacer', doPropose),
  );

  if (dinners.length) s.append(el('h2', { text: 'Dîners' }));
  const currentIds = dinners.map((d) => d.recipeId);
  dinners.forEach((d, idx) => {
    const r = recipesById[d.recipeId];
    if (!r) return;
    const open = ui.open[d.slot];
    const card = el('div', { class: 'card' },
      el('div', { class: 'dinner-head' },
        el('button', { class: 'dinner-title', 'aria-expanded': String(!!open), onclick: () => { ui.open[d.slot] = !open; render(); } },
          el('strong', { text: r.nom }), el('small', { text: `${tempsTexte(r)} · ${open ? 'masquer' : 'voir la recette'}` })),
        el('button', { class: 'icon-btn', 'aria-label': 'Remplacer', text: '↻', onclick: () => {
          store.setDinner(d.slot, swapDinner({ recipes: RECETTES, currentIds, index: idx, favorites: favSet(), recentIds: recentSet() }));
        } }),
        el('button', { class: 'icon-btn', 'aria-label': 'Retirer', text: '✕', onclick: () => store.removeDinner(d.slot) })),
      el('button', { class: `midi${d.midi ? ' on' : ''}`, onclick: () => store.toggleMidi(d.slot),
        text: d.midi ? `🥡 + midi : ${state.personnes * 2} portions` : '🥡 + midi' }),
    );
    if (open) {
      const portions = d.midi ? state.personnes * 2 : state.personnes;
      card.append(el('div', { class: 'details' },
        el('strong', { text: `Pour ${portions} portion${portions > 1 ? 's' : ''}` }),
        el('ul', {}, scaleIngredients(r, portions).map((i) => {
          const q = formatQty(i.qty, i.unit);
          return el('li', { text: q ? `${i.name} — ${q}` : i.name });
        })),
        el('p', { class: 'temps', text: `⏱ Préparation ${r.prep} min${r.cuisson ? ` · Cuisson ${r.cuisson} min` : ' · sans cuisson'}${r.four ? ` · 🔥 Four ${r.four}` : ''}` }),
        el('strong', { text: 'Étapes' }),
        el('ol', {}, r.etapes.map((e) => el('li', { text: fillStep(e, r, portions) }))),
        el('button', { class: `midi${state.favorites[r.id] ? ' on' : ''}`, onclick: () => store.toggleFavorite(r.id),
          text: state.favorites[r.id] ? '★ Favori' : '☆ Ajouter aux favoris' })));
    }
    s.append(card);
  });

  if (dinners.length < 7) {
    s.append(el('button', { class: 'btn discret', text: '+ Ajouter un dîner', onclick: () => { ui.sheet = 'catalogue'; ui.search = ''; render(); } }));
  }
  if (dinners.length) {
    s.append(el('h2', { text: 'Ensuite' }),
      el('button', { class: 'btn secondaire', text: 'Vérifier les placards →', onclick: () => { ui.tab = 'placards'; window.scrollTo(0, 0); render(); } }),
      el('button', { class: 'btn discret', text: 'Nouvelle semaine', onclick: () => { ui.confirm = 'new'; render(); } }),
      confirmBox('new', 'Archiver cette semaine et tout remettre à zéro (dîners, placards, liste) ? Les favoris sont gardés.', 'Nouvelle semaine', () => { ui.open = {}; store.newWeek(); }));
  }
  if (ui.demo) s.append(el('p', { class: 'notice', text: 'Mode démo : rien n\'est enregistré ni partagé.' }));
  else {
    s.append(el('h2', { text: 'Foyer' }),
      el('p', { class: 'sub', text: `Code foyer : ${store.code} — le même sur les deux téléphones.` }),
      el('button', { class: 'btn discret', text: 'Changer de code foyer', onclick: () => { ui.confirm = 'code'; render(); } }),
      confirmBox('code', 'Quitter ce foyer sur ce téléphone et saisir un autre code ? Les données du foyer ne sont pas effacées.', 'Changer', () => {
        try { localStorage.removeItem(CODE_KEY); } catch { /* rien */ }
        location.reload();
      }));
  }
}

function tempsTexte(r) {
  return r.cuisson ? `${r.prep} min prépa · ${r.cuisson} min cuisson` : `${r.prep} min, sans cuisson`;
}

function doPropose() {
  ui.open = {};
  store.setWeek(proposeWeek({ recipes: RECETTES, favorites: favSet(), recentIds: recentSet() }));
}

function weekIngredients() {
  const seen = new Map();
  for (const d of state.dinners) {
    const r = recipesById[d.recipeId];
    if (!r) continue;
    for (const i of r.ingredients) if (!seen.has(i.key)) seen.set(i.key, { key: i.key, name: i.name, rayon: i.rayon });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

function pantryRows(items) {
  return el('div', { class: 'card' }, items.map((i) => {
    const v = state.pantry[i.key];
    return el('div', { class: 'pantry-row' },
      el('span', { class: 'name', text: i.name }),
      el('div', { class: 'seg' },
        el('button', { class: v === 'have' ? 'on-have' : '', text: 'J\'en ai', onclick: () => store.setPantry(i.key, 'have') }),
        el('button', { class: v === 'buy' ? 'on-buy' : '', text: 'À acheter', onclick: () => store.setPantry(i.key, 'buy') })));
  }));
}

function renderPlacards() {
  const s = $('placards');
  const week = weekIngredients();
  const weekKeys = new Set(week.map((i) => i.key));
  const bases = BASES.filter((b) => !weekKeys.has(b.key));
  const answered = week.filter((i) => state.pantry[i.key]).length;
  s.replaceChildren(
    el('h1', { text: 'Placards' }),
    el('p', { class: 'sub', text: 'Ce que vous avez déjà ne sera pas sur la liste. Sans réponse = à acheter.' }));
  if (!week.length) {
    s.append(el('p', { class: 'empty', text: 'Choisissez d\'abord vos dîners dans l\'onglet Semaine.' }));
  } else {
    s.append(el('h2', { text: `Pour vos dîners · ${answered}/${week.length}` }), pantryRows(week));
  }
  s.append(el('h2', { text: 'Produits de base' }), pantryRows(bases),
    el('button', { class: 'btn', text: 'Voir la liste de courses →', onclick: () => { ui.tab = 'liste'; window.scrollTo(0, 0); render(); } }));
}

function listInputs() {
  // Les produits de base marqués « à acheter » rejoignent la liste.
  const weekKeys = new Set(weekIngredients().map((i) => i.key));
  const extraBases = BASES.filter((b) => !weekKeys.has(b.key) && state.pantry[b.key] === 'buy');
  const dinners = state.dinners.map((d) => ({ recipeId: d.recipeId, midi: d.midi }));
  let byId = recipesById;
  if (extraBases.length) {
    // 1 unité, sans unité de mesure : « Huile d'olive », « Sel »…
    byId = { ...recipesById, __bases: { id: '__bases', ingredients: extraBases.map((b) => ({ ...b, qty: state.personnes, unit: '' })) } };
    dinners.push({ recipeId: '__bases', midi: false });
  }
  return { dinners, recipesById: byId, pantry: state.pantry, extras: state.extras, quotidien: state.quotidien, quotidienItems: QUOTIDIEN,
    habituels: state.habituels, habituelItems: HABITUELS, personnes: state.personnes };
}

function currentList() {
  return buildShoppingList({ ...listInputs(), rayons: RAYONS, packs: PACKS });
}

const euros = (x) => `${x.toFixed(2).replace('.', ',')} €`;

function renderListe() {
  const s = $('liste');
  const groups = currentList();
  const lines = groups.flatMap((g) => g.lines);
  const done = lines.filter((l) => state.checked[l.lineKey]).length;
  // Un prix n'est affiché que s'il correspond encore à la quantité voulue (personnes, dîners…).
  const wanted = Object.fromEntries(buildDriveItems({ ...listInputs() }).map((i) => [i.lineKey, i.qty]));
  const prixDe = (k) => { const p = state.drivePrix[k]; return p && (p.qty == null || Math.abs(p.qty - (wanted[k] ?? -1)) < 1e-6) ? p : null; };
  const prix = lines.map((l) => prixDe(l.lineKey)).filter(Boolean);
  const total = prix.reduce((t, p) => t + (Number(p.total) || 0), 0);
  s.replaceChildren(
    el('h1', { text: 'Liste' }),
    el('p', { class: 'sub' }, lines.length ? el('span', { class: 'progress', text: `${done} / ${lines.length} dans le panier` }) : 'Rien à acheter pour l\'instant.'));
  if (prix.length) {
    s.append(el('div', { class: 'notice total' }, el('strong', { text: `Total Drive : ${euros(total)}` }),
      el('span', { text: prix.length < lines.length ? ` (${prix.length} articles sur ${lines.length} chiffrés)` : ' (tous les articles chiffrés)' })));
  }

  for (const g of groups) {
    s.append(el('h2', { text: g.rayon }), el('div', { class: 'card' }, g.lines.map((l) => {
      const isDone = !!state.checked[l.lineKey];
      const line = el('button', { class: `line${isDone ? ' done' : ''}`, onclick: () => store.toggleChecked(l.lineKey) },
        el('span', { class: 'box', text: isDone ? '✓' : '' }),
        el('span', { class: 'label' }, l.label, prixDe(l.lineKey)
          ? el('small', { class: 'drive', text: `${prixDe(l.lineKey).produit || ''} · ${prixDe(l.lineKey).units > 1 ? `${prixDe(l.lineKey).units} × ` : ''}${euros(Number(prixDe(l.lineKey).prix) || 0)}` })
          : null));
      if (l.lineKey.startsWith('h:')) {
        return el('div', { class: 'line-wrap' }, line,
          el('button', { class: 'x', 'aria-label': 'Retirer', text: '✕', onclick: () => store.toggleHabituel(l.lineKey.slice(2)) }));
      }
      if (l.lineKey.startsWith('x:')) {
        return el('div', { class: 'line-wrap' }, line,
          el('button', { class: 'x', 'aria-label': 'Supprimer', text: '✕', onclick: () => store.removeExtra(l.lineKey.slice(2)) }));
      }
      return line;
    })));
  }

  // Quotidien : articles prêts à cocher + ajout libre
  s.append(el('h2', { text: 'Ajouter des articles' }),
    el('button', { class: 'btn secondaire', text: '⭐ Mes produits habituels', onclick: () => { ui.sheet = 'habituels'; ui.search = ''; render(); } }),
    el('button', { class: 'btn secondaire', text: ui.showQuotidien ? 'Fermer le quotidien' : '🧻 Ajouter du quotidien', onclick: () => { ui.showQuotidien = !ui.showQuotidien; render(); } }));
  if (ui.showQuotidien) {
    s.append(el('div', { class: 'card' }, el('div', { class: 'chips' }, QUOTIDIEN.map((q) =>
      el('button', { class: `chip${state.quotidien[q.id] ? ' on' : ''}`, text: q.name, onclick: () => store.toggleQuotidien(q.id) })))));
  }
  // Le texte en cours de saisie survit aux mises à jour venant de l'autre téléphone.
  const hadFocus = document.activeElement?.id === 'add-input';
  const input = el('input', { id: 'add-input', placeholder: 'Ajouter un article…', maxlength: '80', enterkeyhint: 'done' });
  input.value = ui.draft || '';
  input.addEventListener('input', () => { ui.draft = input.value; });
  const select = el('select', { 'aria-label': 'Rayon' }, RAYONS.map((r) => el('option', { value: r, text: r, selected: r === (ui.draftRayon || RAYON_QUOTIDIEN) })));
  select.addEventListener('change', () => { ui.draftRayon = select.value; });
  const add = () => { if (store.addExtra(input.value, select.value)) { input.value = ''; ui.draft = ''; } };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  s.append(el('div', { class: 'add-form' }, input, select, el('button', { class: 'btn', text: '+', 'aria-label': 'Ajouter', onclick: add })));
  if (hadFocus) input.focus();

  if (lines.length) {
    s.append(el('h2', { text: 'Drive' }), el('button', { class: 'btn secondaire', text: '📋 Copier la liste', onclick: async (e) => {
      const text = groups.map((g) => `${g.rayon}\n${g.lines.map((l) => `- ${l.label}`).join('\n')}`).join('\n\n');
      try { await navigator.clipboard.writeText(text); e.target.textContent = '✓ Copiée'; } catch { e.target.textContent = 'Copie impossible'; }
    } }));
  }
}

function renderSheet() {
  const sh = $('sheet');
  if (ui.sheet === 'habituels') return renderHabituels(sh);
  if (ui.sheet !== 'catalogue') { sh.hidden = true; document.body.style.overflow = ''; return; }
  sh.hidden = false;
  document.body.style.overflow = 'hidden';
  const keepFocus = document.activeElement?.classList.contains('search');
  const search = el('input', { class: 'search', type: 'search', placeholder: 'Chercher (poulet, pâtes…)', value: ui.search });
  search.addEventListener('input', () => { ui.search = search.value; renderSheet(); });
  const q = ui.search.trim().toLowerCase();
  const inWeek = new Set(state.dinners.map((d) => d.recipeId));
  const fav = favSet();
  const list = RECETTES
    .filter((r) => !q || r.nom.toLowerCase().includes(q) || r.ingredients.some((i) => i.name.toLowerCase().includes(q)))
    .sort((a, b) => (fav.has(b.id) - fav.has(a.id)) || a.nom.localeCompare(b.nom, 'fr'));
  sh.replaceChildren(
    el('div', { class: 'sheet-head' }, el('h1', { text: 'Ajouter un dîner' }),
      el('button', { class: 'icon-btn', 'aria-label': 'Fermer', text: '✕', onclick: () => { ui.sheet = null; render(); } })),
    search,
    ...(list.length ? list.map((r) => el('div', { class: 'recipe-row' },
      el('button', { class: `pick${inWeek.has(r.id) ? ' in' : ''}`, onclick: () => {
        if (inWeek.has(r.id)) return;
        store.addDinner(r.id);
        ui.sheet = null;
        render();
      } }, el('strong', { text: r.nom }), el('small', { text: inWeek.has(r.id) ? 'Déjà dans la semaine' : `${tempsTexte(r)} · ${r.ingredients.length} ingrédients` })),
      el('button', { class: `star${fav.has(r.id) ? ' on' : ''}`, 'aria-label': 'Favori', text: fav.has(r.id) ? '★' : '☆', onclick: () => store.toggleFavorite(r.id) })))
      : [el('p', { class: 'empty', text: 'Aucune recette ne correspond.' })]),
  );
  if (keepFocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
function renderHabituels(sh) {
  sh.hidden = false;
  document.body.style.overflow = 'hidden';
  const keepFocus = document.activeElement?.classList.contains('search');
  const search = el('input', { class: 'search', type: 'search', placeholder: 'Chercher (yaourts, papier toilette…)', value: ui.search });
  search.addEventListener('input', () => { ui.search = search.value; renderSheet(); });
  const q = ui.search.trim().toLowerCase();
  const items = HABITUELS.filter((h) => !q || h.nom.toLowerCase().includes(q));
  const groups = new Map();
  for (const h of items) { if (!groups.has(h.rayonDrive)) groups.set(h.rayonDrive, []); groups.get(h.rayonDrive).push(h); }
  const nb = Object.keys(state.habituels).length;
  sh.replaceChildren(
    el('div', { class: 'sheet-head' }, el('h1', { text: 'Mes produits habituels' }),
      el('button', { class: 'icon-btn', 'aria-label': 'Fermer', text: '✕', onclick: () => { ui.sheet = null; render(); } })),
    el('p', { class: 'sub', text: `${nb} sélectionné${nb > 1 ? 's' : ''} cette semaine · prix indicatifs relevés sur votre Drive` }),
    search,
    ...[...groups.entries()].map(([rayon, hs]) => el('div', {},
      el('h2', { text: rayon }),
      el('div', { class: 'card' }, hs.map((h) => {
        const on = !!state.habituels[h.id];
        return el('button', { class: `line${on ? ' done-sel' : ''}`, onclick: () => store.toggleHabituel(h.id) },
          el('span', { class: `box${on ? ' on' : ''}`, text: on ? '✓' : '' }),
          el('span', { class: 'label', text: h.nom }),
          el('small', { class: 'prix', text: h.prix != null ? euros(h.prix) : 'indispo' }));
      })))),
    items.length ? null : el('p', { class: 'empty', text: 'Aucun produit ne correspond.' }),
  );
  if (keepFocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); }
}

boot();
