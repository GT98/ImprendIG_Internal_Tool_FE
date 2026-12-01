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
  it('bozza del mese in corso: compare il riquadro di conferma e si invia "tutto corretto" senza nota', () => {
    const { c, el, submit, refresh } = setup(sheet());
    expect(el.querySelector('.confirm-card')?.textContent).toContain('Conferma il timesheet');
    expect(c.canSend()).toBe(true);
    c.submitTimesheet();
    expect(submit).toHaveBeenCalledWith(c.month(), undefined);
    expect(refresh).toHaveBeenCalledWith(true);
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

  it('inviato: niente riquadro da compilare, si può riaprire', () => {
    const { c, el, fixture, reopen } = setup(
      sheet({ status: 'ready', submittedAt: '2026-12-02T10:00:00Z', confirmedTotal: 100 }),
    );
    expect(el.querySelector('.confirm-card.done')?.textContent).toContain(
      'Hai confermato che è tutto corretto',
    );
    expect(el.querySelector('.confirm-card:not(.done)')).toBeNull();
    c.recallTimesheet();
    expect(reopen).toHaveBeenCalledWith(c.month());
    fixture.detectChanges();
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
    expect(el.querySelector('.confirm-card:not(.done)')).toBeNull();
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
