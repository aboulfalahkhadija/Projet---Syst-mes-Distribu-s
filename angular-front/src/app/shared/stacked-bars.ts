import { Component, computed, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface BarSeries { key: string; label: string; color: string; }
export interface BarDatum { label: string; values: Record<string, number>; }

/**
 * Histogramme empilé SVG (une seule échelle) : barres fines arrondies sur le dessus,
 * 2 px d'espace entre segments, grille discrète, infobulle par colonne, vue tableau.
 */
@Component({
  selector: 'eb-stacked-bars',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="sb-top">
      <ul class="sb-legend" aria-label="Légende">
        @for (s of series(); track s.key) {
          <li><span class="legend-swatch" [style.background]="s.color"></span>{{ s.label }}</li>
        }
      </ul>
      <button class="btn btn-sm btn-ghost" (click)="showTable.set(!showTable())" [attr.aria-pressed]="showTable()">
        <i class="bi" [class.bi-table]="!showTable()" [class.bi-bar-chart]="showTable()"></i>
        {{ showTable() ? 'Graphique' : 'Tableau' }}
      </button>
    </div>

    @if (!showTable()) {
      <div class="sb-chart" (mouseleave)="hover.set(null)">
        <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" preserveAspectRatio="none" role="img" [attr.aria-label]="ariaLabel()">
          @for (t of ticks(); track t) {
            <line [attr.x1]="padL" [attr.x2]="W" [attr.y1]="y(t)" [attr.y2]="y(t)" class="sb-grid" />
          }
          <line [attr.x1]="padL" [attr.x2]="W" [attr.y1]="y(0)" [attr.y2]="y(0)" class="sb-axis" />
          @for (b of bars(); track b.label; let i = $index) {
            <g class="sb-col" [class.dim]="hover() !== null && hover() !== i" [style.animation-delay.ms]="i * 35">
              @for (seg of b.segs; track seg.key) {
                <path [attr.d]="seg.d" [attr.fill]="seg.color" />
              }
            </g>
            <rect class="sb-hit" [attr.x]="b.x - b.step / 2" y="0" [attr.width]="b.step" [attr.height]="H - padB"
                  (mouseenter)="hover.set(i)" />
          }
        </svg>
        <div class="sb-yaxis">
          @for (t of ticks(); track t) { <span [style.top.%]="(y(t) / H) * 100">{{ t }}</span> }
        </div>
        <div class="sb-xaxis">
          @for (b of bars(); track b.label; let i = $index) {
            @if ((i % labelEvery() === 0 && bars().length - 1 - i >= labelEvery()) || i === bars().length - 1) {
              <span [style.left.%]="(b.x / W) * 100">{{ b.label }}</span>
            }
          }
        </div>
        @if (hover() !== null) {
          <div class="viz-tooltip" [style.left.%]="(bars()[hover()!].x / W) * 100" [style.top.%]="(bars()[hover()!].top / H) * 100">
            <div class="tt-title">{{ bars()[hover()!].label }}</div>
            @for (s of series(); track s.key) {
              <div class="tt-row"><span class="legend-swatch" [style.background]="s.color"></span>{{ s.label }}
                <strong class="ms-auto ps-3">{{ bars()[hover()!].raw.values[s.key] || 0 }}</strong></div>
            }
            <div class="tt-row mt-1"><span>Total</span><strong class="ms-auto ps-3">{{ bars()[hover()!].total }}</strong></div>
          </div>
        }
      </div>
    } @else {
      <div class="table-responsive sb-table">
        <table class="table table-sm">
          <thead><tr><th>Jour</th>@for (s of series(); track s.key) {<th class="text-end">{{ s.label }}</th>}<th class="text-end">Total</th></tr></thead>
          <tbody>
            @for (b of bars(); track b.label) {
              <tr><td>{{ b.label }}</td>@for (s of series(); track s.key) {<td class="text-end tabular">{{ b.raw.values[s.key] || 0 }}</td>}<td class="text-end fw-semibold tabular">{{ b.total }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    .sb-top { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: .75rem; }
    .sb-legend { list-style: none; display: flex; gap: 1rem; padding: 0; margin: 0; font-size: .85rem; color: var(--eb-text-2); }
    .sb-legend li { display: flex; align-items: center; gap: .45rem; }
    .sb-chart { position: relative; height: 240px; padding-left: 28px; padding-bottom: 22px; }
    svg { width: 100%; height: 100%; overflow: visible; display: block; }
    .sb-grid { stroke: var(--viz-grid); stroke-width: 1; vector-effect: non-scaling-stroke; }
    .sb-axis { stroke: var(--viz-axis); stroke-width: 1; vector-effect: non-scaling-stroke; }
    .sb-col { transform-origin: 0 100%; transform-box: fill-box; animation: grow-up .7s var(--eb-ease) both; transition: opacity .2s; }
    .sb-col.dim { opacity: .4; }
    .sb-hit { fill: transparent; cursor: crosshair; }
    .sb-yaxis { position: absolute; left: 0; top: 0; bottom: 22px; width: 24px; }
    .sb-yaxis span { position: absolute; right: 0; transform: translateY(-50%); font-size: .7rem; color: var(--eb-muted); }
    .sb-xaxis { position: absolute; left: 28px; right: 0; bottom: 0; height: 18px; }
    .sb-xaxis span { position: absolute; transform: translateX(-50%); font-size: .7rem; color: var(--eb-muted); white-space: nowrap; }
    .sb-table { max-height: 260px; overflow: auto; }
  `],
})
export class StackedBars {
  readonly data = input<BarDatum[]>([]);
  readonly series = input<BarSeries[]>([]);
  readonly ariaLabel = input('Histogramme');
  readonly hover = signal<number | null>(null);
  readonly showTable = signal(false);

  readonly W = 600;
  readonly H = 220;
  readonly padL = 0;
  readonly padB = 0;

  readonly max = computed(() => {
    const m = Math.max(1, ...this.data().map((d) => Object.values(d.values).reduce((a, b) => a + b, 0)));
    return niceMax(m);
  });
  readonly ticks = computed(() => {
    const m = this.max();
    const step = m <= 5 ? 1 : Math.ceil(m / 4);
    const out: number[] = [];
    for (let t = 0; t <= m; t += step) out.push(t);
    return out;
  });
  readonly labelEvery = computed(() => Math.max(1, Math.ceil(this.data().length / 8)));

  y(v: number): number {
    return this.H - (v / this.max()) * (this.H - 8);
  }

  readonly bars = computed(() => {
    const n = Math.max(1, this.data().length);
    const step = this.W / n;
    const bw = Math.min(28, step * 0.55);
    return this.data().map((d, i) => {
      const x = step * i + step / 2;
      let acc = 0;
      const nonZero = this.series().filter((s) => (d.values[s.key] || 0) > 0);
      const segs = nonZero.map((s, j) => {
        const v = d.values[s.key] || 0;
        const y0 = this.y(acc);
        const y1 = this.y(acc + v);
        acc += v;
        const isTop = j === nonZero.length - 1;
        const gap = j > 0 ? 2 : 0;
        return { key: s.key, color: s.color, d: barPath(x - bw / 2, y1, bw, Math.max(0, y0 - y1 - gap), isTop ? 4 : 0) };
      });
      return { label: d.label, x, step, segs, total: acc, top: this.y(acc), raw: d };
    });
  });
}

function niceMax(v: number): number {
  if (v <= 5) return Math.max(1, Math.ceil(v));
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / pow * 2) / 2 * pow;
}

/** Rectangle dont seuls les coins du haut sont arrondis (ancré sur la ligne de base). */
function barPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return '';
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}
