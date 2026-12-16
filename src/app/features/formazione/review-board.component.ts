import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { ToastService } from '../../shared/toast.service';
import { TrainingAccessService } from '../../training/training-access.service';
import { TrainingApiService, type SubmissionDto } from '../../training/training-api.service';
import { formatDuration } from '../../training/training-rules';
import { SubmissionCardComponent } from './submission-card.component';

type Filter = 'all' | 'pending' | 'answered';

interface Person {
  id: number;
  name: string;
  total: number;
  pending: number;
  lastAt: string;
}

/**
 * Vista della formatrice (e dell'admin): a sinistra le partecipanti, a destra le chiamate di quella scelta.
 * Ogni chiamata è una riga compatta; si apre una alla volta con player, feedback e modulo di risposta.
 */
@Component({
  selector: 'app-review-board',
  imports: [SubmissionCardComponent],
  template: `
    @if (loading() && !items().length) {
      <p class="muted">Carico…</p>
    } @else if (!people().length) {
      <p class="muted">Nessun audio caricato finora.</p>
    } @else {
      <div class="board">
        <nav class="people" aria-label="Partecipanti">
          @for (p of people(); track p.id) {
            <button
              type="button"
              class="person"
              [class.on]="p.id === selectedId()"
              [attr.aria-current]="p.id === selectedId() ? 'true' : null"
              (click)="selectPerson(p.id)"
            >
              <span class="avatar" aria-hidden="true">{{ initial(p.name) }}</span>
              <span class="who">
                <strong>{{ p.name }}</strong>
                <span class="meta">
                  {{ p.total }} {{ p.total === 1 ? 'chiamata' : 'chiamate' }} ·
                  {{ dayMonth(p.lastAt) }}
                </span>
              </span>
              @if (p.pending > 0) {
                <span class="count" [attr.aria-label]="p.pending + ' da ascoltare'">{{
                  p.pending
                }}</span>
              }
            </button>
          }
        </nav>

        <section class="detail" [attr.aria-label]="'Chiamate di ' + (selected()?.name ?? '')">
          <header class="detail-head">
            <h2>{{ selected()?.name }}</h2>
            <div class="chips" role="group" aria-label="Filtra le chiamate">
              @for (f of filters; track f.key) {
                <button
                  type="button"
                  class="chip"
                  [class.on]="filter() === f.key"
                  [attr.aria-pressed]="filter() === f.key"
                  (click)="setFilter(f.key)"
                >
                  {{ f.label }}
                </button>
              }
            </div>
          </header>

          @if (!rows().length) {
            <p class="muted">
              {{
                filter() === 'pending'
                  ? 'Nessuna chiamata in attesa di feedback.'
                  : filter() === 'answered'
                    ? 'Nessuna chiamata con feedback.'
                    : 'Nessuna chiamata.'
              }}
            </p>
          }
          @for (s of rows(); track s.id) {
            <article class="row" [class.open]="openId() === s.id">
              <button
                type="button"
                class="row-head"
                [attr.aria-expanded]="openId() === s.id"
                (click)="toggle(s.id)"
              >
                <span class="row-title">
                  <strong>{{ s.callName }}</strong>
                  @if (s.isExercise) {
                    <span class="tag-ex">esercizio</span>
                  }
                  <span class="meta">
                    {{ callWhen(s) }}
                    @if (s.durationSeconds) {
                      · {{ dur(s.durationSeconds) }}
                    }
                  </span>
                </span>
                <span class="pill" [class.ok]="s.feedback.length > 0">
                  {{ s.feedback.length ? 'Feedback dato' : 'In attesa di feedback' }}
                </span>
                <span class="chev" aria-hidden="true">{{ openId() === s.id ? '▴' : '▾' }}</span>
              </button>
              @if (openId() === s.id) {
                <div class="row-body">
                  <app-submission-card
                    [s]="s"
                    mode="manager"
                    [embedded]="true"
                    [isAdmin]="isAdmin()"
                    (changed)="reload()"
                  />
                </div>
              }
            </article>
          }
        </section>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .muted {
      color: var(--ink-3);
      margin: 0 0 14px;
    }
    .board {
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: 16px;
      align-items: start;
    }
    .people {
      display: flex;
      flex-direction: column;
      gap: 6px;
      position: sticky;
      top: 12px;
    }
    .person {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      text-align: left;
      padding: 10px 12px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      cursor: pointer;
    }
    .person.on {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 10%, var(--surface));
    }
    .avatar {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--accent);
      color: #fff;
      display: grid;
      place-items: center;
      font-weight: 700;
      flex-shrink: 0;
    }
    .who {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
    }
    .who strong {
      font-size: 14px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .meta {
      font-size: 12px;
      color: var(--ink-3);
    }
    .tag-ex {
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 8px;
      border-radius: 20px;
      background: color-mix(in srgb, var(--accent) 14%, var(--surface));
      color: var(--ink);
    }
    .count {
      background: var(--accent);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      padding: 1px 8px;
      border-radius: 20px;
    }
    .detail {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
    }
    .detail-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 4px;
    }
    h2 {
      margin: 0;
      font-size: 1.1rem;
    }
    .chips {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .chip {
      padding: 5px 12px;
      border: 1px solid var(--border);
      border-radius: 20px;
      background: var(--surface);
      color: var(--ink-2);
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .chip.on {
      border-color: var(--accent);
      color: var(--accent);
      background: color-mix(in srgb, var(--accent) 10%, var(--surface));
    }
    .row {
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
    }
    .row.open {
      border-color: var(--accent);
    }
    .row-head {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 12px 14px;
      background: none;
      border: 0;
      color: var(--ink);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .row-title {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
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
    .chev {
      color: var(--ink-3);
      font-size: 12px;
    }
    .row-body {
      padding: 0 14px 14px;
      border-top: 1px solid var(--border);
      padding-top: 12px;
    }
    @media (max-width: 760px) {
      .board {
        grid-template-columns: 1fr;
      }
      .people {
        position: static;
      }
    }
  `,
})
export class ReviewBoardComponent implements OnInit {
  private readonly api = inject(TrainingApiService);
  private readonly toast = inject(ToastService);
  private readonly access = inject(TrainingAccessService);

