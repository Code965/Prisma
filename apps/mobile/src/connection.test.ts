import { buildPairingLink } from '@prisma-app/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  connectWithLink,
  connectWithToken,
  createMobileApi,
  type ConnectionPlugin,
} from './connection';

function fakePlugin(reply: { status: number; body?: string } = { status: 200, body: '[]' }) {
  return {
    status: vi.fn(async () => ({ serverUrl: null })),
    connect: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
    request: vi.fn(async () => reply),
    openExternal: vi.fn(async () => {}),
  } satisfies ConnectionPlugin;
}

describe('ponte verso Android', () => {
  it('manda il corpo come JSON e rilegge la risposta', async () => {
    const plugin = fakePlugin({ status: 201, body: '{"id":1}' });
    const api = createMobileApi(plugin, 'https://pc.ts.net:8443', () => {});
    const reply = await api.request({ method: 'POST', path: '/ideas', body: { text: 'però' } });
    expect(reply).toEqual({ status: 201, body: { id: 1 } });
    expect(plugin.request).toHaveBeenCalledWith({
      method: 'POST',
      path: '/ideas',
      body: '{"text":"però"}',
    });
  });

  it('PC spento: un errore comprensibile, non un’eccezione', async () => {
    const api = createMobileApi(fakePlugin({ status: 0 }), 'https://pc', () => {});
    const reply = await api.request({ method: 'GET', path: '/brands' });
    expect(reply.status).toBe(0);
    expect(reply.body).toMatchObject({ error: 'server_non_raggiungibile' });
  });

  it('PC acceso con Prisma chiusa: il 502 vuoto di Tailscale dice di aprirla', async () => {
    const api = createMobileApi(fakePlugin({ status: 502, body: '' }), 'https://pc', () => {});
    const reply = await api.request({ method: 'GET', path: '/brands' });
    expect(reply).toMatchObject({
      status: 0,
      body: { message: 'Prisma non è aperta sul PC. Aprila e riprova' },
    });
  });

  it('il 502 di un errore dell’AI conserva il suo messaggio', async () => {
    const body = { error: 'errore_llm', message: 'Il servizio AI non risponde' };
    const plugin = fakePlugin({ status: 502, body: JSON.stringify(body) });
    const api = createMobileApi(plugin, 'https://pc', () => {});
    expect(await api.request({ method: 'POST', path: '/contents/generate' })).toEqual({
      status: 502,
      body,
    });
  });

  it('risposte vuote o non JSON', async () => {
    const empty = createMobileApi(fakePlugin({ status: 204, body: '' }), 'https://pc', () => {});
    expect((await empty.request({ method: 'DELETE', path: '/ideas/1' })).body).toBeNull();
    const text = createMobileApi(
      fakePlugin({ status: 500, body: '<html>' }),
      'https://pc',
      () => {},
    );
    expect((await text.request({ method: 'GET', path: '/x' })).body).toBe('<html>');
  });

  it('scollega e avvisa', async () => {
    const plugin = fakePlugin();
    const done = vi.fn();
    await createMobileApi(plugin, 'https://pc', done).disconnect();
    expect(plugin.disconnect).toHaveBeenCalled();
    expect(done).toHaveBeenCalled();
  });
});

describe('collegamento', () => {
  it('con il QR passa indirizzo e codice', async () => {
    const plugin = fakePlugin();
    const link = { serverUrl: 'https://pc.ts.net:8443', code: 'a'.repeat(43) };
    await connectWithLink(plugin, buildPairingLink(link));
    expect(plugin.connect).toHaveBeenCalledWith(link);
  });

  it('rifiuta QR estranei, http e token corti senza chiamare il PC', async () => {
    const plugin = fakePlugin();
    await expect(connectWithLink(plugin, 'https://example.com')).rejects.toThrow('QR di Prisma');
    await expect(connectWithToken(plugin, 'http://192.168.1.9', 'x'.repeat(40))).rejects.toThrow(
      'https',
    );
    await expect(connectWithToken(plugin, 'https://a.it', 'corto')).rejects.toThrow('32');
    expect(plugin.connect).not.toHaveBeenCalled();
  });
});
