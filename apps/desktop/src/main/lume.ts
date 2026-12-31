import { app, clipboard, ipcMain, safeStorage } from 'electron';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { z } from 'zod';
import { IPC, LumeSettingsSchema, type ApiResponse, type LumeSettings } from './ipc-contract.js';
import { LUME_PATH, LUME_PORT, createLumeServer } from './lume-server.js';

const StoredSchema = z.object({
  enabled: z.boolean().default(false),
  /** Chiave cifrata con safeStorage (DPAPI su Windows), in base64. */
  keyEnc: z.string().optional(),
});
type Stored = z.infer<typeof StoredSchema>;

/**
 * Collegamento con Lume (Impostazioni › Lume), spento finché l'utente non lo accende. La chiave
 * nasce qui, resta cifrata e non arriva mai al renderer: «Copia» la mette negli appunti.
 */
export function setupLume(options: {
  userDataDir: string;
  forward: (body: unknown) => Promise<ApiResponse>;
}): void {
  const file = join(options.userDataDir, 'lume.json');
  let stored = read();
  let server: Server | null = null;
  let error: string | null = null;

  function read(): Stored {
    try {
      return StoredSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      return StoredSchema.parse({});
    }
  }

  function save(next: Stored): void {
    writeFileSync(file, JSON.stringify(next, null, 2), 'utf8');
    stored = next;
  }

  function newKey(): string {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Archivio credenziali del sistema non disponibile: chiave non creata');
    }
    return safeStorage.encryptString(randomBytes(32).toString('hex')).toString('base64');
  }

  function readKey(): string {
    if (!stored.keyEnc)
      throw new Error('Chiave di Lume assente: spegni e riaccendi il collegamento');
    return safeStorage.decryptString(Buffer.from(stored.keyEnc, 'base64'));
  }

  async function stop(): Promise<void> {
    const current = server;
    server = null;
    if (!current?.listening) return;
    await new Promise<void>((resolve) => {
      current.close(() => resolve());
      current.closeAllConnections();
    });
  }

  async function restart(): Promise<void> {
    await stop();
    error = null;
    if (!stored.enabled) return;
    try {
      const next = createLumeServer({ key: readKey(), forward: options.forward });
      await new Promise<void>((resolve, reject) => {
        next.once('error', reject);
        next.listen(LUME_PORT, '127.0.0.1', resolve);
      });
      next.on('error', (cause) => console.error('Ingresso di Lume:', cause));
      server = next;
    } catch (cause) {
      const busy = (cause as NodeJS.ErrnoException).code === 'EADDRINUSE';
      error = busy
        ? `La porta ${LUME_PORT} è già occupata da un altro programma`
        : cause instanceof Error
          ? cause.message
          : String(cause);
      console.error('Ingresso di Lume non disponibile:', error);
    }
  }

  const view = (): LumeSettings => ({
    enabled: stored.enabled,
    active: Boolean(server?.listening),
    address: `http://127.0.0.1:${LUME_PORT}${LUME_PATH}`,
    error,
  });

  // Un cambio alla volta: due clic ravvicinati non devono aprire la porta due volte.
  let queue = restart();
  const change = (next: () => Stored): Promise<LumeSettings> => {
    const result = queue.then(async () => {
      save(next());
      await restart();
      return view();
    });
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  };

  ipcMain.handle(IPC.lumeGet, async () => {
    await queue;
    return view();
  });
  ipcMain.handle(IPC.lumeSet, (_event, input: unknown) => {
    const { enabled } = LumeSettingsSchema.parse(input);
    return change(() => ({ enabled, keyEnc: stored.keyEnc ?? newKey() }));
  });
  ipcMain.handle(IPC.lumeCopyKey, () => clipboard.writeText(`Authorization: Bearer ${readKey()}`));
  ipcMain.handle(IPC.lumeRenewKey, () => change(() => ({ ...stored, keyEnc: newKey() })));
  app.once('before-quit', () => void stop());
}
