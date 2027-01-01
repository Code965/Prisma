import { afterAll, describe, expect, it } from 'vitest';
import type { Platform } from '@prisma-app/shared';
import { FakeLlm } from './helpers/fake-llm.js';
import { closeDatabase, withRollback, type TestContext } from './helpers/integration.js';

const draft = (platform: Platform, body = `Testo per ${platform}`) => ({
  platform,
  body,
  hashtags: ['dotnet'],
});
const BRAND = 'Brand di test';

async function rpc(ctx: TestContext, method: string, params?: object) {
  const response = await ctx.call({
    method: 'POST',
    url: '/mcp',
    payload: { jsonrpc: '2.0', id: 1, method, ...(params ? { params } : {}) },
  });
  expect(response.statusCode).toBe(200);
  return response.json();
}

async function use(ctx: TestContext, name: string, args: object = {}) {
  const { result } = await rpc(ctx, 'tools/call', { name, arguments: args });
  return { failed: result.isError === true, data: JSON.parse(result.content[0].text) };
}

describe('strumenti per Lume', () => {
  afterAll(closeDatabase);

  it('si presenta, non risponde alle notifiche e rifiuta ciò che non conosce', async () => {
    await withRollback(async (ctx) => {
      const { result } = await rpc(ctx, 'initialize', { protocolVersion: '2025-06-18' });
      expect(result).toMatchObject({
        protocolVersion: '2025-06-18',
        serverInfo: { name: 'prisma' },
      });

      const notification = await ctx.call({
        method: 'POST',
        url: '/mcp',
        payload: { jsonrpc: '2.0', method: 'notifications/initialized' },
      });
      expect(notification.statusCode).toBe(202);
      expect((await rpc(ctx, 'resources/list')).error.code).toBe(-32601);
      expect((await rpc(ctx, 'tools/call', { name: 'approva' })).error.code).toBe(-32602);
      expect((await ctx.callAnonymous({ method: 'POST', url: '/mcp' })).statusCode).toBe(401);
    });
  });

  it('offre solo questi strumenti: nessuno approva, programma, pubblica o elimina', async () => {
    await withRollback(async (ctx) => {
      const { result } = await rpc(ctx, 'tools/list');
      const byKind = (readOnly: boolean) =>
        result.tools
          .filter(
            (tool: { annotations: { readOnlyHint: boolean } }) =>
              tool.annotations.readOnlyHint === readOnly,
          )
          .map((tool: { name: string }) => tool.name);
      expect(byKind(true)).toEqual([
        'stato_prisma',
        'elenco_idee',
        'elenco_contenuti',
        'leggi_contenuto',
      ]);
      expect(byKind(false)).toEqual([
        'crea_idea',
        'genera_bozze',
        'modifica_bozza',
        'scegli_foto',
        'manda_in_revisione',
      ]);
      for (const tool of result.tools) expect(tool.inputSchema.type).toBe('object');
    });
  });

  it('va dall’idea alla revisione e si ferma prima dell’approvazione', async () => {
    const llm = new FakeLlm();
    llm.responses.push({ title: 'Titolo', variants: [draft('linkedin'), draft('instagram')] });
    llm.responses.push({ ...draft('linkedin', 'Più corto'), reply: 'Accorciato' });
    await withRollback(
      async (ctx) => {
        await ctx.createBrand();
        const idea = await use(ctx, 'crea_idea', { testo: 'Record in C#', brand: BRAND });
        const { ideaId } = idea.data.idea;
        const request = { ideaId, piattaforme: ['linkedin', 'instagram'] };
        const generated = await use(ctx, 'genera_bozze', request);
        expect(generated.failed).toBe(false);
        const [post] = generated.data.bozze;
        expect(post).toMatchObject({
          piattaforma: 'linkedin',
          stato: 'bozza',
          testo: 'Testo per linkedin',
        });

        // Ripetere la chiamata non crea doppioni e non consuma altra AI.
        const again = await use(ctx, 'genera_bozze', request);
        expect(again.failed).toBe(true);
        expect(again.data.errore).toContain('già delle bozze');
        expect(llm.requests).toHaveLength(1);

        const edited = await use(ctx, 'modifica_bozza', {
          bozzaId: post.bozzaId,
          istruzione: 'Più corto',
        });
        expect(edited.data.bozza.testo).toBe('Più corto');
        const sent = await use(ctx, 'manda_in_revisione', { bozzaId: post.bozzaId });
        expect(sent.data.stato).toBe('da_approvare');

        const status = await use(ctx, 'stato_prisma', { brand: BRAND });
        expect(status.data).toMatchObject({ bozze: { bozza: 1, da_approvare: 1 } });
        const list = await use(ctx, 'elenco_contenuti', { brand: BRAND, stato: 'da_approvare' });
        expect(list.data.totale).toBe(1);
        const read = await use(ctx, 'leggi_contenuto', { contenutoId: generated.data.contenutoId });
        expect(read.data.bozze).toHaveLength(2);
      },
      { llm },
    );
  });

  it('non tocca una bozza che l’utente ha già approvato', async () => {
    const llm = new FakeLlm();
    llm.responses.push({ title: 'Titolo', variants: [draft('linkedin')] });
    await withRollback(
      async (ctx) => {
        await ctx.createBrand();
        const idea = await use(ctx, 'crea_idea', { testo: 'Idea', brand: BRAND });
        const generated = await use(ctx, 'genera_bozze', {
          ideaId: idea.data.idea.ideaId,
          piattaforme: ['linkedin'],
        });
        const { bozzaId } = generated.data.bozze[0];
        await use(ctx, 'manda_in_revisione', { bozzaId });
        const { version } = (await ctx.call({ method: 'GET', url: `/variants/${bozzaId}` })).json();
        const approved = await ctx.call({
          method: 'POST',
          url: `/variants/${bozzaId}/transitions`,
          payload: { action: 'approve', expectedVersion: version },
        });
        expect(approved.json().status).toBe('approvato');

        const edit = await use(ctx, 'modifica_bozza', { bozzaId, istruzione: 'Cambia' });
        expect(edit.failed).toBe(true);
        expect((await use(ctx, 'manda_in_revisione', { bozzaId })).failed).toBe(true);
        const after = await ctx.call({ method: 'GET', url: `/variants/${bozzaId}` });
        expect(after.json()).toMatchObject({ status: 'approvato', body: 'Testo per linkedin' });
      },
      { llm },
    );
  });

  it('spiega gli errori: brand da scegliere, dati non validi, AI assente', async () => {
    await withRollback(async (ctx) => {
      await ctx.createBrand();
      await ctx.createBrand();
      const unknown = await use(ctx, 'elenco_idee', { brand: 'Non esiste' });
      expect(unknown.data.errore).toContain(BRAND);
      const invalid = await use(ctx, 'crea_idea', { testo: '', brand: BRAND });
      expect(invalid).toMatchObject({ failed: true });
      expect(invalid.data.errore).toContain('testo');
      expect((await use(ctx, 'leggi_contenuto', { contenutoId: 999_999 })).failed).toBe(true);
    });
    await withRollback(async (ctx) => {
      const brandId = await ctx.createBrand();
      const idea = await ctx.call({
        method: 'POST',
        url: `/brands/${brandId}/ideas`,
        payload: { text: 'Idea' },
      });
      const result = await use(ctx, 'genera_bozze', {
        ideaId: idea.json().id,
        piattaforme: ['linkedin'],
      });
      expect(result.failed).toBe(true);
      expect(result.data.errore).toContain('AI');
    });
  });
});
