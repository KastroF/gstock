# G-STOCK

Gestion commerciale, stock, ventes et rentabilité pour les commerces.
Conception : [docs/CONCEPTION.md](docs/CONCEPTION.md).

| Dossier | Contenu |
|---|---|
| `server/` | API Node.js + Express + MongoDB (JavaScript) |
| `apps/web/` | Dashboard web React + Vite (admin, puis espace commerçant) |
| `apps/mobile/` | Application React Native CLI (TypeScript) — **hors workspaces npm**, dépendances propres |
| `packages/shared/` | Constantes, codes d'erreur, téléphone, traductions FR/AR |

## Démarrer

```bash
nvm use                       # Node 22 (requis par React Native 0.88)
npm install                   # serveur + web + shared
cp server/.env.example server/.env   # renseigner MONGODB_URI (Atlas)
npm run server:dev            # API sur http://localhost:4000/api
npm run web:dev               # dashboard sur http://localhost:5173

cd apps/mobile && npm install
npm run android               # ou npm run ios (après cd ios && pod install)
```

Premier administrateur :
```bash
npm run create-admin --workspace server -- "+241077000000" "Nom Prénom" "motdepasse"
```

## Tests

```bash
npm run server:test
# Sans téléchargement du binaire MongoDB, avec le mongod local :
MONGOMS_SYSTEM_BINARY=$(which mongod) npm run server:test
```

## Déploiement

API sur Render (`render.yaml`, Blueprint) + MongoDB Atlas. Dans Render, renseigner
`MONGODB_URI` (chaîne Atlas) et `CORS_ORIGINS` (URL du dashboard web).
