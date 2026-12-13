import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { CREDIT_API, NOTIFICATION_API } from '../config';
import { AppNotification, CreditRequest, CreditStats, CreditStatus, LinkCode, LinkStatus } from '../model/credit.model';

@Injectable({ providedIn: 'root' })
export class CreditApi {
  private http = inject(HttpClient);

  // --- Client ---
  submit(amount: number, durationMonths: number) {
    return this.http.post<CreditRequest>(`${CREDIT_API}/credit-requests`, { amount, durationMonths });
  }

  mine() {
    return this.http.get<CreditRequest[]>(`${CREDIT_API}/credit-requests/me`);
  }

  telegramLinkStatus() {
    return this.http.get<LinkStatus>(`${CREDIT_API}/telegram/link`);
  }

  newTelegramLinkCode() {
    return this.http.post<LinkCode>(`${CREDIT_API}/telegram/link-code`, {});
  }

  unlinkTelegram() {
    return this.http.delete<void>(`${CREDIT_API}/telegram/link`);
  }

  notifications() {
    return this.http.get<AppNotification[]>(`${NOTIFICATION_API}/notifications/me`);
  }

  unreadCount() {
    return this.http.get<{ unread: number }>(`${NOTIFICATION_API}/notifications/me/unread-count`);
  }

  markRead(id: number) {
    return this.http.patch<AppNotification>(`${NOTIFICATION_API}/notifications/${id}/read`, {});
  }

  // --- Conseiller ---
  search(status?: CreditStatus | '', from?: string, to?: string) {
    let params = new HttpParams();
    if (status) params = params.set('status', status);
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);
    return this.http.get<CreditRequest[]>(`${CREDIT_API}/credit-requests`, { params });
  }

  decide(reference: string, decision: 'ACCEPTEE' | 'REFUSEE', reason: string) {
    return this.http.put<CreditRequest>(`${CREDIT_API}/credit-requests/${encodeURIComponent(reference)}/decision`, {
      decision,
      reason,
    });
  }

  stats(from?: string, to?: string) {
    let params = new HttpParams();
    if (from) params = params.set('from', from);
    if (to) params = params.set('to', to);
    return this.http.get<CreditStats>(`${CREDIT_API}/credit-requests/stats`, { params });
  }

  replayDecisionEvent(reference: string) {
    return this.http.post<{ eventId: string }>(
      `${CREDIT_API}/credit-requests/${encodeURIComponent(reference)}/replay-decision-event`,
      {}
    );
  }
}
