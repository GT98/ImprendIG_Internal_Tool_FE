import { Component, computed, inject, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ToastService } from '../../shared/toast.service';
import { TrainingApiService } from '../../training/training-api.service';
import { ACCEPT, fileProblem, formatSize, mimeFor } from '../../training/training-rules';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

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

/** Carica l'audio di una chiamata: il file va diretto su Supabase, poi si registra con titolo e nota */
@Component({
  selector: 'app-upload-card',
  template: `
    <form class="up" (submit)="send($event)">
      <h2>Carica l'audio di una chiamata</h2>
      <p class="hint">
        Formati: mp3, m4a, wav, ogg, webm, fino a 250 MB. Non lasciare nell'audio dati di carte o
        IBAN dei clienti.
      </p>

      <label class="drop" [class.has]="file()">
        <input type="file" [accept]="ACCEPT" (change)="pick($event)" [disabled]="busy()" />
        @if (file(); as f) {
          <strong>{{ f.name }}</strong
          ><span>{{ size(f.size) }} · tocca per cambiare</span>
        } @else {
          <strong>Scegli il file audio</strong><span>oppure trascinalo qui</span>
        }
      </label>

      <div class="two">
        <label class="lbl"
          >Titolo <span class="req">*</span>
          <input
            class="field"
            maxlength="150"
            [value]="title()"
            (input)="title.set(val($event))"
            placeholder="Es. Chiamata con Giulia, obiezione prezzo"
            [disabled]="busy()"
          />
        </label>
        <label class="lbl"
          >Data della chiamata
          <input
            class="field"
            type="date"
            [value]="callDate()"
            [max]="max"
            (input)="callDate.set(val($event))"
            [disabled]="busy()"
          />
        </label>
      </div>
      <label class="lbl"
        >Cosa vuoi che la formatrice ascolti? (facoltativo)
        <textarea
          class="field"
          rows="2"
          maxlength="2000"
          [value]="note()"
          (input)="note.set(val($event))"
          [disabled]="busy()"
          placeholder="Es. Dal minuto 12: come ho gestito il prezzo"
        ></textarea>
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
    .two {
      display: grid;
      grid-template-columns: 2fr 1fr;
      gap: 12px;
    }
    @media (max-width: 640px) {
      .two {
        grid-template-columns: 1fr;
      }
    }
    .lbl {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--ink-2);
    }
    .req {
      color: #b42318;
    }
    .field {
      padding: 9px 11px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      font-size: 13.5px;
      width: 100%;
      box-sizing: border-box;
    }
    .err {
      margin: 0;
      color: #b42318;
      font-size: 13px;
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
export class UploadCardComponent {
  private readonly api = inject(TrainingApiService);
  private readonly toast = inject(ToastService);

  readonly uploaded = output<void>();
  readonly ACCEPT = ACCEPT;
  readonly max = today();

  readonly file = signal<File | null>(null);
  readonly title = signal('');
  readonly callDate = signal(today());
  readonly note = signal('');
  readonly busy = signal(false);
  readonly progress = signal<number | null>(null);
  readonly error = signal<string | null>(null);
  readonly canSend = computed(
    () => !!this.file() && this.title().trim().length >= 2 && !this.busy(),
  );

  val(e: Event) {
    return (e.target as HTMLInputElement | HTMLTextAreaElement).value;
  }
  size(b: number) {
    return formatSize(b);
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
    // il titolo parte dal nome del file, modificabile
    if (!this.title().trim())
      this.title.set(
        f.name
          .replace(/\.[^.]+$/, '')
          .replace(/[-_]+/g, ' ')
          .trim()
          .slice(0, 150),
      );
  }

  async send(e: Event) {
    e.preventDefault();
    const f = this.file();
    if (!f || !this.canSend()) return;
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
          title: this.title().trim(),
          callDate: this.callDate() || undefined,
          note: this.note().trim() || undefined,
          durationSeconds: await duration,
        }),
      );
      this.toast.success('Audio caricato: la formatrice è stata avvisata');
      this.file.set(null);
      this.title.set('');
      this.note.set('');
      this.callDate.set(today());
      this.uploaded.emit();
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
