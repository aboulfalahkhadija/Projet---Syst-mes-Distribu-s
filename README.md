# eBankBot — microservices, chatbot MCP et parcours de demande de crédit

Application bancaire en microservices (Spring Boot 4, Spring Cloud, Spring AI / MCP, Angular 21) complétée par un
**parcours sécurisé de demande de crédit** : dépôt depuis Angular **et** depuis le chatbot Telegram (via MCP),
décision du conseiller, événements Kafka, notifications et sécurité Keycloak.

Schéma d'architecture détaillé (parcours, Keycloak, MCP, Kafka) : [docs/architecture.md](docs/architecture.md).

## 1. Services

| Service | Port | Rôle |
|---|---|---|
| keycloak | 8080 | Fournisseur d'identité OIDC (realm `ebank` importé depuis `keycloak/ebank-realm.json`) |
| kafka | 9092 (hôte) / 29092 (conteneurs) | Broker Kafka (mode KRaft, sans Zookeeper) |
| kafka-ui | 8090 | Visualisation des topics et des messages |
| discovery-service | 8761 | Eureka |
| gateway-service | 9999 | Spring Cloud Gateway (routes `/CREDIT-SERVICE/**`, `/NOTIFICATION-SERVICE/**`, …) |
| customer-service | 8056 | Clients (REST + outils MCP pour le LLM) |
| ebank-service | 8057 | Comptes et opérations (REST + outils MCP pour le LLM) |
| **credit-service** | 8059 | **Nouveau.** Demandes de crédit : base propre, REST pour Angular, serveur MCP pour le bot, producteur Kafka |
| **notification-service** | 8060 | **Nouveau.** Consomme les décisions Kafka, stocke les notifications (idempotent) |
| ebank-bot | 8058 | Chatbot Telegram/Discord + agent IA (Ollama) + client MCP |
| angular-front | 80 (docker) / 4200 (dev) | Interface web, connexion Keycloak |

## 2. Lancement

### Option A — tout avec Docker Compose

```bash
cp .env.example .env          # renseigner TELEGRAM_TOKEN (BotFather) ; ne jamais commiter .env
docker compose up --build
```

- Application : http://localhost (ou http://localhost:4200 en mode dev)
- Keycloak admin : http://localhost:8080 (admin / admin)
- Kafka UI : http://localhost:8090
- Eureka : http://localhost:8761

Le chatbot IA utilise Ollama sur la machine hôte (`ollama pull qwen2.5:1.5b`). Le parcours de crédit Telegram
**ne dépend pas** du LLM : il fonctionne même si Ollama est arrêté.

### Option B — en local (IDE)

1. Démarrer l'infrastructure : `docker compose up keycloak kafka kafka-ui`
2. Démarrer dans l'ordre : `discovery-service`, `customer-service`, `ebank-service`, `credit-service`,
   `notification-service`, `gateway-service`, puis `ebank-bot` avec la variable `TELEGRAM_TOKEN`.
3. Front : `cd angular-front && npm install && npm start` puis http://localhost:4200

Les valeurs par défaut des `application.properties` pointent vers `localhost` (Keycloak 8080, Kafka 9092).

## 3. Configuration Kafka

| Topic | Producteur | Consommateur | Clé | Contenu |
|---|---|---|---|---|
| `credit.requests.submitted` | credit-service | (disponible pour audit / tableau de bord) | référence de la demande | `CREDIT_REQUEST_SUBMITTED` |
| `credit.requests.decided` | credit-service | notification-service (groupe `notification-service`) | référence de la demande | `CREDIT_REQUEST_DECIDED` |

- Topics créés automatiquement au démarrage de credit-service (3 partitions). La clé = référence garantit l'ordre
  des événements d'une même demande.
- **Publication après enregistrement** : `@TransactionalEventListener(phase = AFTER_COMMIT)` — aucun événement pour
  une transaction annulée.
