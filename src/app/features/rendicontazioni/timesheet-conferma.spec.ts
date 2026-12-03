import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { CommesseApiService } from '../../commesse/commesse-api.service';
import { ReportingApiService, type MonthlyReportDto } from '../../reporting/reporting-api.service';
import { ToastService } from '../../shared/toast.service';
import { TimesheetApiService, type TimesheetDto } from '../../timesheet/timesheet-api.service';
import { TimesheetReminderService } from '../../timesheet/timesheet-reminder.service';
import { RendicontazioniComponent } from './rendicontazioni.component';

const report = {
  employee: { id: 1, type: 'seller', name: 'Giulia', email: 'g@x.it' },
  month: '',
  commissions: [],
  timesheetItems: [],
  timesheetId: 7,
  timesheetStatus: 'draft',
  subtotalCommissions: 100,
  subtotalTimesheetItems: 0,
  grossTotal: 100,
  balance: { id: null, current: 0, notes: null },
  netPayable: 100,
  balanceAfterPayment: 0,
} as unknown as MonthlyReportDto;

const sheet = (over: Partial<TimesheetDto> = {}): TimesheetDto => ({
  id: 7,
  month: '',
  status: 'draft',
  adminNotes: null,
  submittedAt: null,
  confirmedCommissions: null,
  confirmedTotal: null,
  hasIssues: false,
  issuesNote: null,
  items: [],
  ...over,
});

function setup(ts: TimesheetDto, due: unknown = null) {
  const submit = vi
    .fn()
    .mockReturnValue(
      of(sheet({ status: 'ready', submittedAt: '2026-12-02T10:00:00Z', confirmedTotal: 100 })),
    );
  const reopen = vi.fn().mockReturnValue(of(sheet()));
  const refresh = vi.fn();
  TestBed.configureTestingModule({
    imports: [RendicontazioniComponent],
    providers: [
      {
        provide: AuthService,
        useValue: {
          currentUser: signal({ id: 1, role: 'venditore', sellerId: 4, setterId: null }),
        },
      },
      {
        provide: ReportingApiService,
        useValue: { getMyReport: () => of(report), submitMyTimesheet: submit },
      },
      { provide: TimesheetApiService, useValue: { getMy: () => of(ts), reopen } },
      { provide: TimesheetReminderService, useValue: { due: signal(due), refresh } },
      { provide: CommesseApiService, useValue: { findAll: () => of([]) } },
      { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(RendicontazioniComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, c: fixture.componentInstance, el, submit, reopen, refresh };
}

describe('Timesheet: conferma del dipendente', () => {
  it('bozza del mese in corso: promemoria sopra lo stato e conferma nel riquadro dello stato e si invia "tutto corretto" senza nota', () => {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const { c, el, submit, refresh } = setup(sheet(), {
      month,
      deadline: `${month}-28`,
      overdue: false,
      daysLeft: 3,
      status: 'draft',
    });
    expect(el.querySelector('.due-strip')?.textContent).toContain('da confermare');
    expect(el.querySelector('.ts-status-actions')?.textContent).toContain('Conferma timesheet');
    expect(c.canSend()).toBe(true);
    c.submitTimesheet();
    expect(submit).toHaveBeenCalledWith(c.month(), undefined);
    expect(refresh).toHaveBeenCalledWith(true);
  });

  it('fuori dalla finestra di fine mese (nessuna scadenza): niente promemoria né pulsanti di conferma', () => {
    const { el } = setup(sheet());
    expect(el.querySelector('.due-strip')).toBeNull();
    expect(el.querySelector('.ts-status-actions')?.textContent).not.toContain('Conferma timesheet');
  });

  it('segnalazione: serve una descrizione di almeno 10 caratteri, e viene inviata', () => {
    const { c, submit } = setup(sheet());
    c.confirmMode.set('issue');
    expect(c.canSend()).toBe(false);
    c.submitTimesheet();
    expect(submit).not.toHaveBeenCalled();
    c.issueText.set('  manca la rata di Rossi  ');
    expect(c.canSend()).toBe(true);
    c.submitTimesheet();
    expect(submit).toHaveBeenCalledWith(c.month(), 'manca la rata di Rossi');
  });

  it('inviato: niente CTA e nessuna riapertura', () => {
    const { el } = setup(
      sheet({ status: 'ready', submittedAt: '2026-12-02T10:00:00Z', confirmedTotal: 100 }),
    );
    expect(el.querySelector('.confirm-card.done')?.textContent).toContain(
      'Hai confermato che è tutto corretto',
    );
    expect(el.querySelector('.ts-status-actions')?.textContent).not.toContain('Conferma timesheet');
    expect(el.textContent).not.toContain('Riapri');
  });

  it('segnalazione già inviata: la nota resta visibile', () => {
    const { el } = setup(
      sheet({
        status: 'ready',
        hasIssues: true,
        issuesNote: 'manca una rata',
        confirmedTotal: 100,
      }),
    );
    expect(el.querySelector('.confirm-card.done')?.textContent).toContain(
      'Hai segnalato un errore',
    );
    expect(el.querySelector('.confirm-card.done')?.textContent).toContain('manca una rata');
  });

  it('se gli importi cambiano dopo la conferma, lo dice', () => {
    const { c, el } = setup(
      sheet({ status: 'ready', confirmedTotal: 80, submittedAt: '2026-12-02T10:00:00Z' }),
    );
    expect(c.changedAfterConfirm()).toBe(true);
    expect(el.querySelector('.confirm-warn')?.textContent).toContain('sono cambiati');
  });

  it('un mese vecchio non si può inviare', () => {
    const { c, el, fixture } = setup(sheet());
    c.month.set('2020-01');
    fixture.detectChanges();
    expect(c.canSubmitMonth()).toBe(false);
    expect(el.querySelector('.ts-status-actions')?.textContent).not.toContain('Conferma timesheet');
  });

  it('arrivando dal banner si apre sul mese da inviare, anche se è quello scorso', () => {
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevIso = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    const { c } = setup(sheet(), {
      month: prevIso,
      deadline: '2026-12-03',
      overdue: false,
      daysLeft: 2,
      status: 'draft',
    });
    expect(c.month()).toBe(prevIso);
  });

  it("se l'utente cambia mese, il banner non lo riporta indietro", () => {
    const { c } = setup(sheet(), {
      month: '2026-11',
      deadline: '2026-12-03',
      overdue: false,
      daysLeft: 2,
      status: 'draft',
    });
    c.nextMonth();
    const chosen = c.month();
    TestBed.tick();
    expect(c.month()).toBe(chosen);
  });
});
