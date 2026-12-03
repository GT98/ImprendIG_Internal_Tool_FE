import type { CatalogPricePlan, CatalogService } from '../../catalog/catalog-api.service';
import { findCatalogMatch } from './bundle-catalog';
import { emptyChoices, quote, type Choices, type Payment } from './bundle-pricing';

const plan = (id: number, rates: number, total: number): CatalogPricePlan => ({
  id,
  name: rates === 1 ? 'Rata Unica' : `(${rates} Rate)`,
  basePrice: total,
  installmentCount: rates,
  installmentAmount: Math.ceil(total / rates),
  totalAmount: total,
  stripePaymentLink: `https://buy.test/${id}`,
  stripePriceId: `price_${id}`,
  itaStripePriceId: null,
  itaStripePaymentLink: null,
  billingType: rates === 1 ? 'one_time' : 'recurring',
});

const svc = (
  id: number,
  name: string,
  base: CatalogPricePlan[],
  adv: CatalogPricePlan[],
): CatalogService => ({
  id,
  name,
  isActive: true,
  client: { id: 7, name: 'Bundle' },
  variants: [
    { id: id * 10, name: 'BASE', pricePlans: base },
    { id: id * 10 + 1, name: 'Avanzato', pricePlans: adv },
  ],
});

const CATALOG: CatalogService[] = [
  svc(2, 'ImprendIG Social Academy', [plan(1, 1, 1500), plan(2, 2, 1600)], [plan(3, 1, 2500)]),
  svc(
    11,
    'IIG Social Academy + IIG Travel Academy',
    [plan(10, 1, 2600), plan(11, 2, 2800), plan(12, 3, 2800)],
    [plan(13, 1, 4400), plan(14, 2, 4900)], // 4.900: il catalogo ha un totale diverso dalle regole (4.800)
  ),
];

function want(
  keys: ('social' | 'travel' | 'ugc')[],
  kind: 'b' | 'ba',
  owned: Choices['ugc']['owned'] = 'none',
) {
  const c = emptyChoices();
  for (const k of keys) {
    c[k].base = true;
    c[k].advanced = kind === 'ba';
    c[k].owned = owned === 'none' ? 'none' : owned;
  }
  return c;
}
const match = (c: Choices, p: Payment) => findCatalogMatch(CATALOG, quote(c, p), p);

describe('Collegamento tra il calcolo e i piani del catalogo', () => {
  it('una Academy sola: usa il servizio della singola Academy', () => {
    const m = match(want(['social'], 'b'), 'unico');
    expect(m?.serviceName).toBe('ImprendIG Social Academy');
    expect(m?.options.map((o) => [o.rates, o.matches])).toEqual([[1, true]]);
  });

  it('due Academy Base: usa il bundle e propone le rate con il link di ognuna', () => {
    const m = match(want(['travel', 'social'], 'b'), 'rate');
    expect(m?.serviceName).toBe('IIG Social Academy + IIG Travel Academy');
    expect(m?.variantName).toBe('BASE');
    expect(m?.options.map((o) => o.rates)).toEqual([2, 3]);
    expect(m?.options.every((o) => o.matches)).toBe(true);
  });

  it('segnala quando il totale del catalogo è diverso da quello delle regole', () => {
    const m = match(want(['social', 'travel'], 'ba'), 'rate');
    expect(m?.options[0].catalogTotal).toBe(4900);
    expect(m?.options[0].matches).toBe(false);
    expect(match(want(['social', 'travel'], 'ba'), 'unico')?.options[0].matches).toBe(true);
  });

  it("senza servizio dedicato, per upgrade o con Academy già possedute non c'è il link", () => {
    expect(match(want(['ugc', 'social'], 'b'), 'unico')).toBeNull(); // nel catalogo di prova manca il bundle
    const up = emptyChoices();
    up.travel.owned = 'base';
    up.travel.advanced = true;
    expect(match(up, 'unico')).toBeNull();
    const mix = emptyChoices();
    mix.social.base = true;
    mix.travel.base = true;
    mix.travel.advanced = true;
    expect(match(mix, 'unico')).toBeNull();
  });
});
