# Appli « Repas & Courses » — conception

*5 décembre 2026 — Arthur*

## Pourquoi

Arthur et son/sa conjoint·e (2 personnes) font leurs courses en **Drive Leclerc**. Ils ne sont pas de grands cuisiniers. Ce qui bloque se passe **avant** la commande :

1. ils ne savent pas quels repas simples prévoir pour la semaine ;
2. ils ne savent pas ce qu'il reste dans les placards.

L'appli doit transformer « on ne sait pas quoi manger » en **une liste prête à reporter dans le Drive**, en quelques minutes par semaine.

## Objectifs

- Planifier **les dîners de la semaine** avec des recettes simples.
- Préparer aussi les **repas du midi en Tupperware**, en doublant un dîner.
- Vérifier les placards **en une minute environ**, sans tenir d'inventaire.
- Produire une **liste de courses pour 2**, rangée pour aller vite sur le site du Drive.
- **Partagée à deux** : même planning, même liste, chacun peut cocher.
- **Simple d'utilisation** (exigence d'Arthur).

## Hors périmètre (pour l'instant)

- Remplir automatiquement le panier Drive Leclerc : il n'existe pas d'accès officiel.
- Inventaire complet des placards, scan de codes-barres, dates de péremption.
- Planifier les petits-déjeuners ou des midis séparés des dîners.
- Calories, nutrition détaillée, prix.
- Appli iPhone native : pas de Mac, et le compte Apple à 99 €/an n'en vaut pas la peine.

## À éviter absolument (même si « ça marche »)

- Tout ce qui demande une saisie fastidieuse chaque jour : c'est l'abandon assuré au bout de deux semaines.
- Des recettes « de chef » : trop d'étapes, des ingrédients rares.
- Une liste où il faut deviner ce qui manque.

## Contraintes

- Pas de Mac. Utilisation sur iPhone.
- Claude construit l'appli ; Arthur ne code pas.
- Deux utilisateurs, chacun sur son téléphone, avec des données partagées.

## Pistes envisagées

| Piste | Avantages | Inconvénients | Retenue ? |
|---|---|---|---|
| 1. Appli web, données sur un seul téléphone | Rapide, robuste | Pas de partage | Non |
| **2. Appli web partagée (GitHub Pages + Firebase)** | Planning et liste communs, gratuite, aucun compte nécessaire pour l'utiliser | Plus de travail ; un projet Firebase à créer une fois | **Oui — choix d'Arthur, pour la tester à deux** |
| 3. Appli iOS native construite en ligne (type Expo/EAS) | Vraie appli | 99 €/an, installation lourde, disproportionné pour 2 personnes | Non |

## Ce qui est décidé

### Le déroulé d'une semaine

1. **Choisir 4 à 5 dîners** dans le catalogue (favoris mis en avant).
2. **Cocher « + midi »** sur certains : la recette passe de 2 à 4 portions, dont 2 pour le travail le lendemain.
3. **Vérifier les placards** : l'appli affiche les ingrédients nécessaires et quelques produits de base. On tape « j'en ai » ou « à acheter ». Rien n'est gardé en stock d'une semaine à l'autre.
4. **Liste de courses** : seulement ce qui est « à acheter », quantités cumulées pour 2 (ou 4 avec « + midi »), groupées par rayon. On coche au fur et à mesure qu'on ajoute au panier Drive.

### Les recettes

- Un **catalogue intégré de recettes simples** : moins de 30 minutes, peu d'ingrédients, peu d'étapes, des ingrédients qu'on trouve partout au Leclerc.
- On peut marquer ses **favoris** ; l'appli propose surtout des favoris, avec de temps en temps une nouveauté.
- Les quantités sont calculées pour 2 personnes par défaut.

### Le quotidien

- Une **catégorie « Quotidien »** dans la liste : café, papier toilette, lessive, yaourts, etc. Des articles prêts à cocher, plus un champ « ajouter un article » pour le reste.

### Contraintes alimentaires

- Aucune (confirmé par Arthur).

### Choix du constructeur (validés ou à corriger par Arthur)

- Bouton **« Proposer ma semaine »** : 5 dîners tirés surtout parmi les favoris, chacun remplaçable d'un geste ; choix manuel possible.
- **Une seule semaine en cours** partagée, avec un bouton « Nouvelle semaine » (confirmation demandée). Historique des dernières semaines pour éviter de reproposer les mêmes plats.
- Saisie de recettes personnelles : **V2**.

### Technique

- **Hébergement sur GitHub** (demande d'Arthur, pour que les deux y accèdent sans compte Claude) : dépôt sur le compte `Alkyzer`, site publié avec GitHub Pages, ajouté à l'écran d'accueil de l'iPhone.
- Données partagées : **Firebase** (Google, offre gratuite), synchronisation en temps réel. L'accès se fait par un **code foyer** saisi une fois sur chaque téléphone, sans création de compte.
- Interface pensée pour le mobile : gros boutons, peu de texte, utilisable à une main.

## Laissé au constructeur

- Le nombre exact de recettes au départ (environ 30 à 40 suffisent) et leur choix précis, dans l'esprit ci-dessus.
- La liste des produits de base et le découpage en rayons.
- L'arrondi des quantités (« 1 paquet de pâtes » plutôt que « 340 g »).
- Le style visuel, tant qu'il reste simple et lisible.
- Le comportement quand la base partagée est indisponible (afficher un message clair).
