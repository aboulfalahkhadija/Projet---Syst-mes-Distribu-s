import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
  category?: 'CREDIT' | 'BANK' | 'ALERT';
  link?: string;
}

type ToastListener = (toast: Toast) => void;

/** Notifications éphémères affichées en bas à droite, reliées au centre de notifications. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;
  private listeners: ToastListener[] = [];

  onPush(listener: ToastListener): void {
    this.listeners.push(listener);
  }

  success(title: string, message?: string, opts?: { category?: Toast['category']; link?: string; record?: boolean }) {
    this.push('success', title, message, opts);
  }
  error(title: string, message?: string, opts?: { category?: Toast['category']; link?: string; record?: boolean }) {
    this.push('error', title, message, opts);
  }
  warning(title: string, message?: string, opts?: { category?: Toast['category']; link?: string; record?: boolean }) {
    this.push('warning', title, message, opts);
  }
  info(title: string, message?: string, opts?: { category?: Toast['category']; link?: string; record?: boolean }) {
    this.push('info', title, message, opts);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private push(
    kind: Toast['kind'],
    title: string,
    message?: string,
    opts?: { category?: Toast['category']; link?: string; record?: boolean }
  ): void {
    const id = ++this.seq;
    const toast: Toast = { id, kind, title, message, category: opts?.category, link: opts?.link };
    this.toasts.update((list) => [...list, toast]);
    if (opts?.record !== false) {
      for (const l of this.listeners) l(toast);
    }
    setTimeout(() => this.dismiss(id), 5000);
  }
}
