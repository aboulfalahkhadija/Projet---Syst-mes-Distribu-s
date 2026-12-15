# Schéma d'architecture — parcours de demande de crédit

## Vue d'ensemble

```mermaid
flowchart LR
    subgraph Utilisateurs
        C[Client<br/>navigateur]
        T[Client<br/>Telegram]
        A[Conseiller<br/>navigateur]
    end

    KC[(Keycloak<br/>realm ebank<br/>rôles CLIENT / CONSEILLER / BOT)]

    subgraph Front
        NG[Angular 21<br/>keycloak-angular<br/>OIDC + PKCE]
    end

    GW[API Gateway<br/>Spring Cloud Gateway :9999]
    EU[Eureka :8761]

    subgraph Services
        CR[credit-service :8059<br/>REST + serveur MCP<br/>H2 credit-db]
        NO[notification-service :8060<br/>consommateur Kafka idempotent<br/>H2 notification-db]
        BOT[ebank-bot :8058<br/>Telegram + agent IA<br/>client MCP]
        CU[customer-service]
        EB[ebank-service]
    end

    K{{Apache Kafka}}

    C -- login OIDC --> KC
    A -- login OIDC --> KC
    C --> NG
    A --> NG
    NG -- "REST + Bearer JWT" --> GW
    GW -- lb://CREDIT-SERVICE --> CR
    GW -- lb://NOTIFICATION-SERVICE --> NO
    GW -.-> EU

    T -- "/lier, /credit, /mesdemandes" --> BOT
    BOT -- "client_credentials (rôle BOT)" --> KC
    BOT -- "MCP streamable HTTP + Bearer JWT<br/>linkTelegramAccount / submitCreditRequest / getMyCreditRequests" --> CR
    BOT -- "MCP (outils du LLM)" --> CU
    BOT -- "MCP (outils du LLM)" --> EB

    CR -. "JWKS (validation JWT)" .-> KC
    NO -. "JWKS" .-> KC

    CR -- "credit.requests.submitted<br/>clé = référence" --> K
    CR -- "credit.requests.decided<br/>clé = référence" --> K
    K -- "credit.requests.decided<br/>groupe notification-service" --> NO
```

## Parcours 1 — dépôt depuis Angular

```mermaid
sequenceDiagram
    actor Client
    participant NG as Angular
    participant KC as Keycloak
    participant GW as Gateway
    participant CR as credit-service
    participant K as Kafka
    Client->>NG: ouvre l'application
    NG->>KC: Authorization Code + PKCE
    KC-->>NG: access token (realm_access.roles = CLIENT)
    Client->>NG: montant + durée, puis « Je confirme »
    NG->>GW: POST /CREDIT-SERVICE/api/credit-requests (Bearer)
    GW->>CR: POST /api/credit-requests
    CR->>CR: @PreAuthorize CLIENT, validation, statut EN_ATTENTE
    CR->>CR: commit en base
    CR-->>K: CREDIT_REQUEST_SUBMITTED (après commit)
    CR-->>NG: 201 + référence CR-AAAAMMJJ-XXXXXX
```

## Parcours 2 — dépôt depuis Telegram via MCP

```mermaid
sequenceDiagram
    actor Client
    participant NG as Angular (session authentifiée)
    participant T as Telegram
    participant BOT as ebank-bot
    participant KC as Keycloak
    participant CR as credit-service (MCP)
    participant K as Kafka
    Client->>NG: « Générer un code de liaison »
    NG->>CR: POST /api/telegram/link-code (JWT client)
    CR-->>NG: code à usage unique (10 min)
    Client->>T: /lier CODE
    T->>BOT: message
    BOT->>KC: client_credentials (ebank-bot)
    BOT->>CR: MCP linkTelegramAccount(chatId, code)
    CR-->>BOT: chat associé à l'identité vérifiée
    Client->>T: /credit, puis montant, puis durée
    BOT-->>Client: récapitulatif, « Répondez OUI pour confirmer »
    Note over BOT: brouillon en mémoire uniquement :<br/>abandon / NON / expiration = aucune demande
    Client->>T: OUI
    BOT->>CR: MCP submitCreditRequest(chatId, montant, durée)
    CR->>CR: identité résolue côté serveur via la liaison, mêmes règles qu'Angular
    CR-->>K: CREDIT_REQUEST_SUBMITTED
    CR-->>BOT: référence
    BOT-->>Client: « Demande enregistrée, référence … »
```

## Décision et notification

```mermaid
sequenceDiagram
    actor Conseiller
    participant NG as Angular
    participant CR as credit-service
    participant K as Kafka
    participant NO as notification-service
    actor Client
    Conseiller->>NG: Accepter / Refuser + motif
    NG->>CR: PUT /api/credit-requests/{ref}/decision (rôle CONSEILLER)
    CR->>CR: décision définitive (409 si déjà traitée), commit
    CR-->>K: CREDIT_REQUEST_DECIDED {eventId unique, clé = référence}
    K-->>NO: événement (reprise à l'offset validé après un arrêt)
    NO->>NO: eventId déjà vu ? -> ignoré (contrainte d'unicité)
    NO->>NO: sinon : notification enregistrée
    Client->>NG: Mes demandes / Notifications
    NG->>NO: GET /api/notifications/me
```
