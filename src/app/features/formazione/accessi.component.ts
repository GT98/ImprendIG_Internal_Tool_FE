import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { ToastService } from '../../shared/toast.service';
import { TrainingAccessService } from '../../training/training-access.service';
import { AccessRow, TrainingApiService } from '../../training/training-api.service';

/** Chi partecipa alla formazione e chi è la formatrice (solo admin). Le venditrici abilitate vedono la voce di menu. */
@Component({
  selector: 'app-training-access',
  template: `
    <section class="card">
      <h2>Accessi alla formazione</h2>
      <p class="hint">
        {{ participants() }} {{ participants() === 1 ? 'partecipante' : 'partecipanti' }} ·
        {{ trainers() }} {{ trainers() === 1 ? 'formatrice' : 'formatrici' }}. La
        <strong>formatrice</strong> ascolta gli audio di tutte le partecipanti e scrive i feedback;
        può essere anche una venditrice. Le venditrici senza account nel portale non possono essere
        abilitate.
      </p>
      @if (loading()) {
        <p class="hint">Carico…</p>
      } @else {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Venditrice</th>
                <th>Partecipa</th>
                <th>Formatrice</th>
                <th>Audio</th>
                <th>Ultimo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.sellerId) {
                <tr>
                  <td>
                    <strong>{{ r.name }}</strong>
                    <div class="sub">
                      @if (!r.hasAccount) {
                        <span class="tag off">Senza account</span>
                      }
                      @if (!r.hasTelegram) {
                        <span class="tag">Senza Telegram: niente avvisi</span>
                      }
                    </div>
                  </td>
                  <td>
                    <label class="sw"
                      ><input
                        type="checkbox"
                        [checked]="r.isParticipant"
                        [disabled]="busyId() === r.sellerId || !r.hasAccount"
                        (change)="toggle(r, 'isParticipant', chk($event))"
                        [attr.aria-label]="'Partecipa: ' + r.name"
                    /></label>
                  </td>
                  <td>
                    <label class="sw"
                      ><input
                        type="checkbox"
                        [checked]="r.isTrainer"
                        [disabled]="busyId() === r.sellerId || !r.hasAccount"
                        (change)="toggle(r, 'isTrainer', chk($event))"
                        [attr.aria-label]="'Formatrice: ' + r.name"
                    /></label>
                  </td>
                  <td>{{ r.submissions }}</td>
                  <td class="muted">{{ r.lastUpload ? date(r.lastUpload) : '—' }}</td>
                  <td class="right">
                    @if (r.submissions > 0) {
                      <button
                        type="button"
                        class="link danger"
                        (click)="wipe(r)"
                        [disabled]="busyId() === r.sellerId"
                      >
                        Elimina i suoi audio
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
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
    h2 {
      margin: 0;
      font-size: 1rem;
    }
    .hint {
      margin: 0;
      font-size: 12.5px;
      color: var(--ink-3);
      line-height: 1.45;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13.5px;
    }
    th {
      text-align: left;
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--ink-3);
      padding: 6px 8px;
      border-bottom: 1px solid var(--border);
    }
    td {
      padding: 9px 8px;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
    }
    .right {
      text-align: right;
    }
    .muted {
      color: var(--ink-3);
      font-size: 12.5px;
    }
    .sub {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      margin-top: 3px;
    }
    .tag {
      font-size: 10.5px;
      padding: 1px 8px;
      border-radius: 20px;
      background: var(--surface-2);
      color: var(--ink-3);
    }
    .tag.off {
      background: color-mix(in srgb, #b42318 12%, transparent);
      color: #b42318;
    }
    .sw input {
      width: 18px;
      height: 18px;
      cursor: pointer;
      accent-color: var(--accent);
    }
    .link {
      background: none;
      border: 0;
      padding: 0;
      font: inherit;
      font-size: 12.5px;
      cursor: pointer;
      text-decoration: underline;
    }
    .link.danger {
      color: #b42318;
    }
  `,
})
export class TrainingAccessComponent implements OnInit {
  private readonly api = inject(TrainingApiService);
  private readonly toast = inject(ToastService);
  private readonly access = inject(TrainingAccessService);

  readonly rows = signal<AccessRow[]>([]);
  readonly loading = signal(true);
  readonly busyId = signal<number | null>(null);
  readonly participants = computed(() => this.rows().filter((r) => r.isParticipant).length);
  readonly trainers = computed(() => this.rows().filter((r) => r.isTrainer).length);

  ngOnInit() {
    this.load();
  }

  chk(e: Event) {
    return (e.target as HTMLInputElement).checked;
  }
  date(iso: string) {
    return new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  }

  load() {
    this.api.listAccess().subscribe({
      next: (r) => {
        this.rows.set(r);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toast.error('Non riesco a caricare gli accessi.');
      },
    });
  }

  toggle(r: AccessRow, field: 'isParticipant' | 'isTrainer', value: boolean) {
    this.busyId.set(r.sellerId);
    this.api.setAccess(r.sellerId, { [field]: value }).subscribe({
      next: (res) => {
        this.busyId.set(null);
        this.rows.update((rows) =>
          rows.map((x) =>
            x.sellerId === r.sellerId
              ? { ...x, isParticipant: res.isParticipant, isTrainer: res.isTrainer }
              : x,
          ),
        );
        this.access.refresh(true);
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.error(err?.error?.message ?? 'Non riuscito');
        this.load();
      },
    });
  }

  wipe(r: AccessRow) {
    if (
      !confirm(
        `Eliminare tutti i ${r.submissions} audio di ${r.name} e i relativi feedback? I file vengono cancellati e non si recuperano.`,
      )
    )
      return;
    this.busyId.set(r.sellerId);
    this.api.deleteSellerData(r.sellerId).subscribe({
      next: (res) => {
        this.busyId.set(null);
        this.toast.success(`Eliminati ${res.submissions} audio`);
        this.load();
        this.access.refresh(true);
      },
      error: (err) => {
        this.busyId.set(null);
        this.toast.error(err?.error?.message ?? 'Eliminazione non riuscita');
      },
    });
  }
}
