import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './services/auth';
import { ThemeService } from './services/theme';
import { ToastService } from './services/toast';
import { CenterNotification, NotifFilter, NotificationCenterService } from './services/notification-center';
import { TelegramModal } from './telegram-modal/telegram-modal';

interface NavItem { label: string; icon: string; link: string; badge?: () => number; }
interface NavSection { title: string; items: NavItem[]; }

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DatePipe, TelegramModal],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit, OnDestroy {
  protected auth = inject(AuthService);
  protected theme = inject(ThemeService);
  protected toasts = inject(ToastService);
  protected notifCenter = inject(NotificationCenterService);
  private router = inject(Router);

  pageTitle = signal('Vue d’ensemble');
  pageSection = signal('Banque');
  sidebarOpen = signal(false);
  sidebarCollapsed = signal(false);
  telegramModalOpen = signal(false);
  routeKey = signal(0);

  readonly notifFilters: { key: NotifFilter; label: string }[] = [
    { key: 'ALL', label: 'Toutes' },
    { key: 'UNREAD', label: 'Non lues' },
    { key: 'CREDIT', label: 'Crédits' },
    { key: 'BANK', label: 'Banque' },
    { key: 'ALERT', label: 'Alertes' },
  ];

  toggleSidebarCollapse(): void {
    this.sidebarCollapsed.update((v) => !v);
  }

  openNotification(item: CenterNotification): void {
    this.notifCenter.markRead(item);
    if (item.link) {
      this.notifCenter.closeDrawer();
      this.router.navigateByUrl(item.link);
    }
  }

  initials = computed(() => {
    const parts = this.auth.fullName.split(' ').filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || 'EB';
  });

  sections = computed<NavSection[]>(() => {
    const s: NavSection[] = [
      {
        title: '',
        items: [
          { label: 'Vue d’ensemble', icon: 'bi-grid-1x2', link: '/home' },
          { label: 'Clients', icon: 'bi-people', link: '/customers' },
          { label: 'Comptes & opérations', icon: 'bi-wallet2', link: '/accounts' },
          { label: 'Assistant IA', icon: 'bi-stars', link: '/bot' },
        ],
      },
    ];
    if (this.auth.isClient) {
      s.push({
        title: 'Mon crédit',
        items: [
          { label: 'Demander un crédit', icon: 'bi-cash-coin', link: '/credit/new' },
          { label: 'Mes demandes', icon: 'bi-folder2-open', link: '/credit/mine', badge: () => this.notifCenter.countFor('CREDIT') > 0 ? this.notifCenter.all().filter((n) => n.source === 'KAFKA' && !n.read).length : 0 },
        ],
      });
    }
    if (this.auth.isAdvisor) {
      s.push({
        title: 'Conseiller',
        items: [
          { label: 'Demandes à traiter', icon: 'bi-inboxes', link: '/advisor/requests', badge: () => this.notifCenter.all().filter((n) => n.source === 'CONSEILLER' && !n.read).length },
          { label: 'Tableau de bord', icon: 'bi-bar-chart-line', link: '/advisor/dashboard' },
        ],
      });
    }
    return s;
  });

  ngOnInit(): void {
    this.notifCenter.start();
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      let snap: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
      while (snap?.firstChild) snap = snap.firstChild;
      this.pageTitle.set(snap?.data['title'] ?? 'eBankBot');
      this.pageSection.set(snap?.data['section'] ?? 'Banque');
      this.sidebarOpen.set(false);
      this.routeKey.update((k) => k + 1);
      this.notifCenter.sync();
    });
  }

  ngOnDestroy(): void {
    this.notifCenter.stop();
  }
}
