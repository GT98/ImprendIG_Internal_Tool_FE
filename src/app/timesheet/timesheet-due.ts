export interface TimesheetDue {
  month: string;
  /** AAAA-MM-GG */
  deadline: string;
  overdue: boolean;
  /** giorni alla scadenza (0 = oggi, negativo = in ritardo) */
  daysLeft: number;
  status: string;
}

const MONTHS = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

/** "2026-12" → "dicembre 2026" */
export function monthName(month: string): string {
  const [y, m] = month.split('-');
  return `${MONTHS[parseInt(m, 10) - 1]} ${y}`;
}

/** "2026-12-03" → "3 dicembre" */
export function dayName(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${parseInt(d, 10)} ${MONTHS[parseInt(m, 10) - 1]}`;
}

export interface BannerText {
  title: string;
  detail: string;
}

/** Testo del banner: cosa fare, entro quando, e quanto manca o quanto è in ritardo */
export function bannerText(due: TimesheetDue): BannerText {
  const month = monthName(due.month);
  if (due.status === 'revision') {
    return {
      title: `Timesheet di ${month}: serve una correzione`,
      detail: "L'amministrazione ha chiesto di rivederlo. Correggilo e invialo di nuovo.",
    };
  }
  const by = dayName(due.deadline);
  if (due.overdue) {
    const days = -due.daysLeft;
    return {
      title: `Timesheet di ${month}: in ritardo`,
      detail: `Era da inviare entro il ${by} (${days === 1 ? '1 giorno' : `${days} giorni`} di ritardo). Controlla le provvigioni e invialo ora.`,
    };
  }
  const left =
    due.daysLeft === 0
      ? 'scade oggi'
      : due.daysLeft === 1
        ? 'manca 1 giorno'
        : `mancano ${due.daysLeft} giorni`;
  return {
    title: `Timesheet di ${month}: da inviare`,
    detail: `Controlla le tue provvigioni, conferma che è tutto corretto o segnala l'errore, entro il ${by} (${left}).`,
  };
}
