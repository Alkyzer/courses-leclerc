# Appli « Repas & Courses » Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mobile web app (iPhone home-screen) where a household of 2 plans simple dinners, checks the pantry in a minute, and gets a shared shopping list for the Leclerc Drive.

**Architecture:** Static site (no build step) served by GitHub Pages. Pure logic in ES modules tested with `node --test`; data shared through Firebase Realtime Database under `households/{code}`; the UI is vanilla JS rendering four screens.

**Tech Stack:** HTML/CSS/vanilla JS (ES modules), Firebase JS SDK v10 modular from `https://www.gstatic.com/firebasejs/10.12.2/`, Node 22 `node:test` for tests, GitHub Actions → GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-05-appli-courses-design.md`

## Global Constraints

- All UI text in French.
- Portions: 2 per dinner; « + midi » makes it 4.
- Recipes: ≤ 30 min, few ingredients; 30–40 recipes at launch; no dietary constraints.
- « Proposer ma semaine » proposes 5 dinners, mostly favorites.
- No inventory kept between weeks; pantry answers reset with « Nouvelle semaine ».
- List categories include a « Quotidien » category with ready-to-tick everyday items plus a free « ajouter un article » field.
- No Drive basket automation, no barcode scan, no nutrition, no prices.
- Mobile-first: big touch targets (≥ 44 px), usable one-handed.
- No account needed: a household code typed once per phone, stored in `localStorage`.

## Review Focus

1. Both partners tick items at the same moment → neither tick is lost (writes are per-key, never whole-object). Test in Task 4.
2. Firebase unreachable / no network → app still shows the last known data and a clear « Hors ligne » banner. Test in Task 4.
3. Same ingredient in two recipes with different units → two separate lines, not a wrong sum. Test in Task 1.
4. Fewer than 5 favorites, or catalogue smaller than history → proposal fills from the rest without duplicates. Test in Task 2.
5. Wrong or empty household code → refused before any write (min 6 chars), with a message. Test in Task 4.

---

## File Structure

| File | Responsibility |
|---|---|
| `index.html` | Shell, nav bar, screen containers, PWA meta |
| `style.css` | Mobile styles |
| `manifest.webmanifest`, `icon-192.png`, `icon-512.png` | Home-screen install |
| `js/core.js` | Pure logic: quantities, shopping list, week proposal |
| `js/data/recettes.js` | Recipe catalogue |
| `js/data/courant.js` | Rayons, basics (placards), Quotidien items |
| `js/store.js` | Shared state API over a backend adapter |
| `js/firebase-backend.js` | Firebase adapter |
| `js/config.js` | Firebase web config (filled by Arthur) |
| `js/app.js` | UI rendering and events |
| `tests/*.test.js` | Unit tests |
| `.github/workflows/pages.yml` | Test + deploy |
| `README.md` | Setup guide in French (Firebase, code foyer, add to home screen) |

Shared data shape (`households/{code}`):

```
week:      { startedAt: number, dinners: { [slot "0".."6"]: { recipeId: string, midi: boolean } } }
pantry:    { [ingredientKey]: "have" | "buy" }
checked:   { [listLineKey]: true }
extras:    { [pushId]: { name: string, rayon: string } }
quotidien: { [itemId]: true }          // everyday items selected this week
favorites: { [recipeId]: true }
history:   { [pushId]: { at: number, recipeIds: string[] } }   // keep last 4
```

---

### Task 1: Quantities and shopping list

**Files:**
- Create: `js/core.js`, `tests/core.test.js`, `package.json` (`{"type":"module","scripts":{"test":"node --test tests/"}}`)

**Interfaces:**
- Produces:
  - Ingredient: `{ key: string, name: string, qty: number, unit: "g"|"ml"|"pièce"|"paquet"|"boîte"|"", rayon: string }` (qty for 2 portions)
  - `scaleIngredients(recipe, portions: number) -> Ingredient[]`
  - `formatQty(qty: number, unit: string) -> string` — `pièce`/`paquet`/`boîte` rounded up to integer; g/ml rounded up to nearest 50 above 100, nearest 10 below; empty unit → "".
  - `buildShoppingList({ dinners, recipesById, pantry, extras, quotidien, quotidienItems }) -> Array<{ rayon: string, lines: Array<{ lineKey: string, label: string }> }>`
    - lineKey = `${key}|${unit}` for recipe ingredients, `x:${id}` for extras, `q:${id}` for quotidien.
    - Only ingredients whose `pantry[key] !== "have"` appear.
    - Rayon « Quotidien » holds selected quotidien items and extras whose rayon is "Quotidien"; rayons sorted by the order in `RAYONS` (Task 3), « Quotidien » last.

- [ ] **Step 1: Write failing tests** in `tests/core.test.js`:
  - `scaleIngredients` with portions 4 doubles qty.
  - two dinners both using `{key:"oignon",unit:"pièce",qty:1}` → one line « Oignon — 2 ».
  - `{key:"creme",unit:"ml",qty:200}` and `{key:"creme",unit:"pièce",qty:1}` → two separate lines (Review Focus 3).
  - pantry `{oignon:"have"}` removes oignon.
  - `midi:true` doubles that dinner's quantities.
  - extra `{name:"Piles",rayon:"Quotidien"}` and quotidien `cafe` appear in rayon « Quotidien », which is last.
  - `formatQty(340,"g")==="350 g"`, `formatQty(1.5,"pièce")==="2"`, `formatQty(80,"g")==="80 g"`.
- [ ] **Step 2:** `npm test` → FAIL (module missing).
- [ ] **Step 3:** Implement the three functions in `js/core.js`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: quantités et liste de courses`.

### Task 2: Week proposal

**Files:** Modify `js/core.js`, `tests/core.test.js`

**Interfaces:**
- Produces:
  - `proposeWeek({ recipes, favorites: Set<string>, recentIds: Set<string>, count = 5, rng = Math.random }) -> string[]` — about 4 of 5 from favorites not in `recentIds`, rest from non-favorites not in `recentIds`; if pools run short, fill from the recent ones, then anything; never duplicates; returns `min(count, recipes.length)` ids.
  - `swapDinner({ recipes, currentIds: string[], index: number, favorites, recentIds, rng }) -> string` — a recipe id not in `currentIds`, same pool preference.
  - `recentFromHistory(history, weeks = 2) -> Set<string>`

- [ ] **Step 1: Failing tests:** deterministic rng (seeded LCG helper in the test); 10 favorites → ≥ 3 of 5 are favorites; 0 favorites → 5 distinct ids; 3 recipes total → 3 ids (Review Focus 4); recent ids avoided when possible; `swapDinner` never returns a current id.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: proposer ma semaine`.

### Task 3: Recipe catalogue and everyday lists

**Files:** Create `js/data/recettes.js`, `js/data/courant.js`, `tests/data.test.js`

**Interfaces:**
- Produces:
  - `RECETTES: Array<{ id: string, nom: string, minutes: number, etapes: string[], ingredients: Ingredient[] }>` (qty for 2)
  - `RAYONS: string[]` — e.g. Fruits & légumes, Boucherie & volaille, Poissons, Crèmerie & œufs, Épicerie salée, Conserves, Surgelés, Boulangerie, Épicerie sucrée, Boissons, then « Quotidien ».
  - `BASES: Array<{ key, name, rayon }>` — ~12 placard staples (huile, sel, poivre, pâtes, riz, beurre, lait, œufs, farine, sucre, oignons, ail) shown on the Placards screen.
  - `QUOTIDIEN: Array<{ id, name }>` — ~20 everyday items (café, thé, papier toilette, essuie-tout, lessive, liquide vaisselle, éponges, sacs poubelle, gel douche, shampoing, dentifrice, yaourts, pain de mie, céréales, jus, eau, biscuits, mouchoirs…).

- [ ] **Step 1: Failing test** `tests/data.test.js`: 30 ≤ RECETTES.length ≤ 40; ids unique; every `minutes ≤ 30`; every recipe has 2–8 ingredients and ≤ 6 étapes; every ingredient rayon ∈ RAYONS; same ingredient `key` always has same `name`; QUOTIDIEN ids unique.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Write the data: simple French home dishes found everywhere (pâtes carbonara, poulet-riz-curry, omelette, croque-monsieur, chili, quiche, gratin, salade composée, wraps, saumon-riz, etc.), étapes short and plain.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: catalogue de recettes et quotidien`.

### Task 4: Shared store

**Files:** Create `js/store.js`, `js/firebase-backend.js`, `js/config.js`, `tests/store.test.js`

**Interfaces:**
- Backend adapter (implemented by Firebase and by an in-memory fake in tests): `{ subscribe(path, cb) -> unsubscribe, set(path, value), update(path, patch), push(path, value) -> id, remove(path), onConnection(cb: (online: boolean) => void) }`
- Produces `createStore(backend, code)`:
  - `validateCode(code) -> boolean` (exported separately; trimmed, ≥ 6 chars, `[A-Za-z0-9-]` only)
  - `store.onChange(cb: (state) => void)`, `store.onOnline(cb)`
  - `setDinner(slot, recipeId)`, `toggleMidi(slot)`, `removeDinner(slot)`, `setWeek(recipeIds)`
  - `setPantry(key, "have"|"buy")`, `toggleChecked(lineKey)`, `toggleQuotidien(id)`, `addExtra(name, rayon)`, `removeExtra(id)`, `toggleFavorite(recipeId)`
  - `newWeek()` — pushes current recipe ids to `history` (prunes to last 4), clears `week`, `pantry`, `checked`, `extras`, `quotidien`.
  - Every method writes only its own leaf path (e.g. `checked/<lineKey>`), never the whole household.
  - Last state cached in `localStorage` under `courses:${code}` and emitted at start.
- `firebase-backend.js`: `createFirebaseBackend(config)` using `getDatabase`, `ref`, `onValue`, `set`, `update`, `push`, `remove`, and `.info/connected`.
- `config.js`: `export const FIREBASE_CONFIG = null;` with a comment showing the fields to paste.
- Firebase keys can't contain `.#$[]/` → encode lineKeys with `encodeURIComponent` and replace `.` by `%2E`.

- [ ] **Step 1: Failing tests** with an in-memory fake backend:
  - two stores on the same fake, A toggles `x`, B toggles `y` → both true (Review Focus 1).
  - `validateCode("")`, `"abc"` false; `"maison-42"` true (Review Focus 5).
  - fake goes offline → `onOnline(false)` fires; state from cache still emitted (Review Focus 2; stub `localStorage` with a Map).
  - `newWeek` keeps favorites, pushes history, keeps only 4 history entries.
  - lineKey `"creme|ml"` round-trips through encoding.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement store and Firebase adapter.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: données partagées`.

### Task 5: UI

**Files:** Create `index.html`, `style.css`, `js/app.js`, `manifest.webmanifest`, icons (generated simple PNGs)

**Interfaces:** Consumes everything above.

Screens (bottom tab bar, 3 tabs + setup):
- **Accueil / code foyer** (first launch or if `FIREBASE_CONFIG` is null): field « Code foyer », button « Rejoindre ». If config is null, message « Appli pas encore reliée — voir README ».
- **Semaine**: button « Proposer ma semaine »; up to 7 dinner cards (nom, minutes, « + midi » toggle, ↻ remplacer, ✕); « Ajouter un dîner » opens the catalogue (favorites first, ★ toggle, tap to see étapes); « Nouvelle semaine » with `confirm()`-free inline confirmation (no browser dialogs).
- **Placards**: ingredients of the week's dinners + BASES, each with two big buttons « J'en ai » / « À acheter »; unanswered = à acheter.
- **Liste**: `buildShoppingList` grouped by rayon, tap to tick (strike-through); « Quotidien » section shows ticked QUOTIDIEN items, plus a « Gérer le quotidien » panel to pick items and a field « Ajouter un article » (rayon select, default Quotidien); counter « 12 / 30 ».
- « Hors ligne » banner bound to `onOnline`.
- All shared values set with `textContent`.

- [ ] **Step 1:** Build screens; serve with `npx serve .` and check at 390 px width with Playwright screenshots of each screen using a fake backend (`?demo=1` query uses the in-memory backend so it runs without Firebase).
- [ ] **Step 2:** Walk the full flow in demo: propose → + midi → placards → liste → tick → nouvelle semaine. Expected: list quantities match Task 1 rules, no console errors.
- [ ] **Step 3:** `npm test` → PASS (unchanged).
- [ ] **Step 4:** Commit `feat: interface mobile`.

### Task 6: Deploy and guide

**Files:** Create `.github/workflows/pages.yml`, `README.md`, `database.rules.json`

- `pages.yml`: on push to `main`: `npm test`, then `actions/upload-pages-artifact` (repo root) and `actions/deploy-pages`.
- `database.rules.json`: `{"rules":{".read":false,".write":false,"households":{"$code":{".read":true,".write":true,".validate":"$code.length >= 6"}}}}` — root not listable, so the code acts as the key.
- `README.md` (French, short steps with what to click): create Firebase project → add Web app → create Realtime Database (region europe-west1) → paste rules → copy config into `js/config.js` (or send it to Claude) → enable GitHub Pages (Source: GitHub Actions) → open the link on each iPhone in Safari → Partager → « Sur l'écran d'accueil » → enter the same code foyer.

- [ ] **Step 1:** Write files.
- [ ] **Step 2:** Push; check the Actions run is green and the Pages URL serves `index.html` (`?demo=1` works).
- [ ] **Step 3:** Commit `chore: déploiement et guide`.
