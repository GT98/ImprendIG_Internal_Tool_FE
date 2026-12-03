import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ToastService } from '../../shared/toast.service';
import { TrainingAccessService } from '../../training/training-access.service';
import { TrainingApiService, type SubmissionDto } from '../../training/training-api.service';
import { TrainingAccessComponent } from './accessi.component';
import { ReviewBoardComponent } from './review-board.component';
import { SubmissionCardComponent } from './submission-card.component';
import { UploadCardComponent } from './upload-card.component';

type Tab = 'mine' | 'review' | 'access';

/**
 * Formazione vendita. La stessa pagina cambia secondo chi la apre: la partecipante carica i suoi audio e
 * legge i feedback, la formatrice ascolta gli audio di tutte e risponde, l'admin gestisce anche gli accessi.
 */
@Component({
  selector: 'app-formazione',
  imports: [
    UploadCardComponent,
    SubmissionCardComponent,
    ReviewBoardComponent,
    TrainingAccessComponent,
  ],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Formazione vendita</h1>
        <p class="page-sub">Audio delle chiamate e feedback della formatrice.</p>
      </div>

      @if (!me()) {
        <p class="muted">Carico…</p>
      } @else if (!me()!.visible) {
        <p class="empty">
          Non sei abilitata alla formazione. Se partecipi al corso, chiedi all'amministrazione di
          abilitarti.
        </p>
      } @else {
        <div class="tabs" role="tablist">
          @for (t of tabs(); track t.key) {
            <button
              type="button"
              role="tab"
              [class.on]="tab() === t.key"
              [attr.aria-selected]="tab() === t.key"
              (click)="select(t.key)"
            >
              {{ t.label }}
              @if (t.key === 'review' && me()!.pending > 0) {
                <span class="count" [attr.aria-label]="me()!.pending + ' in attesa'">{{
                  me()!.pending
                }}</span>
              }
              @if (t.key === 'mine' && me()!.unseen > 0) {
                <span class="count" [attr.aria-label]="me()!.unseen + ' nuovi feedback'">{{
                  me()!.unseen
                }}</span>
              }
            </button>
          }
        </div>

        @switch (tab()) {
          @case ('mine') {
            <app-upload-card (uploaded)="reload()" />
            @if (loading()) {
              <p class="muted">Carico…</p>
            } @else if (!items().length) {
              <p class="empty">Non hai ancora caricato nessun audio.</p>
            }
            @for (s of items(); track s.id) {
              <app-submission-card [s]="s" mode="owner" (changed)="reload()" />
            }
          }
          @case ('review') {
            <app-review-board [isAdmin]="me()!.isAdmin" />
          }
          @case ('access') {
            <app-training-access />
          }
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .page-head h1 {
      font-size: 1.4rem;
      font-weight: 700;
      margin: 0 0 4px;
    }
    .page-sub {
      margin: 0 0 16px;
      color: var(--ink-3);
    }
    .tabs {
      display: flex;
      gap: 4px;
      margin-bottom: 14px;
      border-bottom: 1px solid var(--border);
      flex-wrap: wrap;
    }
    .tabs button {
      border: 0;
      background: none;
      padding: 8px 14px;
      font: inherit;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--ink-2);
      cursor: pointer;
      border-bottom: 2px solid transparent;
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }
    .tabs button.on {
      color: var(--accent);
      border-bottom-color: var(--accent);
    }
    .count {
      background: var(--accent);
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      padding: 1px 7px;
      border-radius: 20px;
    }
    app-upload-card,
    app-submission-card,
    app-training-access {
      display: block;
      margin-bottom: 14px;
    }
    .muted,
    .empty {
      color: var(--ink-3);
      margin: 0 0 14px;
    }
  `,
})
export class FormazioneComponent {
  private readonly api = inject(TrainingApiService);
  private readonly toast = inject(ToastService);
  private readonly access = inject(TrainingAccessService);

  readonly me = this.access.me;
  readonly tab = signal<Tab>('mine');
  readonly items = signal<SubmissionDto[]>([]);
  readonly loading = signal(false);
  private chosen = false;

  readonly tabs = computed(() => {
    const m = this.me();
    if (!m) return [];
    const t: { key: Tab; label: string }[] = [];
    if (m.isParticipant) t.push({ key: 'mine', label: 'I miei audio' });
    if (m.isTrainer || m.isAdmin) t.push({ key: 'review', label: 'Audio dei partecipanti' });
    if (m.isAdmin) t.push({ key: 'access', label: 'Accessi' });
    return t;
  });

  constructor() {
    this.access.refresh(true);
    // alla prima apertura si sceglie la scheda giusta: i propri audio per chi partecipa, altrimenti quelli da ascoltare
    effect(() => {
      const t = this.tabs();
      if (!t.length || this.chosen) return;
      this.chosen = true;
      untracked(() => this.select(t[0].key));
    });
  }

  select(t: Tab) {
    this.tab.set(t);
    if (t === 'mine') this.reload();
  }

  reload() {
    const t = this.tab();
    if (t !== 'mine') return;
    this.loading.set(true);
    this.api.list().subscribe({
      next: (list) => {
        // se nel frattempo si è cambiata scheda, la risposta vecchia non vale
        if (this.tab() !== t) return;
        this.items.set(list);
        this.loading.set(false);
        this.access.refresh(true);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Non riesco a caricare gli audio.');
      },
    });
  }
}
