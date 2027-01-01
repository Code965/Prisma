import type { Variant } from '@prisma-app/shared';
import { describe, expect, it } from 'vitest';
import { FakeBlog } from '../../../test/helpers/fake-blog.js';
import { PublishError, type PublishRequest } from '../types.js';
import { createBlogAdapter } from './adapter.js';
import { createBlogClient, normalizeBlogBaseUrl } from './client.js';

const words = (n: number) =>
  `<p>${Array.from({ length: n }, (_, i) => `parola${i}`).join(' ')}</p>`;

function variant(overrides: Partial<Variant> = {}): Variant {
  return {
    id: 1,
    contentId: 1,
    platform: 'blog',
    format: 'articolo',
    body: `<h2>Intro</h2>${words(400)}`,
    metadata: {
      hashtags: ['#dotnet'],
      title: 'Perché uso ancora VB.NET',
      description: 'Estratto.',
    },
    status: 'in_pubblicazione',
    version: 3,
    approvedAt: null,
    createdAt: '2026-11-22T10:00:00.000Z',
    updatedAt: '2026-11-22T10:00:00.000Z',
    ...overrides,
  };
}

function setup() {
  const blog = new FakeBlog();
  const adapter = createBlogAdapter(createBlogClient({ fetch: blog.fetch }));
  const request = (v = variant()): PublishRequest => ({
    publicationId: 7,
    idempotencyKey: 'f'.repeat(64),
    variant: v,
    account: { id: 1, externalId: 'https://api.sito.test', accessToken: blog.apiKey },
    media: [],
  });
  return { blog, adapter, request };
}

describe('adapter del blog', () => {
  it('pubblica sull’API del sito con chiave e idempotenza', async () => {
    const { blog, adapter, request } = setup();
    const result = await adapter.publish(request());
    expect(result).toEqual({
      externalId: '1',
      externalUrl: 'https://sito.test/blog/1',
      warnings: [],
    });
    expect(blog.requests[0]).toMatchObject({
      url: 'https://api.sito.test/articles',
      method: 'POST',
      headers: { authorization: `Bearer ${blog.apiKey}` },
      body: {
        title: 'Perché uso ancora VB.NET',
        html: variant().body,
        idempotencyKey: 'f'.repeat(64),
      },
    });
  });

  it('ritentare dopo un timeout non crea un secondo articolo', async () => {
    const { blog, adapter, request } = setup();
    await adapter.publish(request());
    const again = await adapter.publish(request());
    expect(again.externalId).toBe('1');
    expect(again.warnings?.[0]).toMatch(/già presente/);
    expect(blog.articles.size).toBe(1);
  });

  it('classifica gli errori: chiave e dati sbagliati non si ritentano, rete e 5xx sì', async () => {
    const cases: Array<[FakeBlog['failNext'][number], boolean]> = [
      [{ status: 401 }, false],
      [{ status: 503, body: { error: 'non_configurato', message: 'manca la chiave' } }, false],
      [
        { status: 400, body: { error: 'richiesta_non_valida', message: 'HTML non ammesso' } },
        false,
      ],
      [{ status: 500 }, true],
      [{ status: 429 }, true],
      ['network', true],
    ];
    for (const [failure, retryable] of cases) {
      const { blog, adapter, request } = setup();
      blog.failNext.push(failure);
      const error = await adapter.publish(request()).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PublishError);
      expect((error as PublishError).retryable).toBe(retryable);
    }
  });

  it('valida titolo, testo ed estratto', () => {
    const { adapter } = setup();
    const levels = (v: Variant) => adapter.validate(v).map((i) => `${i.level}:${i.message}`);
    expect(levels(variant())).toEqual([
      'ok:Titolo',
      'ok:Articolo di 401 parole',
      'warning:Manca la copertina',
    ]);
    expect(levels(variant({ metadata: { hashtags: [] } }))).toContain(
      "error:Manca il titolo dell'articolo",
    );
    expect(levels(variant({ body: words(50) })).join()).toMatch(/warning:Articolo di 50 parole/);
    expect(levels(variant({ body: '<p> </p>' })).join()).toMatch(
      /error:Il testo dell'articolo è vuoto/,
    );
  });
});

