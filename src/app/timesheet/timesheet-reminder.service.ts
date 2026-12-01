import { effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { TimesheetApiService } from './timesheet-api.service';
import type { TimesheetDue } from './timesheet-due';

/**
 * Il timesheet ancora da inviare, per il banner sempre visibile. Si aggiorna all'accesso, a ogni cambio
 * pagina (al massimo una volta ogni minuto) e subito dopo un invio.
 */
@Injectable({ providedIn: 'root' })
export class TimesheetReminderService {
  private readonly api = inject(TimesheetApiService);
  private readonly auth = inject(AuthService);

  readonly due = signal<TimesheetDue | null>(null);
  private lastFetch = 0;

  constructor() {
    // all'accesso (o al cambio utente) si ricarica; all'uscita si svuota
    effect(() => {
      const user = this.auth.currentUser();
      if (!user || !user.sellerId || user.role === 'admin') {
        this.due.set(null);
        return;
      }
      this.refresh(true);
    });
  }

  refresh(force = false): void {
    const user = this.auth.currentUser();
    if (!user?.sellerId || user.role === 'admin') return;
    const now = Date.now();
    if (!force && now - this.lastFetch < 60_000) return;
    this.lastFetch = now;
    this.api.getStatus().subscribe({
      next: (r) => this.due.set(r.due),
      // il banner è un promemoria: se la chiamata fallisce non si blocca nulla
      error: () => undefined,
    });
  }
}
