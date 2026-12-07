# G-STOCK — Dossier de conception (v0.2)

> Statut : **validé le 2026-12-06**, avec les décisions ci-dessous qui priment sur le reste du document.
> Maquettes et système de design : https://claude.ai/artifact/GpG16fjPFU9n1RRST34nrV

## 0. Décisions validées (2026-12-06)

| # | Sujet | Décision |
|---|---|---|
| D1 | Vérification du numéro | **Aucune vérification par appel ni par SMS.** Le numéro saisi à l'inscription est celui du compte ; il est seulement refusé s'il existe déjà en base. |
| D2 | Compte | Le compte (User + Structure) est créé dès l'inscription, statut `PENDING`. Il devient actif quand l'administration valide. Pas de second compte. |
| D3 | Couleurs | Palette **violet** (déclinaison A). |
| D4 | Hébergement | API sur **Render**, base **MongoDB Atlas** (replica set : transactions disponibles). |
| D5 | Hors connexion | **Obligatoire.** Connecté : l'app travaille directement en ligne. Hors connexion : les opérations sont enregistrées sur le téléphone puis envoyées automatiquement au retour du réseau (§10). |
| D6 | Langues | **Français et arabe** dès la v1, arabe écrit de droite à gauche (§11). |
| D7 | Notes vocales | Le commerçant peut **parler** au lieu d'écrire pour les saisies longues (produits, approvisionnements, dépenses…) ; l'app transcrit et pré-remplit le formulaire, qu'il confirme (§12). |
| D8 | Code serveur | JavaScript (CommonJS) + npm workspaces, comme le monorepo Kaza : pas d'étape de build sur Render. Mobile et web en TypeScript. |

Conséquences : la section « Vérification du numéro par appel », le modèle `PhoneVerification`, les routes `/phone-verification/*` et la règle R-04 sont **supprimés**. La réinitialisation de mot de passe se fait par l'administrateur (il génère un mot de passe temporaire), puisqu'il n'y a ni SMS ni e-mail.

---

## 1. Architecture complète

```
┌────────────────────┐   ┌──────────────────────────────┐
│ App mobile         │   │ Web (React + Vite)           │
│ React Native CLI   │   │  /app   → espace commerçant  │
│ TypeScript         │   │  /admin → back-office admin  │
└─────────┬──────────┘   └──────────────┬───────────────┘
          │ HTTPS / JSON (JWT)           │
          ▼                              ▼
┌───────────────────────────────────────────────────────┐
│ API REST  Node.js + Express + TypeScript              │
│  middlewares : auth · tenant · rôles · validation zod │
│               · idempotence · rate-limit · audit      │
│  services métier (seuls à calculer prix, coûts, stock)│
│  jobs : alertes stock, notifications, agrégats jour   │
└─────────┬───────────────────────┬─────────────────────┘
          ▼                       ▼
   MongoDB (replica set,     Fournisseur voix / passerelle
   transactions)             Android (vérification par appel)
          │                       │
   Stockage fichiers (S3 /   Push : Firebase Cloud Messaging
   Cloudinary) pour photos
```

Choix structurants :

| Sujet | Décision | Pourquoi |
|---|---|---|
| Monorepo | `apps/mobile`, `apps/web`, `backend`, `packages/shared` | Types et constantes partagés, un seul dépôt à versionner. |
| Langage | TypeScript partout | Les montants et unités sont piégeux : le typage évite les confusions carton/unité. |
| Web | **Une** app React avec deux espaces (`/app`, `/admin`) | Même design system, un seul build ; les rôles décident de l'accès. |
| Calculs | Exécutés **uniquement** côté backend | Le mobile affiche une prévisualisation, mais le serveur recalcule et fait foi. |
| Montants | Entiers en FCFA (pas de décimales) | Le FCFA n'a pas de centimes ; aucun flottant stocké. |
| Quantités | Entiers dans l'**unité de base** du produit | Ex. lait liquide : base = cl ; huile : base = cl ; poudre : base = g ou sachet. Plus d'arrondi flottant. |
| Coût du stock | **Coût moyen unitaire pondéré (CMUP)** recalculé à chaque approvisionnement | Simple à expliquer au commerçant, adapté aux produits non périssables mélangés en rayon. |
| MongoDB | Replica set obligatoire (Atlas ou `--replSet` en local) | Les transactions l'exigent. |
| Temps réel | Socket.io (phase 2) | Mise à jour du dashboard quand une vente est faite sur un autre téléphone. |

---

## 2. Structure des dossiers

