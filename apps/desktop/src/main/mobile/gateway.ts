import { createServer, type IncomingMessage, type Server } from 'node:http';
import { MOBILE_PAIR_PATH, isDesktopOnlyRequest } from '@prisma-app/shared';
import { z } from 'zod';
import { ApiRequestSchema, type ApiRequest, type ApiResponse } from '../ipc-contract.js';
import type { DeviceStore } from './devices.js';

/**
 * Varco per i telefoni: un server HTTP su 127.0.0.1 che Tailscale espone in https solo ai
 * dispositivi della rete dell'utente. Riconosce il token del telefono e passa la richiesta al
 * server interno; il token interno di Prisma non esce mai.
 */
export const MOBILE_PORT = 47616;
const MAX_BODY_BYTES = 10 * 1024 * 1024;

const PairSchema = z.object({
  code: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(60),
});

export interface GatewayRequest {
  method: string;
  path: string;
  authorization: string | undefined;
  body: string;
}

export interface GatewayDeps {
  devices: DeviceStore;
  request: (request: ApiRequest) => Promise<ApiResponse>;
}

const fail = (status: number, error: string, message: string): ApiResponse => ({
  status,
  body: { error, message },
});

export async function handleGatewayRequest(
  { devices, request }: GatewayDeps,
  input: GatewayRequest,
): Promise<ApiResponse> {
  let body: unknown;
  try {
    body = input.body ? JSON.parse(input.body) : undefined;
  } catch {
    return fail(400, 'json_non_valido', 'Richiesta non valida');
  }

  if (input.path === MOBILE_PAIR_PATH) {
    const parsed = PairSchema.safeParse(body);
    if (input.method !== 'POST' || !parsed.success) {
      return fail(400, 'richiesta_non_valida', 'Richiesta di collegamento non valida');
    }
    const token = devices.pair(parsed.data.code, parsed.data.name);
    return token
      ? { status: 200, body: { token } }
      : fail(401, 'codice_scaduto', 'Codice scaduto o già usato: mostra un nuovo QR sul PC');
  }

  const token = /^Bearer\s+(\S+)$/i.exec(input.authorization ?? '')?.[1];
  if (!token || !devices.authorize(token)) {
    return fail(401, 'telefono_non_collegato', 'Telefono non collegato: collegalo di nuovo dal PC');
  }
  const parsed = ApiRequestSchema.safeParse({ method: input.method, path: input.path, body });
  if (!parsed.success) return fail(400, 'richiesta_non_valida', 'Richiesta non valida');
  if (isDesktopOnlyRequest(parsed.data.method, parsed.data.path)) {
    return fail(403, 'solo_dal_pc', 'Chiavi e collegamenti degli account si cambiano solo dal PC');
  }
  return request(parsed.data);
}

async function readBody(message: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of message as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Apre il varco solo su 127.0.0.1: senza Tailscale nessun altro dispositivo lo raggiunge. */
export function startGateway(deps: GatewayDeps, port = MOBILE_PORT): Promise<Server> {
  const server = createServer((message, response) => {
    void (async () => {
      const body = await readBody(message);
      if (body === null) return fail(413, 'troppo_grande', 'Richiesta troppo grande');
      return handleGatewayRequest(deps, {
        method: message.method ?? 'GET',
        path: message.url ?? '/',
        authorization: message.headers.authorization,
        body,
      });
    })()
      .catch((error: unknown) => {
        console.error('Richiesta del telefono non riuscita:', error);
        return fail(500, 'errore_interno', 'Errore interno di Prisma');
      })
      .then(({ status, body }) => {
        // Il server interno usa 0 quando i dati non sono pronti.
        const code = status >= 200 ? status : 503;
        if (code === 204) return response.writeHead(204).end();
        return response
          .writeHead(code, {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
          })
          .end(JSON.stringify(body ?? null));
      });
  });
  // Le generazioni con l'AI possono durare minuti: nessun limite sulla risposta.
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      server.on('error', (error) => console.error('Varco dei telefoni:', error));
      resolve(server);
    });
  });
}
