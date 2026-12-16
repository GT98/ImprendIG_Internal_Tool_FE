import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

const API = `${environment.apiUrl}/training`;

export interface TrainingMe {
  isAdmin: boolean;
  isTrainer: boolean;
  isParticipant: boolean;
  sellerId: number | null;
  /** vede la voce di menu */
  visible: boolean;
  canUpload: boolean;
  /** audio in attesa di feedback (formatrice e admin) */
  pending: number;
  /** feedback non ancora letti (partecipante) */
  unseen: number;
}

export interface FeedbackDto {
  id: number;
  authorName: string;
  note: string | null;
  audioUrl: string | null;
  audioDurationSeconds: number | null;
  seen: boolean;
  createdAt: string;
}

export interface SubmissionDto {
  id: number;
  sellerId: number;
  sellerName: string;
  /** la chiamata del portale a cui è legato l'audio */
  leadId: number | null;
  /** esercizio caricato senza una chiamata del portale: lo descrive il titolo */
  isExercise: boolean;
  callName: string;
  callAt: string | null;
  title: string;
  callDate: string | null;
  filename: string;
  sizeBytes: number;
  durationSeconds: number | null;
  audioUrl: string | null;
  createdAt: string;
  feedback: FeedbackDto[];
}

/** Una chiamata della venditrice tra cui scegliere a quale legare l'audio */
export interface MyCall {
  leadId: number;
  name: string;
  status: string;
  callAt: string;
  /** audio già caricati per questa chiamata */
  audioCount: number;
}

export interface AccessRow {
  sellerId: number;
  name: string;
  email: string | null;
  hasTelegram: boolean;
  hasAccount: boolean;
  isParticipant: boolean;
  isTrainer: boolean;
  submissions: number;
  lastUpload: string | null;
}

export interface SignedUpload {
  path: string;
  signedUrl: string;
  token: string;
}

/** Avanzamento di un upload: percentuale, poi "fatto" */
export type UploadProgress = { percent: number } | { done: true };

@Injectable({ providedIn: 'root' })
export class TrainingApiService {
  private readonly http = inject(HttpClient);

  me(): Observable<TrainingMe> {
    return this.http.get<TrainingMe>(`${API}/me`);
  }

  listAccess(): Observable<AccessRow[]> {
    return this.http.get<AccessRow[]>(`${API}/access`);
  }

  setAccess(sellerId: number, body: { isParticipant?: boolean; isTrainer?: boolean }) {
    return this.http.put<{ sellerId: number; isParticipant: boolean; isTrainer: boolean }>(
      `${API}/access/${sellerId}`,
      body,
    );
  }

  deleteSellerData(sellerId: number) {
    return this.http.delete<{ submissions: number; files: number }>(
      `${API}/access/${sellerId}/data`,
    );
  }

  list(
    opts: { sellerId?: number; status?: 'pending' | 'answered' } = {},
  ): Observable<SubmissionDto[]> {
    let params = new HttpParams();
    if (opts.sellerId) params = params.set('sellerId', String(opts.sellerId));
    if (opts.status) params = params.set('status', opts.status);
    return this.http.get<SubmissionDto[]>(`${API}/submissions`, { params });
  }

  sign(body: {
    kind: 'call' | 'feedback';
    filename: string;
    mimeType: string;
    size: number;
    submissionId?: number;
  }) {
    return this.http.post<SignedUpload>(`${API}/uploads/sign`, body);
  }

  /** Le mie chiamate recenti (ultimi 90 giorni, già avvenute) */
  myCalls(): Observable<MyCall[]> {
    return this.http.get<MyCall[]>(`${API}/my-calls`);
  }

  createSubmission(body: {
    path: string;
    filename: string;
    /** la chiamata del portale; senza, l'audio è un esercizio e serve il titolo */
    leadId?: number;
    title?: string;
    durationSeconds?: number;
  }) {
    return this.http.post<SubmissionDto>(`${API}/submissions`, body);
  }

  addFeedback(
    id: number,
    body: { note?: string; audioPath?: string; audioDurationSeconds?: number },
  ) {
    return this.http.post<SubmissionDto>(`${API}/submissions/${id}/feedback`, body);
  }

  deleteSubmission(id: number) {
    return this.http.delete<{ ok: boolean }>(`${API}/submissions/${id}`);
  }

  deleteFeedback(id: number) {
    return this.http.delete<{ ok: boolean }>(`${API}/feedback/${id}`);
  }

  markSeen(id: number) {
    return this.http.post<{ ok: boolean }>(`${API}/submissions/${id}/seen`, {});
  }

  /** Come `upload`, ma come promessa con l'avanzamento in percentuale */
  uploadTracked(
    signedUrl: string,
    file: Blob,
    mimeType: string,
    onPercent: (p: number) => void,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      this.upload(signedUrl, file, mimeType).subscribe({
        next: (p) => {
          if ('percent' in p) onPercent(p.percent);
        },
        error: reject,
        complete: resolve,
      });
    });
  }

  /**
   * Carica il file direttamente su Supabase con l'URL firmato. Si usa una richiesta diretta e non
   * HttpClient perché l'interceptor del portale aggiungerebbe il token di accesso a ogni richiesta,
   * compresa questa verso un altro dominio.
   */
  upload(signedUrl: string, file: Blob, mimeType: string): Observable<UploadProgress> {
    return new Observable<UploadProgress>((subscriber) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', signedUrl);
      xhr.setRequestHeader('Content-Type', mimeType);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable)
          subscriber.next({ percent: Math.round((e.loaded / e.total) * 100) });
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          subscriber.next({ done: true });
          subscriber.complete();
        } else {
          subscriber.error(new Error(`Caricamento non riuscito (${xhr.status})`));
        }
      };
      xhr.onerror = () =>
        subscriber.error(new Error('Caricamento non riuscito: controlla la connessione'));
      xhr.onabort = () => subscriber.complete();
      xhr.send(file);
      // annullare l'osservazione interrompe l'upload
      return () => {
        if (xhr.readyState !== XMLHttpRequest.DONE) xhr.abort();
      };
    });
  }
}
