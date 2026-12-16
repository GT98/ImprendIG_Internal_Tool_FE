import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { ToastService } from '../../shared/toast.service';
import { TrainingAccessService } from '../../training/training-access.service';
import {
  TrainingApiService,
  type AccessRow,
  type MyCall,
  type SubmissionDto,
  type TrainingMe,
} from '../../training/training-api.service';
import { TrainingAccessComponent } from './accessi.component';
import { FeedbackFormComponent } from './feedback-form.component';
import { FormazioneComponent } from './formazione.component';
import { ReviewBoardComponent } from './review-board.component';
import { SubmissionCardComponent } from './submission-card.component';
import { UploadCardComponent } from './upload-card.component';

const me = (over: Partial<TrainingMe> = {}): TrainingMe => ({
  isAdmin: false,
  isTrainer: false,
  isParticipant: false,
  sellerId: 1,
  visible: true,
  canUpload: false,
  pending: 0,
  unseen: 0,
  ...over,
});

const CALLS: MyCall[] = [
  {
    leadId: 443,
    name: 'Melissa Dedi',
    status: 'nuovo',
    callAt: '2026-11-23T15:00:00Z',
    audioCount: 0,
  },
  {
    leadId: 433,
    name: 'Jessica Licata',
    status: 'nuovo',
    callAt: '2026-11-19T15:30:00Z',
    audioCount: 1,
  },
];

const sub = (over: Partial<SubmissionDto> = {}): SubmissionDto => ({
  id: 10,
  sellerId: 1,
  sellerName: 'Alice Test',
  leadId: 443,
  isExercise: false,
  callName: 'Giulia Rossi',
  callAt: '2026-12-01T15:00:00Z',
  title: 'Chiamata con Giulia Rossi',
  callDate: '2026-12-01',
  filename: 'c.mp3',
  sizeBytes: 5_000_000,
  durationSeconds: 600,
  audioUrl: 'https://s.test/a.mp3',
  createdAt: '2026-12-02T10:00:00Z',
  feedback: [],
  ...over,
});

const fb = (over = {}) => ({
  id: 1,
  authorName: 'Tania Test',
  note: 'Rallenta',
  audioUrl: null,
  audioDurationSeconds: null,
  seen: false,
  createdAt: '2026-12-02T11:00:00Z',
  ...over,
});

function mockApi(over: Record<string, unknown> = {}) {
  return {
    me: vi.fn().mockReturnValue(of(me())),
    list: vi.fn().mockReturnValue(of([])),
    sign: vi
      .fn()
      .mockReturnValue(
        of({ path: 'seller-1/calls/2026-12/x.mp3', signedUrl: 'https://s.test/up', token: 't' }),
      ),
    uploadTracked: vi.fn().mockResolvedValue(undefined),
    myCalls: vi.fn().mockReturnValue(of(CALLS)),
    createSubmission: vi.fn().mockReturnValue(of(sub())),
    addFeedback: vi.fn().mockReturnValue(of(sub())),
    deleteSubmission: vi.fn().mockReturnValue(of({ ok: true })),
    deleteFeedback: vi.fn().mockReturnValue(of({ ok: true })),
    markSeen: vi.fn().mockReturnValue(of({ ok: true })),
    listAccess: vi.fn().mockReturnValue(of([])),
    setAccess: vi.fn(),
    deleteSellerData: vi.fn(),
    ...over,
  };
}

function configure(api: ReturnType<typeof mockApi>, current: TrainingMe | null = me()) {
  const toast = { success: vi.fn(), error: vi.fn() };
  const access = { me: signal(current), refresh: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: TrainingApiService, useValue: api },
      { provide: ToastService, useValue: toast },
      { provide: TrainingAccessService, useValue: access },
    ],
  });
  return { toast, access };
}

