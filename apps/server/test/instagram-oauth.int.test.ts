import { afterAll, describe, expect, it } from 'vitest';
import type { SocialAccount } from '@prisma-app/shared';
import { eq } from 'drizzle-orm';
import { tokenContext } from '../src/crypto/token-cipher.js';
import { socialAccounts } from '../src/db/schema.js';
import { deriveStateSecret } from '../src/modules/oauth/config.js';
import {
  LEGACY_ACCOUNT_ERROR,
  type InstagramOAuthConfig,
} from '../src/modules/oauth/instagram-service.js';
import { createInstagramClient } from '../src/publishers/instagram/client.js';
import { createServices } from '../src/services.js';
import { FakeInstagram } from './helpers/fake-instagram.js';
import {
  NOW,
  TEST_CIPHER,
  closeDatabase,
  databaseUrl,
  withRollback,
  type TestContext,
} from './helpers/integration.js';

const DAY = 24 * 60 * 60 * 1000;
const ACCOUNTS = 'GET https://graph.facebook.com/v27.0/me/assigned_instagram_accounts';
const EXCHANGE = 'GET https://graph.facebook.com/v27.0/oauth/access_token';

function oauthConfig(instagram = FakeInstagram.happyPath()): InstagramOAuthConfig {
  return {
    client: createInstagramClient({ apiVersion: 'v27.0', fetch: instagram.fetch }),
    appId: '990602627938098',
    appSecret: 'segreto-app',
    configId: '1234567890',
    redirectUri: 'http://localhost:4000/oauth/instagram/callback',
    cipher: TEST_CIPHER,
    stateSecret: deriveStateSecret(Buffer.alloc(32, 2).toString('base64')),
  };
}

async function startState(ctx: TestContext, brandId: number): Promise<string> {
  const start = await ctx.call({ method: 'GET', url: `/oauth/instagram/start?brandId=${brandId}` });
  return new URL(start.json<{ url: string }>().url).searchParams.get('state')!;
}

const callback = (ctx: TestContext, query: Record<string, string>) =>
  ctx.callAnonymous({
    method: 'GET',
    url: `/oauth/instagram/callback?${new URLSearchParams(query).toString()}`,
  });

async function instagramAccounts(ctx: TestContext, brandId: number): Promise<SocialAccount[]> {
  const res = await ctx.call({ method: 'GET', url: `/brands/${brandId}/social-accounts` });
  return res.json<SocialAccount[]>().filter((a) => a.platform === 'instagram');
}

/** Account come lo salvava il vecchio accesso («Instagram Login»). */
async function insertLegacy(ctx: TestContext, brandId: number): Promise<number> {
  const [row] = await ctx.tx
    .insert(socialAccounts)
    .values({
      brandId,
      platform: 'instagram',
      externalId: '555',
      handle: 'Marta.dev',
      displayName: '@marta.dev',
      accessTokenEnc: TEST_CIPHER.encrypt('vecchio', tokenContext('instagram', '555')),
      tokenExpiresAt: new Date(NOW.getTime() + 50 * DAY),
      scopes: 'instagram_business_basic,instagram_business_content_publish',
    })
    .returning({ id: socialAccounts.id });
  return row!.id;
}