- Chaque événement porte un `eventId` (UUID) unique. Producteur avec `acks=all` et idempotence activée.
- Consommateur : `auto-offset-reset=earliest`, commit manuel par enregistrement (`ack-mode=record`) après traitement.
  Un service arrêté reprend exactement là où il s'était arrêté.
- **Idempotence** : `notification-service` vérifie l'`eventId` et une contrainte d'unicité en base
  (`uk_notification_event`) protège contre les doublons même en cas de traitement concurrent.

Format d'un événement :

```json
{
  "eventId": "6c1f…", "eventType": "CREDIT_REQUEST_DECIDED", "reference": "CR-20261210-7KQ2MX",
  "customerUsername": "client1", "amount": 50000.00, "durationMonths": 24, "channel": "TELEGRAM",
  "status": "ACCEPTEE", "decisionReason": "Dossier complet", "decidedBy": "conseiller1",
  "submittedAt": "…", "decidedAt": "…", "occurredAt": "…"
}
```

## 3 bis. Communication OpenFeign et tolérance aux pannes (Resilience4J)

- `ebank-service` appelle `customer-service` avec **OpenFeign** (`feign/CustomerRestClient`, découverte via Eureka).
- Chaque appel est protégé par un **Circuit Breaker Resilience4J** (`@CircuitBreaker(name = "customerService")`) :
  si `customer-service` est arrêté ou lent, le fallback (`getDefaultCustomer`, `getAllDefaultCustomers`) renvoie
  un client « Not Available » au lieu de faire échouer la requête.
- Configuration (`ebank-service/src/main/resources/application.properties`) : fenêtre de 10 appels, ouverture à
  50 % d'échecs après 5 appels minimum, 10 s en état OPEN puis passage automatique en HALF_OPEN.
- Démonstration : arrêter `customer-service`, appeler plusieurs fois `GET http://localhost:8057/accounts`
  (les clients apparaissent « Not Available »), puis consulter l'état du disjoncteur :
  `GET http://localhost:8057/actuator/circuitbreakers` (état `OPEN`) et `/actuator/circuitbreakerevents`.
  Redémarrer `customer-service` : après 10 s le disjoncteur repasse en `HALF_OPEN` puis `CLOSED`.
- Swagger UI : `http://localhost:8056/swagger-ui.html` (customer-service) et `http://localhost:8057/swagger-ui.html`
  (ebank-service).

## 4. Sécurité (Keycloak, OAuth 2.0, Spring Security)

- Angular : `keycloak-angular` (OIDC, Authorization Code + PKCE). Le jeton n'est ajouté qu'aux appels vers la gateway.
- credit-service et notification-service sont des **resource servers** OAuth2 : signature JWT vérifiée via le JWKS
  de Keycloak, émetteur contrôlé, rôles lus dans `realm_access.roles`.
- Droits appliqués **côté serveur** (`@PreAuthorize`) :

| API | CLIENT | CONSEILLER | BOT |
|---|---|---|---|
| `POST /api/credit-requests` (dépôt) | ✅ | ❌ | ❌ |
| `GET /api/credit-requests/me` | ✅ (ses demandes) | ❌ | ❌ |
| `GET /api/credit-requests/{ref}` | ✅ seulement si propriétaire (sinon 403) | ✅ | ❌ |
| `GET /api/credit-requests`, `/stats` | ❌ (403) | ✅ | ❌ |
| `PUT /api/credit-requests/{ref}/decision` | ❌ (403) | ✅ | ❌ |
| `POST/GET/DELETE /api/telegram/link…` | ✅ | ❌ | ❌ |
| `GET /api/notifications/me` | ✅ (ses notifications) | ❌ | ❌ |
| `/mcp` (outils MCP crédit) | ❌ | ❌ | ✅ |

- Le chatbot obtient un jeton par **client_credentials** (client `ebank-bot`, rôle `BOT`). Il ne transmet jamais
  l'identité du client : credit-service la **résout lui-même** à partir de la liaison Telegram, créée depuis une
  session Angular authentifiée (code à usage unique, valable 10 minutes).
