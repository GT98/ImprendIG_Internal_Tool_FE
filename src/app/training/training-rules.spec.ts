import {
  extensionForMime,
  fileProblem,
  formatDuration,
  formatSize,
  mimeFor,
  MAX_AUDIO_BYTES,
} from './training-rules';

describe('regole di caricamento', () => {
  it('accetta gli audio comuni, anche con il tipo vuoto', () => {
    expect(fileProblem({ name: 'chiamata.mp3', type: 'audio/mpeg', size: 5_000_000 })).toBeNull();
    expect(fileProblem({ name: 'memo.M4A', type: '', size: 5_000_000 })).toBeNull();
    expect(fileProblem({ name: 'rec.webm', type: 'audio/webm;codecs=opus', size: 1 })).toBeNull();
  });

  it('rifiuta formati sbagliati, file vuoti e troppo grandi', () => {
    expect(fileProblem({ name: 'foto.jpg', type: 'image/jpeg', size: 10 })).toMatch(/Formato/);
    expect(fileProblem({ name: 'a.mp3', type: 'application/pdf', size: 10 })).toBeNull(); // il tipo vuoto/sbagliato si ricava dall'estensione
    expect(fileProblem({ name: 'a.mp3', type: 'audio/mpeg', size: 0 })).toMatch(/vuoto/);
    expect(fileProblem({ name: 'a.mp3', type: 'audio/mpeg', size: MAX_AUDIO_BYTES + 1 })).toMatch(
      /supera/,
    );
  });

  it("il tipo si deduce dall'estensione solo se manca un tipo audio", () => {
    expect(mimeFor('a.mp3', '')).toBe('audio/mpeg');
    expect(mimeFor('a.m4a', 'application/octet-stream')).toBe('audio/mp4');
    expect(mimeFor('a.wav', 'audio/x-wav; foo=1')).toBe('audio/x-wav');
    expect(mimeFor('a.xyz', '')).toBe('');
  });

  it('dimensioni e durate leggibili', () => {
    expect(formatSize(500)).toBe('1 KB');
    expect(formatSize(2_500_000)).toBe('2.4 MB');
    expect(formatSize(150 * 1024 * 1024)).toBe('150 MB');
    expect(formatDuration(75)).toBe('1:15');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('');
  });

  it('estensione per un audio registrato nel browser', () => {
    expect(extensionForMime('audio/webm;codecs=opus')).toBe('webm');
    expect(extensionForMime('audio/mp4')).toBe('m4a');
    expect(extensionForMime('audio/ogg;codecs=opus')).toBe('ogg');
  });
});
