import { ChangeDetectorRef, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import {
  HttpClient,
  HttpDownloadProgressEvent,
  HttpEventType,
} from '@angular/common/http';
import { Subscription } from 'rxjs';
import { LoadingService } from '../services/loading';
import { MarkdownComponent } from 'ngx-markdown';
import { Account } from '../model/account.model';

import { API_BASE } from '../config';
export interface ChatExchange {
  question: string;
  answer: string;
  timestamp: Date;
}

@Component({
  selector: 'app-bot-ui',
  standalone: true,
  imports: [FormsModule, DatePipe, MarkdownComponent],
  templateUrl: './bot-ui.html',
  styleUrl: './bot-ui.css',
})
export class BotUi implements OnInit, OnDestroy {
  query: string = '';
  lastAskedQuery = signal<string>('');
  currentAnswer = signal<string>('');
  isStreaming = signal<boolean>(false);
  chatError = signal<string>('');

  http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);
  public loadService = inject(LoadingService);
  private activeSub: Subscription | null = null;

  sampleAccountId1 = signal<string>('<UUID_COMPTE>');
  sampleAccountId2 = signal<string>('<UUID_DESTINATAIRE>');

  exchanges = signal<ChatExchange[]>([]);
  // Affiche uniquement les échanges précédents (du plus récent au plus ancien) sans dupliquer la réponse actuelle
  previousExchanges = computed(() => {
    const all = this.exchanges();
    if (all.length <= 1) return [];
    return all.slice(0, -1).reverse();
  });

  isListening = signal<boolean>(false);
  private recognition: any = null;

  ngOnInit(): void {
    this.http
      .get<Account[]>(`${API_BASE}/EBANK-SERVICE/accounts`)
      .subscribe({
        next: (accs) => {
          if (accs.length > 0 && accs[0].id) {
            this.sampleAccountId1.set(accs[0].id);
          }
          if (accs.length > 1 && accs[1].id) {
            this.sampleAccountId2.set(accs[1].id);
          }
        },
        error: () => {},
      });
  }

  ngOnDestroy(): void {
    this.activeSub?.unsubscribe();
  }

  askAgent() {
    this.askAgentStream();
  }

  askAgentStream() {
    if (!this.query.trim()) return;
    const userPrompt = this.query.trim();
    this.activeSub?.unsubscribe();

    this.lastAskedQuery.set(userPrompt);
    this.currentAnswer.set('');
    this.chatError.set('');
    this.isStreaming.set(true);

    const url = `${API_BASE}/EBANK-BOT/chatStream?query=${encodeURIComponent(userPrompt)}`;
    let finalBody = '';

    this.activeSub = this.http
      .get(url, {
        responseType: 'text',
        observe: 'events',
        reportProgress: true,
      })
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.DownloadProgress) {
            const partial = (event as HttpDownloadProgressEvent).partialText ?? '';
            if (partial) {
              finalBody = partial;
              this.currentAnswer.set(partial);
            }
          } else if (event.type === HttpEventType.Response) {
            const body = event.body ?? finalBody;
            this.currentAnswer.set(body);
            this.isStreaming.set(false);
            if (body) {
              this.exchanges.update((list) => [
                ...list,
                { question: userPrompt, answer: body, timestamp: new Date() },
              ]);
            }
          }
        },
        error: (err) => {
          this.isStreaming.set(false);
          const status = err?.status;
          if (status === 0 || status === 503 || status === 404) {
            this.chatError.set(
              "Le service ebank-bot n'est pas joignable via la Gateway. Vérifiez qu'EBANK-BOT est bien UP dans Eureka (http://localhost:8761)."
            );
          } else {
            this.chatError.set(
              err?.error?.message ||
                err?.message ||
                "Erreur lors de la génération de la réponse (vérifiez que ebank-bot et Ollama sont démarrés)."
            );
          }
        },
        complete: () => {
          this.isStreaming.set(false);
        },
      });
  }

  usePrompt(promptText: string) {
    this.query = promptText;
    const inputEl = document.getElementById('query') as HTMLInputElement | null;
    inputEl?.focus();
  }

  clearHistory(): void {
    this.exchanges.set([]);
    this.currentAnswer.set('');
    this.lastAskedQuery.set('');
    this.chatError.set('');
  }

  toggleVoiceInput(): void {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert(
        "La reconnaissance vocale n'est pas supportée par ce navigateur (utilisez Chrome ou Edge)."
      );
      return;
    }

    if (this.isListening() && this.recognition) {
      this.recognition.stop();
      this.isListening.set(false);
      return;
    }

    this.recognition = new SpeechRecognition();
    this.recognition.lang = 'fr-FR';
    this.recognition.interimResults = false;
    this.recognition.maxAlternatives = 1;

    this.recognition.onstart = () => this.isListening.set(true);
    this.recognition.onend = () => this.isListening.set(false);
    this.recognition.onerror = () => this.isListening.set(false);
    this.recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) {
        this.query = transcript;
        this.cdr.markForCheck();
        const inputEl = document.getElementById('query') as HTMLInputElement | null;
        inputEl?.focus();
      }
    };

    this.recognition.start();
  }
}
