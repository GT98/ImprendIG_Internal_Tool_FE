import type { CatalogPricePlan, CatalogService } from '../../catalog/catalog-api.service';
import { ACADEMIES, type Academy, type Payment, type Quote } from './bundle-pricing';

/** Parole che riconoscono l'Academy nel nome del servizio del catalogo */
const KEYWORD: Record<Academy, string> = { ugc: 'ugc', social: 'social', travel: 'travel' };

export interface PlanOption {
  plan: CatalogPricePlan;
  /** n. di rate (1 = unica soluzione) */
  rates: number;
  /** importo totale del piano nel catalogo */
  catalogTotal: number | null;
  /** il totale del catalogo coincide con quello calcolato dalle regole */
  matches: boolean;
}

export interface CatalogMatch {
  serviceName: string;
  variantName: string;
  options: PlanOption[];
}

const academiesOf = (name: string): Academy[] => {
  const n = name.toLowerCase();
  return ACADEMIES.map((a) => a.key).filter((k) => n.includes(KEYWORD[k]));
};

/**
 * Il servizio del catalogo che corrisponde all'acquisto: una Academy sola, oppure un bundle di 2 o 3
 * (nome tipo "Social + Travel"). Null se la combinazione non ha un servizio dedicato.
 */
function findService(catalog: CatalogService[], keys: Academy[]): CatalogService | null {
  const wanted = [...keys].sort().join();
  return (
    catalog.find((s) => {
      if (!s.isActive) return false;
      const parts = s.name.split('+').length;
      if (parts !== keys.length) return false;
      return academiesOf(s.name).sort().join() === wanted;
    }) ?? null
  );
}

/**
 * I piani del catalogo (con price_id e link Stripe) per quello che il cliente compra. Si trovano solo per un
 * acquisto "pulito" di 1-3 Academy tutte Base oppure tutte Base + Avanzato; negli altri casi (upgrade, mix,
 * Academy già possedute) il prezzo non coincide con nessun piano e il link non c'è.
 * Per sicurezza si confronta il totale del piano con quello calcolato: se è diverso lo si segnala.
 */
export function findCatalogMatch(
  catalog: CatalogService[],
  q: Quote,
  payment: Payment,
): CatalogMatch | null {
  if (!q.valid) return null;
  const kinds = new Set(q.lines.map((l) => l.kind));
  if (kinds.size !== 1) return null;
  const kind = q.lines[0].kind;
  if (kind === 'upgrade') return null;

  const service = findService(
    catalog,
    q.lines.map((l) => l.academy),
  );
  if (!service) return null;
  const wantedVariant = kind === 'base' ? 'base' : 'avanzato';
  const variant = service.variants.find((v) => v.name.trim().toLowerCase() === wantedVariant);
  if (!variant) return null;

  const options: PlanOption[] = variant.pricePlans
    .filter((p) => !!p.stripePaymentLink)
    .map((plan) => ({
      plan,
      rates: plan.billingType === 'one_time' ? 1 : (plan.installmentCount ?? 1),
      catalogTotal: plan.totalAmount ?? plan.basePrice,
      matches: false,
    }))
    .filter((o) => (payment === 'unico' ? o.rates === 1 : o.rates > 1))
    .sort((a, b) => a.rates - b.rates);
  for (const o of options)
    o.matches = o.catalogTotal != null && Math.round(o.catalogTotal) === q.total;

  return options.length ? { serviceName: service.name, variantName: variant.name, options } : null;
}