describe('Formazione: scheda giusta per ogni ruolo', () => {
  it('la partecipante apre "I miei audio" e vede solo quella scheda', () => {
    const api = mockApi({ list: vi.fn().mockReturnValue(of([sub()])) });
    configure(api, me({ isParticipant: true, canUpload: true }));
    const f = TestBed.createComponent(FormazioneComponent);
    f.detectChanges();
    const c = f.componentInstance;
    expect(c.tabs().map((t) => t.key)).toEqual(['mine']);
    expect(c.tab()).toBe('mine');
    expect(api.list).toHaveBeenCalledWith(); // nessun filtro: il backend restituisce comunque solo i suoi
    expect((f.nativeElement as HTMLElement).querySelector('app-upload-card')).toBeTruthy();
    expect((f.nativeElement as HTMLElement).querySelectorAll('app-submission-card')).toHaveLength(
      1,
    );
  });

  it('la formatrice apre la vista a due livelli e carica tutti gli audio una volta sola', () => {
    const api = mockApi({ list: vi.fn().mockReturnValue(of([sub()])) });
    configure(api, me({ isTrainer: true, pending: 1 }));
    const f = TestBed.createComponent(FormazioneComponent);
    f.detectChanges();
    expect(f.componentInstance.tabs().map((t) => t.key)).toEqual(['review']);
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(api.list).toHaveBeenCalledWith();
    expect((f.nativeElement as HTMLElement).querySelector('app-review-board')).toBeTruthy();
  });

  it("l'admin ha tutte le schede, compresa quella degli accessi; chi è partecipante e formatrice ne ha due", () => {
    configure(mockApi(), me({ isAdmin: true }));
    expect(
      TestBed.createComponent(FormazioneComponent)
        .componentInstance.tabs()
        .map((t) => t.key),
    ).toEqual(['review', 'access']);
    TestBed.resetTestingModule();
    configure(mockApi(), me({ isParticipant: true, isTrainer: true }));
    expect(
      TestBed.createComponent(FormazioneComponent)
        .componentInstance.tabs()
        .map((t) => t.key),
    ).toEqual(['mine', 'review']);
  });

  it('chi non è abilitata trova un messaggio e non carica nulla', () => {
    const api = mockApi();
    configure(api, me({ visible: false }));
    const f = TestBed.createComponent(FormazioneComponent);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Non sei abilitata');
    expect(api.list).not.toHaveBeenCalled();
  });
});

