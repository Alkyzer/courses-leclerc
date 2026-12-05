# Personnes, recettes détaillées, format magasin — conception courte

*5 décembre 2026 — validée par Arthur*

**Pourquoi :** adapter les quantités au foyer, et rendre les recettes faisables par des non-cuisiniers.

- **Personnes** : réglage partagé (`settings/personnes`), 2 par défaut, de 1 à 8. Toutes les quantités (détails, liste) suivent ; « + midi » double.
- **Recettes détaillées** : `prep` et `cuisson` en minutes, `four` (ex. « 200 °C ») si besoin ; chaque étape cite ses quantités via des repères `{cle}` remplacés par la quantité adaptée au nombre de portions.
- **Format magasin** : dans la liste, « Riz — 300 g → 1 paquet de 500 g » pour les produits dont le format courant est connu. Pas de prix (viendront du script Drive).

**Pistes :** repères `{cle}` dans les étapes (choisi : les quantités restent justes quel que soit le nombre de personnes) vs. texte figé pour 2 (faux dès qu'on change le nombre de personnes).

**Choix du constructeur :** total prépa + cuisson ≤ 45 min (au lieu de 30) pour rester honnête sur les temps de four, prépa active ≤ 15 min.
