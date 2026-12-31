import type { Server } from 'node:http';
import { buildPairingLink } from '@prisma-app/shared';
import type { ApiRequest, ApiResponse, MobilePairing, MobileStatus } from '../ipc-contract.js';
import { createDeviceStore } from './devices.js';
import { MOBILE_PORT, startGateway } from './gateway.js';
import {
  SERVE_PORT,
  consentUrl,
  parseServeTarget,
  parseTailscaleStatus,
  runTailscale,
  type TailscaleInfo,
  type TailscaleRunner,
} from './tailscale.js';

export interface MobileService {
  /** All'avvio: riapre il varco se l'utente lo aveva attivato. */
  resume(): Promise<void>;
  status(): Promise<MobileStatus>;
  setEnabled(enabled: boolean): Promise<MobileStatus>;
  startPairing(): Promise<MobilePairing>;
  removeDevice(id: string): Promise<MobileStatus>;
  stop(): void;
}

export function createMobileService(options: {
  file: string;
  /** null con i dati su un server remoto: il telefono si collega direttamente a quello. */
  request: ((request: ApiRequest) => Promise<ApiResponse>) | null;
  tailscale?: TailscaleRunner;
  port?: number;
}): MobileService {
  const { request, tailscale = runTailscale, port = MOBILE_PORT } = options;
  const devices = createDeviceStore(options.file);
  const target = `http://127.0.0.1:${port}`;
  let server: Server | null = null;
  let problem: string | null = null;
  let consent: string | null = null;

  const info = async (): Promise<TailscaleInfo> =>
    parseTailscaleStatus(await tailscale(['status', '--json', '--peers=false']));
  const served = async () => parseServeTarget(await tailscale(['serve', 'status', '--json']));

  async function open(): Promise<void> {
    if (server || !request) return;
    try {
      server = await startGateway({ devices, request }, port);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      problem =
        code === 'EADDRINUSE'
          ? `La porta ${port} è già usata da un altro programma`
          : `Accesso dal telefono non avviato: ${String(error)}`;
    }
  }

  function close(): void {
    server?.close();
    server?.closeAllConnections();
    server = null;
  }

  async function expose(): Promise<void> {
    if ((await info()).state !== 'pronto') return;
    const current = await served();
    if (current === target) return;
    if (current) {
      problem = `La porta ${SERVE_PORT} di Tailscale è già usata per un altro servizio`;
      return;
    }
    const result = await tailscale(['serve', '--bg', `--https=${SERVE_PORT}`, target]);
    consent = consentUrl(result.output);
    if (!result.ok && !consent) {
      problem = `Tailscale non ha attivato l'accesso: ${result.output.split('\n')[0] ?? ''}`;
    }
  }

  async function status(): Promise<MobileStatus> {
    const tail = await info();
    const reachable = Boolean(server) && tail.state === 'pronto' && (await served()) === target;
    if (reachable) consent = null;
    return {
      available: Boolean(request),
      enabled: devices.enabled(),
      tailscale: tail.state,
      address: reachable ? `https://${tail.dnsName}:${SERVE_PORT}` : null,
      consentUrl: consent,
      problem,
      devices: devices.list(),
    };
  }

  return {
    async resume() {
      if (devices.enabled()) await open();
    },
    status,
    async setEnabled(enabled) {
      if (enabled && !request) throw new Error('Disponibile solo con i dati su questo computer');
      problem = null;
      consent = null;
      devices.setEnabled(enabled);
      if (enabled) {
        await open();
        if (server) await expose();
      } else {
        close();
        // Si spegne solo ciò che ha acceso Prisma.
        if ((await served()) === target) await tailscale(['serve', `--https=${SERVE_PORT}`, 'off']);
      }
      return status();
    },
    async startPairing() {
      const { address } = await status();
      if (!address) throw new Error('Attiva prima l’accesso dal telefono');
      const { code, expiresAt } = devices.startPairing();
      return { link: buildPairingLink({ serverUrl: address, code }), expiresAt };
    },
    async removeDevice(id) {
      devices.remove(id);
      return status();
    },
    stop: close,
  };
}
