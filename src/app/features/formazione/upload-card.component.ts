import { Component, computed, inject, OnInit, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ToastService } from '../../shared/toast.service';
import { MyCall, TrainingApiService } from '../../training/training-api.service';
import { ACCEPT, fileProblem, formatSize, mimeFor } from '../../training/training-rules';

/** Legge la durata dai metadati del file, senza caricarlo: serve solo a mostrarla, se non riesce pazienza */
function readDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    const done = (v?: number) => {
      URL.revokeObjectURL(url);
      resolve(v);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () =>
      done(Number.isFinite(audio.duration) ? Math.round(audio.duration) : undefined);
    audio.onerror = () => done(undefined);
    setTimeout(() => done(undefined), 3000);
    audio.src = url;
  });
}

/**
 * Carica un audio per la formatrice. Di norma si sceglie la chiamata dall'elenco delle proprie chiamate
 * recenti nel portale (così l'audio è legato a quella chiamata, senza titoli scritti a mano); per un
 * esercizio della formazione, che non è una chiamata vera, si scrive invece di che esercizio si tratta.
 * Poi il file: va diretto su Supabase e infine si registra.
 */
@Component({
  selector: 'app-upload-card',
  template: `
    <form class="up" (submit)="send($event)">
      <h2>Carica un audio per la formatrice</h2>
      <p class="hint">
        Scegli la chiamata, oppure indica che è un esercizio, e carica la registrazione completa: la
        formatrice la ascolta tutta e ti scrive il feedback. Formati: mp3, m4a, wav, ogg, webm, fino
        a 250 MB. Non lasciare nell'audio dati di carte o IBAN dei clienti.
      </p>

      <div class="kind" role="radiogroup" aria-label="Che tipo di audio è">
        <button
          type="button"
          role="radio"
          class="kind-btn"
          [class.on]="kind() === 'call'"
          [attr.aria-checked]="kind() === 'call'"
          [disabled]="busy()"
          (click)="kind.set('call')"
        >
          Chiamata del portale
        </button>
        <button
          type="button"
          role="radio"
          class="kind-btn"
          [class.on]="kind() === 'exercise'"
          [attr.aria-checked]="kind() === 'exercise'"
          [disabled]="busy()"
          (click)="kind.set('exercise')"
        >
          Esercizio della formazione
        </button>
      </div>

      @if (kind() === 'exercise') {
        <label class="title-field">
          <span class="legend-like"
            >1. Di che esercizio si tratta? <span class="req" aria-hidden="true">*</span></span
          >
          <input
            type="text"
            maxlength="120"
            placeholder="Es. Gestione obiezione sul prezzo"
            [value]="title()"
            (input)="title.set($any($event.target).value)"
            [disabled]="busy()"
            aria-required="true"
          />
        </label>
      } @else {
        <fieldset class="calls">
          <legend>
            1. Di quale chiamata si tratta? <span class="req" aria-hidden="true">*</span>
          </legend>
          @if (loading()) {
            <p class="hint">Carico le tue chiamate…</p>
          } @else if (loadError()) {
            <p class="err" role="alert">
              Non riesco a caricare le tue chiamate.
              <button type="button" class="link" (click)="loadCalls()">Riprova</button>
            </p>
          } @else if (!calls().length) {
            <p class="empty">
              Non risultano chiamate tue negli ultimi 90 giorni. Le chiamate compaiono qui quando
              sono nel portale e già avvenute.
            </p>
          } @else {
            <div class="list" role="radiogroup" aria-label="Le tue chiamate recenti">
              @for (c of calls(); track c.leadId) {
                <button
                  type="button"
                  role="radio"
                  class="call"
                  [class.on]="selected() === c.leadId"
                  [attr.aria-checked]="selected() === c.leadId"
                  [disabled]="busy()"
                  (click)="selected.set(c.leadId)"
                >
                  <span class="who">{{ c.name }}</span>
                  <span class="when">{{ when(c.callAt) }}</span>
                  @if (c.audioCount > 0) {
                    <span class="tag">audio già caricato</span>
                  }
                </button>
              }
            </div>
          }
        </fieldset>
      }

      <label class="drop" [class.has]="file()">
        <input
          type="file"
          [accept]="ACCEPT"
          (change)="pick($event)"
          [disabled]="busy()"
          aria-label="2. File audio"
        />
        @if (file(); as f) {
          <strong>{{ f.name }}</strong
          ><span>{{ size(f.size) }} · tocca per cambiare</span>
        } @else {
          <strong>2. Scegli il file audio</strong><span>oppure trascinalo qui</span>
        }
      </label>

      @if (error()) {
        <p class="err" role="alert">{{ error() }}</p>
      }
      @if (progress() !== null) {
        <div
          class="bar"
          role="progressbar"
          [attr.aria-valuenow]="progress()"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <span [style.width.%]="progress()"></span>
        </div>
        <p class="hint">Caricamento {{ progress() }}%: non chiudere la pagina.</p>
      }
      <div class="actions">
        <button type="submit" class="btn-primary" [disabled]="!canSend()">
          {{ busy() ? 'Caricamento…' : 'Carica' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .up {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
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
    .empty {
      margin: 0;
      font-size: 13px;
      color: var(--ink-3);
      padding: 12px;
      border: 1px dashed var(--border);
      border-radius: 10px;
    }
    .kind {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .kind-btn {
      padding: 8px 14px;
      border: 1.5px solid var(--border);
      border-radius: 20px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .kind-btn.on {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 12%, var(--surface));
    }
    .kind-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .title-field {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .legend-like {
      font-size: 13px;
      font-weight: 700;
      color: var(--ink-2);
    }
    .title-field input {
      padding: 10px 12px;
      border: 1.5px solid var(--border);
      border-radius: 10px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
    }
    .calls {
      border: 0;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-width: 0;
    }
    legend {
      font-size: 13px;
      font-weight: 700;
      color: var(--ink-2);
      padding: 0;
      margin-bottom: 8px;
    }
    .req {
      color: #b42318;
    }
    .list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 280px;
      overflow-y: auto;
      padding: 2px;
    }
    .call {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      text-align: left;
      width: 100%;
      padding: 10px 12px;
      border: 1.5px solid var(--border);
      border-radius: 10px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      cursor: pointer;
    }
    .call:hover {
      border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
    }
    .call.on {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 12%, var(--surface));
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
    }
    .call:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .who {
      font-weight: 700;
      font-size: 13.5px;
    }
    .when {
      font-size: 12.5px;
      color: var(--ink-3);
      margin-left: auto;
    }
    .tag {
      font-size: 10.5px;
      font-weight: 700;
      padding: 1px 8px;
      border-radius: 20px;
      background: color-mix(in srgb, #d97706 18%, var(--surface));
      color: var(--ink);
    }
    .drop {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 22px 12px;
      border: 2px dashed var(--border);
      border-radius: 12px;
      cursor: pointer;
      text-align: center;
      color: var(--ink-2);
    }
    .drop.has {
      border-style: solid;
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 6%, transparent);
    }
    .drop input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
    }
    .drop span {
      font-size: 12.5px;
      color: var(--ink-3);
    }
    .err {
      margin: 0;
      color: #b42318;
      font-size: 13px;
    }
    .link {
      background: none;
      border: 0;
      padding: 0;
      font: inherit;
      color: var(--accent);
      cursor: pointer;
      text-decoration: underline;
    }
    .bar {
      height: 8px;
      border-radius: 4px;
      background: var(--border);
      overflow: hidden;
    }
    .bar span {
      display: block;
      height: 100%;
      background: var(--accent);
      transition: width 0.2s;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
    }
  `,
})
export class UploadCardComponent implements OnInit {
  private readonly api = inject(TrainingApiService);
  private readonly toast = inject(ToastService);

