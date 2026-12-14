import { Component, computed, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface DonutSegment {
  label: string;
  value: number;
  color: string; // variable CSS, ex. var(--status-good)
  icon: string;  // icône Bootstrap : l'état ne repose jamais sur la couleur seule
}

/** Anneau SVG avec légende directe (icône + libellé + valeur + %) et infobulle au survol. */
@Component({
  selector: 'eb-donut-chart',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="donut-wrap">
      <div class="donut" (mouseleave)="hover.set(null)">
        <svg viewBox="0 0 200 200" role="img" [attr.aria-label]="ariaLabel()">
          <circle cx="100" cy="100" [attr.r]="r" class="donut-track" />
          @for (a of arcs(); track a.label; let i = $index) {
            <circle cx="100" cy="100" [attr.r]="r" class="donut-arc" [class.dim]="hover() !== null && hover() !== i"
                    [attr.stroke]="a.color" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset"
                    [style.animation-delay.ms]="i * 120"
                    (mouseenter)="hover.set(i)" (focus)="hover.set(i)" (blur)="hover.set(null)" tabindex="0"
                    [attr.aria-label]="a.label + ' : ' + a.value + ' (' + a.pct + ' %)'" />
          }
        </svg>
        <div class="donut-center">
          @if (hover() !== null) {
            <div class="donut-value">{{ arcs()[hover()!].value }}</div>
            <div class="donut-caption">{{ arcs()[hover()!].label }} · {{ arcs()[hover()!].pct }} %</div>
          } @else {
            <div class="donut-value">{{ total() }}</div>
            <div class="donut-caption">{{ centerLabel() }}</div>
          }
        </div>
      </div>
      <ul class="donut-legend">
        @for (a of arcs(); track a.label; let i = $index) {
          <li (mouseenter)="hover.set(i)" (mouseleave)="hover.set(null)" [class.active]="hover() === i">
            <span class="legend-swatch" [style.background]="a.color"></span>
            <i class="bi {{ a.icon }}" aria-hidden="true"></i>
            <span class="flex-grow-1">{{ a.label }}</span>
            <strong class="tabular">{{ a.value }}</strong>
            <span class="pct tabular">{{ a.pct }} %</span>
          </li>
        }
      </ul>
    </div>
  `,
  styles: [`
    .donut-wrap { display: flex; align-items: center; gap: 1.5rem; flex-wrap: wrap; }
    .donut { position: relative; width: 190px; height: 190px; flex-shrink: 0; margin: 0 auto; }
    svg { width: 100%; height: 100%; transform: rotate(-90deg); }
    .donut-track { fill: none; stroke: var(--eb-surface-3); stroke-width: 22; }
    .donut-arc { fill: none; stroke-width: 22; cursor: pointer; transition: opacity .25s, stroke-width .25s;
                 animation: arc-in .9s var(--eb-ease) both; outline: none; }
    .donut-arc:hover, .donut-arc:focus { stroke-width: 26; }
    .donut-arc.dim { opacity: .35; }
    @keyframes arc-in { from { stroke-dasharray: 0 1000; } }
    .donut-center { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; pointer-events: none; }
    .donut-value { font-family: var(--eb-font-display); font-size: 2.2rem; font-weight: 700; line-height: 1; letter-spacing: -.03em; }
    .donut-caption { font-size: .78rem; color: var(--eb-muted); margin-top: .3rem; max-width: 120px; }
    .donut-legend { list-style: none; padding: 0; margin: 0; flex: 1; min-width: 200px; display: grid; gap: .35rem; }
    .donut-legend li { display: flex; align-items: center; gap: .6rem; padding: .55rem .7rem; border-radius: 12px; font-size: .9rem; color: var(--eb-text-2); transition: background .2s; }
    .donut-legend li.active, .donut-legend li:hover { background: var(--eb-surface-2); }
    .donut-legend strong { color: var(--eb-text); }
    .pct { color: var(--eb-muted); font-size: .8rem; min-width: 3.2rem; text-align: right; }
  `],
})
export class DonutChart {
  readonly segments = input<DonutSegment[]>([]);
  readonly centerLabel = input('demandes');
  readonly ariaLabel = input('Répartition');
  readonly hover = signal<number | null>(null);
  readonly r = 80;

  readonly total = computed(() => this.segments().reduce((s, x) => s + x.value, 0));

  readonly arcs = computed(() => {
    const total = this.total();
    const circ = 2 * Math.PI * this.r;
    const gap = total > 0 && this.segments().filter((s) => s.value > 0).length > 1 ? 3 : 0;
    let acc = 0;
    return this.segments().map((s) => {
      const len = total ? (s.value / total) * circ : 0;
      const visible = Math.max(0, len - gap);
      const arc = { ...s, dash: `${visible} ${circ - visible}`, offset: -acc, pct: total ? Math.round((s.value / total) * 100) : 0 };
      acc += len;
      return arc;
    });
  });
}
