import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, combineLatest, EMPTY, filter, forkJoin, switchMap } from 'rxjs';
import { IconComponent } from '../../shared/icon.component';
import { formatEuro } from '../../utils';
import { MonthNavComponent } from '../commissions/month-nav.component';
import { StatCardComponent } from '../../shared/stat-card.component';
import { ToastService } from '../../shared/toast.service';
import { AuthService } from '../../auth/auth.service';
import {
  ReportingApiService,
  MonthlyReportDto,
  TimesheetItemLine,
  EmployeeInfo,
  ReportSummaryItem,
  PartnerPayoutDto,
} from '../../reporting/reporting-api.service';
import { TimesheetApiService, TimesheetDto, TimesheetStatus, AdminTimesheetSummary } from '../../timesheet/timesheet-api.service';
import { TimesheetReminderService } from '../../timesheet/timesheet-reminder.service';
import { bannerText, dayName } from '../../timesheet/timesheet-due';
import { CommesseApiService, CommessaDto } from '../../commesse/commesse-api.service';
// TODO: reintrodurre saldo/credito/debito una volta definiti i dettagli funzionali
// import { BalanceModalComponent } from './balance-modal.component';

function currentMonthIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonth(iso: string): string {
  const [year, mon] = iso.split('-');
  const names = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno',
                  'Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
  return `${names[parseInt(mon, 10) - 1]} ${year}`;
}

