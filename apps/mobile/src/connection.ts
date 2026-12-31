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
        return {
          status: 0,
          body: {
            error: 'server_non_raggiungibile',
            message: 'il PC non risponde. Controlla che sia acceso, con Prisma e Tailscale attivi',
          },
        };
      }
      try {
        return { status: reply.status, body: reply.body ? JSON.parse(reply.body) : null };
      } catch {
        return { status: reply.status, body: reply.body };
      }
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
