/**
 * Configuration centrale du front (URL de la gateway et de Keycloak).
 * Les valeurs viennent de public/env.js, réécrit au démarrage du conteneur Docker
 * à partir des variables PUBLIC_API_URL et PUBLIC_KEYCLOAK_URL (voir docker-compose.yml et .env).
 * Sans env.js, on retombe sur les valeurs locales.
 */
interface RuntimeConfig { apiBase?: string; keycloakUrl?: string; }
const runtime: RuntimeConfig = (globalThis as { __EBANKBOT_CONFIG__?: RuntimeConfig }).__EBANKBOT_CONFIG__ ?? {};
const trim = (url: string) => url.replace(/\/+$/, '');

export const API_BASE = trim(runtime.apiBase || 'http://localhost:9999');
export const CREDIT_API = `${API_BASE}/CREDIT-SERVICE/api`;
export const NOTIFICATION_API = `${API_BASE}/NOTIFICATION-SERVICE/api`;

export const KEYCLOAK_CONFIG = {
  url: trim(runtime.keycloakUrl || 'http://localhost:8080'),
  realm: 'ebank',
  clientId: 'ebank-angular',
};
