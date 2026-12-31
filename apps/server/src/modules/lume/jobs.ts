import { toErrorResponse } from '../../http/error-handler.js';

/** Quanto si aspetta l'AI prima di rispondere «in corso»: Lume abbandona una chiamata dopo 2 minuti. */
export const JOB_WAIT_MS = 90_000;
const KEEP_FAILED = 20;

export type JobOutcome<T> = { finished: true; result: T } | { finished: false };

/**
 * Lavori dell'AI chiesti da Lume. Un lavoro lungo continua anche dopo la risposta, e chiederlo di
 * nuovo mentre è in corso non lo fa partire (e pagare) due volte.
 */
export function createJobs(waitMs: number = JOB_WAIT_MS) {
  const running = new Map<string, Promise<unknown>>();
  const failed = new Map<string, string>();

  async function run<T>(name: string, work: () => Promise<T>): Promise<JobOutcome<T>> {
    let job = running.get(name) as Promise<T> | undefined;
    if (!job) {
      failed.delete(name);
      job = work().finally(() => running.delete(name));
      running.set(name, job);
    }
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<JobOutcome<T>>((resolve) => {
      timer = setTimeout(() => resolve({ finished: false }), waitMs);
    });
    try {
      const outcome = await Promise.race([
        job.then((result): JobOutcome<T> => ({ finished: true, result })),
        late,
      ]);
      // Chi l'ha chiesto non aspetta più: l'errore si legge con `stato_prisma`.
      if (!outcome.finished) job.catch((error: unknown) => remember(name, error));
      return outcome;
    } finally {
      clearTimeout(timer);
    }
  }

  function remember(name: string, error: unknown): void {
    failed.set(name, toErrorResponse(error).body.message);
    const [oldest] = failed.keys();
    if (failed.size > KEEP_FAILED && oldest) failed.delete(oldest);
  }

  return {
    run,
    isRunning: (name: string) => running.has(name),
    status: () => ({
      inCorso: [...running.keys()],
      nonRiusciti: [...failed].map(([lavoro, errore]) => ({ lavoro, errore })),
    }),
  };
}

export type Jobs = ReturnType<typeof createJobs>;