  readonly isAdmin = input(false);

  readonly items = signal<SubmissionDto[]>([]);
  readonly loading = signal(false);
  readonly selectedId = signal<number | null>(null);
  readonly filter = signal<Filter>('all');
  readonly openId = signal<number | null>(null);

  readonly filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'Tutte' },
    { key: 'pending', label: 'Da ascoltare' },
    { key: 'answered', label: 'Con feedback' },
  ];

  /** Partecipanti con almeno un audio: prima chi aspetta un feedback, poi chi ha caricato per ultimo */
  readonly people = computed<Person[]>(() => {
    const byId = new Map<number, Person>();
    for (const s of this.items()) {
      const p = byId.get(s.sellerId) ?? {
        id: s.sellerId,
        name: s.sellerName,
        total: 0,
        pending: 0,
        lastAt: s.createdAt,
      };
      p.total++;
      if (!s.feedback.length) p.pending++;
      if (s.createdAt > p.lastAt) p.lastAt = s.createdAt;
      byId.set(s.sellerId, p);
    }
    return [...byId.values()].sort(
      (a, b) =>
        Number(b.pending > 0) - Number(a.pending > 0) ||
        b.lastAt.localeCompare(a.lastAt) ||
        a.name.localeCompare(b.name),
    );
  });

  readonly selected = computed(() => this.people().find((p) => p.id === this.selectedId()) ?? null);

  /** Le chiamate della partecipante scelta: prima quelle senza feedback, poi le più recenti */
  readonly rows = computed(() => {
    const f = this.filter();
    return this.items()
      .filter((s) => s.sellerId === this.selectedId())
      .filter((s) =>
        f === 'pending' ? !s.feedback.length : f === 'answered' ? s.feedback.length > 0 : true,
      )
      .sort(
        (a, b) =>
          Number(a.feedback.length > 0) - Number(b.feedback.length > 0) ||
          b.createdAt.localeCompare(a.createdAt),
      );
  });

  ngOnInit() {
    this.reload(true);
  }

  reload(first = false) {
    this.loading.set(true);
    this.api.list().subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
        const ids = this.people().map((p) => p.id);
        if (first || !ids.includes(this.selectedId() ?? -1)) {
          this.selectedId.set(ids[0] ?? null);
          this.openFirstPending();
        }
        this.access.refresh(true);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Non riesco a caricare gli audio.');
      },
    });
  }

  selectPerson(id: number) {
    this.selectedId.set(id);
    this.openFirstPending();
  }

  setFilter(f: Filter) {
    this.filter.set(f);
  }

  toggle(id: number) {
    this.openId.update((cur) => (cur === id ? null : id));
  }

  private openFirstPending() {
    const first = this.items()
      .filter((s) => s.sellerId === this.selectedId() && !s.feedback.length)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    this.openId.set(first?.id ?? null);
  }

  initial(name: string) {
    return (name.trim()[0] ?? '?').toUpperCase();
  }
  dayMonth(iso: string) {
    return new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  }
  callWhen(s: SubmissionDto) {
    if (s.callAt)
      return new Date(s.callAt).toLocaleString('it-IT', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    if (s.callDate) return `chiamata del ${this.dayMonth(s.callDate + 'T00:00:00')}`;
    return s.isExercise ? `caricato il ${this.dayMonth(s.createdAt)}` : '';
  }
  dur(s: number | null) {
    return formatDuration(s);
  }
}
