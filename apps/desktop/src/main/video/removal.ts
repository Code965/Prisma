import type { VideoProject, VideoRemovalPlan } from '@prisma-app/shared';
import { existsSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { LocalStore } from './store.js';

const RETRY_DELAYS_MS = [150, 400, 1000, 2000];

/**
 * Fallisce se un file della cartella è aperto. Serve prima del Cestino: con un file in uso
 * `shell.trashItem` su Windows non dà errore, resta appeso. Rinominare invece fallisce subito.
 */
export async function assertFolderFree(folder: string): Promise<void> {
  const probe = `${folder}.elimina`;
  await rename(folder, probe);
  await rename(probe, folder);
}

/**
 * Cartella di un video creato da Prisma: `<radice>/<id>/file`, con la radice tra quelle indicate.
 * Null per i file importati, che stanno dove li tiene l'utente e non si toccano mai.
 */
export function ownedFolder(sourcePath: string, roots: readonly string[]): string | null {
  const folder = dirname(resolve(sourcePath));
  const owned = roots.some((root) => {
    const rel = relative(resolve(root), folder);
    return (
      rel !== '' && !rel.startsWith('..') && !rel.includes(sep) && dirname(folder) === resolve(root)
    );
  });
  return owned ? folder : null;
}

/** Cosa succede ai file eliminando un progetto (gli Short usano lo stesso file del video lungo). */
export function removalPlan(
  project: VideoProject,
  projects: readonly VideoProject[],
  roots: readonly string[],
): { plan: VideoRemovalPlan; folder: string | null } {
  const folder = ownedFolder(project.source.path, roots);
  if (!folder) return { plan: { files: 'importato', sharedWith: [] }, folder: null };
  const sharedWith = projects
    .filter((other) => other.id !== project.id && ownedFolder(other.source.path, roots) === folder)
    .map((other) => other.title);
  return sharedWith.length > 0
    ? { plan: { files: 'condiviso', sharedWith }, folder: null }
    : { plan: { files: 'cestino', sharedWith: [] }, folder };
}

export function createVideoRemoval(deps: {
  store: LocalStore;
  /** Cartelle dei video creati da Prisma (registrazioni e «Crea video»). */
  ownedRoots: readonly string[];
  /** Cartella dei progetti di FilmCraft, una per progetto. */
  filmcraftRoot: string;
  /** Sposta nel Cestino di sistema: mai una cancellazione definitiva. */
  trash: (path: string) => Promise<void>;
  /** Ferma i lavori in corso sul progetto. */
  cancelJobs: (projectId: string) => void;
  /** Chiude le letture del player sui file della cartella. */
  releaseFiles?: (folder: string) => void;
  delaysMs?: readonly number[];
  assertFree?: (folder: string) => Promise<void>;
}) {
  const plan = (id: string) => {
    const project = deps.store.getProject(id);
    if (!project) throw new Error('Progetto video non trovato');
    return removalPlan(project, deps.store.listProjects(), deps.ownedRoots);
  };

  /** Il player o FFmpeg possono tenere aperto il file ancora per un attimo: si riprova. */
  async function trashWithRetry(path: string): Promise<void> {
    const delays = deps.delaysMs ?? RETRY_DELAYS_MS;
    for (let attempt = 0; existsSync(path); attempt++) {
      try {
        deps.releaseFiles?.(path);
        await (deps.assertFree ?? assertFolderFree)(path);
        return await deps.trash(path);
      } catch (error) {
        if (attempt >= delays.length) {
          console.error('Video non spostato nel Cestino:', error);
          throw new Error(
            'Il video è aperto in un altro programma: chiudilo e riprova. Non è stato eliminato nulla.',
            { cause: error },
          );
        }
        await new Promise((done) => setTimeout(done, delays[attempt]));
      }
    }
  }

  return {
    plan: (id: string): VideoRemovalPlan => plan(id).plan,

    /** Prima i file, poi il progetto: se un file è bloccato il video resta nell'elenco. */
    async remove(id: string): Promise<void> {
      deps.cancelJobs(id);
      const { folder } = plan(id);
      if (folder) await trashWithRetry(folder);
      deps.store.removeProject(id);
      const filmcraft = join(deps.filmcraftRoot, id);
      if (existsSync(filmcraft)) {
        await trashWithRetry(filmcraft).catch((error: unknown) =>
          console.error('Cartella di FilmCraft rimasta:', error),
        );
      }
    },
  };
}
export type VideoRemoval = ReturnType<typeof createVideoRemoval>;
