import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Account, AccountOperation, Customer } from '../model/account.model';
import { LoadingService } from '../services/loading';
import { ToastService } from '../services/toast';

import { API_BASE } from '../config';
@Component({
  selector: 'app-accounts',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './accounts.html',
  styleUrl: './accounts.css',
})
export class Accounts implements OnInit {
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);
  public loadService = inject(LoadingService);
  private toast = inject(ToastService);

  accounts = signal<Account[]>([]);
  customers = signal<Customer[]>([]);
  operations = signal<AccountOperation[]>([]);
  historyAccount = signal<Account | null>(null);
  searchTerm = signal<string>('');
  typeFilter = signal<string>('ALL');
  customerFilter = signal<number | null>(null);

  errorMessage = signal<string>('');
  successMessage = signal<string>('');

  // Formulaire nouveau compte
  newAccountBalance: number = 5000;
  newAccountType: string = 'CURRENT-ACCOUNT';
  newAccountCustomerId: number = 1;

  // Formulaire opération bancaire (Dépôt / Retrait / Virement)
  operationType: 'CREDIT' | 'DEBIT' | 'TRANSFER' = 'CREDIT';
  selectedAccountId: string = '';
  destinationAccountId: string = '';
  operationAmount: number = 500;

  // Formulaire rapide inline (+ / - directement sur la ligne du tableau)
  quickOpAccountId = signal<string | null>(null);
  quickOpType = signal<'CREDIT' | 'DEBIT'>('CREDIT');
  quickOpAmount: number = 500;

  // Pagination & Copie UUID
  copiedAccountId = signal<string | null>(null);
  currentPage = signal<number>(1);
  pageSize = signal<number>(5);

  filteredAccounts = computed(() => {
    const term = this.searchTerm().toLowerCase().trim();
    const type = this.typeFilter();
    const custId = this.customerFilter();

    return this.accounts().filter((acc) => {
      if (type !== 'ALL' && acc.type !== type) return false;
      if (custId !== null && acc.customerId !== custId) return false;
      if (!term) return true;
      return (
        (acc.id && acc.id.toLowerCase().includes(term)) ||
        (acc.customer?.name &&
          acc.customer.name.toLowerCase().includes(term)) ||
        String(acc.customerId).includes(term)
      );
    });
  });

  totalPages = computed(() => {
    const total = this.filteredAccounts().length;
    return Math.max(1, Math.ceil(total / this.pageSize()));
  });

  pageNumbers = computed(() =>
    Array.from({ length: this.totalPages() }, (_, i) => i + 1)
  );

  paginatedAccounts = computed(() => {
    const list = this.filteredAccounts();
    const size = this.pageSize();
    const page = Math.min(this.currentPage(), this.totalPages());
    const start = (page - 1) * size;
    return list.slice(start, start + size);
  });

  ngOnInit(): void {
    this.route.queryParamMap.subscribe((params) => {
      const cid = params.get('customerId');
      this.customerFilter.set(cid ? Number(cid) : null);
    });
    this.loadData();
  }

  loadData(): void {
    this.errorMessage.set('');
    this.http
      .get<Account[]>(`${API_BASE}/EBANK-SERVICE/accounts`)
      .subscribe({
        next: (data) => {
          this.accounts.set(data);
          if (!this.selectedAccountId && data.length > 0 && data[0].id) {
            this.selectedAccountId = data[0].id;
          }
          if (!this.destinationAccountId && data.length > 1 && data[1].id) {
            this.destinationAccountId = data[1].id;
          }
          const currentHist = this.historyAccount();
          if (currentHist) {
            const refreshed = data.find((a) => a.id === currentHist.id);
            if (refreshed) {
              this.viewOperations(refreshed);
            }
          }
        },
        error: (err) =>
          this.errorMessage.set(
            err.message || 'Erreur lors du chargement des comptes.'
          ),
      });

    this.http
      .get<Customer[]>(`${API_BASE}/CUSTOMER-SERVICE/customers`)
      .subscribe({
        next: (custs) => {
          this.customers.set(custs);
          if (custs.length > 0 && custs[0].id) {
            this.newAccountCustomerId = custs[0].id;
          }
        },
      });
  }

  createAccount(): void {
    this.errorMessage.set('');
    this.successMessage.set('');

    const payload: Account = {
      balance: Number(this.newAccountBalance),
      type: this.newAccountType,
      customerId: Number(this.newAccountCustomerId),
    };

    this.http
      .post<Account>(`${API_BASE}/EBANK-SERVICE/accounts`, payload)
      .subscribe({
        next: (saved) => {
          const msg = `Nouveau compte créé avec succès (${saved.id?.substring(0, 8)}...) !`;
          this.successMessage.set(msg);
          this.toast.success('Nouveau compte ouvert', msg, { category: 'BANK', link: '/accounts' });
          this.loadData();
        },
        error: (err) => {
          const msg = err.error?.message || err.message || 'Impossible de créer le compte.';
          this.errorMessage.set(msg);
          this.toast.error('Erreur ouverture de compte', msg, { category: 'ALERT', link: '/accounts' });
        },
      });
  }

  executeOperation(): void {
    if (!this.selectedAccountId || this.operationAmount <= 0) return;
    this.errorMessage.set('');
    this.successMessage.set('');

    if (this.operationType === 'CREDIT') {
      this.http
        .post<Account>(
          `${API_BASE}/EBANK-SERVICE/accounts/${this.selectedAccountId}/credit`,
          { amount: Number(this.operationAmount) }
        )
        .subscribe({
          next: (updated) => {
            const msg = `Dépôt de ${this.operationAmount} MAD effectué. Nouveau solde : ${updated.balance?.toFixed(2)} MAD`;
            this.successMessage.set(msg);
            this.toast.success('Dépôt effectué', msg, { category: 'BANK', link: '/accounts' });
            this.loadData();
          },
          error: (err) => {
            const msg = err.error?.message || err.message || 'Erreur lors du dépôt.';
            this.errorMessage.set(msg);
            this.toast.error('Échec du dépôt', msg, { category: 'ALERT', link: '/accounts' });
          },
        });
    } else if (this.operationType === 'DEBIT') {
      this.http
        .post<Account>(
          `${API_BASE}/EBANK-SERVICE/accounts/${this.selectedAccountId}/debit`,
          { amount: Number(this.operationAmount) }
        )
        .subscribe({
          next: (updated) => {
            const msg = `Retrait de ${this.operationAmount} MAD effectué. Nouveau solde : ${updated.balance?.toFixed(2)} MAD`;
            this.successMessage.set(msg);
            this.toast.success('Retrait effectué', msg, { category: 'BANK', link: '/accounts' });
            this.loadData();
          },
          error: (err) => {
            const msg = err.error?.message || err.message || 'Solde insuffisant ou erreur lors du retrait.';
            this.errorMessage.set(msg);
            this.toast.error('Échec du retrait', msg, { category: 'ALERT', link: '/accounts' });
          },
        });
    } else if (this.operationType === 'TRANSFER') {
      if (
        !this.destinationAccountId ||
        this.selectedAccountId === this.destinationAccountId
      ) {
        this.errorMessage.set(
          'Veuillez sélectionner deux comptes différents pour le virement.'
        );
        return;
      }
      this.http
        .post(`${API_BASE}/EBANK-SERVICE/accounts/transfer`, {
          sourceAccountId: this.selectedAccountId,
          destinationAccountId: this.destinationAccountId,
          amount: Number(this.operationAmount),
        })
        .subscribe({
          next: () => {
            const msg = `Virement de ${this.operationAmount} MAD effectué avec succès !`;
            this.successMessage.set(msg);
            this.toast.success('Virement effectué', msg, { category: 'BANK', link: '/accounts' });
            this.loadData();
          },
          error: (err) => {
            const msg = err.error?.message || err.message || 'Erreur lors du virement.';
            this.errorMessage.set(msg);
            this.toast.error('Échec du virement', msg, { category: 'ALERT', link: '/accounts' });
          },
        });
    }
  }

  selectForOperation(accountId: string | undefined, op: 'CREDIT' | 'DEBIT' | 'TRANSFER'): void {
    if (!accountId) return;
    this.selectedAccountId = accountId;
    this.operationType = op;
    if (op === 'CREDIT' || op === 'DEBIT') {
      if (this.quickOpAccountId() === accountId && this.quickOpType() === op) {
        this.quickOpAccountId.set(null);
      } else {
        this.quickOpAccountId.set(accountId);
        this.quickOpType.set(op);
        this.quickOpAmount = 500;
      }
    }
  }

  cancelQuickOperation(): void {
    this.quickOpAccountId.set(null);
  }

  submitQuickOperation(acc: Account): void {
    const accountId = acc.id;
    if (!accountId || this.quickOpAmount <= 0) return;
    this.errorMessage.set('');
    this.successMessage.set('');

    const op = this.quickOpType();
    const endpoint = op === 'CREDIT' ? 'credit' : 'debit';
    const label = op === 'CREDIT' ? 'Dépôt' : 'Retrait';

    this.http
      .post<Account>(
        `${API_BASE}/EBANK-SERVICE/accounts/${accountId}/${endpoint}`,
        { amount: Number(this.quickOpAmount) }
      )
      .subscribe({
        next: (updated) => {
          const msg = `${label} rapide de ${this.quickOpAmount} MAD effectué sur le compte ${accountId.substring(0, 8)}... (Nouveau solde : ${updated.balance?.toFixed(2)} MAD)`;
          this.successMessage.set(msg);
          this.toast.success(`${label} rapide effectué`, msg, { category: 'BANK', link: '/accounts' });
          this.quickOpAccountId.set(null);
          this.loadData();
        },
        error: (err) => {
          const msg = err.error?.message || err.message || `Erreur lors du ${label.toLowerCase()} (vérifiez le solde ou redémarrez ebank-service).`;
          this.errorMessage.set(msg);
          this.toast.error(`Échec du ${label.toLowerCase()}`, msg, { category: 'ALERT', link: '/accounts' });
        },
      });
  }

  viewOperations(acc: Account): void {
    if (!acc.id) return;
    this.historyAccount.set(acc);
    this.http
      .get<AccountOperation[]>(
        `${API_BASE}/EBANK-SERVICE/accounts/${acc.id}/operations`
      )
      .subscribe({
        next: (ops) => this.operations.set(ops),
        error: () => this.operations.set([]),
      });
  }

  exportAccountsCsv(): void {
    const rows = this.filteredAccounts();
    const lines = [
      'ID,Client,CustomerId,Type,Solde (MAD),Date Creation',
      ...rows.map(
        (a) =>
          `"${a.id ?? ''}","${(a.customer?.name ?? '').replace(/"/g, '""')}",${a.customerId ?? ''},"${a.type ?? ''}",${a.balance?.toFixed(2) ?? '0.00'},"${a.createdAt ?? ''}"`
      ),
    ];
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.style.display = 'none';
    link.href = url;
    link.download = 'comptes_ebank.csv';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    }, 2000);
  }

  printStatement(): void {
    window.print();
  }

  deleteAccount(acc: Account): void {
    const accountId = acc.id;
    if (!accountId) return;
    this.errorMessage.set('');
    this.successMessage.set('');

    this.http
      .delete(`${API_BASE}/EBANK-SERVICE/accounts/${accountId}`)
      .subscribe({
        next: () => {
          this.accounts.update((list) => list.filter((a) => a.id !== accountId));
          const msg = `Compte ${accountId.substring(0, 8)}... supprimé.`;
          this.successMessage.set(msg);
          this.toast.warning('Compte supprimé', msg, { category: 'BANK', link: '/accounts' });
        },
        error: (err) => {
          const msg = err.message || 'Erreur lors de la suppression du compte.';
          this.errorMessage.set(msg);
          this.toast.error('Erreur suppression compte', msg, { category: 'ALERT', link: '/accounts' });
        },
      });
  }

  clearCustomerFilter(): void {
    this.customerFilter.set(null);
    this.currentPage.set(1);
  }

  copyUuid(id: string | undefined): void {
    if (!id) return;
    navigator.clipboard.writeText(id);
    this.copiedAccountId.set(id);
    setTimeout(() => {
      if (this.copiedAccountId() === id) {
        this.copiedAccountId.set(null);
      }
    }, 1500);
  }

  changePageSize(size: number): void {
    this.pageSize.set(Number(size));
    this.currentPage.set(1);
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.currentPage.set(page);
    }
  }
}
