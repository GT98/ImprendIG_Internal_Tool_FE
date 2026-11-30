import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CatalogApiService, type CatalogService } from '../../catalog/catalog-api.service';
import { SaleApiService } from '../../sales/sale-api.service';
import { ToastService } from '../../shared/toast.service';
import { CreateNeutralSaleModalComponent } from './create-neutral-sale-modal.component';

const plan = (id: number, name: string) =>
  ({ id, name }) as CatalogService['variants'][0]['pricePlans'][0];
const catalog: CatalogService[] = [
  {
    id: 5,
    name: 'UGC Level Up',
    isActive: true,
    client: { id: 3, name: 'UGC' },
    variants: [{ id: 22, name: 'AVANZATO', pricePlans: [plan(38, '(4 Rate)')] }],
  },
  {
    id: 13,
    name: 'IIG Travel Academy + UGC Level Up',
    isActive: true,
    client: { id: 7, name: 'Bundle' },
    variants: [{ id: 45, name: 'Avanzato', pricePlans: [plan(57, '(6 Rate)')] }],
  },
  {
    id: 99,
    name: 'Servizio spento',
    isActive: false,
    client: { id: 7, name: 'Bundle' },
    variants: [],
  },
];

function setup() {
  const createNeutral = vi.fn().mockReturnValue(of({}));
  TestBed.configureTestingModule({
    imports: [CreateNeutralSaleModalComponent],
    providers: [
      {
        provide: CatalogApiService,
        useValue: {
          getClients: () =>
            of([
              { id: 7, name: 'Bundle' },
              { id: 3, name: 'UGC' },
            ]),
          getCatalog: () => of(catalog),
        },
      },
      { provide: SaleApiService, useValue: { createNeutral } },
      { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(CreateNeutralSaleModalComponent);
  fixture.componentRef.setInput('visible', true);
  fixture.detectChanges();
  const c = fixture.componentInstance;
  return { fixture, c, createNeutral };
}

describe('CreateNeutralSaleModalComponent: piano facoltativo', () => {
  it('mostra solo i servizi attivi dell’azienda scelta', () => {
    const { c } = setup();
    expect(c.services()).toEqual([]);
    c.form.controls.clientId.setValue(7);
    expect(c.services().map((s) => s.id)).toEqual([13]);
    c.form.controls.clientId.setValue(3);
    expect(c.services().map((s) => s.id)).toEqual([5]);
  });

  it('cambiando azienda si azzerano servizio e piano', () => {
    const { c } = setup();
    c.form.controls.clientId.setValue(7);
    c.onServiceChange({ target: { value: '13' } } as unknown as Event);
    c.form.controls.pricePlanId.setValue(57);
    expect(c.availablePlans().map((p) => p.id)).toEqual([57]);
    c.form.controls.clientId.setValue(3);
    expect(c.selectedServiceId()).toBeNull();
    expect(c.form.controls.pricePlanId.value).toBeNull();
  });

  it('invia il piano scelto', () => {
    const { c, createNeutral } = setup();
    c.form.patchValue({ clientId: 7, amount: 484, paymentMethod: 'stripe' });
    c.onServiceChange({ target: { value: '13' } } as unknown as Event);
    c.form.controls.pricePlanId.setValue(57);
    c.submit();
    expect(createNeutral).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: 7, amount: 484, pricePlanId: 57 }),
    );
  });

  it('senza piano non invia pricePlanId', () => {
    const { c, createNeutral } = setup();
    c.form.patchValue({ clientId: 7, amount: 100 });
    c.submit();
    const sent = createNeutral.mock.calls[0][0] as { pricePlanId?: number };
    expect(sent.pricePlanId).toBeUndefined();
  });
});
