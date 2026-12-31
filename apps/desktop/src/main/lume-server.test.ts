import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLumeServer } from './lume-server.js';

const KEY = 'k'.repeat(64);
const AUTH = { authorization: `Bearer ${KEY}` };
let server: Server | null = null;

async function start(
  forward = vi.fn(async () => ({ status: 200, body: { ok: true } as unknown })),
) {
  const created = createLumeServer({ key: KEY, forward });
  await new Promise<void>((resolve) => created.listen(0, '127.0.0.1', resolve));
  server = created;
  const base = `http://127.0.0.1:${(created.address() as AddressInfo).port}`;
  const post = (path: string, headers: Record<string, string> = {}, body = '{"a":1}') =>
    fetch(base + path, { method: 'POST', headers, body });
  return { forward, post, base };
}

describe('ingresso di Lume', () => {
  afterEach(() => {
    server?.closeAllConnections();
    server?.close();
  });

  it('inoltra solo POST /mcp con la chiave giusta', async () => {
    const { forward, post, base } = await start();
    const ok = await post('/mcp', AUTH);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });
    expect((await post('/mcp/', AUTH)).status).toBe(200);
    expect(forward).toHaveBeenCalledTimes(2);
    expect(forward).toHaveBeenCalledWith({ a: 1 });

    expect((await post('/mcp')).status).toBe(401);
    expect((await post('/mcp', { authorization: 'Bearer sbagliata' })).status).toBe(401);
    expect((await fetch(`${base}/mcp`, { headers: AUTH })).status).toBe(405);
    for (const path of ['/', '/publications', '/ai/settings', '/mcp/altro', '/mcp/../brands']) {
      expect((await post(path, AUTH)).status).toBe(404);
    }
    expect(forward).toHaveBeenCalledTimes(2);
  });

  it('rifiuta pagine web, corpi non JSON o troppo grandi', async () => {
    const { forward, post } = await start();
    expect((await post('/mcp', { ...AUTH, origin: 'https://esempio.it' })).status).toBe(403);
    expect((await post('/mcp', AUTH, 'non json')).status).toBe(400);
    expect((await post('/mcp', AUTH, `"${'x'.repeat(300_000)}"`)).status).toBe(413);
    expect(forward).not.toHaveBeenCalled();
  });

  it('se Prisma non è pronta risponde 503, se si rompe 500', async () => {
    const forward = vi.fn(async () => ({ status: 0, body: { error: 'non_avviato' } as unknown }));
    const { post } = await start(forward);
    expect((await post('/mcp', AUTH)).status).toBe(503);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    forward.mockRejectedValueOnce(new Error('rotto'));
    expect((await post('/mcp', AUTH)).status).toBe(500);
    log.mockRestore();
  });
});
