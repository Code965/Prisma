import { describe, expect, it, vi } from 'vitest';
import { BusinessRuleError } from '../../http/error-handler.js';
import { createJobs } from './jobs.js';

describe('lavori dell’AI chiesti da Lume', () => {
  it('risponde «non finito» se il lavoro è lungo, senza avviarlo due volte', async () => {
    const jobs = createJobs(5);
    let finish = (_value: string) => {};
    const work = vi.fn(() => new Promise<string>((resolve) => (finish = resolve)));

    expect(await jobs.run('bozze', work)).toEqual({ finished: false });
    expect(await jobs.run('bozze', work)).toEqual({ finished: false });
    expect(work).toHaveBeenCalledTimes(1);
    expect(jobs.status().inCorso).toEqual(['bozze']);

    const waiting = jobs.run('bozze', work);
    finish('fatto');
    expect(await waiting).toEqual({ finished: true, result: 'fatto' });
    expect(jobs.isRunning('bozze')).toBe(false);
  });

  it('un errore arriva a chi aspetta; se non aspetta più resta nello stato', async () => {
    const jobs = createJobs(5);
    const now = async () => Promise.reject(new BusinessRuleError('subito'));
    await expect(jobs.run('a', now)).rejects.toThrow('subito');
    expect(jobs.status().nonRiusciti).toEqual([]);

    let fail = (_error: Error) => {};
    const later = () => new Promise<never>((_resolve, reject) => (fail = reject));
    expect(await jobs.run('b', later)).toEqual({ finished: false });
    fail(new BusinessRuleError('dopo'));
    await vi.waitFor(() =>
      expect(jobs.status()).toEqual({
        inCorso: [],
        nonRiusciti: [{ lavoro: 'b', errore: 'dopo' }],
      }),
    );
  });
});
