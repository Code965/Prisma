import { registerPlugin } from '@capacitor/core';
import { normalizeServerUrl, parsePairingLink } from '@prisma-app/shared';
import type { PrismaMobileApi } from '@renderer/services/mobile-app';

/** Plugin nativo (`PrismaConnectionPlugin.java`): tiene il token e fa le richieste. */
export interface ConnectionPlugin {
  status(): Promise<{ serverUrl: string | null }>;
  connect(options: { serverUrl: string; code?: string; token?: string }): Promise<void>;
  disconnect(): Promise<void>;
  request(options: {
    method: string;
    path: string;
    body?: string;
  }): Promise<{ status: number; body?: string }>;
  openExternal(options: { url: string }): Promise<void>;
}

export const connection = registerPlugin<ConnectionPlugin>('PrismaConnection');

const unreachable = (message: string) => ({
  status: 0,
  body: { error: 'server_non_raggiungibile', message },
});

/** Gli errori di Prisma hanno sempre un messaggio, quelli di Tailscale no. */
const hasMessage = (body: unknown) =>
  typeof body === 'object' && body !== null && 'message' in body;

export function createMobileApi(
  plugin: ConnectionPlugin,
  serverUrl: string,
  onDisconnect: () => void,
): PrismaMobileApi {
  return {
    serverUrl,
    async request({ method, path, body }) {
      const reply = await plugin.request({
        method,
        path,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (reply.status === 0) {
        return unreachable(
          'il PC non risponde. Controlla che sia acceso, con Prisma e Tailscale attivi',
        );
      }
      let data: unknown;
      try {
        data = reply.body ? JSON.parse(reply.body) : null;
      } catch {
        data = reply.body;
      }
      // Tailscale risponde 502 quando il PC è acceso ma Prisma è chiusa.
      if (reply.status === 502 && !hasMessage(data)) {
        return unreachable('Prisma non è aperta sul PC. Aprila e riprova');
      }
      return { status: reply.status, body: data };
    },
    openExternal: (url) => plugin.openExternal({ url }),
    async disconnect() {
      await plugin.disconnect();
      onDisconnect();
    },
  };
}

/** Collega con il testo del QR; un errore spiega cosa non va. */
export async function connectWithLink(plugin: ConnectionPlugin, text: string): Promise<void> {
  const link = parsePairingLink(text);
  if (!link) throw new Error('Non è un QR di Prisma: aprilo sul PC in Impostazioni › Telefono');
  await plugin.connect(link);
}

/** Collega a un server Prisma sempre acceso, con il suo API_TOKEN. */
export async function connectWithToken(
  plugin: ConnectionPlugin,
  address: string,
  token: string,
): Promise<void> {
  const serverUrl = normalizeServerUrl(address);
  if (!serverUrl) throw new Error('Serve un indirizzo https');
  if (token.trim().length < 32) throw new Error('Il token ha almeno 32 caratteri');
  await plugin.connect({ serverUrl, token: token.trim() });
}
