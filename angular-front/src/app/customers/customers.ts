import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Account, Customer } from '../model/account.model';
import { LoadingService } from '../services/loading';
import { ToastService } from '../services/toast';

import { API_BASE } from '../config';
@Component({
  selector: 'app-customers',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './customers.html',
  styleUrl: './customers.css',
})
export class Customers implements OnInit {
  private http = inject(HttpClient);
  public loadService = inject(LoadingService);
  private toast = inject(ToastService);

  customers = signal<Customer[]>([]);
  accounts = signal<Account[]>([]);
  searchTerm = signal<string>('');
  errorMessage = signal<string>('');
  successMessage = signal<string>('');

  editingCustomerId = signal<number | null>(null);
  editCustomerName: string = '';
  editCustomerEmail: string = '';

  newCustomerName: string = '';
  newCustomerEmail: string = '';

  filteredCustomers = computed(() => {
    const term = this.searchTerm().toLowerCase().trim();
    if (!term) return this.customers();
    return this.customers().filter(
      (c) =>
        (c.name && c.name.toLowerCase().includes(term)) ||
        (c.email && c.email.toLowerCase().includes(term)) ||
        String(c.id).includes(term)
    );
  });

  ngOnInit(): void {
    this.loadCustomers();
  }

  loadCustomers(): void {
    this.errorMessage.set('');
    this.http
      .get<Customer[]>(`${API_BASE}/CUSTOMER-SERVICE/customers`)
      .subscribe({
        next: (data) => this.customers.set(data),
        error: (err) =>
          this.errorMessage.set(
            err.message || 'Impossible de charger la liste des clients.'
          ),
      });

    this.http
      .get<Account[]>(`${API_BASE}/EBANK-SERVICE/accounts`)
      .subscribe({
        next: (accs) => this.accounts.set(accs),
      });
  }

  getAccountCount(customerId: number | undefined): number {
    if (customerId === undefined) return 0;
    return this.accounts().filter((a) => a.customerId === customerId).length;
  }

  getTotalBalance(customerId: number | undefined): number {
    if (customerId === undefined) return 0;
    return this.accounts()
      .filter((a) => a.customerId === customerId)
      .reduce((sum, a) => sum + (a.balance || 0), 0);
  }

  startEdit(customer: Customer): void {
    if (!customer.id) return;
    this.editingCustomerId.set(customer.id);
    this.editCustomerName = customer.name || '';
    this.editCustomerEmail = customer.email || '';
    this.errorMessage.set('');
    this.successMessage.set('');
  }

  cancelEdit(): void {
    this.editingCustomerId.set(null);
    this.editCustomerName = '';
    this.editCustomerEmail = '';
  }

  addCustomer(): void {
    if (!this.newCustomerName.trim() || !this.newCustomerEmail.trim()) return;
    this.errorMessage.set('');
    this.successMessage.set('');

    const payload: Customer = {
      name: this.newCustomerName.trim(),
      email: this.newCustomerEmail.trim(),
    };

    this.http
      .post<Customer>(
        `${API_BASE}/CUSTOMER-SERVICE/customers`,
        payload
      )
      .subscribe({
        next: (saved) => {
          this.customers.update((list) => [...list, saved]);
          this.newCustomerName = '';
          this.newCustomerEmail = '';
          const msg = `Client "${saved.name}" (ID: ${saved.id}) ajouté avec succès !`;
          this.successMessage.set(msg);
          this.toast.success('Nouveau client ajouté', msg, { category: 'BANK', link: '/customers' });
        },
        error: (err) => {
          const msg = err.message || "Erreur lors de l'ajout du client.";
          this.errorMessage.set(msg);
          this.toast.error('Erreur ajout client', msg, { category: 'ALERT', link: '/customers' });
        },
      });
  }

  submitEditCustomer(): void {
    const editId = this.editingCustomerId();
    if (
      editId === null ||
      !this.editCustomerName.trim() ||
      !this.editCustomerEmail.trim()
    ) {
      return;
    }
    this.errorMessage.set('');
    this.successMessage.set('');

    const payload: Customer = {
      id: editId,
      name: this.editCustomerName.trim(),
      email: this.editCustomerEmail.trim(),
    };

    this.http
      .post<Customer>(
        `${API_BASE}/CUSTOMER-SERVICE/customers`,
        payload
      )
      .subscribe({
        next: (saved) => {
          this.customers.update((list) =>
            list.map((c) => (c.id === editId ? saved : c))
          );
          const msg = `Client #${saved.id} ("${saved.name}") mis à jour avec succès !`;
          this.successMessage.set(msg);
          this.toast.info('Client modifié', msg, { category: 'BANK', link: '/customers' });
          this.cancelEdit();
        },
        error: (err) => {
          const msg = err.message || 'Erreur lors de la modification du client.';
          this.errorMessage.set(msg);
          this.toast.error('Erreur modification client', msg, { category: 'ALERT', link: '/customers' });
        },
      });
  }

  deleteCustomer(customer: Customer): void {
    if (!customer.id) return;
    this.errorMessage.set('');
    this.successMessage.set('');

    this.http
      .delete(`${API_BASE}/CUSTOMER-SERVICE/customers/${customer.id}`)
      .subscribe({
        next: () => {
          this.customers.update((list) =>
            list.filter((c) => c.id !== customer.id)
          );
          const msg = `Client #${customer.id} (${customer.name}) supprimé.`;
          this.successMessage.set(msg);
          this.toast.warning('Client supprimé', msg, { category: 'BANK', link: '/customers' });
        },
        error: (err) => {
          const msg = err.message || 'Erreur lors de la suppression du client.';
          this.errorMessage.set(msg);
          this.toast.error('Erreur suppression client', msg, { category: 'ALERT', link: '/customers' });
        },
      });
  }

  exportCsv(): void {
    const rows = this.filteredCustomers();
    const lines = [
      'ID,Nom,Email,Nombre Comptes,Solde Total (MAD)',
      ...rows.map(
        (c) =>
          `${c.id ?? ''},"${(c.name ?? '').replace(/"/g, '""')}","${(c.email ?? '').replace(/"/g, '""')}",${this.getAccountCount(c.id)},${this.getTotalBalance(c.id).toFixed(2)}`
      ),
    ];
    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = 'clients_ebank.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    }, 2000);
  }
}
