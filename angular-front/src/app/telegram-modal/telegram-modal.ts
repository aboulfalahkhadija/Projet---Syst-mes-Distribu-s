import {
  Component,
  ElementRef,
  EventEmitter,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { API_BASE } from '../config';
import { AuthService } from '../services/auth';
import { CreditApi } from '../services/credit';
import { NotificationCenterService } from '../services/notification-center';
import { ToastService } from '../services/toast';
import { LinkStatus } from '../model/credit.model';

export interface TelegramChatMessage {
  id: string;
  sender: 'USER' | 'BOT';
  text: string;
  origin: 'TELEGRAM' | 'WEB';
  timestamp: string;
}

@Component({
  selector: 'app-telegram-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './telegram-modal.html',
  styleUrl: './telegram-modal.css',
})
export class TelegramModal implements OnInit, OnDestroy {
  @Output() closed = new EventEmitter<void>();
  @ViewChild('messagesContainer') private messagesContainer?: ElementRef<HTMLDivElement>;

  private http = inject(HttpClient);
  protected auth = inject(AuthService);
  private creditApi = inject(CreditApi);
  private notifCenter = inject(NotificationCenterService);
  private toast = inject(ToastService);

  botUsername = signal<string>('EbankBot19');
  telegramActive = signal<boolean>(false);
  linkStatus = signal<LinkStatus | null>(null);
  chatId = signal<number | null>(null);
  messages = signal<TelegramChatMessage[]>([]);
  sending = signal<boolean>(false);
  loading = signal<boolean>(true);
  error = signal<string>('');
  draftText = '';

  private pollTimer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.loadBotInfo();
    this.resolveChatAndLoad();
    this.pollTimer = setInterval(() => this.pollMessages(), 4000);
  }

  ngOnDestroy(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
  }

  private loadBotInfo(): void {
    this.http
      .get<{ botUsername: string; telegramActive: boolean }>(`${API_BASE}/EBANK-BOT/telegram-web/info`)
      .subscribe({
        next: (info) => {
          if (info?.botUsername) this.botUsername.set(info.botUsername);
          this.telegramActive.set(Boolean(info?.telegramActive));
        },
        error: () => {},
      });
  }

  private fallbackWebChatId(): number {
    const name = this.auth.username || 'guest';
    let h = 0;
    for (let i = 0; i < name.length; i++) {
      h = (h * 31 + name.charCodeAt(i)) | 0;
    }
    return -100000 - Math.abs(h % 900000);
  }

  resolveChatAndLoad(): void {
    this.loading.set(true);
    this.error.set('');

    if (this.auth.isClient) {
      this.creditApi.telegramLinkStatus().subscribe({
        next: (status) => {
          this.linkStatus.set(status);
          const id = status.linked && status.chatId ? status.chatId : this.fallbackWebChatId();
          this.chatId.set(id);
          this.fetchMessages(id, true);
        },
        error: () => {
          const id = this.fallbackWebChatId();
          this.chatId.set(id);
          this.fetchMessages(id, true);
        },
      });
    } else {
      const id = this.fallbackWebChatId();
      this.chatId.set(id);
      this.fetchMessages(id, true);
    }
  }

  private pollMessages(): void {
    const id = this.chatId();
    if (id === null || this.sending()) return;
    this.fetchMessages(id, false);
  }

  private fetchMessages(id: number, scroll: boolean): void {
    this.http
      .get<TelegramChatMessage[]>(`${API_BASE}/EBANK-BOT/telegram-web/messages?chatId=${id}`)
      .subscribe({
        next: (list) => {
          const changed = list.length !== this.messages().length;
          this.messages.set(list);
          this.loading.set(false);
          if (scroll || changed) this.scrollToBottom();
        },
        error: () => {
          this.loading.set(false);
          if (scroll) {
            this.error.set("Impossible de joindre ebank-bot pour l'historique Telegram.");
          }
        },
      });
  }

  sendQuick(cmd: string): void {
    this.draftText = cmd;
    this.send();
  }

  generateLinkCodeInModal(): void {
    this.creditApi.newTelegramLinkCode().subscribe({
      next: (c) => {
        this.draftText = `/lier ${c.code}`;
        this.toast.info('Code de liaison prêt', `Envoyez /lier ${c.code} ici ou sur votre téléphone`, {
          category: 'CREDIT',
          link: '/credit/mine',
        });
      },
      error: () => {
        this.toast.error('Impossible de générer un code de liaison');
      },
    });
  }

  send(): void {
    const text = this.draftText.trim();
    const id = this.chatId();
    if (!text || id === null || this.sending()) return;

    this.error.set('');
    this.draftText = '';
    this.sending.set(true);

    const optimistic: TelegramChatMessage = {
      id: `tmp-${Date.now()}`,
      sender: 'USER',
      text,
      origin: 'WEB',
      timestamp: new Date().toISOString(),
    };
    this.messages.update((list) => [...list, optimistic]);
    this.scrollToBottom();

    const mirror = id > 0;
    this.http
      .post<{ reply: string; messages: TelegramChatMessage[] }>(
        `${API_BASE}/EBANK-BOT/telegram-web/message`,
        { chatId: id, text, mirrorToTelegram: mirror }
      )
      .subscribe({
        next: (res) => {
          this.sending.set(false);
          if (res?.messages) {
            this.messages.set(res.messages);
          }
          this.scrollToBottom();

          const lower = text.toLowerCase();
          if (lower.startsWith('/lier') || lower.startsWith('/link')) {
            this.refreshLinkAfterCommand();
          }
          if (res?.reply && res.reply.includes('Référence :')) {
            this.notifCenter.sync();
            this.toast.success('Demande déposée via Telegram (MCP)', 'Retrouvez-la dans Mes demandes', {
              category: 'CREDIT',
              link: '/credit/mine',
            });
          }
        },
        error: () => {
          this.sending.set(false);
          this.error.set("Erreur de communication avec ebank-bot. Vérifiez qu'EBANK-BOT est démarré.");
        },
      });
  }

  private refreshLinkAfterCommand(): void {
    if (!this.auth.isClient) return;
    this.creditApi.telegramLinkStatus().subscribe({
      next: (status) => this.linkStatus.set(status),
      error: () => {},
    });
  }

  clearConversation(): void {
    const id = this.chatId();
    if (id === null) return;
    this.http
      .delete(`${API_BASE}/EBANK-BOT/telegram-web/messages?chatId=${id}`)
      .subscribe({
        next: () => this.messages.set([]),
        error: () => {},
      });
  }

  close(): void {
    this.closed.emit();
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.messagesContainer?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    }, 30);
  }
}
