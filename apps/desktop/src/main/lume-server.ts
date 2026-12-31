import { createServer, type IncomingMessage, type Server } from 'node:http';
import { extractBearer, isValidToken } from '@prisma-app/server/api-token';
import type { ApiResponse } from './ipc-contract.js';

/**
 * Ingresso di Lume: un piccolo server HTTP che ascolta solo su 127.0.0.1 e inoltra soltanto
 * `POST /mcp`, con una chiave sua. Nessun'altra rotta di Prisma è raggiungibile da qui.
 */
export const LUME_PORT = 47616;
export const LUME_PATH = '/mcp';
const MAX_BODY_BYTES = 256 * 1024;

export function createLumeServer(options: {
  key: string;
  forward: (body: unknown) => Promise<ApiResponse>;
}): Server {
  return createServer((request, response) => {
    const send = (status: number, body?: unknown) => {
      if (response.headersSent || response.destroyed) return;
      response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      response.end(body === undefined || body === null ? undefined : JSON.stringify(body));
    };
    const path = (request.url ?? '').split('?')[0]?.replace(/\/$/, '');
    if (path !== LUME_PATH) return send(404);
    // Lume chiama dal suo server: una richiesta con `Origin` parte da una pagina web.
    if (request.headers.origin) return send(403);
    const key = extractBearer(request.headers.authorization);
    if (!key || !isValidToken(key, options.key)) return send(401);
    if (request.method !== 'POST') return send(405);

    readBody(request)
      .then(async (text) => {
        if (text === null) return send(413);
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          return send(400);
        }
        const answer = await options.forward(body);
        // status 0: Prisma non è ancora pronta o il server remoto non risponde.
        send(answer.status || 503, answer.body);
      })
      .catch((error: unknown) => {
        console.error('Richiesta di Lume non riuscita:', error);
        send(500);
      });
  });
}

/** null se il corpo è troppo grande. */
async function readBody(request: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) chunks.push(chunk);
  }
  return size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString('utf8');
}
