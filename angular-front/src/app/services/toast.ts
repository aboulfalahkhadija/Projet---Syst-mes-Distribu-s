import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

/** Notifications éphémères affichées en bas à droite. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;

  success(title: string, message?: string) { this.push('success', title, message); }
  error(title: string, message?: string) { this.push('error', title, message); }
  info(title: string, message?: string) { this.push('info', title, message); }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private push(kind: Toast['kind'], title: string, message?: string): void {
    const id = ++this.seq;
    this.toasts.update((list) => [...list, { id, kind, title, message }]);
    setTimeout(() => this.dismiss(id), 5000);
  }
}
