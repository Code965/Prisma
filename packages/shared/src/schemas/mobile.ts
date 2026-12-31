/**
 * Prisma sul telefono: l'app Android usa i dati della Prisma sul PC (o di un server remoto). Qui
 * ciò che serve a entrambe le parti: il collegamento scritto nel QR e le richieste riservate al PC.
 */

/** Percorsi del varco per i telefoni (`apps/desktop/src/main/mobile`), fuori dall'API normale. */
export const MOBILE_PAIR_PATH = '/telefono/collega';

export interface PairingLink {
  serverUrl: string;
  code: string;
}

const PAIRING_PREFIX = 'prisma://collega?';

/** Indirizzi ammessi: https, oppure http solo verso il telefono stesso (prove con `adb reverse`). */
export function normalizeServerUrl(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

export function buildPairingLink({ serverUrl, code }: PairingLink): string {
  return `${PAIRING_PREFIX}${new URLSearchParams({ server: serverUrl, codice: code }).toString()}`;
}

/** Legge il testo del QR (o incollato a mano); null se non è un collegamento di Prisma. */
export function parsePairingLink(text: string): PairingLink | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith(PAIRING_PREFIX)) return null;
  const params = new URLSearchParams(trimmed.slice(PAIRING_PREFIX.length));
  const serverUrl = normalizeServerUrl(params.get('server') ?? '');
  const code = params.get('codice') ?? '';
  return serverUrl && /^[A-Za-z0-9_-]{20,100}$/.test(code) ? { serverUrl, code } : null;
}

/** Credenziali, chiavi e programmi da avviare si cambiano solo dal PC. */
const DESKTOP_ONLY = [
  /^\/ai\/(settings|cli)(\/|$)/,
  /^\/settings\/apps(\/|$)/,
  /^\/stock\/key(\/|$)/,
  /^\/brands\/[^/]+\/blog-connection(\/|$)/,
];

/**
 * Richieste che un telefono non può fare: chi trova il telefono non deve poter cambiare chiavi e
 * account. Leggere lo stato (senza segreti) è permesso. I percorsi con caratteri codificati si
 * rifiutano: il server li decodifica e il controllo si aggirerebbe.
 */
export function isDesktopOnlyRequest(method: string, path: string): boolean {
  const pathname = path.split('?')[0] ?? '';
  if (pathname.includes('%') || pathname.includes('//') || pathname.includes(';')) return true;
  if (/^\/oauth(\/|$)/i.test(pathname)) return true;
  return method !== 'GET' && DESKTOP_ONLY.some((pattern) => pattern.test(pathname));
}
