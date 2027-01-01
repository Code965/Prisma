import { afterAll, describe, expect, it } from 'vitest';
import type { Content, Variant } from '@prisma-app/shared';
import { createTokenCipher } from '../src/crypto/token-cipher.js';
import { FakeLlm } from './helpers/fake-llm.js';
import { closeDatabase, withRollback, type TestContext } from './helpers/integration.js';

const cipher = createTokenCipher(Buffer.alloc(32, 9).toString('base64'));
const ARTICLE = {
  title: 'Titolo',
  description: 'Estratto',
  body: '<p>Intro</p><h2>Uno</h2><p>a</p><h2>Due</h2><p>b</p>',
  hashtags: ['dotnet'],
};
const WANTED = {
  images: [
    { section: 0, query: 'developer laptop', alt: 'Un portatile' },
    { section: 2, query: 'server room', alt: 'Armadi di server' },
    { section: 9, query: 'sezione inventata', alt: '' },
  ],
};

/** Pixabay finto: ogni ricerca trova le stesse foto; la 1 è verticale e non va bene. */
function pixabay() {
  const calls: URL[] = [];
  const hit = (id: number, width = 4000, height = 2500) => ({
    id,
    pageURL: `https://pixabay.com/photos/id-${id}/`,
    user: 'Anna',
    largeImageURL: `https://pixabay.com/get/${id}_1280.jpg`,
    webformatURL: `https://pixabay.com/get/${id}_640.jpg`,
    imageWidth: width,
    imageHeight: height,
  });
  const fake = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url);
    const id = Number(url.searchParams.get('id'));
    const hits = id ? (id === 99 ? [] : [hit(id)]) : [hit(1, 2000, 4000), hit(2), hit(3)];
    return Response.json({ hits });
  }) as typeof fetch;
  return { calls, stock: { cipher, fetch: fake } };
}

async function generateArticle(ctx: TestContext): Promise<Variant> {
  const brandId = await ctx.createBrand();
  const idea = await ctx.call({
    method: 'POST',
    url: `/brands/${brandId}/ideas`,
    payload: { text: 'Un’idea', source: 'scritta', tagIds: [], targetPlatforms: ['blog'] },
  });
  const created = await ctx.call({
    method: 'POST',
    url: '/contents/generate',
    payload: { ideaId: idea.json().id, platforms: ['blog'] },
  });
  expect(created.statusCode).toBe(201);
  return (created.json() as Content).variants[0]!;
}

const saveKey = (ctx: TestContext) =>
  ctx.call({ method: 'PUT', url: '/stock/key', payload: { apiKey: '12345678-abcdef' } });
const places = (variant: Variant) =>
  variant.metadata.images?.map((image) => `${image.section}:${image.pixabayId}`);

describe('foto degli articoli', () => {
  afterAll(closeDatabase);

  it('l’articolo nasce con copertina e foto, e le tiene quando l’AI riscrive il testo', async () => {
    const llm = new FakeLlm();
    llm.responses.push(ARTICLE, WANTED, { ...ARTICLE, body: '<p>Nuovo</p>', reply: 'Fatto' });
    const { stock } = pixabay();
    await withRollback(
      async (ctx) => {
        await saveKey(ctx);
        const variant = await generateArticle(ctx);
        expect(places(variant)).toEqual(['0:2', '2:3']);
        expect(variant.body).not.toContain('<img');
        expect(llm.lastPrompt()).toContain('2. Due');

        const edited = await ctx.call({
          method: 'POST',
          url: `/variants/${variant.id}/edit`,
          payload: { instruction: 'Più corto', expectedVersion: variant.version },
        });
        expect(places(edited.json().variant)).toEqual(['0:2', '2:3']);

        const photos = await ctx.call({ method: 'GET', url: '/stock/photos?ids=2,99' });
        expect(photos.json().items.map((item: { id: number }) => item.id)).toEqual([2]);
        const bad = await ctx.call({ method: 'GET', url: '/stock/photos?ids=x' });
        expect(bad.statusCode).toBe(400);
      },
      { llm, stock },
    );
  });

  it('senza chiave, o se la scelta non riesce, l’articolo c’è lo stesso', async () => {
    const llm = new FakeLlm();
    llm.responses.push(ARTICLE);
    const { stock, calls } = pixabay();
    await withRollback(
      async (ctx) => {
        const variant = await generateArticle(ctx);
        expect(variant.metadata.images).toBeUndefined();
        expect(calls).toHaveLength(0);
        const pick = await ctx.call({
          method: 'POST',
          url: `/variants/${variant.id}/images/pick`,
          payload: { expectedVersion: variant.version },
        });
        expect(pick.statusCode).toBe(503);

        await saveKey(ctx);
        llm.responses.push(ARTICLE, { images: 'non valide' });
        const idea = (
          await ctx.call({ method: 'GET', url: `/contents/${variant.contentId}` })
        ).json().ideaId;
        const again = await ctx.call({
          method: 'POST',
          url: '/contents/generate',
          payload: { ideaId: idea, platforms: ['blog'] },
        });
        expect(again.statusCode).toBe(201);
      },
      { llm, stock },
    );
  });

  it('«Scegli le foto» su un articolo approvato lo riporta in bozza', async () => {
    const llm = new FakeLlm();
    llm.responses.push(ARTICLE, WANTED);
    const { stock } = pixabay();
    await withRollback(
      async (ctx) => {
        let variant = await generateArticle(ctx);
        await saveKey(ctx);
        for (const action of ['submit', 'approve']) {
          variant = (
            await ctx.call({
              method: 'POST',
              url: `/variants/${variant.id}/transitions`,
              payload: { action, expectedVersion: variant.version },
            })
          ).json();
        }
        const pick = (expectedVersion: number) =>
          ctx.call({
            method: 'POST',
            url: `/variants/${variant.id}/images/pick`,
            payload: { expectedVersion },
          });
        expect((await pick(0)).statusCode).toBe(409);
        const picked = (await pick(variant.version)).json() as Variant;
        expect(picked.status).toBe('bozza');
        expect(places(picked)).toEqual(['0:2', '2:3']);
      },
      { llm, stock },
    );
  });
});
