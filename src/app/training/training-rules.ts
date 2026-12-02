/** Stessi limiti del backend: un file sbagliato si segnala subito, senza caricarlo */
export const MAX_AUDIO_BYTES = 250 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
};

export const ACCEPT = Object.keys(MIME_BY_EXT)
  .map((e) => `.${e}`)
  .join(',');

export const extensionOf = (name: string): string => (name.split('.').pop() ?? '').toLowerCase();

/** Il tipo del file, o quello dedotto dall'estensione: alcuni browser lasciano vuoto il tipo degli m4a */
export function mimeFor(name: string, type: string): string {
  const base = type.split(';')[0].trim().toLowerCase();
  return base.startsWith('audio/') ? base : (MIME_BY_EXT[extensionOf(name)] ?? '');
}

/** Il motivo per cui il file non va bene, o null */
export function fileProblem(file: { name: string; type: string; size: number }): string | null {
  if (!(extensionOf(file.name) in MIME_BY_EXT))
    return 'Formato non supportato: usa mp3, m4a, wav, ogg o webm.';
  if (!mimeFor(file.name, file.type)) return 'Il file non risulta un audio.';
  if (file.size <= 0) return 'Il file è vuoto.';
  if (file.size > MAX_AUDIO_BYTES)
    return `Il file supera ${Math.round(MAX_AUDIO_BYTES / 1024 / 1024)} MB.`;
  return null;
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024)
    return `${(bytes / 1024 / 1024).toFixed(bytes >= 100 * 1024 * 1024 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

/** Estensione per un audio registrato nel browser (Chrome fa webm, Safari mp4) */
export function extensionForMime(mime: string): string {
  const m = mime.split(';')[0].trim().toLowerCase();
  if (m.includes('mp4')) return 'm4a';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('mpeg')) return 'mp3';
  return 'webm';
}
