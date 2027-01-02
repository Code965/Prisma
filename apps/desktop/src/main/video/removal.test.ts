import type { VideoSource } from '@prisma-app/shared';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVideoRemoval, ownedFolder } from './removal.js';
import { LocalStore } from './store.js';

describe('eliminazione dei video', () => {
  let dir: string;
  let store: LocalStore;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'prisma-elimina-'));
    store = new LocalStore(':memory:');
  });
  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const source = (path: string): VideoSource => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, 'video');
    return {
      path,
      fileName: 'webcam.mp4',
      sizeBytes: 5,
      durationMs: 1000,
      width: 1920,
      height: 1080,
      fps: 30,
      videoCodec: 'h264',
      hasAudio: true,
    };
  };
  const setup = (trash = vi.fn(async (path: string) => rmSync(path, { recursive: true }))) => {
    const cancelJobs = vi.fn();
    const removal = createVideoRemoval({
      store,
      ownedRoots: [join(dir, 'registrazioni'), join(dir, 'video-creati')],
      filmcraftRoot: join(dir, 'filmcraft'),
      trash,
      cancelJobs,
      delaysMs: [1, 1],
    });
    return { removal, trash, cancelJobs };
  };

  it('riconosce solo le cartelle create da Prisma, mai la radice o altri percorsi', () => {
    const roots = [join(dir, 'registrazioni')];
    expect(ownedFolder(join(dir, 'registrazioni', 'a', 'webcam.mp4'), roots)).toBe(
      join(dir, 'registrazioni', 'a'),
    );
    expect(ownedFolder(join(dir, 'registrazioni', 'webcam.mp4'), roots)).toBeNull();
    expect(ownedFolder(join(dir, 'registrazioni', 'a', 'b', 'webcam.mp4'), roots)).toBeNull();
    expect(ownedFolder(join(dir, 'registrazioni', '..', 'x', 'webcam.mp4'), roots)).toBeNull();
    expect(ownedFolder(join(dir, 'registrazioni-mie', 'webcam.mp4'), roots)).toBeNull();
  });

  it('registrazione: cartella e progetto di FilmCraft nel Cestino, lavori fermati', async () => {
    const file = join(dir, 'registrazioni', 'a', 'webcam.mp4');
    const project = store.createProject(source(file));
    mkdirSync(join(dir, 'filmcraft', project.id), { recursive: true });
    const { removal, trash, cancelJobs } = setup();
    expect(removal.plan(project.id)).toEqual({ files: 'cestino', sharedWith: [] });
    await removal.remove(project.id);
    expect(cancelJobs).toHaveBeenCalledWith(project.id);
    expect(trash.mock.calls.map(([path]) => path)).toEqual([
      dirname(file),
      join(dir, 'filmcraft', project.id),
    ]);
    expect(store.listProjects()).toEqual([]);
  });

  it('video importato: il file originale resta', async () => {
    const file = join(dir, 'Video', 'mio.mp4');
    const project = store.createProject(source(file));
    const { removal, trash } = setup();
    expect(removal.plan(project.id).files).toBe('importato');
    await removal.remove(project.id);
    expect(trash).not.toHaveBeenCalled();
    expect(existsSync(file)).toBe(true);
    expect(store.listProjects()).toEqual([]);
  });

  it('file usato anche da uno Short: resta finché non si elimina l’ultimo', async () => {
    const shared = source(join(dir, 'registrazioni', 'a', 'webcam.mp4'));
    const long = store.createProject(shared, 'Lungo');
    const short = store.createProject(shared, 'Short');
    const { removal } = setup();
    expect(removal.plan(long.id)).toEqual({ files: 'condiviso', sharedWith: ['Short'] });
    await removal.remove(long.id);
    expect(existsSync(shared.path)).toBe(true);
    expect(removal.plan(short.id).files).toBe('cestino');
    await removal.remove(short.id);
    expect(existsSync(shared.path)).toBe(false);
  });

  it('file in uso: non arriva al Cestino, che su Windows resterebbe appeso', async () => {
    const project = store.createProject(source(join(dir, 'registrazioni', 'a', 'webcam.mp4')));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const trash = vi.fn(async () => {});
    const removal = createVideoRemoval({
      store,
      ownedRoots: [join(dir, 'registrazioni')],
      filmcraftRoot: join(dir, 'filmcraft'),
      trash,
      cancelJobs: () => {},
      delaysMs: [1],
      assertFree: () => Promise.reject(new Error('EPERM')),
    });
    await expect(removal.remove(project.id)).rejects.toThrow('aperto in un altro programma');
    expect(trash).not.toHaveBeenCalled();
    expect(store.listProjects()).toHaveLength(1);
  });

  it('file bloccato: riprova e, se resta bloccato, non toglie il progetto', async () => {
    const project = store.createProject(source(join(dir, 'registrazioni', 'a', 'webcam.mp4')));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { removal, trash } = setup(vi.fn(() => Promise.reject(new Error('EBUSY'))));
    await expect(removal.remove(project.id)).rejects.toThrow('aperto in un altro programma');
    expect(trash).toHaveBeenCalledTimes(3);
    expect(store.listProjects()).toHaveLength(1);
  });
});