describe('Caricamento di un audio', () => {
  // nell'ambiente di prova i metadati audio non si leggono: la durata resta vuota, come se il browser non riuscisse
  beforeEach(() => {
    vi.stubGlobal(
      'Audio',
      class {
        preload = '';
        onloadedmetadata: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_: string) {
          setTimeout(() => this.onerror?.(), 0);
        }
      },
    );
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const file = (name = 'chiamata.mp3', type = 'audio/mpeg', size = 5_000_000) =>
    new File([new Uint8Array(8)], name, { type }) &&
    Object.defineProperty(new File([new Uint8Array(8)], name, { type }), 'size', { value: size });

  function pick(c: UploadCardComponent, f: File) {
    c.pick({ target: { files: [f], value: '' } } as unknown as Event);
  }

  it("prepara l'upload, carica il file con l'avanzamento, poi lo registra legato alla chiamata scelta", async () => {
    const api = mockApi();
    configure(api);
    const f = TestBed.createComponent(UploadCardComponent);
    f.detectChanges();
    const c = f.componentInstance;
    let uploaded = 0;
    c.uploaded.subscribe(() => uploaded++);
    expect(c.calls().map((x) => x.leadId)).toEqual([443, 433]);
    c.selected.set(443);
    pick(c, file());
    await c.send(new Event('submit'));
    expect(api.sign).toHaveBeenCalledWith({
      kind: 'call',
      filename: 'chiamata.mp3',
      mimeType: 'audio/mpeg',
      size: 5_000_000,
    });
    expect(api.uploadTracked).toHaveBeenCalledWith(
      'https://s.test/up',
      expect.anything(),
      'audio/mpeg',
      expect.any(Function),
    );
    // niente titolo né note: solo il file e la chiamata
    expect(api.createSubmission).toHaveBeenCalledWith({
      path: 'seller-1/calls/2026-12/x.mp3',
      filename: 'chiamata.mp3',
      leadId: 443,
      durationSeconds: undefined,
    });
    expect(uploaded).toBe(1);
    expect(c.file()).toBeNull();
    expect(c.selected()).toBeNull();
    expect(c.busy()).toBe(false);
    expect(api.myCalls).toHaveBeenCalledTimes(2); // ricaricato dopo l'invio (aggiorna "audio già caricato")
  });

  it('un file sbagliato si rifiuta subito, senza chiamare il server', () => {
    const api = mockApi();
    configure(api);
    const c = TestBed.createComponent(UploadCardComponent).componentInstance;
    pick(c, file('foto.jpg', 'image/jpeg'));
    expect(c.error()).toMatch(/Formato/);
    expect(c.canSend()).toBe(false);
    expect(api.sign).not.toHaveBeenCalled();
  });

  it("se l'upload fallisce l'errore si vede e non si registra nulla", async () => {
    const api = mockApi({
      uploadTracked: vi.fn().mockRejectedValue(new Error('Caricamento non riuscito (413)')),
    });
    configure(api);
    const c = TestBed.createComponent(UploadCardComponent).componentInstance;
    c.selected.set(443);
    pick(c, file());
    await c.send(new Event('submit'));
    expect(c.error()).toContain('413');
    expect(api.createSubmission).not.toHaveBeenCalled();
    expect(c.busy()).toBe(false);
  });

  it('un esercizio si carica senza chiamata: serve il titolo e non parte nessun leadId', async () => {
    const api = mockApi();
    configure(api);
    const f = TestBed.createComponent(UploadCardComponent);
    f.detectChanges();
    const c = f.componentInstance;
    c.kind.set('exercise');
    pick(c, file());
    expect(c.canSend()).toBe(false); // manca il titolo
    c.title.set('ab');
    expect(c.canSend()).toBe(false); // troppo corto
    c.title.set('  Gestione obiezione prezzo ');
    expect(c.canSend()).toBe(true);
    await c.send(new Event('submit'));
    expect(api.createSubmission).toHaveBeenCalledWith({
      path: 'seller-1/calls/2026-12/x.mp3',
      filename: 'chiamata.mp3',
      title: 'Gestione obiezione prezzo',
      durationSeconds: undefined,
    });
    expect(c.title()).toBe('');
  });

  it("con una chiamata scelta il titolo dell'esercizio non viene mandato", async () => {
    const api = mockApi();
    configure(api);
    const f = TestBed.createComponent(UploadCardComponent);
    f.detectChanges();
    const c = f.componentInstance;
    c.title.set('Resto qui da prima');
    c.selected.set(443);
    pick(c, file());
    await c.send(new Event('submit'));
    const body = api.createSubmission.mock.calls[0][0];
    expect(body.leadId).toBe(443);
    expect('title' in body).toBe(false);
  });

  it('servono la chiamata e il file', () => {
    configure(mockApi());
    const f = TestBed.createComponent(UploadCardComponent);
    f.detectChanges();
    const c = f.componentInstance;
    expect(c.canSend()).toBe(false);
    pick(c, file());
    expect(c.canSend()).toBe(false); // manca la chiamata
    c.selected.set(443);
    expect(c.canSend()).toBe(true);
  });

  it("l'elenco mostra le chiamate con il cliente e segna quelle che hanno già un audio", () => {
    configure(mockApi());
    const f = TestBed.createComponent(UploadCardComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const rows = el.querySelectorAll('.list button[role="radio"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Melissa Dedi');
    expect(rows[0].textContent).not.toContain('audio già caricato');
    expect(rows[1].textContent).toContain('Jessica Licata');
    expect(rows[1].textContent).toContain('audio già caricato');
    // non ci sono più i campi scritti a mano
    expect(el.querySelector('input[type="text"], input[type="date"], textarea')).toBeNull();
    (rows[0] as HTMLButtonElement).click();
    f.detectChanges();
    expect(f.componentInstance.selected()).toBe(443);
    expect(rows[0].getAttribute('aria-checked')).toBe('true');
  });

  it('senza chiamate nel portale lo dice, e non si può inviare', () => {
    configure(mockApi({ myCalls: vi.fn().mockReturnValue(of([])) }));
    const f = TestBed.createComponent(UploadCardComponent);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).textContent).toContain('Non risultano chiamate tue');
    pick(f.componentInstance, file());
    expect(f.componentInstance.canSend()).toBe(false);
  });

  it('se non riesce a caricare le chiamate lo dice e permette di riprovare', () => {
    const myCalls = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('rete')))
      .mockReturnValue(of(CALLS));
    configure(mockApi({ myCalls }));
    const f = TestBed.createComponent(UploadCardComponent);
    f.detectChanges();
    expect(f.componentInstance.loadError()).toBe(true);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Riprova');
    f.componentInstance.loadCalls();
    f.detectChanges();
    expect(f.componentInstance.loadError()).toBe(false);
    expect(f.componentInstance.calls()).toHaveLength(2);
  });

  it("una chiamata scomparsa dall'elenco dopo un ricaricamento non resta selezionata", () => {
    const myCalls = vi
      .fn()
      .mockReturnValueOnce(of(CALLS))
      .mockReturnValue(of([CALLS[1]]));
    configure(mockApi({ myCalls }));
    const f = TestBed.createComponent(UploadCardComponent);
    f.detectChanges();
    f.componentInstance.selected.set(443);
    f.componentInstance.loadCalls();
    expect(f.componentInstance.selected()).toBeNull();
  });
});

