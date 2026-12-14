import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { CreditApi } from '../services/credit';
import { CreditRequest, CreditStats, STATUS_LABELS, errorMessage } from '../model/credit.model';
import { DonutChart, DonutSegment } from '../shared/donut-chart';
import { BarDatum, BarSeries, StackedBars } from '../shared/stacked-bars';
import { CountUp } from '../shared/count-up';

type Preset = '7' | '30' | '90' | 'all' | 'custom';

/** Tableau de bord conseiller : compteurs, délai moyen, répartition et dépôts par jour et par canal. */
@Component({
  selector: 'app-advisor-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, DonutChart, StackedBars, CountUp],
  templateUrl: './advisor-dashboard.html',
})
export class AdvisorDashboard implements OnInit {
  private api = inject(CreditApi);

  stats = signal<CreditStats | null>(null);
  requests = signal<CreditRequest[]>([]);
  loading = signal(true);
  error = signal<string | null>(null);
  preset = signal<Preset>('30');
  from = '';
  to = '';
  readonly labels = STATUS_LABELS;

  readonly presets: { key: Preset; label: string }[] = [
    { key: '7', label: '7 jours' },
    { key: '30', label: '30 jours' },
    { key: '90', label: '90 jours' },
    { key: 'all', label: 'Tout' },
    { key: 'custom', label: 'Personnalisé' },
  ];

  readonly series: BarSeries[] = [
    { key: 'ANGULAR', label: 'Application web', color: 'var(--viz-series-1)' },
    { key: 'TELEGRAM', label: 'Telegram (MCP)', color: 'var(--viz-series-2)' },
  ];

  averageDelay = computed(() => splitDuration(this.stats()?.averageDecisionDelaySeconds));

  acceptanceRate = computed(() => {
    const s = this.stats();
    const done = (s?.accepted ?? 0) + (s?.refused ?? 0);
    return done ? Math.round(((s?.accepted ?? 0) / done) * 100) : null;
  });

  totalAmount = computed(() => this.requests().reduce((sum, r) => sum + Number(r.amount || 0), 0));

  segments = computed<DonutSegment[]>(() => {
    const s = this.stats();
    return [
      { label: 'En attente', value: s?.pending ?? 0, color: 'var(--status-warning)', icon: 'bi-hourglass-split' },
      { label: 'Acceptées', value: s?.accepted ?? 0, color: 'var(--status-good)', icon: 'bi-check-circle' },
      { label: 'Refusées', value: s?.refused ?? 0, color: 'var(--status-critical)', icon: 'bi-x-circle' },
    ];
  });

  daily = computed<BarDatum[]>(() => {
    const reqs = this.requests();
    const { start, end } = this.range(reqs);
    const days: BarDatum[] = [];
    const index = new Map<string, BarDatum>();
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const key = isoDay(d);
      const datum: BarDatum = { label: d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }), values: { ANGULAR: 0, TELEGRAM: 0 } };
      index.set(key, datum);
      days.push(datum);
    }
    for (const r of reqs) {
      const datum = index.get(isoDay(new Date(r.createdAt)));
      if (datum) datum.values[r.channel] = (datum.values[r.channel] || 0) + 1;
    }
    return days;
  });

  recent = computed(() => this.requests().slice(0, 6));

  ngOnInit(): void {
    this.applyPreset('30');
  }

  applyPreset(p: Preset): void {
    this.preset.set(p);
    if (p === 'custom') return;
    if (p === 'all') {
      this.from = '';
      this.to = '';
    } else {
      const to = new Date();
      const from = new Date();
      from.setDate(to.getDate() - (Number(p) - 1));
      this.from = isoDay(from);
      this.to = isoDay(to);
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({ stats: this.api.stats(this.from, this.to), list: this.api.search('', this.from, this.to) }).subscribe({
      next: ({ stats, list }) => {
        this.stats.set(stats);
        this.requests.set(list);
        this.loading.set(false);
      },
      error: (e) => {
        this.error.set(errorMessage(e));
        this.loading.set(false);
      },
    });
  }

  private range(reqs: CreditRequest[]): { start: Date; end: Date } {
    const end = this.to ? new Date(this.to + 'T00:00:00') : new Date();
    let start: Date;
    if (this.from) {
      start = new Date(this.from + 'T00:00:00');
    } else {
      const oldest = reqs.length ? new Date(Math.min(...reqs.map((r) => +new Date(r.createdAt)))) : new Date();
      start = new Date(oldest);
      const minStart = new Date(end);
      minStart.setDate(end.getDate() - 13);
      if (start > minStart) start = minStart;
    }
    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
    return { start, end };
  }
}

function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function splitDuration(seconds?: number | null): { value: string; unit: string } {
  if (seconds === null || seconds === undefined) return { value: '—', unit: '' };
  if (seconds >= 86400) return { value: (seconds / 86400).toFixed(1).replace('.', ','), unit: 'jours' };
  if (seconds >= 3600) return { value: (seconds / 3600).toFixed(1).replace('.', ','), unit: 'heures' };
  if (seconds >= 60) return { value: String(Math.round(seconds / 60)), unit: 'min' };
  return { value: String(Math.round(seconds)), unit: 's' };
}

/** Conservé pour compatibilité (utilisé ailleurs). */
export function formatDuration(seconds?: number | null): string {
  const d = splitDuration(seconds);
  return d.unit ? `${d.value} ${d.unit}` : d.value;
}
