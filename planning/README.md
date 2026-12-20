# Planning — PWA perso

React + Vite + TypeScript + Tailwind v4, installable sur l'écran d'accueil.
Hébergement : **Vercel** (Root Directory = `planning`), avec une fonction serveur `api/agenda.ts`.

## Fonctionnalités

- **Aujourd'hui** : timeline 6 h – 23 h (trait = heure actuelle), agenda (Google, fac) + tâches.
  Tâches « sans heure » au-dessus, ou placées sur un créneau (poignée ⠿ à glisser, ou heure + durée dans la fiche).
- **Rituels** : matin (ouvert au premier lancement du jour), soir (« Clôturer la journée »), compteur hebdo.
- **Google Agenda + fac** : lus par `/api/agenda` (lecture seule), rafraîchis à l'ouverture, au retour sur l'app et toutes
  les 5 min. Cache local pour le hors-ligne. Trajet automatique avant le 1er cours et après le dernier (Réglages).
- **Sport** : programmes A/B (`sportPrograms` dans `data/planning.json`), modifiables dans l'app ; exercices à cocher.

## Variables d'environnement (Vercel → Settings → Environment Variables)

| Nom | Valeur |
|---|---|
| `GOOGLE_ICS_URL` | Google Agenda → Paramètres → ton agenda → « Adresse secrète au format iCal » |
| `FAC_ICS_URL` | URL d'export iCal d'ADE (bouton d'export → « Générer URL ») |
| `ACCESS_KEY` | Un mot de passe que tu inventes ; à saisir aussi dans l'app (Réglages → Clé d'accès) |

Ces liens donnent accès à tes agendas : **ne jamais les mettre dans le code** (le dépôt est public).
Sans `ACCESS_KEY`, n'importe qui connaissant l'adresse du site peut lire tes événements via `/api/agenda`.

## Données

- Tout ce que tu saisis (tâches, coches, programmes modifiés) est dans le stockage local du téléphone (localStorage).
  Réglages → **Exporter JSON** pour sauvegarder, **Importer JSON** pour restaurer.
- `data/planning.json` : base (catégories, trajets, séances, programmes). Incrémenter `version` à chaque modification.

## Développement

```bash
npm install
FAC_ICS_URL="https://..." GOOGLE_ICS_URL="https://..." npm run dev
```

`npm run build:pages` produit l'ancienne version statique (`../app/`, GitHub Pages, sans synchro automatique).

## Limites connues

- Rappels : uniquement quand l'app est ouverte.
- Événements récurrents : calculés de 60 jours en arrière à 1 an en avant.
- Google met parfois plusieurs minutes à mettre à jour son lien iCal secret après une modification.