describe('Feedback della formatrice', () => {
  it('serve una nota o un audio; la nota sola si invia senza upload', async () => {
    const api = mockApi();
    configure(api);
    const f = TestBed.createComponent(FeedbackFormComponent);
    f.componentRef.setInput('submissionId', 10);
    const c = f.componentInstance;
    let sent = 0;
    c.sent.subscribe(() => sent++);
    expect(c.canSend()).toBe(false);
    c.note.set('  Rallenta sul prezzo  ');
    expect(c.canSend()).toBe(true);
    await c.send(new Event('submit'));
    expect(api.sign).not.toHaveBeenCalled();
    expect(api.addFeedback).toHaveBeenCalledWith(10, {
      note: 'Rallenta sul prezzo',
      audioPath: undefined,
      audioDurationSeconds: undefined,
    });
    expect(sent).toBe(1);
    expect(c.note()).toBe('');
  });

  it('con un file audio lo carica prima di inviare il feedback', async () => {
    const api = mockApi({
      sign: vi
        .fn()
        .mockReturnValue(
          of({ path: 'seller-1/feedback/10-x.mp3', signedUrl: 'https://s.test/up', token: 't' }),
        ),
    });
    configure(api);
    const f = TestBed.createComponent(FeedbackFormComponent);
    f.componentRef.setInput('submissionId', 10);
    const c = f.componentInstance;
    c.pickFile({
      target: {
        files: [new File([new Uint8Array(8)], 'nota.mp3', { type: 'audio/mpeg' })],
        value: '',
      },
    } as unknown as Event);
    expect(c.canSend()).toBe(true);
    await c.send(new Event('submit'));
    expect(api.sign).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'feedback', submissionId: 10, mimeType: 'audio/mpeg' }),
    );
    expect(api.uploadTracked).toHaveBeenCalled();
    expect(api.addFeedback).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ audioPath: 'seller-1/feedback/10-x.mp3' }),
    );
  });

  it('un errore del server resta visibile e non perde il testo', async () => {
    const api = mockApi({
      addFeedback: vi
        .fn()
        .mockReturnValue(
          throwError(() => ({ error: { message: 'Scrivi una nota o registra un audio' } })),
        ),
    });
    configure(api);
    const f = TestBed.createComponent(FeedbackFormComponent);
    f.componentRef.setInput('submissionId', 10);
    const c = f.componentInstance;
    c.note.set('Testo');
    await c.send(new Event('submit'));
    expect(c.error()).toContain('Scrivi una nota');
    expect(c.note()).toBe('Testo');
  });
});

