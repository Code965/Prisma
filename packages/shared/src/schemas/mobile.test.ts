import { describe, expect, it } from 'vitest';
import {
  buildPairingLink,
  isDesktopOnlyRequest,
  normalizeServerUrl,
  parsePairingLink,
} from './mobile.js';

const CODE = 'abcdefghijklmnopqrstuvwxyz012345';

describe('collegamento del telefono', () => {
  it('il QR si rilegge uguale', () => {
    const link = { serverUrl: 'https://pc.rete.ts.net:8443', code: CODE };
    expect(parsePairingLink(` ${buildPairingLink(link)} `)).toEqual(link);
  });

  it('rifiuta altri QR, codici corti e indirizzi in chiaro', () => {
    expect(parsePairingLink('https://example.com')).toBeNull();
    expect(parsePairingLink('prisma://collega?server=https%3A%2F%2Fa.it&codice=1')).toBeNull();
    expect(
      parsePairingLink(buildPairingLink({ serverUrl: 'http://192.168.1.2', code: CODE })),
    ).toBeNull();
  });

  it('ammette solo https, o http verso il telefono stesso', () => {
    expect(normalizeServerUrl('https://prisma.miodominio.it/base/')).toBe(
      'https://prisma.miodominio.it/base',
    );
    expect(normalizeServerUrl('http://localhost:47616')).toBe('http://localhost:47616');
    expect(normalizeServerUrl('http://localhost.example.com')).toBeNull();
    expect(normalizeServerUrl('https://a:b@example.com')).toBeNull();
    expect(normalizeServerUrl('pc')).toBeNull();
  });
});

describe('richieste riservate al PC', () => {
  it('blocca chiavi, programmi e login, non la lettura dello stato', () => {
    expect(isDesktopOnlyRequest('PUT', '/ai/settings')).toBe(true);
    expect(isDesktopOnlyRequest('POST', '/ai/cli/status')).toBe(true);
    expect(isDesktopOnlyRequest('PUT', '/settings/apps/r2')).toBe(true);
    expect(isDesktopOnlyRequest('PUT', '/brands/1/blog-connection')).toBe(true);
    expect(isDesktopOnlyRequest('GET', '/oauth/linkedin/start?brandId=1')).toBe(true);
    expect(isDesktopOnlyRequest('GET', '/ai/settings')).toBe(false);
  });

  it('non si aggira con percorsi codificati', () => {
    expect(isDesktopOnlyRequest('PUT', '/ai/%73ettings')).toBe(true);
    expect(isDesktopOnlyRequest('PUT', '//ai/settings')).toBe(true);
  });

  it('lascia passare il lavoro di tutti i giorni', () => {
    expect(isDesktopOnlyRequest('POST', '/contents/generate')).toBe(false);
    expect(isDesktopOnlyRequest('POST', '/variants/3/transitions')).toBe(false);
    expect(isDesktopOnlyRequest('GET', '/publications?from=2026-12-01T00%3A00')).toBe(false);
  });
});
