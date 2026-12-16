import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CreditApi } from '../services/credit';
import { ToastService } from '../services/toast';
import { CreditRequest, errorMessage } from '../model/credit.model';
import { CountUp } from '../shared/count-up';

/** Taux annuel indicatif utilisé UNIQUEMENT pour la simulation affichée (pas d'impact sur la demande). */
export const INDICATIVE_RATE = 0.055;

/** Dépôt d'une demande de crédit : simulateur -> récapitulatif -> confirmation -> référence. */
@Component({
  selector: 'app-credit-new',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, CountUp],
  templateUrl: './credit-new.html',
  styleUrl: './credit-new.css',
})
export class CreditNew {
  private api = inject(CreditApi);
  private toast = inject(ToastService);

  readonly minAmount = 1000;
  readonly maxAmount = 2000000;
  readonly minMonths = 6;
  readonly maxMonths = 300;
  readonly ratePct = INDICATIVE_RATE * 100;
  readonly amountPresets = [20000, 50000, 150000, 500000];
  readonly durationPresets = [12, 24, 60, 120, 240];

  amount = signal<number>(50000);
  durationMonths = signal<number>(24);

  step = signal<1 | 2 | 3>(1);
  submitting = signal(false);
  error = signal<string | null>(null);
  created = signal<CreditRequest | null>(null);

  readonly steps = [
    { n: 1, label: 'Simulation' },
    { n: 2, label: 'Confirmation' },
    { n: 3, label: 'Référence' },
  ];

  formValid = computed(() => {
    const a = this.amount();
    const d = this.durationMonths();
    return a >= this.minAmount && a <= this.maxAmount && Number.isInteger(d) && d >= this.minMonths && d <= this.maxMonths;
  });

  monthly = computed(() => {
    const p = this.amount();
    const n = this.durationMonths();
    const r = INDICATIVE_RATE / 12;
    if (!p || !n) return 0;
    return (p * r) / (1 - Math.pow(1 + r, -n));
  });
  totalCost = computed(() => this.monthly() * this.durationMonths());
  interest = computed(() => Math.max(0, this.totalCost() - this.amount()));
  principalShare = computed(() => (this.totalCost() ? (this.amount() / this.totalCost()) * 100 : 100));
  amountPct = computed(() => this.logPct(this.amount()));
  durationLabel = computed(() => {
    const d = this.durationMonths();
    const y = Math.floor(d / 12);
    const m = d % 12;
    return [y ? `${y} an${y > 1 ? 's' : ''}` : '', m ? `${m} mois` : ''].filter(Boolean).join(' ');
  });

  /** Curseur logarithmique : précis pour les petits montants, rapide pour les grands. */
  get sliderValue(): number {
    return Math.round(this.amountPct() * 10);
  }
  set sliderValue(v: number) {
    const min = Math.log(this.minAmount);
    const max = Math.log(this.maxAmount);
    const raw = Math.exp(min + (v / 1000) * (max - min));
    const stepSize = raw < 20000 ? 500 : raw < 200000 ? 1000 : 10000;
    this.amount.set(Math.min(this.maxAmount, Math.max(this.minAmount, Math.round(raw / stepSize) * stepSize)));
  }

  private logPct(v: number): number {
    const min = Math.log(this.minAmount);
    const max = Math.log(this.maxAmount);
    return ((Math.log(Math.max(this.minAmount, v)) - min) / (max - min)) * 100;
  }

  setAmount(v: number | string): void {
    const n = Number(v);
    this.amount.set(Number.isFinite(n) ? n : 0);
  }

  setDuration(v: number | string): void {
    const n = Number(v);
    this.durationMonths.set(Number.isFinite(n) ? Math.round(n) : 0);
  }

  review(): void {
    this.error.set(null);
    if (this.formValid()) this.step.set(2);
  }

  back(): void {
    this.step.set(1);
  }

  confirm(): void {
    if (!this.formValid() || this.submitting()) return;
    this.submitting.set(true);
    this.error.set(null);
    this.api.submit(this.amount(), this.durationMonths()).subscribe({
      next: (r) => {
        this.created.set(r);
        this.step.set(3);
        this.submitting.set(false);
        this.toast.success('Demande de crédit déposée', `Référence ${r.reference} (${r.amount} MAD / ${r.durationMonths} mois)`, {
          category: 'CREDIT',
          link: '/credit/mine',
        });
      },
      error: (e) => {
        const msg = errorMessage(e);
        this.error.set(msg);
        this.submitting.set(false);
        this.toast.error('Échec du dépôt de crédit', msg, { category: 'ALERT', link: '/credit/new' });
      },
    });
  }

  copyReference(): void {
    const ref = this.created()?.reference;
    if (ref) navigator.clipboard?.writeText(ref).then(() => this.toast.info('Référence copiée'));
  }

  reset(): void {
    this.created.set(null);
    this.step.set(1);
  }
}