describe('Vista della formatrice: partecipanti e chiamate', () => {
  const all = [
    sub({
      id: 1,
      sellerId: 1,
      sellerName: 'Alice',
      callName: 'Anna',
      createdAt: '2026-12-01T10:00:00Z',
      feedback: [fb()],
    }),
    sub({
      id: 2,
      sellerId: 2,
      sellerName: 'Bea',
      callName: 'Bruno',
      createdAt: '2026-12-02T10:00:00Z',
    }),
    sub({
      id: 3,
      sellerId: 2,
      sellerName: 'Bea',
      callName: 'Carla',
      createdAt: '2026-12-03T10:00:00Z',
    }),
    sub({
      id: 4,
      sellerId: 2,
      sellerName: 'Bea',
      callName: 'Dario',
      createdAt: '2026-12-04T10:00:00Z',
      feedback: [fb({ id: 9 })],
    }),
  ];

  function board(isAdmin = false) {
    const api = mockApi({ list: vi.fn().mockReturnValue(of(all)) });
    configure(api);
    const f = TestBed.createComponent(ReviewBoardComponent);
    f.componentRef.setInput('isAdmin', isAdmin);
    f.detectChanges();
    return { f, c: f.componentInstance, api, el: f.nativeElement as HTMLElement };
  }

  it('le partecipanti con audio da ascoltare stanno in cima, con il numero di chiamate in attesa', () => {
    const { c, el } = board();
    expect(c.people().map((p) => [p.name, p.pending, p.total])).toEqual([
      ['Bea', 2, 3],
      ['Alice', 0, 1],
    ]);
    expect(el.querySelector('.person .count')?.textContent?.trim()).toBe('2');
  });

  it('si parte dalla prima partecipante e si apre la chiamata più recente senza feedback', () => {
    const { c, el } = board();
    expect(c.selectedId()).toBe(2);
    expect(c.openId()).toBe(3);
    expect(el.querySelectorAll('.row')).toHaveLength(3);
    expect(el.querySelectorAll('app-submission-card')).toHaveLength(1);
  });

  it('le chiamate senza feedback vengono prima; il filtro le restringe', () => {
    const { c } = board();
    expect(c.rows().map((s) => s.id)).toEqual([3, 2, 4]);
    c.setFilter('pending');
    expect(c.rows().map((s) => s.id)).toEqual([3, 2]);
    c.setFilter('answered');
    expect(c.rows().map((s) => s.id)).toEqual([4]);
  });

  it('cambiare partecipante mostra solo le sue chiamate; si apre una chiamata alla volta', () => {
    const { c, f, el } = board();
    c.selectPerson(1);
    f.detectChanges();
    expect(c.rows().map((s) => s.id)).toEqual([1]);
    expect(c.openId()).toBeNull(); // niente in attesa: nulla si apre da solo
    c.toggle(1);
    c.toggle(1);
    expect(c.openId()).toBeNull();
    c.selectPerson(2);
    c.toggle(2);
    expect(c.openId()).toBe(2);
    f.detectChanges();
    expect(el.querySelectorAll('app-submission-card')).toHaveLength(1);
  });

  it("l'eliminazione dell'audio sta nel menu, e solo per l'admin", () => {
    const a = board(false);
    expect(a.el.querySelector('.more')).toBeNull();
    TestBed.resetTestingModule();
    const b = board(true);
    expect(b.el.textContent).not.toContain('Elimina questo audio');
    (b.el.querySelector('.more') as HTMLButtonElement).click();
    b.f.detectChanges();
    expect(b.el.textContent).toContain('Elimina questo audio');
  });
});

