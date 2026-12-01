import { bannerText, dayName, monthName, type TimesheetDue } from './timesheet-due';

const due = (over: Partial<TimesheetDue>): TimesheetDue => ({
  month: '2026-11',
  deadline: '2026-12-03',
  overdue: false,
  daysLeft: 2,
  status: 'draft',
  ...over,
});

describe('banner del timesheet', () => {
  it('nomi di mese e giorno', () => {
    expect(monthName('2026-12')).toBe('dicembre 2026');
    expect(dayName('2027-01-03')).toBe('3 gennaio');
  });

  it('da inviare: scadenza e giorni mancanti', () => {
    expect(bannerText(due({})).detail).toContain('entro il 3 dicembre (mancano 2 giorni)');
    expect(bannerText(due({ daysLeft: 1 })).detail).toContain('manca 1 giorno');
    expect(bannerText(due({ daysLeft: 0 })).detail).toContain('scade oggi');
    expect(bannerText(due({})).title).toBe('Timesheet di novembre 2026: da inviare');
  });

  it('in ritardo: dice di quanto', () => {
    const t = bannerText(due({ overdue: true, daysLeft: -1 }));
    expect(t.title).toContain('in ritardo');
    expect(t.detail).toContain('1 giorno di ritardo');
    expect(bannerText(due({ overdue: true, daysLeft: -5 })).detail).toContain(
      '5 giorni di ritardo',
    );
  });

  it('in revisione: chiede di correggere, senza scadenza', () => {
    const t = bannerText(due({ status: 'revision', overdue: true, daysLeft: -3 }));
    expect(t.title).toContain('serve una correzione');
    expect(t.detail).not.toContain('ritardo');
  });
});