  readonly uploaded = output<void>();
  readonly ACCEPT = ACCEPT;

  readonly calls = signal<MyCall[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly selected = signal<number | null>(null);
  /** una chiamata del portale oppure un esercizio della formazione (senza chiamata) */
  readonly kind = signal<'call' | 'exercise'>('call');
  readonly title = signal('');
  readonly file = signal<File | null>(null);
  readonly busy = signal(false);
  readonly progress = signal<number | null>(null);
  readonly error = signal<string | null>(null);
  /** servono il file e, a seconda del tipo, la chiamata oppure il titolo dell'esercizio */
  readonly canSend = computed(
    () =>
      !!this.file() &&
      !this.busy() &&
      (this.kind() === 'call' ? this.selected() !== null : this.title().trim().length >= 3),
  );

  ngOnInit() {
    this.loadCalls();
  }

  size(b: number) {
    return formatSize(b);
  }
  when(iso: string) {
    return new Date(iso).toLocaleString('it-IT', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  loadCalls() {
    this.loading.set(true);
    this.loadError.set(false);
    this.api.myCalls().subscribe({
      next: (list) => {
        this.calls.set(list);
        // se la chiamata scelta non c'è più nell'elenco si toglie la scelta
        if (this.selected() !== null && !list.some((c) => c.leadId === this.selected()))
          this.selected.set(null);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.loadError.set(true);
      },
    });
  }

  pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    const problem = fileProblem(f);
    if (problem) {
      this.error.set(problem);
      this.file.set(null);
      input.value = '';
      return;
    }
    this.error.set(null);
    this.file.set(f);
  }

  async send(e: Event) {
    e.preventDefault();
    const f = this.file();
    if (!f || !this.canSend()) return;
    // chiamata scelta, oppure titolo dell'esercizio: mai tutti e due
    const link =
      this.kind() === 'call' ? { leadId: this.selected()! } : { title: this.title().trim() };
    this.busy.set(true);
    this.error.set(null);
    try {
      const mime = mimeFor(f.name, f.type);
      // la durata si legge mentre il file viaggia: non ritarda il caricamento
      const duration = readDuration(f);
      const sign = await firstValueFrom(
        this.api.sign({ kind: 'call', filename: f.name, mimeType: mime, size: f.size }),
      );
      this.progress.set(0);
      await this.api.uploadTracked(sign.signedUrl, f, mime, (p) => this.progress.set(p));
      await firstValueFrom(
        this.api.createSubmission({
          path: sign.path,
          filename: f.name,
          ...link,
          durationSeconds: await duration,
        }),
      );
      this.toast.success('Audio caricato: la formatrice è stata avvisata');
      this.file.set(null);
      this.selected.set(null);
      this.title.set('');
      this.uploaded.emit();
      this.loadCalls(); // aggiorna "audio già caricato"
    } catch (err) {
      this.error.set(
        (err as { error?: { message?: string } })?.error?.message ??
          (err as Error)?.message ??
          'Caricamento non riuscito',
      );
    } finally {
      this.busy.set(false);
      this.progress.set(null);
    }
  }
}
