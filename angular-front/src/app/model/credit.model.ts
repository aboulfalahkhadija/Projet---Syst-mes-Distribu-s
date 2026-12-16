export type CreditStatus = 'EN_ATTENTE' | 'ACCEPTEE' | 'REFUSEE';
export type CreditChannel = 'ANGULAR' | 'TELEGRAM';

export interface CreditRequest {
  reference: string;
  customerUsername: string;
  amount: number;
  durationMonths: number;
  channel: CreditChannel;
  status: CreditStatus;
  decisionReason?: string | null;
  decidedBy?: string | null;
  createdAt: string;
  decidedAt?: string | null;
}

export interface CreditStats {
  from?: string | null;
  to?: string | null;
  total: number;
  pending: number;
  accepted: number;
  refused: number;
  averageDecisionDelaySeconds?: number | null;
  fromAngular: number;
  fromTelegram: number;
}

export interface LinkCode {
  code: string;
  expiresAt: string;
  instruction: string;
}

export interface LinkStatus {
  linked: boolean;
  linkedAt?: string | null;
  chatId?: number | null;
}

export interface AppNotification {
  id: number;
  reference: string;
  decision: CreditStatus;
  title: string;
  message: string;
  createdAt: string;
  readAt?: string | null;
}

export const STATUS_LABELS: Record<CreditStatus, string> = {
  EN_ATTENTE: 'En attente',
  ACCEPTEE: 'Acceptée',
  REFUSEE: 'Refusée',
};

export const STATUS_BADGES: Record<CreditStatus, string> = {
  EN_ATTENTE: 'bg-warning text-dark',
  ACCEPTEE: 'bg-success',
  REFUSEE: 'bg-danger',
};

/** Extrait un message lisible d'une erreur HTTP (ProblemDetail Spring). */
export function errorMessage(err: any): string {
  if (err?.status === 0) return 'Service injoignable. Vérifiez que la gateway et les microservices sont démarrés.';
  if (err?.status === 401) return 'Session expirée, reconnectez-vous.';
  if (err?.status === 403) return "Accès refusé : vous n'avez pas les droits nécessaires.";
  return err?.error?.detail || err?.message || 'Erreur inattendue';
}
