import { createReadStream, type ReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';

/**
 * File per il player, a intervalli. Non si usa `net.fetch('file://…')`: ignora l'header Range, e
 * senza intervalli il video non si può spostare avanti e indietro.
 */
const CONTENT_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export interface ByteRange {
  start: number;
  /** Ultimo byte compreso. */
  end: number;
}

/** Intervallo chiesto: null = tutto il file, `invalido` = fuori dal file. */
export function parseRange(header: string | null, size: number): ByteRange | null | 'invalido' {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const last = size - 1;
  const range = match[1]
    ? { start: Number(match[1]), end: match[2] ? Math.min(Number(match[2]), last) : last }
    : { start: Math.max(0, size - Number(match[2])), end: last };
  return range.start > range.end ? 'invalido' : range;
}

/** File serviti in questo momento. */
const openReads = new Map<ReadStream, string>();

/** Chiude le letture dei file dentro una cartella (prima di spostarla nel Cestino). */
export function releaseMedia(folder: string): void {
  for (const [stream, path] of openReads) {
    if (path.startsWith(resolve(folder) + sep)) stream.destroy();
  }
}

export async function mediaFileResponse(path: string, range: string | null): Promise<Response> {
  const file = await stat(path).catch(() => null);
  if (!file?.isFile()) return new Response('Non trovato', { status: 404 });
  const wanted = parseRange(range, file.size);
  const headers = new Headers({
    'accept-ranges': 'bytes',
    'content-type': CONTENT_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
    // CORS: l'analisi dei volti (6e) disegna i fotogrammi su un canvas e li legge. Il renderer
    // resta senza fetch verso prisma-media (la CSP non lo ammette in connect-src).
    'access-control-allow-origin': '*',
  });
  if (wanted === 'invalido') {
    headers.set('content-range', `bytes */${file.size}`);
    return new Response(null, { status: 416, headers });
  }
  const { start, end } = wanted ?? { start: 0, end: file.size - 1 };
  headers.set('content-length', String(end - start + 1));
  if (wanted) headers.set('content-range', `bytes ${start}-${end}/${file.size}`);
  if (file.size === 0) return new Response(null, { status: 200, headers });

  const stream = createReadStream(path, { start, end });
  openReads.set(stream, resolve(path));
  stream.once('close', () => openReads.delete(stream));
  // Se il player abbandona la risposta, `toWeb` distrugge lo stream e il file si chiude.
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
    status: wanted ? 206 : 200,
    headers,
  });
}
