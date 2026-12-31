import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';

/**
 * Telefoni collegati: ognuno ha il suo token, che si può togliere da solo. Sul PC resta solo
 * l'impronta sha256 del token; il codice del QR vale una volta e per pochi minuti.
 */
export const PAIRING_TTL_MS = 5 * 60_000;
const SEEN_SAVE_MS = 10 * 60_000;

const DeviceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  tokenHash: z.string().regex(/^[0-9a-f]{64}$/),
  createdAt: z.number(),
  lastSeenAt: z.number().nullable(),
});
type Device = z.infer<typeof DeviceSchema>;
const StoredSchema = z.object({ enabled: z.boolean(), devices: z.array(DeviceSchema) });

export interface MobileDeviceView {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt: number | null;
}

const hash = (value: string) => createHash('sha256').update(value).digest();

export function createDeviceStore(file: string, now: () => number = Date.now) {
  let state: z.infer<typeof StoredSchema> = { enabled: false, devices: [] };
  try {
    state = StoredSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    // primo uso o file illeggibile: nessun telefono collegato
  }
  let pairing: { code: string; expiresAt: number } | null = null;

  const commit = (next: typeof state) => {
    writeFileSync(file, JSON.stringify(next, null, 2), 'utf8');
    state = next;
  };

  return {
    enabled: () => state.enabled,
    setEnabled(enabled: boolean) {
      if (!enabled) pairing = null;
      if (enabled !== state.enabled) commit({ ...state, enabled });
    },
    list: (): MobileDeviceView[] =>
      state.devices.map(({ id, name, createdAt, lastSeenAt }) => ({
        id,
        name,
        createdAt,
        lastSeenAt,
      })),
    /** Nuovo codice per il QR: il precedente non vale più. */
    startPairing() {
      pairing = { code: randomBytes(32).toString('base64url'), expiresAt: now() + PAIRING_TTL_MS };
      return { ...pairing };
    },
    /** Scambia il codice con il token del telefono; null se il codice è sbagliato o scaduto. */
    pair(code: string, name: string): string | null {
      if (!pairing || now() >= pairing.expiresAt) return null;
      if (!timingSafeEqual(hash(code), hash(pairing.code))) return null;
      pairing = null;
      const token = randomBytes(32).toString('hex');
      const device: Device = {
        id: randomUUID(),
        name,
        tokenHash: hash(token).toString('hex'),
        createdAt: now(),
        lastSeenAt: now(),
      };
      commit({ ...state, devices: [...state.devices, device] });
      return token;
    },
    /** Vero se il token è di un telefono collegato (ne aggiorna l'ultimo uso). */
    authorize(token: string): boolean {
      const candidate = hash(token);
      const device = state.devices.find((d) =>
        timingSafeEqual(Buffer.from(d.tokenHash, 'hex'), candidate),
      );
      if (!device) return false;
      if (now() - (device.lastSeenAt ?? 0) >= SEEN_SAVE_MS) {
        commit({
          ...state,
          devices: state.devices.map((d) => (d === device ? { ...d, lastSeenAt: now() } : d)),
        });
      }
      return true;
    },
    remove(id: string) {
      commit({ ...state, devices: state.devices.filter((d) => d.id !== id) });
    },
  };
}
export type DeviceStore = ReturnType<typeof createDeviceStore>;
