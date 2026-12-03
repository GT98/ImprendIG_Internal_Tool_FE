import {
  ACADEMIES,
  emptyChoices,
  quote,
  type Academy,
  type Choices,
  type Owned,
  type Payment,
} from './bundle-pricing';

function pick(
  want: Partial<Record<Academy, 'b' | 'ba' | 'a'>>,
  owned: Partial<Record<Academy, Owned>> = {},
): Choices {
  const c = emptyChoices();
  for (const [k, v] of Object.entries(want) as [Academy, 'b' | 'ba' | 'a'][]) {
    c[k].base = v !== 'a';
    c[k].advanced = v !== 'b';
  }
  for (const [k, v] of Object.entries(owned) as [Academy, Owned][]) c[k].owned = v;
  return c;
}
const total = (c: Choices, p: Payment) => {
  const q = quote(c, p);
  if (!q.valid) throw new Error(q.reason);
  return q.total;
};

describe('Prezzi dei casi base (tabella su Notion)', () => {
  it.each([
    ['1 Base', { travel: 'b' }, 1600, 1500],
    ['1 Base + Avanzato', { travel: 'ba' }, 2700, 2500],
    ['2 Base', { travel: 'b', social: 'b' }, 2800, 2600],
    ['3 Base', { travel: 'b', social: 'b', ugc: 'b' }, 3900, 3600],
    ['2 Base + Avanzato', { travel: 'ba', social: 'ba' }, 4800, 4400],
    ['3 Base + Avanzato', { travel: 'ba', social: 'ba', ugc: 'ba' }, 6900, 6300],
  ] as const)('%s: a rate / unica soluzione', (_n, want, rate, unico) => {
    expect(total(pick(want), 'rate')).toBe(rate);
    expect(total(pick(want), 'unico')).toBe(unico);
  });

  it('solo upgrade ad Avanzato (ha già la Base): 1.200 a rate, 1.100 in unica', () => {
    const c = pick({ travel: 'a' }, { travel: 'base' });
    expect(total(c, 'rate')).toBe(1200);
    expect(total(c, 'unico')).toBe(1100);
  });
});

describe('Casi particolari', () => {
  it('2 Academy Base in unica: sconti per academy (esempio 1 del calcolatore)', () => {
    const q = quote(pick({ travel: 'b', social: 'b' }), 'unico');
    expect(q.valid && q.discount).toBe(600);
    expect(q.valid && q.lines[0].discounts.map((d) => d.amount)).toEqual([200, 100]);
  });

  it('ha Travel Base e vuole Travel Avanzato + Social e UGC Base + Avanzato in unica = 5.200', () => {
    const c = pick({ travel: 'a', social: 'ba', ugc: 'ba' }, { travel: 'base' });
    expect(total(c, 'unico')).toBe(5200);
  });

  it('il secondo upgrade ha lo sconto, il primo da solo no; non è retroattivo', () => {
    // possiede Travel Base+Avanzato e Social Base: l'upgrade Social conta 2 Avanzate
    const c = pick({ social: 'a' }, { travel: 'advanced', social: 'base' });
    expect(total(c, 'rate')).toBe(1100);
    expect(total(c, 'unico')).toBe(1000);
    // primo upgrade da solo: nessuno sconto
    expect(total(pick({ travel: 'a' }, { travel: 'base', social: 'base' }), 'rate')).toBe(1200);
  });

  it('lo sconto multi-Academy conta anche quelle già possedute, ma solo sulle Base nuove', () => {
    // ha Travel (Base): compra Social Base -> 2 Academy: 1.400
    expect(total(pick({ social: 'b' }, { travel: 'base' }), 'rate')).toBe(1400);
    // ha due Academy: la terza Base costa 1.300
    expect(total(pick({ ugc: 'b' }, { travel: 'base', social: 'base' }), 'rate')).toBe(1300);
  });

  it("2 Avanzate insieme = 2.800 − 100 − 200 − 100 = 2.400 l'una", () => {
    const q = quote(pick({ travel: 'ba', social: 'ba' }), 'rate');
    expect(q.valid && q.lines.map((l) => l.total)).toEqual([2400, 2400]);
  });
});

describe('Combinazioni non valide', () => {
  it('upgrade senza la Base', () => {
    const q = quote(pick({ travel: 'a' }), 'rate');
    expect(q.valid).toBe(false);
    expect(!q.valid && q.reason).toContain('richiede la Base');
  });
  it('Base che ha già, Avanzato che ha già, nessuna selezione', () => {
    expect(quote(pick({ travel: 'b' }, { travel: 'base' }), 'rate').valid).toBe(false);
    expect(quote(pick({ travel: 'a' }, { travel: 'advanced' }), 'rate').valid).toBe(false);
    expect(quote(emptyChoices(), 'rate').valid).toBe(false);
  });
  it('conosce le tre Academy', () => {
    expect(ACADEMIES.map((a) => a.key)).toEqual(['ugc', 'social', 'travel']);
  });
});