```
gstock/
├── backend/
│   ├── src/
│   │   ├── config/            env, db, logger
│   │   ├── models/            schémas Mongoose (§3)
│   │   ├── modules/
│   │   │   ├── auth/          routes · controller · service · schemas(zod)
│   │   │   ├── registration/
│   │   │   ├── phone-verification/
│   │   │   ├── admin/
│   │   │   ├── catalog/       catégories, natures, présentations, unités
│   │   │   ├── products/
│   │   │   ├── pricing/       moteur de prix (pur, testé à 100 %)
│   │   │   ├── supplies/      approvisionnements + répartition des frais
│   │   │   ├── stock/         mouvements, verrous, CMUP
│   │   │   ├── sales/
│   │   │   ├── inventories/
│   │   │   ├── expenses/
│   │   │   ├── reports/       KPI, graphiques, résultat
│   │   │   └── notifications/
│   │   ├── middlewares/       auth, tenant, requireRole, idempotency, errorHandler
│   │   ├── lib/               money.ts, units.ts, allocate.ts, transaction.ts
│   │   ├── jobs/
│   │   └── app.ts / server.ts
│   └── tests/                 unitaires (pricing, allocate, units) + intégration (mongodb-memory-server replset)
├── apps/
│   ├── mobile/                React Native CLI
│   │   └── src/
│   │       ├── api/           client axios + hooks React Query
│   │       ├── navigation/    AuthStack, PendingStack, MainTabs
│   │       ├── screens/       auth/, home/, products/, sales/, stock/, more/
│   │       ├── components/    ui/ (Button, Card, Field, Sheet…), domain/
│   │       ├── theme/         tokens.ts (couleurs, typo, rayons, espaces)
│   │       ├── store/         zustand (session, panier)
│   │       └── utils/
│   └── web/                   React + Vite
│       └── src/
│           ├── app/           espace commerçant
│           ├── admin/         back-office
│           ├── components/ui/ mêmes composants que le mobile (web)
│           └── theme/
└── packages/
    └── shared/                types DTO, enums (statuts, natures…), formatage FCFA, prévisualisation de prix
```

---

## 3. Modèles MongoDB

Convention : chaque document métier porte `structureId` (indexé, en tête de tous les index composés). `createdAt/updatedAt` via `timestamps`. Montants `*_xaf` = entiers FCFA.

### 3.1 Identité et inscription

**User**
```ts
{ _id, fullName, phone (E.164, unique), passwordHash,
  role: 'OWNER' | 'STAFF' | 'ADMIN' | 'SUPER_ADMIN',
  structureId?: ObjectId,                 // vide pour les admins plateforme
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED',
  phoneVerifiedAt?: Date, lastLoginAt, fcmTokens: [string],
  tokenVersion: number }                  // incrémenté = déconnexion forcée
```

