import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { CreditApi } from '../services/credit';
import { ToastService } from '../services/toast';
import { AuthService } from '../services/auth';
import { NotificationCenterService } from '../services/notification-center';
import { AppNotification, CreditRequest, LinkCode, LinkStatus, STATUS_LABELS, errorMessage } from '../model/credit.model';
import { CountUp } from '../shared/count-up';

type Filter = 'ALL' | 'EN_ATTENTE' | 'ACCEPTEE' | 'REFUSEE';

/** Espace client : demandes (Angular + Telegram), notifications et liaison Telegram. */
@Component({
  selector: 'app-my-credits',
  standalone: true,
  imports: [CommonModule, RouterLink, CountUp],
  templateUrl: './my-credits.html',
  styleUrl: './my-credits.css',
})
export class MyCredits implements OnInit, OnDestroy {
  private api = inject(CreditApi);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);
  private notifCenter = inject(NotificationCenterService);

  requests = signal<CreditRequest[]>([]);
  notifications = signal<AppNotification[]>([]);
  link = signal<LinkStatus | null>(null);
  linkCode = signal<LinkCode | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);
  notificationsError = signal<string | null>(null);
  filter = signal<Filter>('ALL');
  now = signal(Date.now());
  private timer?: ReturnType<typeof setInterval>;

  readonly labels = STATUS_LABELS;
  readonly filters: { key: Filter; label: string }[] = [
    { key: 'ALL', label: 'Toutes' },
    { key: 'EN_ATTENTE', label: 'En attente' },
    { key: 'ACCEPTEE', label: 'Acceptées' },
    { key: 'REFUSEE', label: 'Refusées' },
  ];

  filtered = computed(() => (this.filter() === 'ALL' ? this.requests() : this.requests().filter((r) => r.status === this.filter())));
  count = (f: Filter) => (f === 'ALL' ? this.requests().length : this.requests().filter((r) => r.status === f).length);
  totalRequested = computed(() => this.requests().reduce((s, r) => s + Number(r.amount), 0));
  totalAccepted = computed(() => this.requests().filter((r) => r.status === 'ACCEPTEE').reduce((s, r) => s + Number(r.amount), 0));
  unread = computed(() => this.notifications().filter((n) => !n.readAt).length);
  codeRemaining = computed(() => {
    const c = this.linkCode();
    if (!c) return null;
    const ms = new Date(c.expiresAt).getTime() - this.now();
    if (ms <= 0) return 'expiré';
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    return `${m}:${String(s).padStart(2, '0')}`;
  });

  ngOnInit(): void {
    this.refresh();
    this.timer = setInterval(() => this.now.set(Date.now()), 1000);
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  refresh(): void {
    this.error.set(null);
    this.api.mine().subscribe({
      next: (r) => { this.requests.set(r); this.loading.set(false); },
      error: (e) => { this.error.set(errorMessage(e)); this.loading.set(false); },
    });
    this.api.telegramLinkStatus().subscribe({ next: (l) => this.link.set(l), error: () => this.link.set(null) });
    this.api.notifications().subscribe({
      next: (n) => { this.notifications.set(n); this.notificationsError.set(null); },
      error: (e) => this.notificationsError.set(errorMessage(e)),
    });
  }

  generateCode(): void {
    this.api.newTelegramLinkCode().subscribe({
      next: (c) => { this.linkCode.set(c); this.toast.info('Code de liaison généré', 'Envoyez-le au bot Telegram'); },
      error: (e) => this.toast.error('Impossible de générer le code', errorMessage(e)),
    });
  }

  copyCode(): void {
    const c = this.linkCode();
    if (c) navigator.clipboard?.writeText(`/lier ${c.code}`).then(() => this.toast.success('Commande copiée', `/lier ${c.code}`));
  }

  unlink(): void {
    this.api.unlinkTelegram().subscribe(() => {
      this.linkCode.set(null);
      this.toast.info('Compte Telegram dissocié');
      this.refresh();
    });
  }

  markRead(n: AppNotification): void {
    if (n.readAt) return;
    this.api.markRead(n.id).subscribe((updated) => {
      this.notifications.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
      this.notifCenter.sync();
    });
  }

  markAllRead(): void {
    const ids = this.notifications().filter((n) => !n.readAt).map((n) => this.api.markRead(n.id));
    if (ids.length) forkJoin(ids).subscribe(() => { this.refresh(); this.notifCenter.sync(); });
  }
}
