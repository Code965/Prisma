import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mediaFileResponse, parseRange, releaseMedia } from './media-file.js';

describe('file per il player', () => {
  let dir: string;
  let file: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'prisma-media-'));
    file = join(dir, 'a.mp4');
    writeFileSync(file, '0123456789');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('legge gli intervalli', () => {
    expect(parseRange(null, 10)).toBeNull();
    expect(parseRange('bytes=0-', 10)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=2-4', 10)).toEqual({ start: 2, end: 4 });
    expect(parseRange('bytes=4-99', 10)).toEqual({ start: 4, end: 9 });
    expect(parseRange('bytes=-3', 10)).toEqual({ start: 7, end: 9 });
    expect(parseRange('bytes=10-', 10)).toBe('invalido');
    expect(parseRange('righe=1-2', 10)).toBeNull();
  });

  it('risponde con il pezzo chiesto, tutto il file, 416 o 404', async () => {
    const part = await mediaFileResponse(file, 'bytes=2-4');
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-4/10');
    expect(part.headers.get('content-type')).toBe('video/mp4');
    expect(await part.text()).toBe('234');
    const whole = await mediaFileResponse(file, null);
    expect([whole.status, await whole.text()]).toEqual([200, '0123456789']);
    expect((await mediaFileResponse(file, 'bytes=50-')).status).toBe(416);
    expect((await mediaFileResponse(join(dir, 'b.mp4'), null)).status).toBe(404);
  });

  it('releaseMedia chiude una lettura lasciata a metà, così la cartella si può spostare', async () => {
    writeFileSync(file, Buffer.alloc(5_000_000));
    const reader = (await mediaFileResponse(file, 'bytes=0-')).body!.getReader();
    await reader.read();
    releaseMedia(dir);
    await expect(
      (async () => {
        for (;;) if ((await reader.read()).done) return;
      })(),
    ).rejects.toThrow();
    renameSync(dir, `${dir}-spostata`);
    dir = `${dir}-spostata`;
  });
});
