import { Component, computed, inject, input, OnDestroy, output, signal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { ToastService } from '../../shared/toast.service';
import { TrainingApiService } from '../../training/training-api.service';
import {
  extensionForMime,
  fileProblem,
  formatDuration,
  formatSize,
  mimeFor,
  ACCEPT,
} from '../../training/training-rules';

interface Recorded {
  blob: Blob;
  mime: string;
  name: string;
  seconds: number;
  url: string;
}

/** Prima Safari e Chrome recenti (mp4/aac, si ascolta ovunque), poi webm e ogg */
const RECORD_TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'];

/** Feedback della formatrice: nota scritta, messaggio vocale registrato nel browser o file audio. Almeno uno. */
@Component({
  selector: 'app-feedback-form',
  template: `
    <form class="fb" (submit)="send($event)">
      <label class="lbl" [attr.for]="'note-' + submissionId()"
        >Feedback sulla chiamata e correzioni</label
      >
      <textarea
        class="field"
        [id]="'note-' + submissionId()"
        rows="3"
        maxlength="5000"
        [value]="note()"
        (input)="note.set(val($event))"
        placeholder="Com'è andata la chiamata e cosa correggere (facoltativo se registri un audio)"
      ></textarea>

      <div class="audio-row">
        @if (recorded(); as r) {
          <div class="rec">
            <audio
              [src]="r.url"
              controls
              preload="metadata"
              aria-label="Anteprima del tuo audio"
            ></audio>
            <span class="meta">{{ dur(r.seconds) }} · {{ size(r.blob.size) }}</span>
            <button type="button" class="btn-ghost sm" (click)="discard()" [disabled]="busy()">
              Scarta
            </button>
          </div>
        } @else if (recording()) {
          <div class="rec live" role="status">
            <span class="dot"></span> In registrazione {{ dur(elapsed()) }}
            <button type="button" class="btn-primary sm" (click)="stopRecording()">Ferma</button>
          </div>
        } @else {
          <button type="button" class="btn-ghost sm" (click)="startRecording()" [disabled]="busy()">
            🎙 Registra un audio
          </button>
          <label class="btn-ghost sm file"
            >Carica un file audio
            <input type="file" [accept]="ACCEPT" (change)="pickFile($event)" [disabled]="busy()" />
          </label>
        }
      </div>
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
      }
      <div class="actions">
        <button type="submit" class="btn-primary" [disabled]="!canSend()">
          {{ busy() ? 'Invio…' : 'Invia il feedback' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .fb {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .lbl {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--ink-2);
    }
    .field {
      width: 100%;
      box-sizing: border-box;
      padding: 9px 11px;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      font-size: 13.5px;
      resize: vertical;
    }
    .audio-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      align-items: center;
    }
    .rec {
      display: flex;
      gap: 10px;
      align-items: center;
      flex-wrap: wrap;
    }
    .rec.live {
      color: #b42318;
      font-weight: 600;
      font-size: 13px;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #b42318;
      animation: pulse 1s infinite;
    }
    @keyframes pulse {
      50% {
        opacity: 0.3;
      }
    }
    .meta {
      font-size: 12px;
      color: var(--ink-3);
    }
    .file {
      position: relative;
      cursor: pointer;
    }
    .file input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
      width: 100%;
    }
    .btn-ghost.sm,
    .btn-primary.sm {
      padding: 6px 12px;
      font-size: 12.5px;
    }
    .err {
      margin: 0;
      color: #b42318;
      font-size: 12.5px;
    }
    .bar {
      height: 6px;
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
export class FeedbackFormComponent implements OnDestroy {
  private readonly api = inject(TrainingApiService);
  private readonly toast = inject(ToastService);

  readonly submissionId = input.required<number>();
  readonly sent = output<void>();

  readonly ACCEPT = ACCEPT;
  readonly note = signal('');
  readonly recorded = signal<Recorded | null>(null);
  readonly recording = signal(false);
  readonly elapsed = signal(0);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly progress = signal<number | null>(null);
  readonly canSend = computed(
    () =>
      !this.busy() &&
      !this.recording() &&
      (this.note().trim().length > 0 || this.recorded() !== null),
  );

  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private startedAt = 0;

  val(e: Event) {
    return (e.target as HTMLTextAreaElement).value;
  }
  dur(s: number) {
    return formatDuration(s) || '0:00';
  }
  size(b: number) {
    return formatSize(b);
  }

  async startRecording() {
    this.error.set(null);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      this.error.set('Permesso al microfono negato: controlla le impostazioni del browser.');
      return;
    }
    const mime =
      RECORD_TYPES.find(
        (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
      ) ?? '';
    try {
      this.recorder = new MediaRecorder(this.stream, mime ? { mimeType: mime } : {});
    } catch {
      this.error.set('Questo browser non supporta la registrazione audio: carica un file.');
      this.release();
      return;
    }
    this.chunks = [];
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.onstop = () => {
      const type = this.recorder?.mimeType || mime || 'audio/webm';
      const blob = new Blob(this.chunks, { type });
      this.recorded.set({
        blob,
        mime: type.split(';')[0],
        name: `feedback.${extensionForMime(type)}`,
        seconds: Math.round((Date.now() - this.startedAt) / 1000),
        url: URL.createObjectURL(blob),
      });
      this.release();
    };
    this.recorder.start(1000);
    this.startedAt = Date.now();
    this.elapsed.set(0);
    this.recording.set(true);
    this.timer = setInterval(
      () => this.elapsed.set(Math.round((Date.now() - this.startedAt) / 1000)),
      500,
    );
  }

  stopRecording() {
    if (this.recorder?.state === 'recording') this.recorder.stop();
    this.recording.set(false);
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  discard() {
    const r = this.recorded();
    if (r) URL.revokeObjectURL(r.url);
    this.recorded.set(null);
  }

  pickFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    const problem = fileProblem(f);
    if (problem) {
      this.error.set(problem);
      return;
    }
    this.error.set(null);
    this.recorded.set({
      blob: f,
      mime: mimeFor(f.name, f.type),
      name: f.name,
      seconds: 0,
      url: URL.createObjectURL(f),
    });
  }

  async send(e: Event) {
    e.preventDefault();
    if (!this.canSend()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      let audioPath: string | undefined;
      let seconds: number | undefined;
      const r = this.recorded();
      if (r) {
        const sign = await firstValue(
          this.api.sign({
            kind: 'feedback',
            filename: r.name,
            mimeType: r.mime,
            size: r.blob.size,
            submissionId: this.submissionId(),
          }),
        );
        this.progress.set(0);
        await this.api.uploadTracked(sign.signedUrl, r.blob, r.mime, (p) => this.progress.set(p));
        audioPath = sign.path;
        seconds = r.seconds || undefined;
      }
      await firstValue(
        this.api.addFeedback(this.submissionId(), {
          note: this.note().trim() || undefined,
          audioPath,
          audioDurationSeconds: seconds,
        }),
      );
      this.toast.success('Feedback inviato');
      this.note.set('');
      this.discard();
      this.sent.emit();
    } catch (err) {
      this.error.set(
        (err as { error?: { message?: string }; message?: string })?.error?.message ??
          (err as Error)?.message ??
          "Errore durante l'invio",
      );
    } finally {
      this.busy.set(false);
      this.progress.set(null);
    }
  }

  private release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  ngOnDestroy() {
    this.stopRecording();
    this.release();
    this.discard();
  }
}

const firstValue = <T>(o: Observable<T>) => firstValueFrom(o);
