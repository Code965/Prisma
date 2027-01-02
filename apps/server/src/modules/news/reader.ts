import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { articleText } from './feeds.js';

const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 5;
export const NEWS_USER_AGENT = 'Prisma-news (+https://github.com/Code965/Prisma)';

const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
  ['224.0.0.0', 3],
] as const) {
  PRIVATE.addSubnet(net, bits, 'ipv4');
}
for (const [net, bits] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  PRIVATE.addSubnet(net, bits, 'ipv6');
}

export function isPrivateAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const ip = mapped ?? address;
  return PRIVATE.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
}

/** I link arrivano da fuori (Hacker News): mai verso il computer o la rete di casa. */
async function assertPublic(url: URL, resolve: typeof lookup): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.port !== '' || url.username) {
    throw new Error('Indirizzo non ammesso');
  }
  const addresses = isIP(host) ? [{ address: host }] : await resolve(host, { all: true });
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error('Indirizzo non ammesso');
  }
}

/** Testo di una risposta, letto fino al limite di byte. */
export async function readLimited(response: Response, maxBytes = MAX_BYTES): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  if (!response.body) return '';
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new Error('Pagina troppo grande');
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}

/**
 * Legge una sola pagina, quando l'utente chiede la scheda di studio di quella notizia. Se il sito
 * rifiuta si lancia un errore e la scheda usa l'estratto del feed.
 */
export async function readArticle(
  address: string,
  deps: { fetch: typeof fetch; lookup?: typeof lookup },
): Promise<string> {
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url, deps.lookup ?? lookup);
    const response = await deps.fetch(url.toString(), {
      headers: { 'User-Agent': NEWS_USER_AGENT, Accept: 'text/html' },
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) throw new Error(`La pagina ha risposto ${response.status}`);
    if (!response.headers.get('content-type')?.includes('html')) {
      throw new Error('Non è una pagina di testo');
    }
    return articleText(await readLimited(response));
  }
  throw new Error('Troppi rinvii');
}
