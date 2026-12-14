import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Account, Customer } from '../model/account.model';
import { LoadingService } from '../services/loading';
import { AuthService } from '../services/auth';
import { CountUp } from '../shared/count-up';
import { DonutChart, DonutSegment } from '../shared/donut-chart';

import { API_BASE } from '../config';
export interface CustomerWealth {
  customerId: number;
  name: string;
  email: string;
  accountCount: number;
  totalBalance: number;
  percentage: number;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink, CountUp, DonutChart],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class Home implements OnInit {
  private http = inject(HttpClient);
  public loadService = inject(LoadingService);
  protected auth = inject(AuthService);
  loaded = signal(false);

  greeting = (() => { const h = new Date().getHours(); return h < 18 ? 'Bonjour' : 'Bonsoir'; })();
  today = new Date();

  typeSegments = computed<DonutSegment[]>(() => [
    { label: 'Comptes courants', value: this.currentAccountsCount(), color: 'var(--viz-series-1)', icon: 'bi-credit-card' },
    { label: "Comptes d'épargne", value: this.savingAccountsCount(), color: 'var(--viz-series-2)', icon: 'bi-piggy-bank' },
  ]);

  servicesUp = computed(() => [this.gatewayUp(), this.customerServiceUp(), this.ebankServiceUp(), this.ebankBotUp()].filter(Boolean).length);

  accounts = signal<Account[]>([]);
  customers = signal<Customer[]>([]);

  // Statut en direct des microservices
  gatewayUp = signal<boolean>(true);
  customerServiceUp = signal<boolean>(false);
  ebankServiceUp = signal<boolean>(false);
  ebankBotUp = signal<boolean>(false);

  totalBalance = computed(() =>
    this.accounts().reduce((sum, a) => sum + (a.balance || 0), 0)
  );

  savingAccountsCount = computed(
    () => this.accounts().filter((a) => a.type === 'SAVING-ACCOUNT').length
  );

  currentAccountsCount = computed(
    () => this.accounts().filter((a) => a.type !== 'SAVING-ACCOUNT').length
  );

  savingPercentage = computed(() => {
    const total = this.accounts().length;
    if (total === 0) return 0;
    return Math.round((this.savingAccountsCount() / total) * 100);
  });

  topAccounts = computed(() =>
    [...this.accounts()]
      .sort((a, b) => (b.balance || 0) - (a.balance || 0))
      .slice(0, 5)
  );

  customerWealthList = computed<CustomerWealth[]>(() => {
    const total = this.totalBalance();
    const custMap = new Map<number, CustomerWealth>();

    for (const c of this.customers()) {
      if (c.id !== undefined) {
        custMap.set(c.id, {
          customerId: c.id,
          name: c.name || `Client #${c.id}`,
          email: c.email || '',
          accountCount: 0,
          totalBalance: 0,
          percentage: 0,
        });
      }
    }

    for (const acc of this.accounts()) {
      const cid = acc.customerId || 0;
      const existing = custMap.get(cid) || {
        customerId: cid,
        name: acc.customer?.name || `Client #${cid}`,
        email: acc.customer?.email || '',
        accountCount: 0,
        totalBalance: 0,
        percentage: 0,
      };
      existing.accountCount += 1;
      existing.totalBalance += acc.balance || 0;
      custMap.set(cid, existing);
    }

    return Array.from(custMap.values())
      .map((item) => ({
        ...item,
        percentage:
          total > 0 ? Math.round((item.totalBalance / total) * 100) : 0,
      }))
      .sort((a, b) => b.totalBalance - a.totalBalance);
  });

  ngOnInit(): void {
    this.refreshStats();
  }

  refreshStats(): void {
    this.http
      .get<Account[]>(`${API_BASE}/EBANK-SERVICE/accounts`)
      .subscribe({
        next: (accs) => {
          this.accounts.set(accs);
          this.loaded.set(true);
          this.ebankServiceUp.set(true);
          this.gatewayUp.set(true);
        },
        error: () => { this.ebankServiceUp.set(false); this.loaded.set(true); },
      });

    this.http
      .get<Customer[]>(`${API_BASE}/CUSTOMER-SERVICE/customers`)
      .subscribe({
        next: (custs) => {
          this.customers.set(custs);
          this.customerServiceUp.set(true);
          this.gatewayUp.set(true);
        },
        error: () => this.customerServiceUp.set(false),
      });

    this.http
      .get(`${API_BASE}/EBANK-BOT/actuator/health`)
      .subscribe({
        next: () => this.ebankBotUp.set(true),
        error: () => {
          // Fallback test sur /chat si actuator n'est pas exposé
          this.http
            .get(`${API_BASE}/EBANK-BOT/chat?query= clients`, {
              responseType: 'text',
            })
            .subscribe({
              next: () => this.ebankBotUp.set(true),
              error: () => this.ebankBotUp.set(false),
            });
        },
      });
  }
}
