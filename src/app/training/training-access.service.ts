import { effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { TrainingApiService, type TrainingMe } from './training-api.service';

/**
 * Chi può usare la Formazione vendita. L'abilitazione la decide l'amministrazione e può cambiare dopo
 * il login, quindi non sta nel token: si chiede al backend all'accesso, a ogni cambio pagina (al massimo
 * una volta al minuto) e dopo ogni azione.
 */
@Injectable({ providedIn: 'root' })
export class TrainingAccessService {
  private readonly api = inject(TrainingApiService);
  private readonly auth = inject(AuthService);

  readonly me = signal<TrainingMe | null>(null);
  private lastFetch = 0;

  constructor() {
    effect(() => {
      const user = this.auth.currentUser();
      // i clienti dell'area clienti non hanno nulla a che fare con la formazione
      if (!user || user.role === 'client') {
        this.me.set(null);
        return;
      }
      this.refresh(true);
    });
  }

  refresh(force = false): void {
    const user = this.auth.currentUser();
    if (!user || user.role === 'client') return;
    const now = Date.now();
    if (!force && now - this.lastFetch < 60_000) return;
    this.lastFetch = now;
    this.api.me().subscribe({
      next: (m) => this.me.set(m),
      // un errore di rete non deve far sparire il menu già mostrato
      error: () => undefined,
    });
  }
}
