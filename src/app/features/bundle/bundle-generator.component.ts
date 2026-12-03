import { Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { AuthService } from '../../auth/auth.service';
import { CatalogApiService } from '../../catalog/catalog-api.service';
import { IconComponent } from '../../shared/icon.component';
import { ToastService } from '../../shared/toast.service';
import { eur } from '../../utils';
import { findCatalogMatch, type PlanOption } from './bundle-catalog';
import {
  ACADEMIES,
  emptyChoices,
  quote,
  type Academy,
  type Choices,
  type Owned,
  type Payment,
} from './bundle-pricing';

/** Righe del listino di riferimento (stesse della tabella "Prezzi dei casi base" su Notion), calcolate dalle regole */
const REFERENCE: { label: string; academies: number; kind: 'b' | 'ba' | 'up' }[] = [
  { label: '1 Academy Base', academies: 1, kind: 'b' },
  { label: '1 Academy Base + Avanzato', academies: 1, kind: 'ba' },
  { label: 'Solo upgrade ad Avanzato (ha già la Base)', academies: 1, kind: 'up' },
  { label: '2 Academy Base', academies: 2, kind: 'b' },
  { label: '3 Academy Base', academies: 3, kind: 'b' },
  { label: '2 Academy Base + Avanzato', academies: 2, kind: 'ba' },
  { label: '3 Academy Base + Avanzato', academies: 3, kind: 'ba' },
];

@Component({
  selector: 'app-bundle-generator',
  imports: [IconComponent],
  template: `
    <div class="page">
      <div class="page-head">
        <h1>Generatore bundle</h1>
        <p class="page-sub">
          Scegli cosa ha già il cliente e cosa vuole acquistare: prezzo e sconti si calcolano da
          soli.
        </p>
      </div>

      <div class="layout">
        <div class="left">
          @for (a of academies; track a.key) {
            <section class="acad" [attr.aria-label]="a.label">
              <h2>{{ a.label }}</h2>

              <div class="field">
                <span class="field-label" [id]="'own-' + a.key">Ha già</span>
                <div class="chips" role="radiogroup" [attr.aria-labelledby]="'own-' + a.key">
                  @for (o of ownedOptions; track o.key) {
                    <button
                      type="button"
                      role="radio"
                      class="chip"
                      [class.on]="choices()[a.key].owned === o.key"
                      [attr.aria-checked]="choices()[a.key].owned === o.key"
                      (click)="setOwned(a.key, o.key)"
                    >
                      {{ o.label }}
                    </button>
                  }
                </div>
              </div>

              <div class="field">
                <span class="field-label" [id]="'want-' + a.key">Vuole acquistare</span>
                <div class="chips" role="group" [attr.aria-labelledby]="'want-' + a.key">
                  <button
                    type="button"
                    class="chip"
                    [class.on]="choices()[a.key].base"
                    [attr.aria-pressed]="choices()[a.key].base"
                    [disabled]="choices()[a.key].owned !== 'none'"
                    (click)="toggleBase(a.key)"
                  >
                    Base
                  </button>
                  <button
                    type="button"
                    class="chip"
                    [class.on]="choices()[a.key].advanced"
                    [attr.aria-pressed]="choices()[a.key].advanced"
                    [disabled]="choices()[a.key].owned === 'advanced'"
                    (click)="toggleAdvanced(a.key)"
                  >
                    Avanzato
                  </button>
                </div>
              </div>
            </section>
          }

          <section class="acad">
            <h2>Pagamento</h2>
            <div class="chips" role="radiogroup" aria-label="Pagamento">
              <button
                type="button"
                role="radio"
                class="chip"
                [class.on]="payment() === 'rate'"
                [attr.aria-checked]="payment() === 'rate'"
                (click)="payment.set('rate')"
              >
                A rate
              </button>
              <button
                type="button"
                role="radio"
                class="chip"
                [class.on]="payment() === 'unico'"
                [attr.aria-checked]="payment() === 'unico'"
                (click)="payment.set('unico')"
              >
                Unica soluzione
              </button>
            </div>
          </section>

          <button type="button" class="reset" (click)="reset()">Azzera le scelte</button>
        </div>

        <aside class="result" aria-live="polite">
          @if (q(); as r) {
            @if (r.valid) {
              <p class="eyebrow">Prezzo da comunicare</p>
              <p class="price">{{ eur(r.total) }}</p>
              <p class="mode">{{ payment() === 'unico' ? 'in unica soluzione' : 'a rate' }}</p>
              @if (r.discount > 0) {
                <p class="saving">
                  Risparmia {{ eur(r.discount) }} sul listino di {{ eur(r.list) }}
                </p>
              }

              <ul class="lines">
                @for (l of r.lines; track l.academy) {
                  <li>
                    <div class="line-head">
                      <strong>{{ l.label }}</strong>
                      <span>{{ eur(l.total) }}</span>
                    </div>
                    <div class="line-sub">Listino {{ eur(l.list) }}</div>
                    @for (d of l.discounts; track d.label) {
                      <div class="disc">
                        <span>{{ d.label }}</span
                        ><span>−{{ eur(d.amount) }}</span>
                      </div>
                    }
                  </li>
                }
              </ul>

              <button type="button" class="copy" (click)="copy(r)">
                <app-icon name="copy" [size]="15" /> Copia il testo per il cliente
              </button>

              <div class="links">
                <p class="eyebrow">Link di pagamento</p>
                @if (catalog.isLoading()) {
                  <p class="invalid">Carico il catalogo…</p>
                } @else if (catalog.error()) {
                  <p class="invalid warn">Non riesco a leggere il catalogo.</p>
                } @else if (match(); as m) {
                  <p class="line-sub">{{ m.serviceName }} · {{ m.variantName }}</p>
                  @for (o of m.options; track o.plan.id) {
                    <div class="link-row" [class.bad]="!o.matches">
                      <div class="link-info">
                        <strong>{{ o.rates === 1 ? 'Unica soluzione' : o.rates + ' rate' }}</strong>
                        <span class="line-sub">
                          @if (o.rates > 1 && o.plan.installmentAmount) {
                            {{ eur(o.plan.installmentAmount) }} × {{ o.rates }} ·
                          }
                          Totale {{ o.catalogTotal != null ? eur(o.catalogTotal) : '—' }}
                        </span>
                        @if (!o.matches) {
                          <span class="mismatch">
                            <app-icon name="alertTriangle" [size]="13" />
                            Il catalogo ha un totale diverso da quello calcolato ({{
                              eur(r.total)
                            }}): verifica prima di usarlo.
                          </span>
                        }
                      </div>
                      <button type="button" class="copy-link" (click)="copyLink(o)">
                        <app-icon name="copy" [size]="14" /> Copia link
                      </button>
                    </div>
                  }
                } @else {
                  <p class="invalid">
                    Per questa combinazione non c'è un link nel catalogo (vale per upgrade, mix di
                    Base e Avanzato o Academy già possedute). Il prezzo qui sopra è quello da
                    comunicare.
                  </p>
                }
              </div>
            } @else {
              <p class="eyebrow">Prezzo da comunicare</p>
              <p class="invalid" [class.warn]="hasSelection()">
                @if (hasSelection()) {
                  <app-icon name="alertTriangle" [size]="16" />
                }
                {{ r.reason }}
              </p>
            }
          }
        </aside>
      </div>

      <details class="ref">
        <summary>Listino di riferimento (casi base)</summary>
        <table>
          <thead>
            <tr>
              <th>Cosa acquista</th>
              <th class="r">Singola, a rate</th>
              <th class="r">Totale a rate</th>
              <th class="r">Totale in unica</th>
            </tr>
          </thead>
          <tbody>
            @for (row of reference; track row.label) {
              <tr>
                <td>{{ row.label }}</td>
                <td class="r">{{ row.each ? eur(row.each) + ' cad.' : '' }}</td>
                <td class="r">{{ eur(row.rate) }}</td>
                <td class="r">{{ eur(row.unico) }}</td>
              </tr>
            }
          </tbody>
        </table>
      </details>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .page-head h1 {
      font-size: 1.4rem;
      font-weight: 700;
      margin: 0 0 4px;
    }
    .page-sub {
      margin: 0 0 18px;
      color: var(--ink-3);
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 380px;
      gap: 18px;
      align-items: start;
    }
    .left {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .acad {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    h2 {
      margin: 0;
      font-size: 1rem;
    }
    .field {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .field-label {
      width: 130px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--ink-2);
    }
    .chips {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .chip {
      padding: 7px 14px;
      border: 1px solid var(--border);
      border-radius: 20px;
      background: var(--surface);
      color: var(--ink-2);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .chip.on {
      border-color: var(--accent);
      color: var(--accent);
      background: color-mix(in srgb, var(--accent) 12%, var(--surface));
    }
    .chip:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
    .reset {
      align-self: flex-start;
      background: none;
      border: 0;
      padding: 0;
      font: inherit;
      font-size: 12.5px;
      color: var(--ink-3);
      text-decoration: underline;
      cursor: pointer;
    }
    .result {
      position: sticky;
      top: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 20px;
    }
    .eyebrow {
      margin: 0;
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ink-3);
    }
    .price {
      margin: 6px 0 0;
      font-size: 2.6rem;
      font-weight: 800;
      line-height: 1.1;
      color: var(--accent);
    }
    .mode {
      margin: 2px 0 0;
      color: var(--ink-2);
      font-weight: 600;
    }
    .saving {
      margin: 10px 0 0;
      padding: 6px 10px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 600;
      background: color-mix(in srgb, #067647 14%, transparent);
      color: #067647;
    }
    .invalid {
      margin: 10px 0 0;
      color: var(--ink-3);
      display: flex;
      gap: 6px;
      align-items: flex-start;
    }
    .invalid.warn {
      color: #b45309;
      font-weight: 600;
    }
    .lines {
      list-style: none;
      margin: 16px 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .lines li {
      border-top: 1px solid var(--border);
      padding-top: 10px;
      font-size: 13.5px;
    }
    .line-head,
    .disc {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .line-sub,
    .disc {
      color: var(--ink-3);
      font-size: 12.5px;
      margin-top: 3px;
    }
    .disc span:last-child {
      color: #067647;
      font-weight: 600;
      white-space: nowrap;
    }
    .copy {
      width: 100%;
      display: inline-flex;
      gap: 8px;
      align-items: center;
      justify-content: center;
      padding: 10px 14px;
      border: 0;
      border-radius: 10px;
      background: var(--accent);
      color: #fff;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .links {
      margin-top: 18px;
      padding-top: 14px;
      border-top: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .link-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .link-row.bad {
      border-color: #d97706;
    }
    .link-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      font-size: 13.5px;
    }
    .mismatch {
      display: inline-flex;
      gap: 4px;
      align-items: flex-start;
      font-size: 12px;
      color: #b45309;
    }
    .copy-link {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      padding: 6px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
      color: var(--ink);
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .ref {
      margin-top: 22px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 12px 16px;
    }
    .ref summary {
      cursor: pointer;
      font-weight: 600;
    }
    .ref table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
      font-size: 13.5px;
    }
    .ref th,
    .ref td {
      padding: 8px 6px;
      border-bottom: 1px solid var(--border);
      text-align: left;
    }
    .ref th {
      font-size: 11.5px;
      text-transform: uppercase;
      color: var(--ink-3);
    }
    .r {
      text-align: right !important;
    }
    @media (max-width: 900px) {
      .layout {
        grid-template-columns: 1fr;
      }
      .result {
        position: static;
        order: -1;
      }
      .field-label {
        width: 100%;
      }
    }
  `,
})
export class BundleGeneratorComponent {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly catalogApi = inject(CatalogApiService);

  /** Il catalogo con price_id e link Stripe: è la fonte dei link */
  readonly catalog = rxResource({ stream: () => this.catalogApi.getCatalog() });

  readonly academies = ACADEMIES;
  readonly ownedOptions: { key: Owned; label: string }[] = [
    { key: 'none', label: 'Niente' },
    { key: 'base', label: 'Base' },
    { key: 'advanced', label: 'Base + Avanzato' },
  ];
  readonly eur = eur;

  readonly choices = signal<Choices>(emptyChoices());
  readonly payment = signal<Payment>('rate');

  readonly q = computed(() => quote(this.choices(), this.payment()));
  readonly match = computed(() =>
    findCatalogMatch(this.catalog.value() ?? [], this.q(), this.payment()),
  );
  readonly hasSelection = computed(() =>
    ACADEMIES.some((a) => {
      const c = this.choices()[a.key];
      return c.base || c.advanced;
    }),
  );

  /** Listino di riferimento, ricavato dalle stesse regole del calcolatore */
  readonly reference = REFERENCE.map((row) => {
    const keys = ACADEMIES.slice(0, row.academies).map((a) => a.key);
    const build = (): Choices => {
      const c = emptyChoices();
      for (const k of keys) {
        if (row.kind === 'up') c[k].owned = 'base';
        c[k].base = row.kind !== 'up';
        c[k].advanced = row.kind !== 'b';
      }
      return c;
    };
    const total = (p: Payment) => {
      const r = quote(build(), p);
      return r.valid ? r.total : 0;
    };
    const rate = total('rate');
    return {
      label: row.label,
      rate,
      unico: total('unico'),
      each: row.academies > 1 ? Math.round(rate / row.academies) : 0,
    };
  });

  private patch(a: Academy, p: Partial<Choices[Academy]>) {
    this.choices.update((c) => ({ ...c, [a]: { ...c[a], ...p } }));
  }

  setOwned(a: Academy, owned: Owned) {
    // quello che ha già non si può riacquistare: le scelte incompatibili si tolgono
    this.patch(a, {
      owned,
      base: owned === 'none' ? this.choices()[a].base : false,
      advanced: owned === 'advanced' ? false : this.choices()[a].advanced,
    });
  }

  toggleBase(a: Academy) {
    const c = this.choices()[a];
    // senza la Base nuova e senza averla già, l'Avanzato non ha senso
    this.patch(a, { base: !c.base, advanced: c.base && c.owned === 'none' ? false : c.advanced });
  }

  toggleAdvanced(a: Academy) {
    const c = this.choices()[a];
    // Avanzato senza la Base: la Base si aggiunge da sola (Base + Avanzato insieme)
    const needsBase = !c.advanced && c.owned === 'none';
    this.patch(a, { advanced: !c.advanced, base: needsBase ? true : c.base });
  }

  reset() {
    this.choices.set(emptyChoices());
  }

  /** Stesso link del catalogo ("Copia link"): quello del piano, con l'id della venditrice per attribuire la vendita */
  async copyLink(o: PlanOption) {
    const base = o.plan.stripePaymentLink;
    if (!base) return;
    const sid = this.auth.currentUser()?.sellerId;
    const url = sid != null ? `${base}?client_reference_id=${sid}` : base;
    try {
      await navigator.clipboard.writeText(url);
      this.toast.success('Link copiato');
    } catch {
      this.toast.error('Non riesco a copiare il link');
    }
  }

  async copy(r: Extract<ReturnType<typeof quote>, { valid: true }>) {
    const mode = this.payment() === 'unico' ? 'in unica soluzione' : 'a rate';
    const text = [
      ...r.lines.map((l) => `• ${l.label}: ${eur(l.total)}`),
      `Totale ${mode}: ${eur(r.total)}`,
      ...(r.discount > 0 ? [`(sconto totale di ${eur(r.discount)} sul listino)`] : []),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success('Testo copiato');
    } catch {
      this.toast.error('Non riesco a copiare: seleziona il testo a mano');
    }
  }
}