- Les tokens Telegram/Discord sont lus depuis des variables d'environnement (`.env` non versionné).

### Comptes de démonstration (données fictives)

| Utilisateur | Mot de passe | Rôle |
|---|---|---|
| `client1` | `client1` | CLIENT |
| `client2` | `client2` | CLIENT |
| `conseiller1` | `conseiller1` | CONSEILLER |
| client `ebank-bot` | secret `ebank-bot-secret-change-me` | BOT (compte de service) |

> À changer avant tout déploiement réel (`BOT_CLIENT_SECRET` et `keycloak/ebank-realm.json`).

## 5. Chatbot Telegram

| Commande | Effet |
|---|---|
| `/lier CODE` | Associe le compte Telegram à l'identité eBankBot (code généré dans « Mes demandes ») |
| `/credit` (ou « je veux faire une demande de crédit ») | Démarre le parcours : montant → durée → récapitulatif |
| `OUI` | **Confirmation explicite** : appel de l'outil MCP `submitCreditRequest`, renvoi de la référence |
| `NON` / `/annuler` | Abandon : aucune demande créée |
| `/mesdemandes` | **Extension « Suivi des demandes via Telegram »** : outil MCP `getMyCreditRequests` |

Le brouillon de demande n'existe qu'en mémoire dans le bot et expire après 15 minutes : un échange interrompu avant
confirmation **ne crée aucune demande**. Les outils MCP de crédit ne sont **pas** exposés au LLM : le modèle ne peut
pas déposer une demande de lui-même.

## 6. Scénarios à tester (démonstration)

