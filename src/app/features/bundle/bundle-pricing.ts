/**
 * Prezzi delle Academy in bundle. Le regole sono quelle del calcolatore su Notion ("Prezzi"):
 * - Listino: Base 1.600 €, Avanzato 1.200 €.
 * - Base + Avanzato della stessa Academy acquistati insieme: −100 € (l'Avanzato costa 1.100 €).
 * - Più Academy: lo sconto sulla Base dipende da quante Academy avrà il cliente dopo l'acquisto, comprese quelle
 *   già possedute (2 → −200 €, 3 → −300 € l'una); si applica solo alle Base acquistate ora, mai retroattivo.
 * - Avanzato: −100 € su ogni Avanzato acquistato ora (upgrade o Base + Avanzato) se il cliente avrà almeno
 *   2 Avanzate dopo l'acquisto, comprese quelle già possedute.
 * - Unica soluzione: −100 € sulla parte Base e −100 € sulla parte Avanzata.
 * - Un upgrade fatto in un secondo momento non ha lo sconto "insieme": 1.200 € (1.100 € in unica).
 */
export type Academy = 'ugc' | 'social' | 'travel';
export type Owned = 'none' | 'base' | 'advanced';
export type Payment = 'unico' | 'rate';

export const ACADEMIES: { key: Academy; label: string }[] = [
  { key: 'ugc', label: 'UGC Level Up' },
  { key: 'social', label: 'Social' },
  { key: 'travel', label: 'Travel' },
];

export const BASE_LIST = 1600;
export const ADVANCED_LIST = 1200;
const TOGETHER_DISCOUNT = 100;
const ADVANCED_MULTI_DISCOUNT = 100;
const UNICO_DISCOUNT_PER_PART = 100;
const baseMultiDiscount = (academiesAfter: number) =>
  academiesAfter >= 3 ? 300 : academiesAfter === 2 ? 200 : 0;

export interface AcademyChoice {
  owned: Owned;
  base: boolean;
  advanced: boolean;
}
export type Choices = Record<Academy, AcademyChoice>;

export interface Discount {
  label: string;
  amount: number;
}
export interface QuoteLine {
  academy: Academy;
  academyLabel: string;
  kind: 'base' | 'base_advanced' | 'upgrade';
  label: string;
  list: number;
  discounts: Discount[];
  total: number;
}
export type Quote =
  | {
      valid: true;
      lines: QuoteLine[];
      list: number;
      discount: number;
      total: number;
      /** academy che avrà il cliente dopo l'acquisto */
      academiesAfter: number;
      advancedAfter: number;
    }
  | { valid: false; reason: string };

export const emptyChoices = (): Choices => ({
  ugc: { owned: 'none', base: false, advanced: false },
  social: { owned: 'none', base: false, advanced: false },
  travel: { owned: 'none', base: false, advanced: false },
});

export function quote(choices: Choices, payment: Payment): Quote {
  const labelOf = (a: Academy) => ACADEMIES.find((x) => x.key === a)!.label;
  let academiesAfter = 0;
  let advancedAfter = 0;

  for (const { key } of ACADEMIES) {
    const c = choices[key];
    if (c.base && c.owned !== 'none')
      return { valid: false, reason: `${labelOf(key)}: la Base ce l'ha già.` };
    if (c.advanced && c.owned === 'advanced')
      return { valid: false, reason: `${labelOf(key)}: l'Avanzato ce l'ha già.` };
    if (c.advanced && !c.base && c.owned === 'none')
      return {
        valid: false,
        reason: `${labelOf(key)}: l'Avanzato richiede la Base (seleziona anche la Base).`,
      };
    if (c.owned !== 'none' || c.base) academiesAfter++;
    if (c.owned === 'advanced' || c.advanced) advancedAfter++;
  }

  const lines: QuoteLine[] = [];
  for (const { key, label } of ACADEMIES) {
    const c = choices[key];
    if (!c.base && !c.advanced) continue;
    const discounts: Discount[] = [];
    let list = 0;
    if (c.base) {
      list += BASE_LIST;
      const multi = baseMultiDiscount(academiesAfter);
      if (multi)
        discounts.push({ label: `${academiesAfter} Academy: sconto sulla Base`, amount: multi });
      if (payment === 'unico')
        discounts.push({
          label: 'Pagamento in unica soluzione (Base)',
          amount: UNICO_DISCOUNT_PER_PART,
        });
    }
    if (c.advanced) {
      list += ADVANCED_LIST;
      if (c.base)
        discounts.unshift({ label: 'Avanzato acquistato con la Base', amount: TOGETHER_DISCOUNT });
      if (advancedAfter >= 2)
        discounts.push({
          label: `${advancedAfter} Academy Avanzate: sconto sull'Avanzato`,
          amount: ADVANCED_MULTI_DISCOUNT,
        });
      if (payment === 'unico')
        discounts.push({
          label: 'Pagamento in unica soluzione (Avanzato)',
          amount: UNICO_DISCOUNT_PER_PART,
        });
    }
    const off = discounts.reduce((s, d) => s + d.amount, 0);
    lines.push({
      academy: key,
      academyLabel: label,
      kind: c.base && c.advanced ? 'base_advanced' : c.base ? 'base' : 'upgrade',
      label:
        c.base && c.advanced
          ? `${label} Avanzato`
          : c.base
            ? `${label} Base`
            : `${label} upgrade ad Avanzato`,
      list,
      discounts,
      total: list - off,
    });
  }
  if (!lines.length) return { valid: false, reason: 'Seleziona cosa vuole acquistare.' };

  const list = lines.reduce((s, l) => s + l.list, 0);
  const total = lines.reduce((s, l) => s + l.total, 0);
  return { valid: true, lines, list, discount: list - total, total, academiesAfter, advancedAfter };
}
