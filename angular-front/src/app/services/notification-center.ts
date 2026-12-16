import { Injectable, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { AuthService } from './auth';
import { CreditApi } from './credit';
import { Toast, ToastService } from './toast';
import { AppNotification, CreditRequest } from '../model/credit.model';

export type NotifFilter = 'ALL' | 'UNREAD' | 'CREDIT' | 'BANK' | 'ALERT';

export interface CenterNotification {
  id: string;
  serverId?: number;
  source: 'KAFKA' | 'CONSEILLER' | 'APP';
  category: 'CREDIT' | 'BANK' | 'ALERT';
  kind: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  link?: string;
  reference?: string;
}

const MAX_LOCAL = 50;

/**
 * Centre unifié de notifications et alertes :
 * - Synchronise les notifications Kafka (client) et les demandes en attente (conseiller)
 * - Enregistre automatiquement les alertes applicatives (banque, crédits, erreurs)
 * - Gère lecture, filtrage, suppression et rafraîchissement périodique
 */
@Injectable({ providedIn: 'root' })
export class NotificationCenterService {
  private auth = inject(AuthService);
  private creditApi = inject(CreditApi);
  private toast = inject(ToastService);

  readonly drawerOpen = signal(false);
  readonly filter = signal<NotifFilter>('ALL');
  readonly syncing = signal(false);

  private kafkaItems = signal<CenterNotification[]>([]);
  private advisorItems = signal<CenterNotification[]>([]);
  private localItems = signal<CenterNotification[]>([]);
  private readAdvisorRefs = signal<Set<string>>(new Set());

  private seenKafkaIds = new Set<number>();
  private seenAdvisorRefs = new Set<string>();
  private initializedKafka = false;
  private initializedAdvisor = false;
  private pollTimer?: ReturnType<typeof setInterval>;

  readonly all = computed<CenterNotification[]>(() => {
    const readRefs = this.readAdvisorRefs();
    const advisor = this.advisorItems().map((a) => ({
      ...a,
      read: a.reference ? readRefs.has(a.reference) : a.read,
    }));
    return [...this.kafkaItems(), ...advisor, ...this.localItems()].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  });

  readonly unreadCount = computed(() => this.all().filter((n) => !n.read).length);

  readonly filtered = computed<CenterNotification[]>(() => {
    const f = this.filter();
    const list = this.all();
    if (f === 'ALL') return list;
    if (f === 'UNREAD') return list.filter((n) => !n.read);
    return list.filter((n) => n.category === f);
  });

  constructor() {
    this.loadLocal();
    this.toast.onPush((t) => this.recordFromToast(t));
  }

  start(): void {
    this.loadLocal();
    this.sync();
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => this.sync(), 15000);
  }

  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }

  toggleDrawer(): void {
    const next = !this.drawerOpen();
    this.drawerOpen.set(next);
    if (next) this.sync();
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  countFor(f: NotifFilter): number {
    const list = this.all();
    if (f === 'ALL') return list.length;
    if (f === 'UNREAD') return list.filter((n) => !n.read).length;
    return list.filter((n) => n.category === f).length;
  }

  sync(): void {
    if (this.auth.isClient) {
      this.syncClientKafka();
    }
    if (this.auth.isAdvisor) {
      this.syncAdvisorPending();
    }
  }

  private syncClientKafka(): void {
    this.syncing.set(true);
    this.creditApi.notifications().subscribe({
      next: (list: AppNotification[]) => {
        const mapped = list.map<CenterNotification>((n) => ({
          id: `kafka-${n.id}`,
          serverId: n.id,
          source: 'KAFKA',
          category: 'CREDIT',
          kind: n.decision === 'ACCEPTEE' ? 'success' : 'error',
          title: n.title,
          message: n.message,
          createdAt: n.createdAt,
          read: Boolean(n.readAt),
          link: '/credit/mine',
          reference: n.reference,
        }));

        if (this.initializedKafka) {
          for (const n of list) {
            if (!this.seenKafkaIds.has(n.id) && !n.readAt) {
              if (n.decision === 'ACCEPTEE') {
                this.toast.success(n.title, n.message, { record: false });
              } else {
                this.toast.error(n.title, n.message, { record: false });
              }
            }
          }
        }
        this.seenKafkaIds = new Set(list.map((n) => n.id));
        this.initializedKafka = true;
        this.kafkaItems.set(mapped);
        this.syncing.set(false);
      },
      error: () => this.syncing.set(false),
    });
  }

  private syncAdvisorPending(): void {
    this.syncing.set(true);
    this.creditApi.search('EN_ATTENTE').subscribe({
      next: (reqs: CreditRequest[]) => {
        const mapped = reqs.map<CenterNotification>((r) => ({
          id: `advisor-${r.reference}`,
          source: 'CONSEILLER',
          category: 'CREDIT',
          kind: 'warning',
          title: `Demande en attente · ${r.reference}`,
          message: `${r.customerUsername} — ${Number(r.amount).toLocaleString('fr-FR')} MAD sur ${r.durationMonths} mois (${r.channel === 'TELEGRAM' ? 'Telegram' : 'Web'}).`,
          createdAt: r.createdAt,
          read: this.readAdvisorRefs().has(r.reference),
          link: '/advisor/requests',
          reference: r.reference,
        }));

        if (this.initializedAdvisor) {
          for (const r of reqs) {
            if (!this.seenAdvisorRefs.has(r.reference)) {
              this.toast.info(
                'Nouvelle demande de crédit',
                `${r.reference} (${r.customerUsername}, ${r.channel === 'TELEGRAM' ? 'Telegram' : 'Web'})`,
                { record: false }
              );
            }
          }
        }
        this.seenAdvisorRefs = new Set(reqs.map((r) => r.reference));
        this.initializedAdvisor = true;
        this.advisorItems.set(mapped);
        this.syncing.set(false);
      },
      error: () => this.syncing.set(false),
    });
  }

  private recordFromToast(t: Toast): void {
    const category: CenterNotification['category'] =
      t.category ?? (t.kind === 'error' || t.kind === 'warning' ? 'ALERT' : 'BANK');
    const item: CenterNotification = {
      id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      source: 'APP',
      category,
      kind: t.kind,
      title: t.title,
      message: t.message || '',
      createdAt: new Date().toISOString(),
      read: false,
      link: t.link,
    };
    this.localItems.update((list) => [item, ...list].slice(0, MAX_LOCAL));
    this.saveLocal();
  }

  markRead(item: CenterNotification): void {
    if (item.read) return;
    if (item.source === 'KAFKA' && item.serverId !== undefined) {
      this.creditApi.markRead(item.serverId).subscribe(() => {
        this.kafkaItems.update((list) =>
          list.map((x) => (x.id === item.id ? { ...x, read: true } : x))
        );
      });
    } else if (item.source === 'CONSEILLER' && item.reference) {
      this.readAdvisorRefs.update((set) => new Set(set).add(item.reference!));
      this.saveAdvisorRead();
    } else {
      this.localItems.update((list) =>
        list.map((x) => (x.id === item.id ? { ...x, read: true } : x))
      );
      this.saveLocal();
    }
  }

  markAllRead(): void {
    const kafkaUnread = this.kafkaItems().filter((n) => !n.read && n.serverId !== undefined);
    if (kafkaUnread.length) {
      forkJoin(kafkaUnread.map((n) => this.creditApi.markRead(n.serverId!))).subscribe(() => {
        this.kafkaItems.update((list) => list.map((x) => ({ ...x, read: true })));
      });
    }
    if (this.advisorItems().length) {
      this.readAdvisorRefs.update((set) => {
        const next = new Set(set);
        for (const a of this.advisorItems()) {
          if (a.reference) next.add(a.reference);
        }
        return next;
      });
      this.saveAdvisorRead();
    }
    this.localItems.update((list) => list.map((x) => ({ ...x, read: true })));
    this.saveLocal();
  }

  removeLocal(item: CenterNotification): void {
    if (item.source !== 'APP') return;
    this.localItems.update((list) => list.filter((x) => x.id !== item.id));
    this.saveLocal();
  }

  clearLocal(): void {
    this.localItems.set([]);
    this.saveLocal();
  }

  private storageKey(): string {
    return `ebank_notifs_${this.auth.username || 'guest'}`;
  }

  private advisorReadKey(): string {
    return `ebank_advisor_read_${this.auth.username || 'guest'}`;
  }

  private loadLocal(): void {
    try {
      const raw = localStorage.getItem(this.storageKey());
      this.localItems.set(raw ? JSON.parse(raw) : []);
      const rawAdv = localStorage.getItem(this.advisorReadKey());
      this.readAdvisorRefs.set(new Set(rawAdv ? JSON.parse(rawAdv) : []));
    } catch {
      this.localItems.set([]);
      this.readAdvisorRefs.set(new Set());
    }
  }

  private saveLocal(): void {
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(this.localItems()));
    } catch {}
  }

  private saveAdvisorRead(): void {
    try {
      localStorage.setItem(this.advisorReadKey(), JSON.stringify([...this.readAdvisorRefs()]));
    } catch {}
  }
}