Obtenir un jeton en ligne de commande (pour les tests d'API) :

```bash
token() { curl -s -d client_id=ebank-angular -d grant_type=password -d username=$1 -d password=$1 \
  http://localhost:8080/realms/ebank/protocol/openid-connect/token | jq -r .access_token; }
C1=$(token client1); C2=$(token client2); ADV=$(token conseiller1)
API=http://localhost:9999/CREDIT-SERVICE/api
```

1. **Dépôt Angular** — connecté en `client1`, menu « Demander un crédit » : saisir 50 000 MAD / 24 mois,
   confirmer → la référence s'affiche.
2. **Liaison Telegram** — « Mes demandes » → « Générer un code de liaison », puis dans Telegram : `/lier CODE`.
3. **Dépôt Telegram** — `/credit`, `30000`, `12`, `OUI` → le bot renvoie la référence.
   La demande apparaît dans « Mes demandes » de `client1` avec le canal Telegram.
4. **Échange interrompu** — `/credit`, `20000`, `12`, puis `NON` (ou ne rien répondre) → aucune nouvelle demande
   dans « Mes demandes » ni côté conseiller.
5. **Interface conseiller** — connecté en `conseiller1` : « Demandes (conseiller) » affiche les deux demandes.
   Traiter celle issue de Telegram (motif obligatoire).
6. **Tableau de bord** — « Tableau de bord crédit » : compteurs en attente / acceptées / refusées, délai moyen de
   décision, filtre par période de dépôt. Les deux canaux sont comptés.
7. **Statut côté client** — `client1` voit le nouveau statut et le motif dans « Mes demandes », et via `/mesdemandes`.
8. **Contrôle d'accès** :
   ```bash
   REF=CR-…   # référence de la demande de client1
   curl -i -H "Authorization: Bearer $C2" $API/credit-requests/$REF            # 403 : autre client
   curl -i -H "Authorization: Bearer $C1" $API/credit-requests/stats           # 403 : client -> tableau de bord
   curl -i -X PUT -H "Authorization: Bearer $C1" -H 'Content-Type: application/json' \
        -d '{"decision":"ACCEPTEE","reason":"test"}' $API/credit-requests/$REF/decision   # 403 : client -> décision
   curl -i $API/credit-requests/me                                             # 401 : sans jeton
   ```
9. **Consommateur arrêté** — `docker compose stop notification-service`, traiter une demande en conseiller,
   puis `docker compose start notification-service` : la notification apparaît chez le client (reprise à l'offset).
10. **Rejeu sans doublon** — côté conseiller, bouton « Rejouer l'événement » sur une demande traitée (republie le même
    `eventId`), ou `curl -X POST -H "Authorization: Bearer $ADV" $API/credit-requests/$REF/replay-decision-event`.
    Les logs de notification-service affichent « doublon ignoré » et le client n'a toujours qu'une notification.
11. **Extension** — `/mesdemandes` dans Telegram affiche le statut et le motif des demandes du client.

## 7. Tests automatisés

```bash
cd credit-service && ./mvnw test          # règles métier, droits, décision définitive, statistiques, rejeu
cd notification-service && ./mvnw test    # idempotence (même eventId reçu 3 fois -> 1 notification)
cd ebank-bot && ./mvnw test -Dtest=CreditConversationServiceTest   # confirmation explicite, abandon, expiration
```

## 7 bis. Tests REST avec Postman

Collection prête à importer : [`postman/eBankBot.postman_collection.json`](postman/eBankBot.postman_collection.json)
(32 requêtes, 38 vérifications, toutes passées sur l'application en marche).

1. Postman → **Import** → choisir le fichier.
2. Exécuter le dossier **0. Authentification** : les jetons Keycloak de `client1`, `client2` et `conseiller1`
   sont enregistrés dans les variables de la collection.
3. Lancer le reste avec le **Runner** : customer-service, ebank-service (OpenFeign), Circuit Breaker, crédit,
   contrôle d'accès (403/401), notifications Kafka (idempotence) et chatbot.

En ligne de commande : `npx newman run postman/eBankBot.postman_collection.json`.
Swagger UI reste disponible sur `http://localhost:8056/swagger-ui.html` et `http://localhost:8057/swagger-ui.html`.

## 7 ter. URLs publiques (préparation au déploiement)

Toutes les adresses utilisées par le navigateur sont regroupées dans le fichier `.env` :

| Variable | Rôle | Valeur par défaut |
|---|---|---|
| `PUBLIC_API_URL` | URL de la gateway vue par le navigateur | `http://localhost:9999` |
| `PUBLIC_KEYCLOAK_URL` | URL de Keycloak vue par le navigateur (et émetteur des jetons) | `http://localhost:8080` |
| `FRONT_PORT` | Port du frontend sur l'hôte | `80` |

Au démarrage, le conteneur Angular génère `env.js` à partir de ces variables (`angular-front/docker/40-env.sh`) :
inutile de recompiler le front pour changer d'adresse. Keycloak (`KC_HOSTNAME`) et l'émetteur attendu par
credit-service et notification-service suivent automatiquement `PUBLIC_KEYCLOAK_URL`.
Seule étape manuelle en ligne : ajouter l'adresse publique dans `redirectUris` et `webOrigins` du client
`ebank-angular` (`keycloak/ebank-realm.json`).

## 8. Interface Angular (design system eBankBot)

Le frontend a été entièrement redessiné autour d'une identité visuelle cohérente :

- **Design system maison** (`src/styles.css`) : variables CSS (couleurs, rayons, ombres, dégradé indigo → bleu),
  typographies Inter + Space Grotesk, composants (cartes, KPI, pastilles de statut, puces de canal, squelettes).
- **Mode clair / sombre** : bouton dans la barre du haut, préférence mémorisée (`localStorage`) et alignée par
  défaut sur le système (`prefers-color-scheme`). Les couleurs de graphiques ont une variante dédiée au mode sombre.
- **Coque applicative** : barre latérale par rôle (Banque / Mon crédit pour CLIENT / Conseiller pour CONSEILLER),
  fil d'Ariane, badge de notifications non lues, carte utilisateur, menu mobile (off-canvas).
- **Parcours de crédit** : simulateur en 3 étapes (curseurs, montants rapides, mensualité estimée en direct à
  5,5 % indicatif), récapitulatif, écran de succès animé avec référence copiable.
- **Espace client** : héros avec compteurs animés, filtres par statut, cartes de demandes avec frise
  Déposée → En étude → Décision, carte de liaison Telegram (code `/lier`, compte à rebours), notifications.
- **Espace conseiller** : liste filtrable (statut, recherche, dates), panneau latéral de décision avec modèles
  de motifs ; tableau de bord avec KPI, délai moyen, barres empilées par jour et par canal, anneau par statut
  (légende, infobulles, vue tableau accessible), filtre de période.
- **Graphiques SVG faits main** (`shared/donut-chart.ts`, `shared/stacked-bars.ts`), sans dépendance externe.
- **Animations** : apparition des pages, compteurs, panneaux, toasts ; désactivées si l'utilisateur a demandé
  `prefers-reduced-motion`.
- **Accessibilité** : lien « Aller au contenu », focus visibles, `aria-label`, statut jamais porté par la seule
  couleur (icône + libellé), vue tableau des graphiques, contrastes vérifiés.
- **Page de connexion Keycloak aux couleurs d'eBankBot** (style « fintech clair ») : illustration des cartes eBankBot à
  gauche, formulaire blanc épuré à droite, bandeau illustré sur mobile. Thème `keycloak/themes/ebank` (CSS seul,
  sans surcharge de template), monté par docker-compose dans `/opt/keycloak/themes/ebank` et activé dans le realm
  via `loginTheme: ebank`, en français.

## 9. Captures d'écran

Captures réalisées sur l'application en fonctionnement (Keycloak, Kafka, credit-service, notification-service,
gateway et Angular réels), dans `docs/captures/`. Les demandes visibles sont des **données de démonstration
fictives** ; les captures ont été reprises sur la version finale (logo eBankBot, nouvelle page de connexion).

| | |
|---|---|
| Connexion Keycloak (thème eBankBot) | ![](docs/captures/01-connexion-keycloak.png) |
| Accueil client | ![](docs/captures/02-accueil-client.png) |
| Simulateur de crédit | ![](docs/captures/03-simulateur-credit.png) |
| Confirmation du dépôt | ![](docs/captures/04-confirmation-depot.png) |
| Référence de la demande | ![](docs/captures/05-reference-depot.png) |
| Espace client + Telegram + notifications | ![](docs/captures/06-espace-client.png) |
| Tableau de bord conseiller | ![](docs/captures/07-tableau-de-bord.png) |
| Infobulle du graphique | ![](docs/captures/07b-tableau-de-bord-infobulle.png) |
| Demandes à traiter (2 canaux) | ![](docs/captures/08-conseiller-demandes.png) |
| Décision avec motif | ![](docs/captures/09-conseiller-decision.png) |
| Tableau de bord — mode sombre | ![](docs/captures/10-tableau-de-bord-sombre.png) |
| Accueil — mode sombre | ![](docs/captures/11-accueil-sombre.png) |
| Espace client — mode sombre | ![](docs/captures/12-espace-client-sombre.png) |
| Mobile : simulateur | ![](docs/captures/13-mobile-simulateur.png) |
| Mobile : menu | ![](docs/captures/14-mobile-menu.png) |
| Mobile : connexion | ![](docs/captures/18-mobile-connexion.png) |
| Clients | ![](docs/captures/15-clients.png) |
| Comptes & opérations | ![](docs/captures/16-comptes.png) |
| Assistant IA (MCP) | ![](docs/captures/17-assistant-ia.png) |

À ajouter par le groupe : une capture de l'échange dans Telegram (`/lier`, `/credit`, récapitulatif, `OUI`,
`/mesdemandes`) et une capture de Kafka UI montrant les deux topics.

## 10. Limites connues et pistes

- La publication Kafka se fait après le commit ; si Kafka est indisponible à cet instant précis, l'événement est
  journalisé en erreur mais pas republié. Un **pattern Outbox** supprimerait ce risque.
- customer-service et ebank-service (existants) ne sont pas encore protégés par Keycloak.
- H2 en fichier pour la démonstration ; PostgreSQL recommandé en production.
