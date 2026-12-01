import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import type { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import type { TimesheetDto } from '../timesheet/timesheet-api.service';

const API_URL = environment.apiUrl;

export interface EmployeeInfo {
  id: number;
  type: 'seller' | 'setter' | 'dual';
  name: string;
  email: string;
  setterId?: number; // solo per type='dual': ID dell'entità setter abbinata
}

export interface CommissionLineItem {
  id: number;
  saleId: number | null;
  customerName: string;
  planName: string;
  installmentType: 'deposit' | 'balance';
  installmentNumber: number | null;
  totalInstallments: number | null;
  amount: number;
  percentage: number | null;
  role?: 'seller' | 'setter';
}

export interface TimesheetItemLine {
  id: number;
  description: string;
  type: 'fixed' | 'percentage';
  fixedAmount: number | null;
  percentageRate: number | null;
  baseAmount: number | null;
  computedAmount: number;
  notes: string | null;
}

export interface BalanceDto {
  id: number | null;
  current: number;
  notes: string | null;
}

export interface MonthlyReportDto {
  employee: EmployeeInfo;
  month: string;
  commissions: CommissionLineItem[];
  timesheetItems: TimesheetItemLine[];
  timesheetId: number | null;
  timesheetStatus: string | null;
  subtotalCommissions: number;
  subtotalTimesheetItems: number;
  grossTotal: number;
  balance: BalanceDto;
  netPayable: number;
  balanceAfterPayment: number;
}

export interface ReportSummaryItem {
  employee: EmployeeInfo; // EmployeeInfo.type già include 'dual'
  grossTotal: number;
  subtotalCommissions: number;
  subtotalTimesheetItems: number;
  balance: number;
  netPayable: number;
  timesheetStatus: string | null;
}

export interface AdjustBalancePayload {
  delta: number;
  notes?: string;
}

export interface PartnerPayoutExtraItem {
  id: number;
  title: string;
  amount: number;
}

export interface PartnerPayoutDto {
  month: string;
  partnerClientId: number;
  partnerPercentage: number;
  grossRevenue: number;
  otherAcademiesGross: number;
  partnerAcademyGross: number;
  sellerCommissions: number;
  otherCommissions: number;
  /** Commissioni Stripe sulla quota UGC / sulle altre academy dei bundle */
  stripeFees: number;
  otherStripeFees: number;
  /** Pagamenti con carta senza commissione Stripe ancora letta */
  missingStripeFees: number;
  extras: number;
  extraItems: PartnerPayoutExtraItem[];
  net: number;
  annaFee: number;
  /** Dal 2026-12: 10% dell'utile di Imprendig; prima 0 */
  annaShare: number;
  partnerUgcShare: number;
  partnerStripeShare: number;
  partnerCommissionShare: number;
  partnerExtrasShare: number;
  imprendigUgcShare: number;
  imprendigStripeShare: number;
  imprendigCommissionShare: number;
  imprendigExtrasShare: number;
  partnerGrossShare: number;
  partnerShare: number;
  partnerDirectReceived: number;
  partnerToPay: number;
  imprendigSplitShare: number;
  imprendigShare: number;
}

@Injectable({ providedIn: 'root' })
export class ReportingApiService {
  private readonly http = inject(HttpClient);

  getSummary(month: string): Observable<ReportSummaryItem[]> {
    return this.http.get<ReportSummaryItem[]>(`${API_URL}/reporting/summary`, { params: { month } });
  }

  getReport(type: string, id: number, month: string): Observable<MonthlyReportDto> {
    return this.http.get<MonthlyReportDto>(`${API_URL}/reporting/report`, {
      params: { type, id: String(id), month },
    });
  }

  getReportDual(sellerId: number, setterId: number, month: string): Observable<MonthlyReportDto> {
    return this.http.get<MonthlyReportDto>(`${API_URL}/reporting/report-dual`, {
      params: { sellerId: String(sellerId), setterId: String(setterId), month },
    });
  }

  getBalance(type: string, id: number): Observable<BalanceDto> {
    return this.http.get<BalanceDto>(`${API_URL}/reporting/balance/${type}/${id}`);
  }

  adjustBalance(type: string, id: number, dto: AdjustBalancePayload): Observable<{ balance: number; notes: string | null }> {
    return this.http.patch<{ balance: number; notes: string | null }>(
      `${API_URL}/reporting/balance/${type}/${id}`,
      dto,
    );
  }

  /** Conferma (o segnala un errore) e invia il proprio timesheet; gli importi li calcola il server */
  submitMyTimesheet(month: string, issuesNote?: string): Observable<TimesheetDto> {
    return this.http.post<TimesheetDto>(`${API_URL}/reporting/my-report/submit`, { issuesNote }, { params: { month } });
  }

  getMyReport(month: string): Observable<MonthlyReportDto> {
    return this.http.get<MonthlyReportDto>(`${API_URL}/reporting/my-report`, { params: { month } });
  }

  getPartnerPayout(clientId: number, month: string): Observable<PartnerPayoutDto> {
    return this.http.get<PartnerPayoutDto>(`${API_URL}/client-revenue/partner-payout`, {
      params: { clientId: String(clientId), month },
    });
  }

  addPartnerPayoutExtra(clientId: number, month: string, title: string, amount: number): Observable<unknown> {
    return this.http.post(`${API_URL}/client-revenue/partner-payout/extras`, { clientId, month, title, amount });
  }

  /** Legge da Stripe le commissioni mancanti delle rate pagate nel mese */
  syncPartnerStripeFees(month: string): Observable<{ matched: number; unmatched: unknown[] }> {
    return this.http.post<{ matched: number; unmatched: unknown[] }>(
      `${API_URL}/client-revenue/partner-payout/stripe-fees`, null, { params: { month } },
    );
  }

  deletePartnerPayoutExtra(id: number): Observable<unknown> {
    return this.http.delete(`${API_URL}/client-revenue/partner-payout/extras/${id}`);
  }

  getPartnerPayoutHistory(clientId: number, months = 12): Observable<PartnerPayoutDto[]> {
    return this.http.get<PartnerPayoutDto[]>(`${API_URL}/client-revenue/partner-payout/history`, {
      params: { clientId, months },
    });
  }

}
