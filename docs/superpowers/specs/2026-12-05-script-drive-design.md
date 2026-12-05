# Script « Remplir mon panier » (Drive Leclerc, Chrome + Tampermonkey) — conception

*5 décembre 2026 — validée par Arthur*

**Pourquoi :** ne plus reporter la liste à la main dans le Drive, et connaître le prix de la liste.

## Fonctionnement
- L'appli publie la liste à acheter dans Firebase (`drive/liste`) : pour chaque ligne, nom, quantité, unité et **recherche précise** (ex. « crème fraîche épaisse entière »).
- Sur le Drive (magasin Rezé – Océane, ou tout autre), le script ajoute un bouton **« 🛒 Remplir mon panier »** ; au premier lancement il demande le code foyer.
- Pour chaque ligne : recherche sur le site (page de recherche, données intégrées), choix automatique :
  1. produit déjà retenu pour cet ingrédient (`drive/choix`) s'il est disponible ;
  2. sinon parmi les produits disponibles, **marques Leclerc d'abord** (Repère : Délisse, Tradilège, Comptoir du Grain, Bio Village, Eco+, …), puis **coût le plus bas pour la quantité nécessaire** (nombre d'unités calculé depuis le format « 2x100g », « 1kg », « 20cl »…).
- **Récapitulatif** avant tout ajout : produit, quantité, prix, total ; bouton « Changer » (8 premiers résultats) qui retient le choix ; bouton « Tout ajouter au panier ».
- Ajout via la fonction du site (`Managers.jsWCRS604_MgrPanier.ModifierQuantiteCommandee`) ; la ligne est cochée dans l'appli ; les prix sont renvoyés (`drive/prix`) et affichés dans l'appli avec le total.
- Le script s'arrête au panier : créneau et paiement restent à faire par Arthur.

## Hors périmètre
Paiement, choix du créneau, connexion au compte (faite par Arthur).

## Pistes
Script lisant directement la liste partagée (choisi) vs. copier-coller (plus de manipulations). Clics simulés vs. fonction du site (choisi : plus robuste).
