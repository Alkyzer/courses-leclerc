# Repas & Courses 🛒

Appli pour deux : choisir les dîners de la semaine (avec midis en Tupperware), vérifier les placards en une minute, et obtenir la liste à reporter dans le **Drive Leclerc**. La liste est partagée en direct entre les deux téléphones.

**Essayer tout de suite (mode démo, rien n'est enregistré) :** ouvrir le site avec `?demo=1` à la fin de l'adresse.

---

## Mise en route (une seule fois, ~10 min)

### 1. Créer la base de données Firebase (gratuit)

1. Aller sur <https://console.firebase.google.com> et se connecter avec un compte Google.
2. **Créer un projet** → nom : `courses-leclerc` → désactiver Google Analytics → **Créer**.
3. Dans le menu de gauche : **Créer** (Build) → **Realtime Database** → **Créer une base de données**.
   - Emplacement : **Belgique (europe-west1)**.
   - Mode : **verrouillé** → **Activer**.
4. Onglet **Règles** : remplacer tout le texte par le contenu du fichier [`database.rules.json`](database.rules.json) → **Publier**.
5. Roue dentée ⚙️ en haut à gauche → **Paramètres du projet** → en bas, **Vos applications** → icône **`</>`** (Web).
   - Surnom : `courses` → **Enregistrer l'application** (ne pas cocher Hosting).
   - Firebase affiche un bloc `const firebaseConfig = { … }`. **Copier ce bloc et l'envoyer à Claude**, ou le coller dans [`js/config.js`](js/config.js) à la place de `null`.

> Ces informations ne sont pas secrètes (elles sont faites pour être dans une page web). Ce qui protège vos listes, c'est votre **code foyer** : choisissez-en un difficile à deviner.

### 2. Mettre le site en ligne (GitHub Pages)

1. Sur GitHub, dans ce dépôt : **Settings** → **Pages** → *Source* : **GitHub Actions**.
2. À chaque modification de `main`, les tests tournent puis le site est publié à l'adresse :
   `https://alkyzer.github.io/courses-leclerc/`

### 3. Installer sur chaque iPhone

1. Ouvrir l'adresse dans **Safari**.
2. Bouton **Partager** → **Sur l'écran d'accueil**.
3. Ouvrir l'appli, taper **le même code foyer** sur les deux téléphones (ex. `maison-arthur-2026`).

---

## Utilisation

1. **Semaine** → *Proposer ma semaine* (5 dîners, surtout vos ★ favoris). ↻ pour remplacer un plat, *+ midi* pour doubler les quantités et emporter au travail.
2. **Placards** → *J'en ai* / *À acheter* pour chaque ingrédient (sans réponse = à acheter).
3. **Liste** → cochez au fur et à mesure dans le Drive. Ajoutez le quotidien (café, PQ, lessive…) ou n'importe quel article. *Copier la liste* pour la coller ailleurs.
4. La semaine suivante : **Nouvelle semaine** (les favoris sont gardés, les plats récents sont évités).

## Pour les développeurs

- Site statique, sans build : `index.html`, `style.css`, `js/`.
- Tests : `npm test` (Node 22).
- Recettes : `js/data/recettes.js` · ingrédients, rayons, quotidien : `js/data/courant.js`.
- Conception et plan : `docs/superpowers/`.
