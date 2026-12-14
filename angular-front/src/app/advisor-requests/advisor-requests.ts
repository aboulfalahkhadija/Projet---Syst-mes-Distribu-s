import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CreditApi } from '../services/credit';
import { ToastService } from '../services/toast';
import { CreditRequest, CreditStatus, STATUS_LABELS, errorMessage } from '../model/credit.model';
import { INDICATIVE_RATE } from '../credit-new/credit-new';

/** Interface conseiller : consultation, recherche et traitement (accepter / refuser avec motif). */
@Component({
  selector: 'app-advisor-requests',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './advisor-requests.html',
  styleUrl: './advisor-requests.css',
})
export class AdvisorRequests implements OnInit {
  private api = inject(CreditApi);
  private toast = inject(ToastService);

  all = signal<CreditRequest[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);
  selected = signal<CreditRequest | null>(null);
  status = signal<CreditStatus | ''>('EN_ATTENTE');
  query = signal('');
  from = '';
  to = '';
  reason = '';
  saving = signal(false);

  readonly labels = STATUS_LABELS;
  readonly statuses: { key: CreditStatus | ''; label: string }[] = [
    { key: 'EN_ATTENTE', label: 'En attente' },
    { key: 'ACCEPTEE', label: 'Acceptées' },
    { key: 'REFUSEE', label: 'Refusées' },
    { key: '', label: 'Toutes' },
  ];
  readonly reasonTemplates = [
    'Dossier complet, capacité de remboursement suffisante',
    'Revenus stables et taux d’endettement maîtrisé',
    'Taux d’endettement trop élevé',
    'Justificatifs de revenus insuffisants',
  ];

  requests = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.status() ? this.all().filter((r) => r.status === this.status()) : this.all();
    return q ? list.filter((r) => r.reference.toLowerCase().includes(q) || r.customerUsername.toLowerCase().includes(q)) : list;
  });
  count = (s: CreditStatus | '') => (s ? this.all().filter((r) => r.status === s).length : this.all().length);

  monthly = computed(() => {
    const r = this.selected();
    if (!r) return 0;
    const i = INDICATIVE_RATE / 12;
    return (Number(r.amount) * i) / (1 - Math.pow(1 + i, -r.durationMonths));
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.search('', this.from, this.to).subscribe({
      next: (r) => { this.all.set(r); this.loading.set(false); },
      error: (e) => { this.error.set(errorMessage(e)); this.loading.set(false); },
    });
  }

  open(r: CreditRequest): void {
    this.selected.set(r);
    this.reason = '';
  }

  close(): void {
    this.selected.set(null);
  }

  decide(decision: 'ACCEPTEE' | 'REFUSEE'): void {
    const r = this.selected();
    if (!r || !this.reason.trim()) return;
    this.saving.set(true);
    this.api.decide(r.reference, decision, this.reason.trim()).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.selected.set(null);
        this.all.update((list) => list.map((x) => (x.reference === updated.reference ? updated : x)));
        if (decision === 'ACCEPTEE') this.toast.success('Demande acceptée', `${updated.reference} — le client est notifié via Kafka`);
        else this.toast.info('Demande refusée', `${updated.reference} — le client est notifié via Kafka`);
      },
      error: (e) => {
        this.saving.set(false);
        this.toast.error('Décision impossible', errorMessage(e));
      },
    });
  }

  replay(r: CreditRequest, event: Event): void {
    event.stopPropagation();
    this.api.replayDecisionEvent(r.reference).subscribe({
      next: (res) => this.toast.info('Événement Kafka rejoué', `eventId ${res.eventId.slice(0, 8)}… : aucun doublon attendu`),
      error: (e) => this.toast.error('Rejeu impossible', errorMessage(e)),
    });
  }
}