**Structure** (= la demande d'inscription ; pas de second compte à créer)
```ts
{ _id, name, businessType: 'EPICERIE'|'SUPERETTE'|'BOUTIQUE'|'RESTAURANT'|'BAR'|'SNACK'|'BOITE_DE_NUIT'|'AUTRE',
  businessTypeOther?, description, district (quartier), city,
  ownerId: ObjectId(User),
  status: 'PENDING' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED' | 'SUSPENDED',
  statusHistory: [{ from, to, by: ObjectId, reason?, at }],
  infoRequest?: { message, requestedAt, answeredAt?, answer? },
  rejectionReason?,
  settings: { stockMode: 'REALTIME' | 'PERIODIC',
              priceRounding: 0 | 5 | 25 | 50 | 100,
              defaultMarginMethod: 'MARKUP_ON_COST' | 'MARGIN_ON_PRICE' | 'FIXED_PROFIT',
              defaultMarginValue: number,
              lowStockDefault: number } }
```

**PhoneVerification** (journal des tentatives)
```ts
{ structureId, phone, method: 'INBOUND_CALL'|'ADMIN_CALL',
  code?: string (4 chiffres, pour l'appel entrant), expiresAt,
  callReceivedAt?, callerId?, outcome?: 'ANSWERED_CONFIRMED'|'NO_ANSWER'|'WRONG_PERSON'|'MATCHED',
  note?, by? (admin) }
```

### 3.2 Référentiels configurables

**CatalogOption** — natures, présentations, unités, catégories de dépenses
```ts
{ structureId: ObjectId | null,           // null = valeur par défaut plateforme
  kind: 'NATURE' | 'PRESENTATION' | 'UNIT' | 'EXPENSE_CATEGORY',
  label, code, active: boolean, order }
// index unique (structureId, kind, code)
```
Les valeurs par défaut (Poudre, Liquide… / Sachet, Boîte, Carton…) sont `structureId: null`. Le commerçant ajoute les siennes ; il peut masquer une valeur par défaut chez lui sans la supprimer.

**Category** `{ structureId, name, color?, icon?, active }`

### 3.3 Produits et conditionnements

**Product**
```ts
{ structureId, name, categoryId, description?, photoUrl?,
  natureCode, presentationCode,           // libres via CatalogOption
  baseUnit: { code: 'boite' | 'cl' | 'g' | …, label: 'boîte' },
  packagings: [{                          // conditionnements
     _id, label: 'Carton de 24',          // affiché
     presentationCode: 'CARTON',
     qtyInBase: 24,                       // facteur de conversion → unité de base (entier ≥ 1)
     purchasable: boolean, sellable: boolean,
     salePrice_xaf?: number,              // prix choisi par le commerçant pour CE conditionnement
     barcode? }],
  // le conditionnement « unité de base » (qtyInBase = 1) existe toujours
  stock: { qtyBase: number,               // stock théorique, en unité de base, ≥ 0
           avgCostBase_xaf: number,       // CMUP par unité de base (entier, arrondi au FCFA)
           avgCostBaseExact: Decimal128,  // valeur exacte pour ne pas cumuler les arrondis
           lowStockThreshold: number },
  pricing: { method, value, suggestedPrice_xaf, lastComputedAt },  // dernière suggestion
  active: boolean, version: number }      // version = verrou optimiste
// index (structureId, name), (structureId, active, categoryId)
```

**PriceHistory** `{ structureId, productId, packagingId, kind: 'PURCHASE'|'SALE', price_xaf, unitCostBase_xaf?, source: 'SUPPLY'|'MANUAL', refId, at, by }`

### 3.4 Approvisionnements

**Supply**
```ts
{ structureId, number: 'APP-2026-0042', supplierName?, date,
  lines: [{ productId, packagingId, qty,             // ex. 2 cartons
            qtyBase,                                 // calculé : 48
            unitPrice_xaf, lineTotal_xaf,            // 24 000 / carton → 48 000
            allocatedCharges_xaf,                    // part des frais
            unitCostBase_xaf }],                     // coût de revient par unité de base
  charges: [{ type: 'TRANSPORT'|'LIVRAISON'|'DEPLACEMENT'|'AUTRE', label?, amount_xaf }],
  allocationMethod: 'BY_VALUE' | 'BY_QUANTITY' | 'MANUAL',
  totals: { goods_xaf, charges_xaf, grand_xaf },
  status: 'POSTED' | 'CANCELLED', cancelledBy?, cancelReason?,
  idempotencyKey, createdBy }
```
Les frais d'un approvisionnement sont portés **par l'approvisionnement** et répartis sur ses lignes ; ils ne sont **jamais** saisis aussi en dépense (voir règle R-12).

### 3.5 Stock

**StockMovement** (journal immuable, source de vérité de l'historique)
```ts
{ structureId, productId,
  type: 'INITIAL' | 'SUPPLY' | 'SALE' | 'SALE_CANCEL' | 'SUPPLY_CANCEL'
      | 'INVENTORY_ADJUST' | 'LOSS' | 'BREAKAGE' | 'INTERNAL_USE' | 'OTHER_OUT' | 'ESTIMATED_SALE',
  qtyBase: number (signé : + entrée, − sortie),
  unitCostBase_xaf,            // coût valorisé au moment du mouvement
  balanceAfter: number,        // stock après mouvement
  refType: 'Supply'|'Sale'|'Inventory'|'Manual', refId,
  reason?, by, at }
// index (structureId, productId, at desc)
```

**Inventory** (mode périodique ou contrôle ponctuel)
```ts
{ structureId, number, scope: 'ALL' | 'PARTIAL',
  status: 'DRAFT' | 'COUNTING' | 'VALIDATED',
  periodStart, periodEnd,
  lines: [{ productId, theoreticalBase, countedBase, diffBase,
            breakdown: { estimatedSale, loss, breakage, internalUse, other },  // somme = −diff
            unitCostBase_xaf, unitPriceBase_xaf }],
  validatedBy?, validatedAt? }
```

### 3.6 Ventes et dépenses

**Sale**
```ts
{ structureId, number: 'V-2026-001284', date,
  lines: [{ productId, packagingId, qty, qtyBase,
            unitPrice_xaf (prix appliqué), lineTotal_xaf,
            unitCostBase_xaf (CMUP figé à la vente), cogs_xaf }],
  discount_xaf, total_xaf, cogs_xaf, grossMargin_xaf,
  payment: { method: 'CASH'|'MOBILE_MONEY'|'CARD'|'CREDIT', received_xaf?, change_xaf? },
  status: 'COMPLETED' | 'CANCELLED', cancelReason?, cancelledBy?, cancelledAt?,
  source: 'REALTIME' | 'INVENTORY_ESTIMATE',
  idempotencyKey (unique par structure), soldBy }
```

**Expense** `{ structureId, date, categoryCode, label, amount_xaf, paymentMethod, note?, attachmentUrl?, status: 'ACTIVE'|'CANCELLED', createdBy }`

### 3.7 Transverse

- **Notification** `{ userId, structureId?, type, title, body, data, readAt? }`
- **AuditLog** `{ structureId?, actorId, action, entity, entityId, before?, after?, ip, at }`
- **Counter** `{ structureId, key: 'SALE_2026', seq }` — numérotation atomique via `findOneAndUpdate({$inc})`.
- **DailyStat** (phase 2) `{ structureId, day, revenue_xaf, cogs_xaf, expenses_xaf, salesCount }` — agrégats pour des graphiques rapides.

---

## 4. Routes API (préfixe `/api/v1`)

Authentification par JWT court (15 min) + refresh token (30 j, rotation). Toutes les routes `/s/...` sont automatiquement filtrées sur la structure du jeton : le client n'envoie **jamais** de `structureId`.

### Public / authentification
| Méthode | Route | Rôle |
|---|---|---|
| POST | `/auth/register` | Soumettre une demande (responsable + commerce + mot de passe). Crée User `PENDING` + Structure `PENDING`. |
| POST | `/auth/login` | Téléphone + mot de passe. Autorisé même en PENDING (accès limité à l'écran de suivi). |
| POST | `/auth/refresh` · `/auth/logout` | |
| GET | `/auth/me` | Profil + statut de la structure. |
| POST | `/auth/password/reset-request` | Réinitialisation via vérification par appel (même mécanisme). |

### Vérification du numéro
| POST | `/phone-verification/start` | Génère un code et renvoie le numéro à appeler. |
| GET | `/phone-verification/status` | Polling du mobile. |
| POST | `/phone-verification/webhook` | Appel entrant reçu (fournisseur voix ou passerelle Android signée HMAC). |

### Demande en attente (utilisateur PENDING)
| GET | `/registration/me` | Statut, motif, message de l'admin. |
| PATCH | `/registration/me` | Compléter après « informations demandées ». |

### Administration (`ADMIN`, `SUPER_ADMIN`)
| GET | `/admin/overview` | KPI plateforme. |
| GET | `/admin/structures?status=&q=&page=` | Liste filtrable. |
| GET | `/admin/structures/:id` | Détail + historique + vérifications. |
| POST | `/admin/structures/:id/phone-check` | Consigner un appel admin (résultat, note). |
| POST | `/admin/structures/:id/approve` | → APPROVED, User ACTIVE, notification. |
| POST | `/admin/structures/:id/reject` | `{ reason }` obligatoire. |
| POST | `/admin/structures/:id/request-info` | `{ message }`. |
| POST | `/admin/structures/:id/suspend` · `/reactivate` | `{ reason }`. |
| GET/POST | `/admin/catalog-options` | Valeurs par défaut plateforme. |
| GET | `/admin/notifications` | |

### Espace commerçant (`OWNER`, `STAFF` selon droits) — préfixe `/s`
| Méthode | Route | Rôle |
|---|---|---|
| GET/PATCH | `/s/structure/settings` | Mode de gestion, arrondi, marge par défaut. |
| GET/POST/PATCH | `/s/catalog-options` | Natures, présentations, unités perso. |
| GET/POST/PATCH | `/s/categories` | |
| GET/POST | `/s/products` | Liste (filtres, recherche) / création avec conditionnements. |
| GET/PATCH | `/s/products/:id` | Détail / modification (verrou `version`). |
| POST | `/s/products/:id/deactivate` · `/activate` | Jamais de suppression physique s'il y a des mouvements. |
| POST | `/s/pricing/preview` | `{ unitCostBase, method, value, packagingQty, rounding }` → prix suggéré, marge FCFA, taux de marge et taux de marque. Sans effet de bord. |
| POST | `/s/products/:id/prices` | Fixer le prix final par conditionnement (historisé). |
| POST | `/s/stock/initial` | Stock initial en lot (une fois par produit, ensuite → ajustement). |
| GET | `/s/stock/movements?productId=&type=&from=&to=` | |
| POST | `/s/stock/adjustments` | Perte, casse, consommation interne, autre sortie. |
| POST | `/s/supplies/preview` | Calcule la répartition des frais et les coûts unitaires sans enregistrer. |
| GET/POST | `/s/supplies` | Liste / enregistrer (transaction). |
| POST | `/s/supplies/:id/cancel` | Mouvement correctif si le stock le permet. |
| GET/POST | `/s/sales` | Historique / nouvelle vente panier (en-tête `Idempotency-Key`). |
| POST | `/s/sales/:id/cancel` | Annulation avec mouvement correctif `SALE_CANCEL`. |
| GET/POST/PATCH | `/s/inventories` | Créer (total ou partiel), saisir les comptages. |
| POST | `/s/inventories/:id/validate` | Génère les mouvements d'écart qualifiés. |
| GET/POST | `/s/expenses` · POST `/s/expenses/:id/cancel` | |
| GET | `/s/reports/dashboard?period=` | CA, marge brute, dépenses, résultat estimé, valeur du stock, ruptures, à renouveler. |
| GET | `/s/reports/sales-chart?period=&granularity=` | |
| GET | `/s/reports/activity` | Fil d'activité. |
| GET/POST | `/s/staff` | (phase 2) vendeurs avec droits restreints. |
| GET/PATCH | `/s/notifications` | |

Réponses d'erreur normalisées : `{ error: { code: 'INSUFFICIENT_STOCK', message, details } }`.

---

## 5. Règles de gestion

### Inscription et accès
- **R-01** Une demande crée en une fois le User (`PENDING`) et la Structure (`PENDING`). Le mot de passe est choisi à l'inscription : après validation, la même session donne accès à l'espace commercial, sans second compte.
- **R-02** Un numéro ne peut porter qu'un seul compte, quel que soit son statut (décision D1). Après un rejet, l'administrateur peut rouvrir la demande (phase 2) ; le demandeur ne peut pas en créer une seconde avec le même numéro.
- **R-03** Un User PENDING ne peut appeler que `/auth/*`, `/phone-verification/*` et `/registration/me`.
- **R-04** ~~Vérification du numéro obligatoire avant validation~~ (supprimée, décision D1).
- **R-05** Validation (transaction) : Structure → APPROVED, User → ACTIVE, catalogue par défaut initialisé, notification push + in-app, entrée dans `statusHistory` et `AuditLog`.
- **R-06** Rejet : motif obligatoire, visible par le demandeur. Suspension : `tokenVersion++` (déconnexion immédiate), données conservées ; réactivation restaure l'accès.

### Numéro de téléphone (décision D1)
- Le numéro est normalisé au format international (+241… par défaut, indicatif modifiable) avant tout contrôle.
- Unique en base : `409 PHONE_TAKEN` s'il existe déjà, quel que soit le statut du compte existant.
- Aucun appel, aucun SMS. L'administrateur peut toujours appeler le responsable s'il a un doute avant de valider (bouton `tel:` dans le dashboard), sans que ce soit une étape obligatoire.

### Produits, unités et conversions
- **R-10** Chaque produit a une **unité de base** ; le stock est **toujours** stocké en entiers de cette unité. Chaque conditionnement déclare `qtyInBase` (Carton de 24 → 24). Conversion : `qtyBase = qty × qtyInBase`.
- **R-11** Les natures, présentations et unités sont des listes ouvertes : le commerçant peut toujours ajouter « Autre → saisie libre », qui crée une option réutilisable.
- **R-11b** Un conditionnement utilisé par un mouvement ne peut plus changer de `qtyInBase` (il faut en créer un nouveau et désactiver l'ancien), sinon l'historique deviendrait faux.

### Coût de revient
- **R-12** Coût total d'un approvisionnement = Σ marchandises + Σ frais (transport, livraison, déplacement, autres). Les frais saisis dans un approvisionnement sont **exclus** des dépenses générales ; une dépense « transport » saisie à part n'est pas reprise dans le coût de revient. L'interface le rappelle au moment de la saisie.
- **R-13** Répartition des frais entre les lignes : au **prorata de la valeur** par défaut, ou de la quantité en unité de base, ou manuelle. La somme répartie est exactement égale au total des frais (méthode du plus fort reste : aucun FCFA perdu ni compté deux fois).
- **R-14** Coût de revient unitaire d'une ligne = (total ligne + frais alloués) / qtyBase.
  Exemple : 1 carton de 24 boîtes à 24 000 + 3 000 de frais → (24 000 + 3 000) / 24 = **1 125 FCFA / boîte**.
- **R-15** CMUP après entrée : `(stock × CMUP + qtyBase × coûtUnitaire) / (stock + qtyBase)`. Si le stock était à 0, CMUP = coût unitaire de l'entrée. Chaque approvisionnement écrit un `PriceHistory`.

### Prix de vente suggéré
- **R-20** Trois méthodes, toujours affichées avec leur nom :
  - **Marge sur coût (taux de marge)** : `prix = coût × (1 + m)` → 1 125 × 1,20 = **1 350**.
  - **Marge sur prix de vente (taux de marque)** : `prix = coût / (1 − t)` → 1 125 / 0,80 = 1 406,25 → arrondi.
  - **Bénéfice fixe par unité** : `prix = coût + b`.
- **R-21** Le résultat est affiché avec les deux taux : pour 1 125 → 1 350, marge 225 FCFA, taux de marge 20 %, taux de marque 16,7 %. Le commerçant voit donc ce que « 20 % » signifie vraiment.
- **R-22** Arrondi configurable au supérieur (5, 25, 50, 100 FCFA). L'arrondi est indiqué (« 1 406 → 1 425, arrondi à 25 »).
- **R-23** Pour un conditionnement de vente de N unités de base : prix suggéré = coût × N puis méthode. Le commerçant peut fixer un prix dégressif (carton moins cher que 24 boîtes).
- **R-24** Le prix final est **toujours** celui saisi par le commerçant. Si le prix est inférieur au coût, l'app affiche un avertissement (« vente à perte : −75 FCFA par boîte ») mais n'empêche pas l'enregistrement.
- **R-25** Quand un nouvel approvisionnement fait monter le CMUP, les produits dont la marge réelle passe sous la marge cible sont signalés (« prix à revoir ») ; aucun prix n'est modifié automatiquement.

### Stock
- **R-30** Le stock ne devient **jamais** négatif. Une sortie est un `findOneAndUpdate({ _id, structureId, 'stock.qtyBase': { $gte: q } }, { $inc: { 'stock.qtyBase': -q } })` dans une transaction : si aucun document ne correspond, la vente échoue avec `INSUFFICIENT_STOCK` et le produit fautif.
- **R-31** Toute variation de stock écrit un `StockMovement` dans la même transaction. On ne modifie jamais un mouvement : on corrige par un mouvement inverse.
- **R-32** Stock initial : mouvement `INITIAL` avec un coût unitaire saisi (ou dernier prix d'achat). Ensuite, seuls approvisionnements, ventes, ajustements et inventaires modifient le stock.
- **R-33** Produit « à renouveler » si `qtyBase ≤ lowStockThreshold` ; « en rupture » si `qtyBase = 0`.

### Ventes
- **R-40** Panier multi-produits, multi-conditionnements. Le serveur relit les prix et le CMUP ; le prix envoyé par le mobile n'est accepté que s'il correspond au prix catalogue ou si l'utilisateur a le droit de le modifier (prix libre tracé).
- **R-41** Idempotence : le mobile génère un `Idempotency-Key` (UUID) par panier ; un renvoi (réseau instable) renvoie la vente déjà créée au lieu d'en créer une seconde. Index unique `(structureId, idempotencyKey)`.
- **R-42** Le coût des marchandises vendues (CMV) est figé à la vente (CMUP du moment).
- **R-43** Annulation : statut CANCELLED + mouvement `SALE_CANCEL` qui remet le stock au coût d'origine ; motif obligatoire ; la vente reste visible, barrée.

### Mode inventaire périodique
- **R-50** En mode périodique, les ventes ne sont pas saisies une à une. Le commerçant compte (tous les produits ou une sélection) ; écart = stock théorique − stock compté.
- **R-51** L'écart doit être **ventilé** par le commerçant : ventes estimées, pertes, casse, consommation interne, autres. Par défaut, rien n'est pré-rempli comme vente : l'app propose « Tout en ventes estimées » comme raccourci explicite.
- **R-52** Les ventes estimées génèrent une `Sale` `source: INVENTORY_ESTIMATE` au prix catalogue ; elles sont affichées à part dans les rapports (« CA estimé »). Pertes et casse sont des charges, pas du CA.
- **R-53** Un écart positif (plus de stock que prévu) crée un mouvement `INVENTORY_ADJUST` positif, avec commentaire.
- **R-54** Un inventaire partiel ne touche que les produits comptés.

### Comptabilité simplifiée (sur une période)
- **CA** = Σ ventes réelles (+ ventes estimées, affichées séparément).
- **CMV** = Σ coûts figés des ventes.
- **Marge brute** = CA − CMV.
- **Charges** = dépenses de la période + pertes, casse et consommation interne valorisées au CMUP.
- **Résultat estimé** = Marge brute − Charges.
- **Valeur du stock** = Σ qtyBase × CMUP.

### Sécurité et isolation
- **R-60** Le middleware `tenant` injecte `structureId` depuis le jeton dans chaque requête et chaque requête Mongoose (plugin qui refuse un `find` sans `structureId` sur les modèles cloisonnés).
- **R-61** Mots de passe bcrypt (coût 12), rate-limit sur login, verrouillage temporaire après 10 échecs.
- **R-62** Validation zod de toutes les entrées ; montants et quantités entiers et positifs.
- **R-63** Journal d'audit sur les actions admin, les changements de prix et les annulations.
- **R-64** Photos : envoi direct vers le stockage via URL signée, taille et type contrôlés.

---

## 6. Architecture des interfaces

### Mobile — navigation
```
AuthStack       Bienvenue → Connexion → Inscription (3 étapes) → Vérification par appel
PendingStack    Suivi de la demande (statut, message admin, compléter)
MainTabs        ┌ Accueil (dashboard)
                ├ Produits (catalogue, fiche, création en étapes)
                ├ [ + ] action centrale : Nouvelle vente / Approvisionnement / Dépense / Inventaire
                ├ Stock (mouvements, inventaires, alertes)
                └ Plus (rapports, dépenses, paramètres, profil)
```
En mode périodique, l'action centrale ouvre l'inventaire au lieu de la vente.

Création d'un produit (assistant en 4 étapes, chaque étape courte) :
1. Identité : nom, catégorie, photo, nature, présentation.
2. Unités : unité de base + conditionnements (achat/vente) avec conversions visibles.
3. Coût : prix d'achat, quantité, frais → coût de revient calculé.
4. Prix : méthode de marge, valeur → prix suggéré, modifiable ; stock initial.

### Web
- `/app` : mêmes modules qu'en mobile, en mise en page large (barre latérale, tableaux réservés au web pour l'historique).
- `/admin` : Vue globale · Demandes (file PENDING) · Structures · Notifications · Référentiels.

---

## 7. Système de design (résumé — détail sur le canevas)

| Jeton | Valeur |
|---|---|
| Police | **Manrope** (titres 700–800, texte 500), chiffres tabulaires |
| Violet profond (primaire) | `#3B1E8F` |
| Violet encre (texte fort, fonds sombres) | `#1A0F3D` |
| Blanc cassé (fond) | `#F7F5F0` |
| Surface (cartes) | `#FFFFFF` |
| Accent lumineux | `#C6F432` (vert citron, sur fond sombre uniquement) |
| Succès / alerte / danger | `#127A4A` / `#B45309` / `#C2272D` |
| Rayons | 12 (champs), 20 (cartes), 28 (feuilles), pilule (boutons) |
| Espacements | échelle 4 : 4 · 8 · 12 · 16 · 24 · 32 · 48 |
| Cible tactile | ≥ 48 px |

Déclinaison B (bleu nuit `#0E1B3D` + vert citron `#C6F432`) prévue via les mêmes jetons.

---

## 8. Planning de développement (estimation, 1 développeur + Claude)

| Sprint | Durée | Contenu | Livrable testé |
|---|---|---|---|
| 0 | 3 j | Monorepo, TypeScript, lint, MongoDB replica set, CI, design tokens, composants UI de base | Squelettes mobile/web/backend qui démarrent |
| 1 | 1 sem | Auth, inscription, vérification par appel, back-office des demandes (valider/rejeter/infos/suspendre), notifications | Parcours complet d'une demande jusqu'à l'accès |
| 2 | 1,5 sem | Référentiels, produits, conditionnements, moteur de prix (tests unitaires exhaustifs), stock initial | Créer « Lait en boîte, carton de 24 » et obtenir 1 350 |
| 3 | 1 sem | Approvisionnements, répartition des frais, CMUP, historique des prix, mouvements de stock | Tests de concurrence et de non-double comptage |
| 4 | 1,5 sem | Ventes panier, idempotence, annulation, anti-stock négatif ; dépenses | Test de charge : ventes simultanées sur le même produit |
| 5 | 1 sem | Inventaire périodique (total/partiel), ventilation des écarts | Scénarios de bar/boîte de nuit |
| 6 | 1 sem | Dashboard commerçant (KPI, graphiques, activité), rapports | Rapprochement des chiffres avec un jeu de données de référence |
| 7 | 1 sem | Dashboard web commerçant + admin (stats plateforme), finitions, accessibilité | |
| 8 | 1 sem | Recette, corrections, builds Android/iOS, déploiement | Version pilote chez 3 à 5 commerces |

Chaque module suit : modèle → service + tests → routes + tests d'intégration → écran mobile → écran web.

---

## 9. Points encore ouverts

1. **CMUP** retenu par défaut (le suivi par lot ne sert que pour les dates de péremption ; phase 2 si besoin).
2. **Vendeurs (STAFF)** : phase 2 par défaut.

---

## 10. Mode hors connexion (D5)

Principe : **en ligne d'abord, hors ligne quand il le faut**, sans que le commerçant ait à choisir.

- **Cache local** (SQLite sur le téléphone) : catalogue, prix, conditionnements, stock connu, paramètres. Mis à jour à chaque ouverture en ligne et par synchronisation incrémentale (`GET /s/sync/pull?since=<curseur>`).
- **File d'attente locale (« outbox »)** : chaque opération (vente, approvisionnement, dépense, ajustement, inventaire, création de produit) reçoit sur le téléphone un identifiant unique (`clientId`, UUID) et une date locale. Connecté : envoi immédiat. Hors connexion : stockage dans la file, affiché « en attente d'envoi ».
- **Envoi** : au retour du réseau (détecté par NetInfo) et au premier plan, la file est envoyée dans l'ordre (`POST /s/sync/push`, lots de 50). Le `clientId` sert de clé d'idempotence : une opération envoyée deux fois n'est appliquée qu'une fois.
- **Ventes hors connexion et stock** : la vente a eu lieu physiquement, le serveur ne la refuse donc pas. Si, à l'arrivée, le stock serveur est insuffisant (deux téléphones ont vendu le même dernier article), la vente est enregistrée, le stock est ramené à 0 (jamais négatif) et un **écart à régulariser** est créé et signalé au commerçant (souvent un approvisionnement oublié). C'est la seule exception à R-30, et elle est tracée.
- **Prix et coûts** : une vente hors connexion garde le prix affiché au moment de la vente ; le coût (CMV) est recalculé par le serveur à la réception.
- **Créations hors connexion** : un produit créé hors ligne a un identifiant local ; le serveur renvoie la correspondance identifiant local → identifiant serveur, et les opérations suivantes de la file sont réécrites.
- **Indicateur** permanent mais discret : « En ligne », « Hors connexion · 3 opérations en attente », « Synchronisation… ».
- Les écrans admin et les rapports consolidés restent en ligne uniquement.

## 11. Langues : français et arabe (D6)

- `i18next` + `react-i18next` sur mobile et web ; fichiers `fr.json` et `ar.json` dans `packages/shared/i18n` (une seule source pour les deux apps).
- Arabe : mise en page **de droite à gauche** (`I18nManager.forceRTL` sur mobile, redémarrage de l'app au changement de langue ; `dir="rtl"` sur le web). Les icônes directionnelles (flèches, retour) sont inversées.
- Police : Manrope n'a pas de glyphes arabes ; on lui associe **IBM Plex Sans Arabic** (même graisse, lisible sur petits écrans).
- Chiffres : chiffres occidentaux (0–9) dans les deux langues, comme sur les billets et les étiquettes ; montants « 1 350 F » / « 1 350 ف.إ » configurables.
- Le choix de la langue est proposé au premier écran, avant l'inscription, et modifiable dans les paramètres. Il est enregistré sur le compte.
- Le serveur renvoie des **codes d'erreur** (`PHONE_TAKEN`), traduits par l'app : aucune phrase en dur côté API.
- Les données saisies (noms de produits) restent dans la langue où le commerçant les écrit ; la recherche fonctionne dans les deux écritures.

## 12. Assistance vocale (D7)

Objectif : un commerçant qui lit ou écrit difficilement peut **parler** à l'app, en français ou en arabe.

**Comment ça marche**
1. Bouton micro (grand, toujours au même endroit) sur les formulaires.
2. Enregistrement de la note vocale (jusqu'à 60 s).
3. Transcription en texte.
4. Extraction des champs : le texte est transformé en données structurées par un modèle de langage côté serveur (Claude), avec un schéma strict par type de saisie.
5. Le formulaire est **pré-rempli** et le commerçant **confirme** ou corrige. Rien n'est jamais enregistré sans confirmation, et les calculs (coût, prix, stock) restent faits par le serveur.

Exemple : « J'ai acheté deux cartons de lait en boîte, vingt-quatre boîtes par carton, vingt-quatre mille le carton, le transport m'a coûté trois mille » → approvisionnement pré-rempli : Lait en boîte · Carton de 24 · quantité 2 · 24 000 F · frais transport 3 000 F.

**Où l'utiliser** (par ordre de priorité)
| Écran | Ce que la voix remplit |
|---|---|
| Création de produit | nom, catégorie, nature, présentation, conditionnements, prix d'achat |
| Approvisionnement | produits, quantités, conditionnements, prix, frais |
| Dépense | montant, catégorie, libellé |
| Inventaire | « bière, il en reste quarante » → quantité comptée |
| Vente rapide | « deux laits et une huile » → panier |
| Inscription | description du commerce |
| Recherche | trouver un produit en le disant |

**Dans l'autre sens** : lecture à voix haute (synthèse vocale du téléphone) des montants et confirmations (« Vente enregistrée, 4 200 francs »), activable dans les paramètres.

**Choix techniques à confirmer au sprint dédié**
- Transcription : la reconnaissance vocale du téléphone (gratuite, français et arabe, fonctionne parfois hors connexion) en premier ; un service de transcription serveur si sa qualité est insuffisante sur les accents locaux ou l'arabe dialectal. Hors connexion, la note vocale est gardée dans la file et traitée au retour du réseau.
- Coût : chaque note vocale envoyée au serveur a un coût d'API ; prévoir un quota par structure.
- Confidentialité : les notes vocales ne sont pas conservées après transcription, sauf choix contraire.

## 13. Planning révisé

| Sprint | Contenu |
|---|---|
| 0 | Monorepo, serveur, design tokens, i18n FR/AR + RTL, squelettes mobile et web |
| 1 | Inscription (sans vérification par appel), connexion, validation admin, notifications |
| 2 | Référentiels, produits, conditionnements, moteur de prix, stock initial |
| 3 | Approvisionnements, frais, CMUP, mouvements |
| 4 | Ventes, dépenses, **cache local + file hors connexion + synchronisation** (+1 sem.) |
| 5 | Inventaire périodique |
| 6 | **Assistance vocale** (produits, approvisionnements, dépenses), lecture à voix haute |
| 7 | Dashboards commerçant et admin, rapports |
| 8 | Recette, builds Android/iOS, déploiement Render |
