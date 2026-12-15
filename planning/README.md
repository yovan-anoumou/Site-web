# Planning — PWA perso

React + Vite + TypeScript + Tailwind v4, installable sur l'écran d'accueil, déployée sur Vercel.

## Déploiement Vercel (une seule fois)

1. Vercel → **Add New Project** → importer le dépôt `Site-web`.
2. **Root Directory : `planning`** (important, sinon Vercel prend le site AREONY à la racine).
3. Framework : Vite (détecté automatiquement).
4. **Environment Variables** : `ICAL_URL` = l'URL d'export iCal ADE (voir plus bas). Elle n'est jamais commitée.
5. Deploy. Ensuite, chaque push redéploie automatiquement.

## URL iCal ADE

Il faut l'URL d'**export** de l'agenda, pas l'URL de la page `myplanning.jsp?ticket=...`
(ce ticket CAS est à usage unique et expire en quelques secondes).
Dans ADE Consult : bouton d'export de l'agenda → « Générer URL ». L'URL obtenue ressemble en général à
`https://ade-consult.univ-artois.fr/jsp/custom/modules/plannings/anonymous_cal.jsp?...`.

En attendant l'URL, Réglages → **Importer .ics** charge un fichier exporté d'ADE (pas de mise à jour automatique).
Les titres ADE sont nettoyés (`icalTitleCleanup`) et classés (`icalCategoryRules`) selon `planning.json`.

## Données

- `data/planning.json` : la base (catégories, trajets, sport, repas, événements fixes).
  **Incrémenter `version`** à chaque modification, sinon les téléphones gardent l'ancienne base.
- Coches, événements ajoutés, modifications faites dans l'app : stockés sur le téléphone (localStorage).
  Réglages → Exporter JSON pour les sauvegarder ou les transmettre.
- Les cours importés sont rattachés par leur UID ADE : les sous-tâches cochées sur un cours survivent au rafraîchissement.

## Sport

Séances A et B les lundis, mercredis et vendredis à 19h00, en alternance : `"weeks": "impaire"` / `"paire"`
(numéro de semaine ISO). Semaine impaire : A-B-A ; semaine paire : B-A-B.

## Trajets

Règle dans `travel` : un aller avant le premier événement concerné de la journée, un retour après le dernier.
`match.ical: true` = tous les cours de la fac ; `match.keywords` = mots cherchés dans le titre et le lieu.

## Développement

```bash
npm install
ICAL_URL="https://..." npm run dev
```

## Limites connues

- Rappels : uniquement quand l'app est ouverte ou vient d'être quittée (pas de serveur de push).
- Deux lieux le même jour (IUT puis salle) génèrent IUT → maison puis maison → salle, pas de trajet direct.
