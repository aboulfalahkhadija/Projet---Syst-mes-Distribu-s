#!/bin/sh
# Génère env.js à partir des variables d'environnement du conteneur (URLs publiques).
set -e
cat > /usr/share/nginx/html/env.js <<JS
window.__EBANKBOT_CONFIG__ = {
  apiBase: '${PUBLIC_API_URL:-http://localhost:9999}',
  keycloakUrl: '${PUBLIC_KEYCLOAK_URL:-http://localhost:8080}'
};
JS
echo "eBankBot : API=${PUBLIC_API_URL:-http://localhost:9999} KEYCLOAK=${PUBLIC_KEYCLOAK_URL:-http://localhost:8080}"
