import { TestBed } from '@angular/core/testing';
import { ToastService } from '../../shared/toast.service';
import { BundleGeneratorComponent } from './bundle-generator.component';

function setup() {
  TestBed.configureTestingModule({
    providers: [{ provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } }],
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
