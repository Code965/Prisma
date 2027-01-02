import type { NewsItem, NewsState } from '@prisma-app/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { newsFeeds } from '../src/db/schema.js';
import { FakeLlm } from './helpers/fake-llm.js';
import { closeDatabase, NOW, withRollback } from './helpers/integration.js';

const day = (offset: number) => new Date(NOW.getTime() - offset * 86_400_000).toUTCString();
const item = (title: string, url: string, offset: number) =>
  `<item><title>${title}</title><link>${url}</link><pubDate>${day(offset)}</pubDate><description>Estratto di ${title}</description></item>`;

/** OpenAI ha notizie, Rust risponde 500, le altre fonti ripetono un articolo di OpenAI. */
const fakeFetch = (async (input: string) => {
  const url = String(input);
  if (url.includes('openai.com')) {
    return new Response(
      `<rss><channel>${item('Modello nuovo', 'https://openai.com/a', 1)}${item('Vecchia', 'https://openai.com/b', 45)}${item('Di domani', 'https://openai.com/c', -2)}</channel></rss>`,
    );
  }
  if (url.includes('rust-lang')) return new Response('', { status: 500 });
  if (url.includes('algolia')) {
    const hit = { title: 'Su HN', points: 420, num_comments: 88 };
    return Response.json({
      hits: [
        {
          ...hit,
          objectID: '9',
          url: 'https://hn.dev/x',
          created_at_i: Math.floor(NOW.getTime() / 1000) - 3600,
        },
      ],
    });
  }
  return new Response(
    `<rss><channel>${item('Modello nuovo', 'https://openai.com/a', 1)}</channel></rss>`,
  );
}) as unknown as typeof fetch;

const STUDY = {
  summary: 'Riassunto',
  why: 'Perché',
  concepts: [{ term: 'Token', explanation: 'Pezzo di testo' }],
  questions: [
    { question: 'D1', answer: 'R1' },
    { question: 'D2', answer: 'R2' },
  ],
};

describe('notizie da studiare', () => {
  afterAll(closeDatabase);

  it('raccoglie, non duplica, segnala le fonti ferme e limita gli aggiornamenti', async () => {
    await withRollback(
      async ({ call, tx }) => {
        const empty = (await call({ method: 'GET', url: '/news' })).json<NewsState>();
        expect(empty).toMatchObject({ items: [], checkedAt: null, failed: [] });
        expect(empty.studyBlocked).toMatch(/AI non configurata/);

        const state = (await call({ method: 'POST', url: '/news/refresh' })).json<NewsState>();
        expect(state.items.map((i) => i.title)).toEqual(['Su HN', 'Modello nuovo']);
        expect(state.items[0]).toMatchObject({ source: 'hackernews', points: 420, comments: 88 });
        expect(state.failed).toEqual([{ source: 'rust', error: 'ha risposto 500' }]);
        expect(state.checkedAt).toBe(NOW.toISOString());

        expect((await call({ method: 'POST', url: '/news/refresh' })).statusCode).toBe(422);
        // Dopo l'intervallo si rilegge: le scelte dell'utente restano.
        const id = state.items[1]!.id;
        await call({ method: 'PATCH', url: `/news/${id}`, payload: { status: 'studiata' } });
        await tx.update(newsFeeds).set({ checkedAt: new Date(NOW.getTime() - 3_600_000) });
        const again = (await call({ method: 'POST', url: '/news/refresh' })).json<NewsState>();
        expect(again.items).toHaveLength(2);
        expect(again.items.find((i) => i.id === id)?.status).toBe('studiata');
      },
      { news: { fetch: fakeFetch } },
    );
  });

  it('scheda di studio dalla pagina, o dall’estratto se il sito non si lascia leggere', async () => {
    const llm = new FakeLlm();
    llm.responses.push(STUDY, STUDY);
    await withRollback(
      async ({ call }) => {
        const { items } = (await call({ method: 'POST', url: '/news/refresh' })).json<NewsState>();
        const [hn, openai] = items as [NewsItem, NewsItem];

        const studied = (
          await call({ method: 'POST', url: `/news/${openai.id}/study` })
        ).json<NewsItem>();
        expect(studied.status).toBe('da_studiare');
        expect(studied.study).toMatchObject({ ...STUDY, basis: 'estratto', model: 'fake' });
        expect(llm.lastPrompt()).toContain('Estratto di Modello nuovo');

        const fromPage = (
          await call({ method: 'POST', url: `/news/${hn.id}/study` })
        ).json<NewsItem>();
        expect(fromPage.study?.basis).toBe('articolo');
        expect(llm.lastPrompt()).toContain('PAGINA INTERA');
        expect((await call({ method: 'POST', url: '/news/99999/study' })).statusCode).toBe(404);
      },
      {
        llm,
        news: {
          fetch: fakeFetch,
          readArticle: async (url) => {
            if (url.includes('openai')) throw new Error('403');
            return 'PAGINA INTERA '.repeat(60);
          },
        },
      },
    );
  });
});
