import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { CatalogApiService, type CatalogService } from '../../catalog/catalog-api.service';
import { ToastService } from '../../shared/toast.service';
import { BundleGeneratorComponent } from './bundle-generator.component';

const plan = (id: number, rates: number, total: number) => ({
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
  billingType: rates === 1 ? ('one_time' as const) : ('recurring' as const),
});
const CATALOG: CatalogService[] = [
  {
    id: 11,
    name: 'IIG Social Academy + IIG Travel Academy',
    isActive: true,
    client: { id: 7, name: 'Bundle' },
    variants: [{ id: 1, name: 'BASE', pricePlans: [plan(10, 1, 2600), plan(11, 2, 2800)] }],
  },
];

function setup() {
  TestBed.configureTestingModule({
    providers: [
      { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
      {
        provide: AuthService,
        useValue: { currentUser: signal({ id: 4, role: 'venditore', sellerId: 9 }) },
      },
      { provide: CatalogApiService, useValue: { getCatalog: () => of(CATALOG) } },
    ],
  });
  const f = TestBed.createComponent(BundleGeneratorComponent);
  f.detectChanges();
  return { f, c: f.componentInstance, el: f.nativeElement as HTMLElement };
}

describe('Generatore bundle', () => {
  it('senza scelte chiede di selezionare cosa vuole acquistare', () => {
    const { el } = setup();
    expect(el.querySelector('.result')?.textContent).toContain('Seleziona cosa vuole acquistare');
  });

  it('due Academy Base in unica soluzione: 2.600 € con il dettaglio degli sconti', () => {
    const { f, c, el } = setup();
    c.toggleBase('travel');
    c.toggleBase('social');
    c.payment.set('unico');
    f.detectChanges();
    const text = el.querySelector('.result')?.textContent ?? '';
    expect(text).toContain('2.600');
    expect(text).toContain('Pagamento in unica soluzione (Base)');
    expect(text).toContain('2 Academy: sconto sulla Base');
  });

  it("scegliere l'Avanzato senza la Base aggiunge la Base; togliere la Base toglie l'Avanzato", () => {
    const { c } = setup();
    c.toggleAdvanced('ugc');
    expect(c.choices().ugc).toMatchObject({ base: true, advanced: true });
    c.toggleBase('ugc');
    expect(c.choices().ugc).toMatchObject({ base: false, advanced: false });
  });

  it("chi ha già la Base non può riacquistarla, e l'upgrade vale 1.200 € a rate", () => {
    const { f, c, el } = setup();
    c.toggleBase('travel');
    c.setOwned('travel', 'base');
    expect(c.choices().travel.base).toBe(false);
    c.toggleAdvanced('travel');
    f.detectChanges();
    expect(el.querySelector('.result')?.textContent).toContain('1.200');
  });

  it("per due Academy Base in unica mostra il link del catalogo e lo copia con l'id della venditrice", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const { f, c, el } = setup();
    c.toggleBase('travel');
    c.toggleBase('social');
    c.payment.set('unico');
    f.detectChanges();
    expect(el.querySelector('.links')?.textContent).toContain('Unica soluzione');
    await c.copyLink(c.match()!.options[0]);
    expect(writeText).toHaveBeenCalledWith('https://buy.test/10?client_reference_id=9');
  });

  it("senza un piano corrispondente dice che il link non c'è", () => {
    const { f, c, el } = setup();
    c.setOwned('travel', 'base');
    c.toggleAdvanced('travel');
    f.detectChanges();
    expect(el.querySelector('.links')?.textContent).toContain("non c'è un link nel catalogo");
  });

  it('il listino di riferimento coincide con la tabella dei casi base', () => {
    const { c } = setup();
    expect(c.reference.map((r) => [r.rate, r.unico])).toEqual([
      [1600, 1500],
      [2700, 2500],
      [1200, 1100],
      [2800, 2600],
      [3900, 3600],
      [4800, 4400],
      [6900, 6300],
    ]);
  });
});
