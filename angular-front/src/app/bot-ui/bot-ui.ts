import { ChangeDetectorRef, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AsyncPipe, DatePipe } from '@angular/common';
import {
  HttpClient,
  HttpDownloadProgressEvent,
  HttpEventType,
} from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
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
  imports: [FormsModule, AsyncPipe, DatePipe, MarkdownComponent],
  templateUrl: './bot-ui.html',
  styleUrl: './bot-ui.css',
})
export class BotUi implements OnInit {
  query: string = '';
  lastAskedQuery = signal<string>('');
  http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);
  response$!: Observable<any>;
  public loadService = inject(LoadingService);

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
      });
  }

  askAgent() {
    if (!this.query.trim()) return;
    const userPrompt = this.query.trim();
    this.lastAskedQuery.set(userPrompt);

    this.response$ = this.http
      .get(`${API_BASE}/EBANK-BOT/chat?query=` + userPrompt, {
        responseType: 'text',
      })
      .pipe(
        tap((body) => {
          this.exchanges.update((list) => [
            ...list,
            { question: userPrompt, answer: body, timestamp: new Date() },
          ]);
        })
      );
  }

  askAgentStream() {
    if (!this.query.trim()) return;
    const userPrompt = this.query.trim();
    this.lastAskedQuery.set(userPrompt);

    this.response$ = this.http
      .get(`${API_BASE}/EBANK-BOT/chatStream?query=` + userPrompt, {
        responseType: 'text',
        observe: 'events',
        reportProgress: true,
      })
      .pipe(
        tap((event) => {
          if (event.type === HttpEventType.Response && event.body) {
            this.exchanges.update((list) => [
              ...list,
              {
                question: userPrompt,
                answer: event.body || '',
                timestamp: new Date(),
              },
            ]);
          }
        }),
        map((event) => {
          switch (event.type) {
            case HttpEventType.Sent:
              return { type: 'Sent' };
            case HttpEventType.DownloadProgress:
              return {
                type: 'Response',
                content: (event as HttpDownloadProgressEvent).partialText,
              };
            case HttpEventType.Response:
              return { type: 'Response', content: event.body };
            default:
              return { type: 'Other' };
          }
        })
      );
  }

  usePrompt(promptText: string) {
    this.query = promptText;
    const inputEl = document.getElementById('query') as HTMLInputElement | null;
    inputEl?.focus();
  }

  clearHistory(): void {
    this.exchanges.set([]);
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
