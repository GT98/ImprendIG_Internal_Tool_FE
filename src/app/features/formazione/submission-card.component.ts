import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { AudioPlayerComponent } from '../calls/audio-player.component';
import { ToastService } from '../../shared/toast.service';
import { TrainingApiService, type SubmissionDto } from '../../training/training-api.service';
import { formatDuration, formatSize } from '../../training/training-rules';
import { FeedbackFormComponent } from './feedback-form.component';

/**
 * Un audio con il suo feedback. `owner` = la venditrice che lo ha caricato (ascolta, elimina se non ha
 * feedback, i nuovi feedback si segnano come letti); `manager` = formatrice o admin (ascolta e scrive il feedback).
 */
@Component({
  selector: 'app-submission-card',
  imports: [AudioPlayerComponent, FeedbackFormComponent],
  template: `
    <article class="card" [class.new]="hasNew()" [class.embedded]="embedded()">
      @if (!embedded()) {
        <header>
          <div>
            <h3>
              @if (s().isExercise) {
                Esercizio: {{ s().title }}
              } @else {
                Chiamata con {{ s().callName }}
              }
            </h3>
            <p class="sub">
              @if (mode() === 'manager') {
                <strong>{{ s().sellerName }}</strong> ·
              }
              @if (s().callAt) {
                {{ dateTime(s().callAt!) }} ·
              } @else if (s().callDate) {
                chiamata del {{ date(s().callDate!) }} ·
              }
              audio caricato il {{ dateTime(s().createdAt) }} · {{ size(s().sizeBytes) }}
              @if (s().durationSeconds) {
                · {{ dur(s().durationSeconds) }}
              }
            </p>
          </div>
          <span class="pill" [class.ok]="s().feedback.length > 0">
            {{ s().feedback.length ? 'Feedback ricevuto' : 'In attesa di feedback' }}
          </span>
        </header>
      }

      @if (s().audioUrl) {
        <app-audio-player [src]="s().audioUrl!" [durationSeconds]="s().durationSeconds" />
        <a class="dl" [href]="s().audioUrl!" target="_blank" rel="noopener"
          >Apri / scarica l'audio</a
        >
      } @else {
        <p class="warn">Audio non disponibile al momento. Ricarica la pagina.</p>
      }

      @if (s().feedback.length) {
        <section class="thread" aria-label="Feedback">
          @for (f of s().feedback; track f.id) {
            <div class="fb" [class.unseen]="mode() === 'owner' && !f.seen">
              <div class="fb-head">
                <strong>{{ f.authorName }}</strong>
                <span class="when">{{ dateTime(f.createdAt) }}</span>
                @if (mode() === 'owner' && !f.seen) {
                  <span class="badge">Nuovo</span>
                }
                @if (mode() === 'manager') {
                  <button
                    type="button"
                    class="link"
                    (click)="removeFeedback(f.id)"
                    [disabled]="busy()"
                  >
                    Elimina
                  </button>
                }
              </div>
              @if (f.note) {
                <p class="fb-note">{{ f.note }}</p>
              }
              @if (f.audioUrl) {
                <app-audio-player [src]="f.audioUrl" [durationSeconds]="f.audioDurationSeconds" />
              }
            </div>
          }
        </section>
      }

      @if (mode() === 'manager') {
        <section class="reply">
          <app-feedback-form [submissionId]="s().id" (sent)="changed.emit()" />
        </section>
      }

      @if (canDelete() && embedded()) {
        <footer class="menu-wrap">
          <button
            type="button"
            class="more"
            aria-label="Altre azioni"
            aria-haspopup="menu"
            [attr.aria-expanded]="menuOpen()"
            (click)="menuOpen.set(!menuOpen())"
          >
            ⋯
          </button>
          @if (menuOpen()) {
            <div class="menu" role="menu">
              <button
                type="button"
                role="menuitem"
                class="danger-item"
                (click)="remove()"
                [disabled]="busy()"
              >
                Elimina questo audio
              </button>
            </div>
          }
        </footer>
      } @else if (canDelete()) {
        <footer>
          <button type="button" class="link danger" (click)="remove()" [disabled]="busy()">
            Elimina questo audio
          </button>
        </footer>
      }
    </article>
  `,
  styles: `
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .card.embedded {
      border: 0;
      padding: 0;
      background: none;
      border-radius: 0;
    }
    .menu-wrap {
      position: relative;
      justify-content: flex-end;
    }
    .more {
      background: none;
      border: 1px solid var(--border);
      border-radius: 8px;
      color: var(--ink-2);
      font-size: 16px;
      line-height: 1;
      padding: 2px 10px 6px;
      cursor: pointer;
    }
    .menu {
      position: absolute;
      right: 0;
      bottom: 100%;
      margin-bottom: 4px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
      padding: 4px;
      z-index: 5;
    }
    .danger-item {
      background: none;
      border: 0;
      color: #b42318;
      font: inherit;
      font-size: 13px;
      padding: 8px 12px;
      cursor: pointer;
      white-space: nowrap;
    }
    .card.new {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent);
    }
    header {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-start;
      flex-wrap: wrap;
    }
    h3 {
      margin: 0;
      font-size: 1rem;
    }
    .sub {
      margin: 3px 0 0;
      font-size: 12.5px;
      color: var(--ink-3);
    }
    .pill {
      font-size: 11px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 20px;
      background: color-mix(in srgb, #d97706 14%, transparent);
      color: #b45309;
      white-space: nowrap;
    }
    .pill.ok {
      background: color-mix(in srgb, #067647 14%, transparent);
      color: #067647;
    }
    .note {
      margin: 0;
      font-size: 13.5px;
      background: var(--surface-2);
      padding: 8px 10px;
      border-radius: 10px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .dl {
      font-size: 12px;
      color: var(--ink-3);
    }
    .warn {
      margin: 0;
      color: #b45309;
      font-size: 13px;
    }
    .thread {
      display: flex;
      flex-direction: column;
      gap: 10px;
      border-top: 1px solid var(--border);
      padding-top: 10px;
    }
    .fb {
      background: var(--surface-2);
      border-radius: 12px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .fb.unseen {
      background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
    }
    .fb-head {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
      font-size: 13px;
    }
    .when {
      color: var(--ink-3);
      font-size: 12px;
    }
    .badge {
      background: var(--accent);
      color: #fff;
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 8px;
      border-radius: 20px;
    }
    .fb-note {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font-size: 13.5px;
    }
    .reply {
      border-top: 1px solid var(--border);
      padding-top: 10px;
    }
    footer {
      display: flex;
      justify-content: flex-end;
    }
    .link {
      background: none;
      border: 0;
      padding: 0;
      font: inherit;
      font-size: 12.5px;
      color: var(--accent);
      cursor: pointer;
      text-decoration: underline;
      margin-left: auto;
    }
    .link.danger {
      color: #b42318;
      margin-left: 0;
    }
  `,
})
export class SubmissionCardComponent implements OnInit {
  private readonly api = inject(TrainingApiService);
  private readonly toast = inject(ToastService);