function shiftMonth(iso: string, delta: number): string {
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

@Component({
  selector: 'app-rendicontazioni',
  imports: [IconComponent, FormsModule, MonthNavComponent, StatCardComponent],
  templateUrl: './rendicontazioni.component.html',
  styleUrl: './rendicontazioni.component.css',
})
export class RendicontazioniComponent {
  private readonly api = inject(ReportingApiService);
  private readonly timesheetApi = inject(TimesheetApiService);
  private readonly reminder = inject(TimesheetReminderService);
  private readonly commesseApi = inject(CommesseApiService);
  private readonly toast = inject(ToastService);
  readonly auth = inject(AuthService);

  readonly isAdmin = computed(() => this.auth.currentUser()?.role === 'admin');

  // ── Mese ──────────────────────────────────────────────────────
  readonly month = signal(currentMonthIso());
  readonly monthLabel = computed(() => formatMonth(this.month()));
  prevMonth() { this.monthChosen = true; this.month.update(m => shiftMonth(m, -1)); }
  nextMonth() { this.monthChosen = true; this.month.update(m => shiftMonth(m, +1)); }
  /** true se l'utente ha scelto un mese: da lì in poi non lo cambiamo noi */
  private monthChosen = false;

  // ── Admin: Tab ─────────────────────────────────────────────────
  readonly activeTab = signal<'riepilogo' | 'timesheets' | 'payout'>('riepilogo');

  // ── Admin: Riepilogo ───────────────────────────────────────────
  readonly summaryItems   = signal<ReportSummaryItem[]>([]);
  readonly summaryLoading = signal(true);
  readonly summaryError   = signal(false);

  readonly allEmployees = computed<EmployeeInfo[]>(() =>
    this.summaryItems().map(s => s.employee),
  );

  // ── Admin: Payout partner tab ──────────────────────────────────
  readonly payoutData    = signal<PartnerPayoutDto | null>(null);
  readonly payoutLoading = signal(false);
  readonly payoutError   = signal(false);
  readonly extraTitle    = signal('');
  readonly extraAmount   = signal('');
  readonly extraSaving   = signal(false);
  readonly extraRemovingId = signal<number | null>(null);
  readonly PARTNER_CLIENT_ID = 3;
  readonly payoutHistory = signal<PartnerPayoutDto[]>([]);

  // ── Admin: Timesheets tab ──────────────────────────────────────
  readonly adminTimesheets   = signal<AdminTimesheetSummary[]>([]);
  readonly tsTabLoading      = signal(false);
  readonly tsTabError        = signal(false);
  readonly approvingId       = signal<number | null>(null);
  readonly revisionId        = signal<number | null>(null);
  readonly revisionNotes     = signal('');
  readonly showRevisionForm  = signal<number | null>(null);

  // ── Employee: timesheet ────────────────────────────────────────
  readonly myReport        = signal<MonthlyReportDto | null>(null);
  readonly myReportLoading = signal(false);
  readonly myReportError   = signal(false);
  readonly myTimesheet     = signal<TimesheetDto | null>(null);
  readonly myTsLoading     = signal(false);
  readonly myTsError       = signal(false);
  readonly submitting      = signal(false);
  /** Conferma: "ok" = tutto corretto, "issue" = c'è un errore da segnalare */
  readonly confirmMode     = signal<'ok' | 'issue'>('ok');
  readonly issueText       = signal('');
  /** Passo di conferma: l'invio è definitivo, si chiede una seconda volta */
  readonly askConfirm      = signal(false);
  readonly MIN_ISSUE_CHARS = 10;

  /** Si invia solo il mese in corso o quello appena chiuso */
  readonly canSubmitMonth = computed(() => {
    const now = new Date();
    const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevIso = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    return this.month() === cur || this.month() === prevIso;
  });

  /** Scadenza, se il mese guardato è quello da inviare */
  readonly dueForMonth = computed(() => {
    const d = this.reminder.due();
    return d && d.month === this.month() ? { ...d, ...bannerText(d), by: dayName(d.deadline) } : null;
  });

  /**
   * Timesheet da confermare: solo quando il server segnala una scadenza per questo mese, cioè negli
   * ultimi 7 giorni del mese o per il mese appena chiuso ancora da inviare (anche in ritardo).
   */
  readonly awaitingConfirm = computed(() => {
    const ts = this.myTimesheet();
    return !this.isAdmin() && this.canSubmitMonth() && !!this.dueForMonth()
      && !!ts && ts.status !== 'ready' && ts.status !== 'approved';
  });

  /** Dopo la conferma gli importi sono cambiati (es. una rata registrata dopo) */
  readonly changedAfterConfirm = computed(() => {
    const ts = this.myTimesheet();
    const r = this.myReport();
    return !!ts && !!r && ts.status === 'ready' && ts.confirmedTotal != null
      && Math.abs(Number(ts.confirmedTotal) - r.grossTotal) > 0.005;
  });

  readonly canSend = computed(() =>
    this.confirmMode() === 'ok' || this.issueText().trim().length >= this.MIN_ISSUE_CHARS);

  readonly catalog     = signal<CommessaDto[]>([]);
  readonly showCatalog = signal(false);
  readonly addingId    = signal<number | null>(null);
  readonly removingId  = signal<number | null>(null);

  readonly baseAmountPendingItem = signal<CommessaDto | null>(null);
  baseAmountInput = '';

  constructor() {
    // Il dipendente arriva dal banner: si apre sul mese da inviare (anche se è quello scorso), una volta sola
    effect(() => {
      const due = this.reminder.due();
      if (due && !this.monthChosen && !this.isAdmin()) {
        this.monthChosen = true;
        untracked(() => this.month.set(due.month));
      }
    });
    if (this.isAdmin()) {
      this.initAdminStreams();
    } else {
      this.initEmployeeStreams();
    }
  }

  private initAdminStreams() {
    toObservable(this.month).pipe(
      switchMap(m => {
        this.summaryLoading.set(true);
        this.summaryError.set(false);
        return this.api.getSummary(m).pipe(
          catchError(() => { this.summaryError.set(true); this.summaryLoading.set(false); return EMPTY; }),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(data => { this.summaryItems.set(data); this.summaryLoading.set(false); });

    combineLatest([toObservable(this.month), toObservable(this.activeTab)]).pipe(
      filter(([, tab]) => tab === 'timesheets'),
      switchMap(([m]) => {
        this.tsTabLoading.set(true);
        this.tsTabError.set(false);
        return this.timesheetApi.listAll(m).pipe(
          catchError(() => { this.tsTabError.set(true); this.tsTabLoading.set(false); return EMPTY; }),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(data => { this.adminTimesheets.set(data); this.tsTabLoading.set(false); });

    combineLatest([toObservable(this.month), toObservable(this.activeTab)]).pipe(
      filter(([, tab]) => tab === 'payout'),
      switchMap(([m]) => {
        this.payoutLoading.set(true);
        this.payoutError.set(false);
        return this.api.getPartnerPayout(this.PARTNER_CLIENT_ID, m).pipe(
          catchError(() => { this.payoutError.set(true); this.payoutLoading.set(false); return EMPTY; }),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(data => { this.payoutData.set(data); this.payoutLoading.set(false); });

    toObservable(this.activeTab).pipe(
      filter(tab => tab === 'payout'),
      switchMap(() => this.api.getPartnerPayoutHistory(this.PARTNER_CLIENT_ID).pipe(catchError(() => EMPTY))),
      takeUntilDestroyed(),
    ).subscribe(rows => this.payoutHistory.set(rows));
  }

  private initEmployeeStreams() {
    const user = this.auth.currentUser();
    if (!user?.sellerId && !user?.setterId) return;

    toObservable(this.month).pipe(
      switchMap(m => {
        this.myReportLoading.set(true);
        this.myTsLoading.set(true);
        this.myReportError.set(false);
        this.myTsError.set(false);
        return forkJoin([
          this.api.getMyReport(m).pipe(catchError(() => { this.myReportError.set(true); return EMPTY; })),
          this.timesheetApi.getMy(m).pipe(catchError(() => { this.myTsError.set(true); return EMPTY; })),
        ]);
      }),
      takeUntilDestroyed(),
    ).subscribe(([report, ts]) => {
      this.myReport.set(report);
      this.myReportLoading.set(false);
      this.myTimesheet.set(ts);
      this.myTsLoading.set(false);
    });
  }

  reloadEmployee() {
    const user = this.auth.currentUser();
    if (!user?.sellerId && !user?.setterId) return;
    const m = this.month();
    forkJoin([this.api.getMyReport(m), this.timesheetApi.getMy(m)]).subscribe({
      next: ([report, ts]) => { this.myReport.set(report); this.myTimesheet.set(ts); },
    });
  }

  reloadSummary() {
    this.summaryLoading.set(true);
    this.api.getSummary(this.month()).subscribe({
      next: data => { this.summaryItems.set(data); this.summaryLoading.set(false); },
      error: () => { this.summaryError.set(true); this.summaryLoading.set(false); },
    });
  }

  reloadTsTab() {
    this.tsTabLoading.set(true);
    this.timesheetApi.listAll(this.month()).subscribe({
      next: data => { this.adminTimesheets.set(data); this.tsTabLoading.set(false); },
      error: () => { this.tsTabError.set(true); this.tsTabLoading.set(false); },
    });
  }

  loadPayout() {
    this.api.getPartnerPayout(this.PARTNER_CLIENT_ID, this.month()).subscribe({
      next: data => this.payoutData.set(data),
      error: () => this.payoutError.set(true),
    });
    this.api.getPartnerPayoutHistory(this.PARTNER_CLIENT_ID).subscribe({
      next: rows => this.payoutHistory.set(rows),
    });
  }

  readonly syncingFees = signal(false);

  syncStripeFees() {
    this.syncingFees.set(true);
    this.api.syncPartnerStripeFees(this.month()).subscribe({
      next: r => {
        this.syncingFees.set(false);
        const left = r.unmatched.length;
        if (left) this.toast.error(`${r.matched} commissioni lette, ${left} pagamenti non trovati su Stripe`);
        else this.toast.success(`${r.matched} commissioni Stripe aggiornate`);
        this.loadPayout();
      },
      error: () => { this.syncingFees.set(false); this.toast.error('Impossibile leggere le commissioni da Stripe'); },
    });
  }

  addPayoutExtra() {
    const title = this.extraTitle().trim();
    const amount = parseFloat(this.extraAmount().replace(',', '.'));
    if (!title || !(amount > 0)) {
      this.toast.error('Inserisci titolo e importo della spesa');
      return;
    }
    this.extraSaving.set(true);
    this.api.addPartnerPayoutExtra(this.PARTNER_CLIENT_ID, this.month(), title, amount).subscribe({
      next: () => {
        this.extraSaving.set(false);
        this.extraTitle.set('');
        this.extraAmount.set('');
        this.loadPayout();
      },
      error: () => { this.extraSaving.set(false); this.toast.error('Errore nel salvataggio della spesa'); },
    });
  }

  removePayoutExtra(id: number) {
    this.extraRemovingId.set(id);
    this.api.deletePartnerPayoutExtra(id).subscribe({
      next: () => { this.extraRemovingId.set(null); this.loadPayout(); },
      error: () => { this.extraRemovingId.set(null); this.toast.error('Errore nella rimozione della spesa'); },
    });
  }


  // ── Admin: approve / request revision ─────────────────────────
  approveTimesheet(ts: AdminTimesheetSummary) {
    this.approvingId.set(ts.id);
    this.timesheetApi.updateStatus(Number(ts.id), 'approved').subscribe({
      next: () => { this.approvingId.set(null); this.toast.success('Timesheet approvato'); this.reloadTsTab(); this.reloadSummary(); },
      error: () => { this.approvingId.set(null); this.toast.error('Errore'); },
    });
  }

  openRevisionForm(tsId: number) {
    this.revisionNotes.set('');
    this.showRevisionForm.set(tsId);
  }

  submitRevision(ts: AdminTimesheetSummary) {
    this.revisionId.set(ts.id);
    this.timesheetApi.updateStatus(Number(ts.id), 'revision', this.revisionNotes()).subscribe({
      next: () => {
        this.revisionId.set(null);
        this.showRevisionForm.set(null);
        this.toast.success('Revisione richiesta');
        this.reloadTsTab();
        this.reloadSummary();
      },
      error: () => { this.revisionId.set(null); this.toast.error('Errore'); },
    });
  }

  // ── Employee: timesheet status ─────────────────────────────────
  readonly tsStatusLabel: Record<TimesheetStatus, string> = {
    draft: 'Bozza',
    ready: 'In revisione',
    approved: 'Approvato',
    revision: 'Richiesta revisione',
  };

  /** Conferma e invia (o invia con una segnalazione): gli importi li fissa il server */
  submitTimesheet() {
    if (!this.canSend() || this.submitting()) return;
    const note = this.confirmMode() === 'issue' ? this.issueText().trim() : undefined;
    this.submitting.set(true);
    this.api.submitMyTimesheet(this.month(), note).subscribe({
      next: updated => {
        this.submitting.set(false);
        this.myTimesheet.set(updated);
        this.issueText.set('');
        this.confirmMode.set('ok');
        this.askConfirm.set(false);
        this.reminder.refresh(true);
        this.toast.success(note ? 'Segnalazione inviata: ti ricontatteremo' : 'Timesheet confermato e inviato');
      },
      error: err => {
        this.submitting.set(false);
        this.toast.error((err as { error?: { message?: string } })?.error?.message ?? "Errore durante l'invio");
      },
    });
  }

  // ── Employee: catalog / add items ──────────────────────────────
  openCatalog() {
    if (this.catalog().length === 0) {
      this.commesseApi.findAll().subscribe({
        next: items => { this.catalog.set(items); this.showCatalog.set(true); },
        error: () => this.toast.error('Errore nel caricamento catalogo'),
      });
    } else {
      this.showCatalog.set(true);
    }
  }

  addCatalogItem(item: CommessaDto) {
    if (item.type === 'percentage' && item.formulaType !== 'client_revenue') {
      this.baseAmountInput = '';
      this.baseAmountPendingItem.set(item);
      return;
    }
    this.doAddItem(item, undefined);
  }

  confirmBaseAmount() {
    const item = this.baseAmountPendingItem();
    if (!item) return;
    const v = parseFloat(this.baseAmountInput);
    if (isNaN(v) || v < 0) { this.toast.error('Inserisci un importo valido'); return; }
    this.baseAmountPendingItem.set(null);
    this.doAddItem(item, v);
  }

  private doAddItem(item: CommessaDto, baseAmount: number | undefined) {
    this.addingId.set(Number(item.id));
    this.timesheetApi.addItem(this.month(), Number(item.id), baseAmount).subscribe({
      next: () => { this.addingId.set(null); this.toast.success(`"${item.title}" aggiunta`); this.showCatalog.set(false); this.reloadEmployee(); },
      error: err => { this.addingId.set(null); this.toast.error(err?.error?.message ?? 'Errore durante l\'aggiunta'); },
    });
  }

  baseAmountPreview(): string {
    const item = this.baseAmountPendingItem();
    if (!item) return '0.00';
    return ((parseFloat(this.baseAmountInput) || 0) * Number(item.percentageRate ?? 0) / 100).toFixed(2);
  }

  removeTimesheetItem(itemId: number) {
    this.removingId.set(itemId);
    this.timesheetApi.removeItem(this.month(), itemId).subscribe({
      next: () => { this.removingId.set(null); this.reloadEmployee(); },
      error: () => { this.removingId.set(null); this.toast.error('Errore durante l\'eliminazione'); },
    });
  }

  // ── Admin: Dettaglio dipendente ────────────────────────────────
  readonly selectedEmployee = signal<EmployeeInfo | null>(null);
  readonly reportData    = signal<MonthlyReportDto | null>(null);
  readonly reportLoading = signal(false);
  readonly reportError   = signal(false);

  // Admin: aggiunta commesse per conto del dipendente
  readonly showAdminCatalog          = signal(false);
  readonly adminAddingId             = signal<number | null>(null);
  readonly adminRemovingId           = signal<number | null>(null);
  readonly adminBaseAmountPendingItem = signal<CommessaDto | null>(null);
  adminBaseAmountInput = '';

  selectEmployee(emp: EmployeeInfo) {
    this.selectedEmployee.set(emp);
    this.activeTab.set('riepilogo');
    this.loadReport(emp);
  }

  closeDetail() { this.selectedEmployee.set(null); this.reportData.set(null); this.reportError.set(false); }

  private loadReport(emp: EmployeeInfo) {
    this.reportLoading.set(true);
    this.reportError.set(false);
    this.reportData.set(null);
    const req$ = emp.type === 'dual' && emp.setterId
      ? this.api.getReportDual(Number(emp.id), emp.setterId, this.month())
      : this.api.getReport(emp.type, Number(emp.id), this.month());
    req$.subscribe({
      next: data => { this.reportData.set(data); this.reportLoading.set(false); },
      error: () => { this.reportError.set(true); this.reportLoading.set(false); },
    });
  }

  reloadReport() {
    const emp = this.selectedEmployee();
    if (emp) this.loadReport(emp);
  }

  openAdminCatalog() {
    if (this.catalog().length === 0) {
      this.commesseApi.findAll().subscribe({
        next: items => { this.catalog.set(items); this.showAdminCatalog.set(true); },
        error: () => this.toast.error('Errore nel caricamento catalogo'),
      });
    } else {
      this.showAdminCatalog.set(true);
    }
  }

  addAdminCatalogItem(item: CommessaDto) {
    if (item.type === 'percentage' && item.formulaType !== 'client_revenue') {
      this.adminBaseAmountInput = '';
      this.adminBaseAmountPendingItem.set(item);
      this.showAdminCatalog.set(false);
      return;
    }
    this.doAdminAddItem(item, undefined);
  }

  confirmAdminBaseAmount() {
    const item = this.adminBaseAmountPendingItem();
    if (!item) return;
    const v = parseFloat(this.adminBaseAmountInput);
    if (isNaN(v) || v < 0) { this.toast.error('Inserisci un importo valido'); return; }
    this.adminBaseAmountPendingItem.set(null);
    this.doAdminAddItem(item, v);
  }

  private doAdminAddItem(item: CommessaDto, baseAmount: number | undefined) {
    const emp = this.selectedEmployee();
    if (!emp) return;
    this.adminAddingId.set(Number(item.id));
    this.timesheetApi.addItemForSeller(Number(emp.id), this.month(), Number(item.id), baseAmount).subscribe({
      next: () => {
        this.adminAddingId.set(null);
        this.toast.success(`"${item.title}" aggiunta`);
        this.showAdminCatalog.set(false);
        this.reloadReport();
        this.reloadSummary();
      },
      error: err => { this.adminAddingId.set(null); this.toast.error(err?.error?.message ?? 'Errore durante l\'aggiunta'); },
    });
  }

  removeAdminTimesheetItem(itemId: number) {
    const emp = this.selectedEmployee();
    if (!emp) return;
    this.adminRemovingId.set(itemId);
    this.timesheetApi.removeItemForSeller(Number(emp.id), this.month(), itemId).subscribe({
      next: () => { this.adminRemovingId.set(null); this.reloadReport(); this.reloadSummary(); },
      error: () => { this.adminRemovingId.set(null); this.toast.error('Errore durante l\'eliminazione'); },
    });
  }

  adminBaseAmountPreview(): string {
    const item = this.adminBaseAmountPendingItem();
    if (!item) return '0.00';
    return ((parseFloat(this.adminBaseAmountInput) || 0) * Number(item.percentageRate ?? 0) / 100).toFixed(2);
  }

  // ── Balance modal ──────────────────────────────────────────────
  // TODO: reintrodurre saldo/credito/debito una volta definiti i dettagli funzionali
  // readonly showBalanceModal = signal(false);
  // onBalanceSaved() { this.showBalanceModal.set(false); this.reloadReport(); this.reloadSummary(); }

  // ── Print ──────────────────────────────────────────────────────
  openPrint() {
    const emp = this.selectedEmployee();
    if (!emp) return;
    if (emp.type === 'dual' && emp.setterId) {
      window.open(`/rendicontazioni/print?type=dual&sellerId=${emp.id}&setterId=${emp.setterId}&month=${this.month()}`, '_blank');
    } else {
      window.open(`/rendicontazioni/print?type=${emp.type}&id=${emp.id}&month=${this.month()}`, '_blank');
    }
  }

  openMyPrint() {
    const user = this.auth.currentUser();
    if (!user?.sellerId) return;
    window.open(`/rendicontazioni/print?type=seller&id=${user.sellerId}&month=${this.month()}`, '_blank');
  }

  // ── Helpers ───────────────────────────────────────────────────
  /** 12.227,97: punto sulle migliaia (anche a 4 cifre), virgola sui decimali */
  formatAmount(n: number | null | undefined): string { return formatEuro(n); }
  formatMonthLabel(m: string): string { return formatMonth(m); }
  // TODO: reintrodurre saldo/credito/debito una volta definiti i dettagli funzionali
  // balanceClass(b: number): string { return b < 0 ? 'neg' : b > 0 ? 'pos' : 'zero'; }

  tsItemLabel(item: TimesheetItemLine): string {
    return item.type === 'percentage'
      ? `${item.percentageRate}% di €${Number(item.baseAmount ?? 0).toFixed(2)}`
      : 'Fisso';
  }

  tsSubtotal = computed(() =>
    (this.myTimesheet()?.items ?? []).reduce((s, i) => s + Number(i.computedAmount), 0),
  );

  myGrossTotal = computed(() => {
    const r = this.myReport();
    return Math.round((Number(r?.subtotalCommissions ?? 0) + this.tsSubtotal()) * 100) / 100;
  });

  adminTsTotal(ts: AdminTimesheetSummary): number {
    return (ts.items ?? []).reduce((s, i) => s + Number(i.computedAmount), 0);
  }

  sellerName(ts: AdminTimesheetSummary): string {
    if (!ts.seller) return '—';
    return [ts.seller.name, ts.seller.lastName].filter(Boolean).join(' ') || ts.seller.email || '—';
  }

  readonly adminTsStatusLabel: Record<string, string> = {
    draft: 'Bozza',
    ready: 'Pronto per revisione',
    approved: 'Approvato',
    revision: 'Revisione richiesta',
  };

  /** Tipologia della provvigione: setting o vendita */
  commissionType(c: { role?: 'seller' | 'setter' }): string {
    return c.role === 'setter' ? 'Setting' : 'Vendita';
  }
}