describe.skipIf(!databaseUrl)(
  'collegamento account Instagram (Unified Login, API simulate)',
  () => {
    afterAll(closeDatabase);

    it('costruisce l’URL di Facebook con la configurazione, senza scope', () =>
      withRollback(
        async (ctx) => {
          const brandId = await ctx.createBrand();
          const res = await ctx.call({
            method: 'GET',
            url: `/oauth/instagram/start?brandId=${brandId}`,
          });
          const url = new URL(res.json<{ url: string }>().url);
          expect(url.origin + url.pathname).toBe('https://www.facebook.com/dialog/oauth');
          const { state, ...params } = Object.fromEntries(url.searchParams);
          expect(state).toBeTruthy();
          expect(params).toEqual({
            client_id: '990602627938098',
            config_id: '1234567890',
            redirect_uri: 'http://localhost:4000/oauth/instagram/callback',
            response_type: 'code',
            override_default_response_type: 'true',
          });
        },
        { instagramOAuth: oauthConfig() },
      ));

    it('scambia il codice e salva cifrato un token senza scadenza', async () => {
      const instagram = FakeInstagram.happyPath();
      await withRollback(
        async (ctx) => {
          const brandId = await ctx.createBrand();
          const state = await startState(ctx, brandId);
          const res = await callback(ctx, { code: 'codice-1#_=_', state });
          expect(res.statusCode).toBe(200);
          expect(res.body).toContain('@marta.dev');
          expect(res.body).not.toContain('sistema-1');

          expect(Object.fromEntries(instagram.requests[0]!.params)).toEqual({
            client_id: '990602627938098',
            client_secret: 'segreto-app',
            redirect_uri: 'http://localhost:4000/oauth/instagram/callback',
            code: 'codice-1',
          });
          const [account] = await instagramAccounts(ctx, brandId);
          expect(account).toMatchObject({
            displayName: '@marta.dev',
            status: 'collegato',
            tokenExpiresAt: null,
          });
          const [row] = await ctx.tx
            .select()
            .from(socialAccounts)
            .where(eq(socialAccounts.id, account!.id));
          expect(row!.externalId).toBe('1789');
          expect(TEST_CIPHER.decrypt(row!.accessTokenEnc, tokenContext('instagram', '1789'))).toBe(
            'sistema-1',
          );
        },
        { instagramOAuth: oauthConfig(instagram) },
      );
    });

    it('se la configurazione prevede una scadenza la salva', async () => {
      const instagram = FakeInstagram.happyPath().on(EXCHANGE, () =>
        Response.json({ access_token: 'sistema-60', expires_in: 5_184_000 }),
      );
      await withRollback(
        async (ctx) => {
          const brandId = await ctx.createBrand();
          await callback(ctx, { code: 'c', state: await startState(ctx, brandId) });
          const [account] = await instagramAccounts(ctx, brandId);
          expect(account!.tokenExpiresAt).toBe(new Date(NOW.getTime() + 60 * DAY).toISOString());
        },
        { instagramOAuth: oauthConfig(instagram) },
      );
    });

    it('con più account chiede quale collegare e non ne sceglie uno da sé', async () => {
      const instagram = FakeInstagram.happyPath().on(ACCOUNTS, ({ params }) =>
        params.get('after')
          ? Response.json({ data: [{ id: '1790', username: 'marta.<b>studio' }] })
          : Response.json({
              data: [{ id: '1789', username: 'marta.dev' }],
              paging: { cursors: { after: 'p2' }, next: 'https://graph.facebook.com/altra' },
            }),
      );
      await withRollback(
        async (ctx) => {
          const brandId = await ctx.createBrand();
          const state = await startState(ctx, brandId);
          const choice = await callback(ctx, { code: 'c', state });
          expect(choice.body).toContain('Quale account vuoi collegare?');
          expect(choice.body).toContain('@marta.dev');
          expect(choice.body).not.toContain('<b>');
          expect(choice.body).not.toContain('sistema-1');
          expect(await instagramAccounts(ctx, brandId)).toEqual([]);

          // Ricaricare la pagina non riusa il codice; un id estraneo non collega nulla.
          await callback(ctx, { code: 'c', state });
          await callback(ctx, { state, account: '42' });
          expect(await instagramAccounts(ctx, brandId)).toEqual([]);
          const exchanges = instagram.requests.filter((r) => r.url.pathname.includes('oauth'));
          expect(exchanges).toHaveLength(1);

          const done = await callback(ctx, { state, account: '1790' });
          expect(done.body).toContain('Account collegato');
          expect((await instagramAccounts(ctx, brandId)).map((a) => a.handle)).toEqual([
            'marta.<b>studio',
          ]);
          // La scelta vale una volta sola.
          expect((await callback(ctx, { state, account: '1789' })).statusCode).toBe(400);
        },
        { instagramOAuth: oauthConfig(instagram) },
      );
    });

    it('spiega gli errori: nessun account, rifiuto di Meta, annullamento, state falso', async () => {
      const instagram = FakeInstagram.happyPath().on(ACCOUNTS, () => Response.json({ data: [] }));
      await withRollback(
        async (ctx) => {
          const brandId = await ctx.createBrand();
          const state = await startState(ctx, brandId);
          const none = await callback(ctx, { code: 'c', state });
          expect(none.statusCode).toBe(422);
          expect(none.body).toContain('Nessun account Instagram condiviso');

          instagram.on(EXCHANGE, () =>
            Response.json(
              { error: { message: 'Error validating client secret.', code: 1 } },
              { status: 400 },
            ),
          );
          const refused = await callback(ctx, { code: 'c', state });
          expect(refused.statusCode).toBe(422);
          expect(refused.body).toContain('Error validating client secret.');
          expect(refused.body).not.toContain('segreto-app');

          const denied = await callback(ctx, {
            state,
            error: 'access_denied',
            error_description: 'Permissions error',
          });
          expect(denied.statusCode).toBe(400);
          expect(denied.body).toContain('Permissions error');

          expect((await callback(ctx, { code: 'c', state: 'falso.falso' })).statusCode).toBe(401);
          expect(await instagramAccounts(ctx, brandId)).toEqual([]);
        },
        { instagramOAuth: oauthConfig(instagram) },
      );
    });

    it('invita a ricollegare gli account del vecchio accesso e ne riprende lo storico', async () => {
      await withRollback(
        async (ctx) => {
          const brandId = await ctx.createBrand();
          const legacyId = await insertLegacy(ctx, brandId);
          const service = createServices(ctx.tx, { instagramOAuth: oauthConfig() }).instagramOAuth;
          expect(await service.disconnectLegacy()).toBe(1);
          expect(await instagramAccounts(ctx, brandId)).toMatchObject([
            { id: legacyId, status: 'scollegato', lastError: LEGACY_ACCOUNT_ERROR },
          ]);

          await callback(ctx, { code: 'c', state: await startState(ctx, brandId) });
          expect(await instagramAccounts(ctx, brandId)).toMatchObject([
            { id: legacyId, status: 'collegato', lastError: null, tokenExpiresAt: null },
          ]);
          expect(await service.disconnectLegacy()).toBe(0);
        },
        { instagramOAuth: oauthConfig() },
      );
    });
  },
);