describe('Scheda di un audio', () => {
  function card(mode: 'owner' | 'manager', s: SubmissionDto, isAdmin = false) {
    TestBed.resetTestingModule();
    const api = mockApi();
    configure(api);
    const f = TestBed.createComponent(SubmissionCardComponent);
    f.componentRef.setInput('s', s);
    f.componentRef.setInput('mode', mode);
    f.componentRef.setInput('isAdmin', isAdmin);
    f.detectChanges();
    return { f, api, el: f.nativeElement as HTMLElement };
  }

  it('la venditrice elimina il proprio audio solo finché non ha feedback', () => {
    expect(card('owner', sub()).el.textContent).toContain('Elimina questo audio');
    expect(card('owner', sub({ feedback: [fb({ seen: true })] })).el.textContent).not.toContain(
      'Elimina questo audio',
    );
  });

  it("la formatrice non elimina gli audio, l'admin sì; la formatrice vede il modulo di feedback", () => {
    const t = card('manager', sub());
    expect(t.el.textContent).not.toContain('Elimina questo audio');
    expect(t.el.querySelector('app-feedback-form')).toBeTruthy();
    expect(card('manager', sub(), true).el.textContent).toContain('Elimina questo audio');
  });

  it('la venditrice non vede il modulo di feedback', () => {
    expect(card('owner', sub()).el.querySelector('app-feedback-form')).toBeNull();
  });

  it('aprire la pagina segna come letti i feedback nuovi (e la scheda lo comunica)', () => {
    const { api, f } = card('owner', sub({ feedback: [fb({ seen: false })] }));
    expect(api.markSeen).toHaveBeenCalledWith(10);
    let changed = 0;
    f.componentInstance.changed.subscribe(() => changed++);
    f.componentInstance.ngOnInit();
    expect(changed).toBe(1);
    expect(
      card('owner', sub({ feedback: [fb({ seen: true })] })).api.markSeen,
    ).not.toHaveBeenCalled();
    expect(card('manager', sub({ feedback: [fb()] })).api.markSeen).not.toHaveBeenCalled();
  });

  it("mostra il feedback con autrice e nota, e l'avviso se l'audio non è disponibile", () => {
    const { el } = card('owner', sub({ audioUrl: null, feedback: [fb({ seen: true })] }));
    expect(el.textContent).toContain('Tania Test');
    expect(el.textContent).toContain('Rallenta');
    expect(el.textContent).toContain('Audio non disponibile');
    expect(el.textContent).toContain('Feedback ricevuto');
  });
});

describe('Accessi (admin)', () => {
  const row = (over: Partial<AccessRow> = {}): AccessRow => ({
    sellerId: 1,
    name: 'Alice Test',
    email: null,
    hasTelegram: true,
    hasAccount: true,
    isParticipant: false,
    isTrainer: false,
    submissions: 0,
    lastUpload: null,
    ...over,
  });

  it("elenca le venditrici e salva i due interruttori; avvisa l'accesso del menu", () => {
    const api = mockApi({
      listAccess: vi
        .fn()
        .mockReturnValue(of([row(), row({ sellerId: 2, name: 'Bea', hasAccount: false })])),
      setAccess: vi
        .fn()
        .mockReturnValue(of({ sellerId: 1, isParticipant: true, isTrainer: false })),
    });
    const { access } = configure(api, me({ isAdmin: true }));
    const f = TestBed.createComponent(TrainingAccessComponent);
    f.detectChanges();
    const c = f.componentInstance;
    expect(c.rows()).toHaveLength(2);
    c.toggle(c.rows()[0], 'isParticipant', true);
    expect(api.setAccess).toHaveBeenCalledWith(1, { isParticipant: true });
    expect(c.participants()).toBe(1);
    expect(access.refresh).toHaveBeenCalled();
    // chi non ha un account non si può abilitare
    const boxes = (f.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>(
      'input[type=checkbox]',
    );
    expect(boxes[2].disabled).toBe(true);
    expect((f.nativeElement as HTMLElement).textContent).toContain('Senza account');
  });
});
