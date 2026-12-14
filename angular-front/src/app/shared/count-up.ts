import { Directive, ElementRef, effect, inject, input } from '@angular/core';

/** Anime un nombre de 0 jusqu'à sa valeur (respecte prefers-reduced-motion). */
@Directive({ selector: '[countUp]', standalone: true })
export class CountUp {
  readonly countUp = input<number | null | undefined>(0);
  readonly decimals = input<number>(0);
  readonly duration = input<number>(900);

  private el = inject(ElementRef<HTMLElement>);
  private current = 0;
  private frame = 0;

  constructor() {
    effect(() => this.animate(Number(this.countUp() ?? 0)));
  }

  private animate(target: number): void {
    cancelAnimationFrame(this.frame);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const from = this.current;
    const fmt = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: this.decimals(), maximumFractionDigits: this.decimals() });
    if (reduce || this.duration() <= 0) {
      this.current = target;
      this.el.nativeElement.textContent = fmt.format(target);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / this.duration());
      const eased = 1 - Math.pow(1 - t, 4);
      this.current = from + (target - from) * eased;
      this.el.nativeElement.textContent = fmt.format(this.current);
      if (t < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}
