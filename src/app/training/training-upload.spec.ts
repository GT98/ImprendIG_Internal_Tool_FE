import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { TrainingApiService } from './training-api.service';

class FakeXhr {
  static last: FakeXhr;
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown;
  aborted = false;
  status = 200;
  readyState = 0;
  upload: {
    onprogress: ((e: { loaded: number; total: number; lengthComputable: boolean }) => void) | null;
  } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    FakeXhr.last = this;
  }
  open(m: string, u: string) {
    this.method = m;
    this.url = u;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k.toLowerCase()] = v;
  }
  send(b: unknown) {
    this.body = b;
  }
  abort() {
    this.aborted = true;
  }
  static readonly DONE = 4;
}

describe('upload diretto verso lo storage', () => {
  const real = globalThis.XMLHttpRequest;
  beforeEach(() => {
    (globalThis as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = FakeXhr;
  });
  afterEach(() => {
    (globalThis as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = real;
  });

  function api() {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    return TestBed.inject(TrainingApiService);
  }

  it('fa una PUT con il solo tipo del file: mai il token di accesso del portale', async () => {
    const events: unknown[] = [];
    const p = api().uploadTracked(
      'https://x.supabase.co/storage/v1/object/upload/sign/b/p.mp3?token=abc',
      new Blob(['x']),
      'audio/mpeg',
      (pct) => events.push(pct),
    );
    const x = FakeXhr.last;
    expect(x.method).toBe('PUT');
    expect(x.url).toContain('token=abc');
    expect(x.headers).toEqual({ 'content-type': 'audio/mpeg' });
    expect(x.headers['authorization']).toBeUndefined();
    x.upload.onprogress?.({ loaded: 50, total: 200, lengthComputable: true });
    x.upload.onprogress?.({ loaded: 200, total: 200, lengthComputable: true });
    x.onload?.();
    await p;
    expect(events).toEqual([25, 100]);
  });

  it('un errore del server o di rete fa fallire il caricamento', async () => {
    const a = api();
    const p1 = a.uploadTracked('https://x/y', new Blob(['x']), 'audio/mpeg', () => undefined);
    FakeXhr.last.status = 413;
    FakeXhr.last.onload?.();
    await expect(p1).rejects.toThrow('413');
    const p2 = a.uploadTracked('https://x/y', new Blob(['x']), 'audio/mpeg', () => undefined);
    FakeXhr.last.onerror?.();
    await expect(p2).rejects.toThrow(/connessione/);
  });
});
