# G-STOCK — mise en production (sprint 8)

## État au 7 décembre 2026

| Élément | État |
|---|---|
| API (Render, `gstock-api`) | En ligne : https://gstock-2lvk.onrender.com — déployée automatiquement à chaque envoi sur `main` |
| Base de données | MongoDB Atlas, base `gstock` (cluster partagé avec Ouedy) |
| Site web (Render, `gstock-web`) | Décrit dans `render.yaml`, **à créer** (voir ci-dessous) |
| Android | `app-release.aab` (Play Store) et `app-release.apk` (installation directe), signés avec la clé d'envoi G-STOCK |
| iOS | Build Release vérifié sur simulateur ; archive App Store **à faire** (compte développeur à choisir) |

## Recette

- 85 tests serveur, dont `tests/recette.test.js` : journée d'une épicerie et d'un bar, rapprochement
  des chiffres du tableau de bord, cloisonnement entre commerces, suspension/réactivation,
  invariant « stock = somme des mouvements ».
- Test mobile hors connexion (`apps/mobile/__tests__/offline.test.ts`).
- Builds de production Android et iOS lancés sur émulateur/simulateur : l'app démarre et pointe vers l'API de production.

Commandes :

```bash
MONGOMS_SYSTEM_BINARY=$(which mongod) npm run server:test      # API
cd apps/mobile && npx tsc --noEmit && npx jest                 # mobile (Node 22)
cd apps/web && npm run build                                   # web
```

## Site web sur Render

1. Render → **New → Static Site** (ou Blueprint si le dépôt est relié par `render.yaml`), dépôt `KastroF/gstock`, branche `main`.
2. Build : `npm ci --workspace apps/web --include-workspace-root && npm run build --workspace apps/web` ; dossier publié : `apps/web/dist`.
3. Variable : `VITE_API_URL=https://gstock-2lvk.onrender.com/api/v1`.
4. **Redirects/Rewrites** : `/*` → `/index.html` (réécriture), sinon `/espace` et `/admin` donnent une 404 au rechargement.
5. Sur le service **API** : `CORS_ORIGINS=https://<adresse-du-site>.onrender.com` (aujourd'hui vide = toutes origines acceptées).

## Assistant vocal (notes vocales)

- Le téléphone transcrit la parole (reconnaissance vocale du téléphone, gratuite) ; l'API envoie le **texte** à Claude
  (`claude-opus-5-5`, effort bas, sortie JSON stricte) qui renvoie les champs du formulaire. Aucun son ni texte n'est conservé.
- Sur le service **API** de Render : `ANTHROPIC_API_KEY` (clé créée sur console.anthropic.com). Sans clé, le micro répond
  « assistant indisponible » et tout le reste fonctionne.
- `VOICE_DAILY_QUOTA` (60 par défaut) : notes vocales par commerce et par jour. `VOICE_MODEL` permet de changer de modèle
  (ex. un modèle moins cher) sans toucher au code.
- Suivi : collection `voiceusages` (nombre de notes et jetons par commerce et par jour).

## Android (Play Store)

- Clé d'envoi : `apps/mobile/android/app/gstock-upload.keystore` (ignorée par git), alias `gstock-upload`.
  Mots de passe : `~/.gradle/gradle.properties` (propriétés `GSTOCK_UPLOAD_*`).
  Empreinte SHA-256 : `E4:00:28:E0:FB:05:BF:59:ED:F2:2C:25:D7:12:60:06:FD:B3:D0:47:DF:EA:59:EE:C7:C9:53:BA:4A:41:C7:62`.
  **À sauvegarder hors de cet ordinateur** (fichier + mots de passe) : sans eux, plus de mise à jour possible sans procédure Google.
- Construire : `cd apps/mobile/android && ./gradlew bundleRelease` → `app/build/outputs/bundle/release/app-release.aab`.
- Avant chaque nouvelle version : augmenter `versionCode` (et `versionName`) dans `android/app/build.gradle`.
- Play Console : créer l'app `com.gstock.app`, activer « Signature d'application par Google Play », envoyer l'AAB en test interne.

## iOS (App Store)

- Identifiant : `com.gstock.app`. Choisir l'équipe Apple (Signing & Capabilities) dans Xcode, puis Product → Archive → Distribute.

## Avant d'ouvrir aux commerces pilotes

- Créer le compte administrateur de production (si pas encore fait) et le tester sur le site web.
- Corriger le prix du produit « Lait » (prix du carton saisi comme prix du sachet).
- Plan gratuit Render : l'API s'endort après 15 min sans requête (premier appel lent ~1 min). Pour un pilote, passer au plan payant ou garder la file hors connexion en tête.