describe('foto dell’articolo', () => {
  const photo = (pixabayId: number, section: number) => ({
    pixabayId,
    section,
    alt: 'Una "scrivania" <b>',
    user: 'Anna',
    pageUrl: `https://pixabay.com/photos/id-${pixabayId}/`,
  });
  const withPhotos = variant({
    body: '<p>a</p><h2>Uno</h2><p>b</p>',
    metadata: { hashtags: [], title: 'T', images: [photo(1, 0), photo(2, 1)] },
  });
  const setupWith = (load: (id: number) => Promise<Buffer | null>) => {
    const { blog, request } = setup();
    const client = createBlogClient({ fetch: blog.fetch });
    return { blog, request, adapter: createBlogAdapter(client, { photo: load }) };
  };
  const article = (blog: FakeBlog) =>
    blog.requests.find((r) => r.url.endsWith('/articles'))?.body as Record<string, string>;

  it('le carica sul sito e le mette in copertina e sotto il titolo', async () => {
    const { blog, adapter, request } = setupWith(async (id) => Buffer.from(`foto${id}`));
    const result = await adapter.publish(request(withPhotos));
    expect(result.warnings).toEqual([]);
    expect(blog.images.map((data) => Buffer.from(data, 'base64').toString())).toEqual([
      'foto1',
      'foto2',
    ]);
    expect(article(blog).coverUrl).toBe('https://foto.sito.test/1.jpg');
    expect(article(blog).html).toBe(
      '<p>a</p><h2>Uno</h2><figure><img src="https://foto.sito.test/2.jpg" alt="Una &quot;scrivania&quot; &lt;b&gt;" /><figcaption><a href="https://pixabay.com/photos/id-2/" rel="noopener noreferrer">Foto di Anna da Pixabay</a></figcaption></figure><p>b</p>',
    );
    expect(adapter.validate(withPhotos)).toContainEqual({
      level: 'ok',
      message: 'Copertina e 1 foto nel testo',
    });
  });

  it('una foto sparita o un sito senza immagini non fermano l’articolo', async () => {
    const gone = setupWith(async (id) => (id === 1 ? null : Buffer.from('x')));
    const first = await gone.adapter.publish(gone.request(withPhotos));
    expect(first.warnings?.[0]).toMatch(/non è più su Pixabay/);
    expect(article(gone.blog)).not.toHaveProperty('coverUrl');

    const old = setupWith(async () => Buffer.from('x'));
    old.blog.acceptsImages = false;
    const second = await old.adapter.publish(old.request(withPhotos));
    expect(second.warnings).toEqual([expect.stringMatching(/non accetta ancora immagini/)]);
    expect(article(old.blog).html).toBe(withPhotos.body);
  });

  it('se la rete cade si ritenta, senza pubblicare l’articolo a metà', async () => {
    const { blog, adapter, request } = setupWith(async () => {
      throw new Error('Pixabay non risponde');
    });
    const error = await adapter.publish(request(withPhotos)).catch((e: unknown) => e);
    expect(error).toMatchObject({ retryable: true });
    expect(blog.articles.size).toBe(0);
  });
});

describe('indirizzo del sito', () => {
  it('accetta https e http solo in locale, togliendo la barra finale', () => {
    expect(normalizeBlogBaseUrl(' https://api.sito.test/ ')).toBe('https://api.sito.test');
    expect(normalizeBlogBaseUrl('https://sito.test/server/')).toBe('https://sito.test/server');
    expect(normalizeBlogBaseUrl('http://localhost:3001')).toBe('http://localhost:3001');
    expect(normalizeBlogBaseUrl('http://sito.test')).toBeNull();
    expect(normalizeBlogBaseUrl('https://sito.test/?x=1')).toBeNull();
    expect(normalizeBlogBaseUrl('non è un indirizzo')).toBeNull();
  });
});