  readonly s = input.required<SubmissionDto>();
  readonly mode = input.required<'owner' | 'manager'>();
  readonly isAdmin = input(false);
  /** dentro la riga di una chiamata: senza intestazione né bordo, l'eliminazione sta nel menu "⋯" */
  readonly embedded = input(false);
  readonly menuOpen = signal(false);
  /** qualcosa è cambiato (feedback inviato, eliminato, letto): la pagina ricarica */
  readonly changed = output<void>();
  readonly busy = signal(false);

  readonly hasNew = computed(
    () => this.mode() === 'owner' && this.s().feedback.some((f) => !f.seen),
  );
  /** la venditrice elimina solo finché non c'è un feedback; l'admin sempre */
  readonly canDelete = computed(
    () =>
      (this.mode() === 'owner' && this.s().feedback.length === 0) ||
      (this.mode() === 'manager' && this.isAdmin()),
  );

  ngOnInit() {
    // aprire la pagina = aver visto i feedback: tolgono il segnale "nuovo" dal menu
    if (this.hasNew())
      this.api
        .markSeen(this.s().id)
        .subscribe({ next: () => this.changed.emit(), error: () => undefined });
  }

  date(iso: string) {
    return new Date(iso + 'T00:00:00').toLocaleDateString('it-IT', {
      day: 'numeric',
      month: 'long',
    });
  }
  dateTime(iso: string) {
    return new Date(iso).toLocaleString('it-IT', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  size(b: number) {
    return formatSize(b);
  }
  dur(s: number | null) {
    return formatDuration(s);
  }

  remove() {
    if (
      !confirm(
        `Eliminare l'audio ${this.s().isExercise ? `dell'esercizio «${this.s().title}»` : `della chiamata con ${this.s().callName}`}? Il file e i feedback collegati vengono cancellati.`,
      )
    )
      return;
    this.busy.set(true);
    this.api.deleteSubmission(this.s().id).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('Audio eliminato');
        this.changed.emit();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(err?.error?.message ?? 'Eliminazione non riuscita');
      },
    });
  }

  removeFeedback(id: number) {
    if (!confirm('Eliminare questo feedback?')) return;
    this.busy.set(true);
    this.api.deleteFeedback(id).subscribe({
      next: () => {
        this.busy.set(false);
        this.changed.emit();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(err?.error?.message ?? 'Eliminazione non riuscita');
      },
    });
  }
}
