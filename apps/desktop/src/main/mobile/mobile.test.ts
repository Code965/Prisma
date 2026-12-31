import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePairingLink } from '@prisma-app/shared';
import { PAIRING_TTL_MS, createDeviceStore } from './devices.js';
import { handleGatewayRequest, startGateway } from './gateway.js';
import { createMobileService } from './service.js';
import { consentUrl, parseServeTarget, parseTailscaleStatus } from './tailscale.js';

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'prisma-telefono-'));
  file = join(dir, 'telefoni.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('telefoni collegati', () => {
  it('il codice vale una volta e il token non resta sul disco', () => {
    const store = createDeviceStore(file);
    const { code } = store.startPairing();
    const token = store.pair(code, 'Pixel');
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(store.pair(code, 'Altro')).toBeNull();
    expect(readFileSync(file, 'utf8')).not.toContain(token);
    expect(createDeviceStore(file).authorize(token!)).toBe(true);
  });

  it('un codice scaduto o sbagliato non collega', () => {
    let now = 1_000;
    const store = createDeviceStore(file, () => now);
    const { code } = store.startPairing();
    expect(store.pair('sbagliato', 'Pixel')).toBeNull();
    now += PAIRING_TTL_MS;
    expect(store.pair(code, 'Pixel')).toBeNull();
  });

  it('un telefono tolto non entra più, gli altri sì', () => {
    const store = createDeviceStore(file);
    const first = store.pair(store.startPairing().code, 'Uno')!;
    const second = store.pair(store.startPairing().code, 'Due')!;
    store.remove(store.list()[0]!.id);
    expect(store.authorize(first)).toBe(false);
    expect(store.authorize(second)).toBe(true);
  });
});

describe('varco dei telefoni', () => {
  const call = (
    deps: Parameters<typeof handleGatewayRequest>[0],
    input: Partial<Parameters<typeof handleGatewayRequest>[1]>,
  ) =>
    handleGatewayRequest(deps, {
      method: 'GET',
      path: '/brands',
      authorization: undefined,
      body: '',
      ...input,
    });

  it('collega con il codice e poi inoltra solo con il token', async () => {
    const devices = createDeviceStore(file);
    const request = vi.fn(async () => ({ status: 200, body: [] }));
    const { code } = devices.startPairing();
    const paired = await call(
      { devices, request },
      {
        method: 'POST',
        path: '/telefono/collega',
        body: JSON.stringify({ code, name: 'Pixel' }),
      },
    );
    const { token } = paired.body as { token: string };

    expect((await call({ devices, request }, {})).status).toBe(401);
    expect((await call({ devices, request }, { authorization: 'Bearer no' })).status).toBe(401);
    expect(request).not.toHaveBeenCalled();
    expect((await call({ devices, request }, { authorization: `Bearer ${token}` })).status).toBe(
      200,
    );
    expect(request).toHaveBeenCalledWith({ method: 'GET', path: '/brands', body: undefined });
  });

  it('non lascia cambiare chiavi e account dal telefono', async () => {
    const devices = createDeviceStore(file);
    const request = vi.fn(async () => ({ status: 200, body: null }));
    const authorization = `Bearer ${devices.pair(devices.startPairing().code, 'Pixel')}`;
    const result = await call(
      { devices, request },
      { method: 'PUT', path: '/ai/settings', body: '{}', authorization },
    );
    expect(result.status).toBe(403);
    expect(request).not.toHaveBeenCalled();
  });

  it('risponde via HTTP su 127.0.0.1', async () => {
    const devices = createDeviceStore(file);
    const token = devices.pair(devices.startPairing().code, 'Pixel');
    const server = await startGateway(
      { devices, request: async ({ body }) => ({ status: 201, body }) },
      0,
    );
    const address = server.address() as { port: number; address: string };
    expect(address.address).toBe('127.0.0.1');
    const response = await fetch(`http://127.0.0.1:${address.port}/ideas`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'però' }),
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ text: 'però' });
    server.closeAllConnections();
    server.close();
  });
});

describe('Tailscale', () => {
  it('legge stato, porta esposta e pagina di consenso', () => {
    const out = (value: unknown) => ({ ok: true, output: JSON.stringify(value) });
    expect(
      parseTailscaleStatus(out({ BackendState: 'Running', Self: { DNSName: 'pc.rete.ts.net.' } })),
    ).toEqual({ state: 'pronto', dnsName: 'pc.rete.ts.net' });
    expect(parseTailscaleStatus(out({ BackendState: 'Stopped' })).state).toBe('spento');
    expect(parseTailscaleStatus({ ok: false, output: 'ENOENT' }).state).toBe('assente');
    expect(parseServeTarget(out({}))).toBeNull();
    expect(
      parseServeTarget(
        out({ Web: { 'pc.rete.ts.net:47617': { Handlers: { '/': { Proxy: 'http://x' } } } } }),
      ),
    ).toBe('http://x');
    // Un altro percorso sulla stessa porta: non è solo nostra, quindi non si spegne.
    const shared = { '/': { Proxy: 'http://x' }, '/mcp': { Proxy: 'http://y' } };
    expect(parseServeTarget(out({ Web: { 'pc.rete.ts.net:47617': { Handlers: shared } } }))).toBe(
      'altro',
    );
    expect(
      parseServeTarget(out({ Web: { 'pc.rete.ts.net:8443': { Handlers: shared } } })),
    ).toBeNull();
    expect(consentUrl('visit:\n  https://login.tailscale.com/f/serve?node=abc\n')).toBe(
      'https://login.tailscale.com/f/serve?node=abc',
    );
  });

  function fakeTailscale(serve: Record<string, unknown> = {}) {
    const state = { web: serve };
    return vi.fn(async (args: string[]) => {
      if (args[0] === 'status') {
        return {
          ok: true,
          output: JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'pc.rete.ts.net.' } }),
        };
      }
      if (args[1] === 'status') return { ok: true, output: JSON.stringify({ Web: state.web }) };
      if (args.at(-1) === 'off') state.web = {};
      else state.web = { 'pc.rete.ts.net:47617': { Handlers: { '/': { Proxy: args.at(-1) } } } };
      return { ok: true, output: '' };
    });
  }

  it('attiva, mostra il QR e spegne ciò che ha acceso', async () => {
    const tailscale = fakeTailscale();
    const service = createMobileService({
      file,
      request: async () => ({ status: 200, body: null }),
      tailscale,
      port: 47699,
    });
    await expect(service.startPairing()).rejects.toThrow('Attiva prima');
    expect((await service.setEnabled(true)).address).toBe('https://pc.rete.ts.net:47617');
    expect(parsePairingLink((await service.startPairing()).link)?.serverUrl).toBe(
      'https://pc.rete.ts.net:47617',
    );
    expect((await service.setEnabled(false)).address).toBeNull();
    expect(tailscale).toHaveBeenCalledWith(['serve', '--https=47617', 'off']);
  });

  it('non tocca un altro servizio sulla stessa porta', async () => {
    const tailscale = fakeTailscale({
      'pc.rete.ts.net:47617': { Handlers: { '/': { Proxy: 'http://127.0.0.1:3000' } } },
    });
    const service = createMobileService({
      file,
      request: async () => ({ status: 200, body: null }),
      tailscale,
      port: 47698,
    });
    const status = await service.setEnabled(true);
    expect(status.address).toBeNull();
    expect(status.problem).toContain('altro servizio');
    await service.setEnabled(false);
    expect(tailscale.mock.calls.some(([args]) => args[1] === '--bg' || args[2] === 'off')).toBe(
      false,
    );
  });
});
