import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from './services/auth';
import { CreditApi } from './services/credit';
import { ThemeService } from './services/theme';
import { ToastService } from './services/toast';

interface NavItem { label: string; icon: string; link: string; badge?: () => number; }
interface NavSection { title: string; items: NavItem[]; }

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  protected auth = inject(AuthService);
  protected theme = inject(ThemeService);
  protected toasts = inject(ToastService);
  private creditApi = inject(CreditApi);
  private router = inject(Router);

  unread = signal<number>(0);
  pageTitle = signal('Vue d’ensemble');
  pageSection = signal('Banque');
  sidebarOpen = signal(false);
  sidebarCollapsed = signal(false);
  routeKey = signal(0);

  toggleSidebarCollapse(): void {
    this.sidebarCollapsed.update((v) => !v);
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
          { label: 'Mes demandes', icon: 'bi-folder2-open', link: '/credit/mine', badge: () => this.unread() },
        ],
      });
    }
    if (this.auth.isAdvisor) {
      s.push({
        title: 'Conseiller',
        items: [
          { label: 'Demandes à traiter', icon: 'bi-inboxes', link: '/advisor/requests' },
          { label: 'Tableau de bord', icon: 'bi-bar-chart-line', link: '/advisor/dashboard' },
        ],
      });
    }
    return s;
  });

  ngOnInit(): void {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      let snap: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
      while (snap?.firstChild) snap = snap.firstChild;
      this.pageTitle.set(snap?.data['title'] ?? 'eBankBot');
      this.pageSection.set(snap?.data['section'] ?? 'Banque');
      this.sidebarOpen.set(false);
      this.routeKey.update((k) => k + 1);
      if (this.auth.isClient) this.refreshUnread();
    });
  }

  refreshUnread(): void {
    this.creditApi.unreadCount().subscribe({ next: (r) => this.unread.set(r.unread), error: () => this.unread.set(0) });
  }
}
