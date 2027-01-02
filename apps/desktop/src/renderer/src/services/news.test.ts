import type { NewsItem, NewsState } from '@prisma-app/shared';
import { describe, expect, it } from 'vitest';
import { countNews, filterNews, newsByDay, newsCooldown, newsIdea } from './news';

const item = (over: Partial<NewsItem>): NewsItem => ({
  id: 1,
  source: 'openai',
  topic: 'ai',
  title: 'Un modello nuovo',
  url: 'https://openai.com/a',
  excerpt: 'Più veloce',
  points: null,
  comments: null,
  publishedAt: '2027-01-02T10:00:00.000Z',
  status: 'nuova',
  study: null,
  ...over,
});

const list = [
  item({}),
  item({ id: 2, source: 'rust', topic: 'sviluppo', title: 'Rust 2', status: 'da_studiare' }),
  // Le 23:30 UTC del 31 dicembre sono già il 1° gennaio in Italia.
  item({ id: 3, status: 'studiata', publishedAt: '2026-12-31T23:30:00.000Z' }),
  item({ id: 4, publishedAt: '2026-12-30T10:00:00.000Z' }),
];

describe('notizie da studiare', () => {
  it('filtra per vista, argomento e parole', () => {
    const ids = (filter: Partial<Parameters<typeof filterNews>[1]>) =>
      filterNews(list, { view: 'tutte', topic: null, query: '', ...filter }).map((i) => i.id);
    expect(ids({})).toEqual([1, 2, 3, 4]);
    expect(ids({ view: 'da_studiare' })).toEqual([2]);
    expect(ids({ topic: 'ai' })).toEqual([1, 3, 4]);
    expect(ids({ query: 'OPENAI veloce' })).toEqual([1, 3, 4]);
    expect(ids({ query: 'rust veloce', topic: 'ai' })).toEqual([]);
    expect(countNews(list, 'studiata')).toBe(1);
  });

  it('raggruppa per giorno italiano', () => {
    expect(
      newsByDay(list, new Date('2027-01-02T12:00:00Z')).map((d) => [
        d.label,
        d.items.map((i) => i.id),
      ]),
    ).toEqual([
      ['Oggi', [1, 2]],
      ['Ieri', [3]],
      ['mercoledì 30 dicembre', [4]],
    ]);
  });

  it('attesa tra due aggiornamenti e idea con il link', () => {
    const state: NewsState = {
      items: [],
      checkedAt: '2027-01-02T12:00:00.000Z',
      failed: [],
      studyBlocked: null,
    };
    expect(newsCooldown(state, new Date('2027-01-02T12:02:30Z'))).toBe(3);
    expect(newsCooldown(state, new Date('2027-01-02T12:05:00Z'))).toBeNull();
    expect(newsIdea(item({})).inspiration).toMatchObject({
      label: 'OpenAI',
      url: 'https://openai.com/a',
    });
  });
});
