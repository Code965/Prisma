import type { SocialAccount } from '@prisma-app/shared';
import { and, eq, like, ne } from 'drizzle-orm';
import { createOAuthState, verifyOAuthState } from '../../auth/oauth-state.js';
import { tokenContext, type TokenCipher } from '../../crypto/token-cipher.js';
import type { DbExecutor } from '../../db/executor.js';
import { socialAccounts } from '../../db/schema.js';
import { BusinessRuleError, NotConfiguredError } from '../../http/error-handler.js';
import {
  INSTAGRAM_SCOPES,
  InstagramHttpError,
  LEGACY_SCOPE_PREFIX,
  authorizationUrl,
  type InstagramClient,
  type InstagramProfile,
  type InstagramToken,
} from '../../publishers/instagram/client.js';
import type { BrandService } from '../brands/service.js';
import { upsertSocialAccount } from '../social-accounts/repository.js';
import type { SocialAccountService } from '../social-accounts/service.js';
import { OAuthDeniedError } from './linkedin-service.js';

export interface InstagramOAuthConfig {
  client: InstagramClient;
  appId: string;
  appSecret: string;
  configId: string;
  redirectUri: string;
  cipher: TokenCipher;
  stateSecret: Buffer;
}

/** Più account condivisi nel login: la pagina di ritorno chiede quale collegare. */
export interface OAuthAccountChoice {
  choices: Array<{ id: string; label: string }>;
}

/** Quanto resta in memoria un login in attesa della scelta (lo state vale altrettanto). */
const PENDING_TTL_MS = 10 * 60_000;

export const LEGACY_ACCOUNT_ERROR =
  'Meta ha cambiato l’accesso a Instagram: inserisci il Configuration ID in «App» e ricollega l’account';

const NO_ACCOUNT_ERROR =
  'Nessun account Instagram condiviso con l’app. Serve un account professionale (Business o ' +
  'Creator) che appartenga al portfolio business scelto nel login: ripeti il collegamento e selezionalo.';

interface PendingLogin {
  token: InstagramToken;
  /** Istante in cui è arrivato il token: la sua scadenza si conta da qui. */
  receivedAt: number;
  accounts: InstagramProfile[];
}

/**
 * Collegamento di un account Instagram professionale con Unified Login (Facebook Login for
 * Business): codice → token dell'utente di sistema, che di norma non scade → account condivisi.
 * Non c'è rinnovo: se la configurazione prevede una scadenza, alla fine si ricollega.
 */
export function createInstagramOAuthService(deps: {
  db: DbExecutor;
  config: InstagramOAuthConfig | null;
  brands: BrandService;
  accounts: SocialAccountService;
  now: () => Date;
}) {
  /** Login con più account in attesa della scelta, per state. Il token non lascia il server. */
  const pending = new Map<string, PendingLogin>();

  function requireConfig(): InstagramOAuthConfig {
    if (!deps.config) {
      throw new NotConfiguredError(
        'Instagram non configurato: inserisci App ID, App Secret e Configuration ID in Impostazioni › Account',
      );
    }
    return deps.config;
  }

  function takeExpiredAway(): void {
    const limit = deps.now().getTime() - PENDING_TTL_MS;
    for (const [state, login] of pending) if (login.receivedAt <= limit) pending.delete(state);
  }

  async function login(config: InstagramOAuthConfig, code: string): Promise<PendingLogin> {
    try {
      const token = await config.client.exchangeCode({
        code,
        clientId: config.appId,
        clientSecret: config.appSecret,
        redirectUri: config.redirectUri,
      });
      const accounts = await config.client.listAccounts(token.accessToken);
      return { token, receivedAt: deps.now().getTime(), accounts };
    } catch (error) {
      // Quasi sempre è la configurazione su Meta (segreto, redirect, permessi): il motivo va mostrato.
      if (error instanceof InstagramHttpError) {
        throw new BusinessRuleError(`Meta ha rifiutato il collegamento. ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Con Unified Login l'id dell'account può essere diverso da quello del vecchio accesso: la
   * riga di prima (stesso nome utente) prende l'id nuovo, così pubblicazioni in coda e storico
   * restano sullo stesso account.
   */
  async function adoptLegacyAccount(
    db: DbExecutor,
    brandId: number,
    profile: InstagramProfile,
  ): Promise<void> {
    const rows = await db
      .select({
        id: socialAccounts.id,
        externalId: socialAccounts.externalId,
        handle: socialAccounts.handle,
        scopes: socialAccounts.scopes,
      })
      .from(socialAccounts)
      .where(and(eq(socialAccounts.brandId, brandId), eq(socialAccounts.platform, 'instagram')));
    if (rows.some((row) => row.externalId === profile.userId)) return;
    const legacy = rows.find(
      (row) =>
        row.scopes.includes(LEGACY_SCOPE_PREFIX) &&
        row.handle?.toLowerCase() === profile.username.toLowerCase(),
    );
    if (!legacy) return;
    await db
      .update(socialAccounts)
      .set({ externalId: profile.userId })
      .where(eq(socialAccounts.id, legacy.id));
  }

  async function connect(
    config: InstagramOAuthConfig,
    brandId: number,
    current: PendingLogin,
    profile: InstagramProfile,
  ): Promise<SocialAccount> {
    const { accessToken, expiresInSeconds } = current.token;
    const accountId = await deps.db.transaction(async (tx) => {
      await adoptLegacyAccount(tx, brandId, profile);
      return upsertSocialAccount(tx, {
        brandId,
        platform: 'instagram',
        externalId: profile.userId,
        displayName: `@${profile.username}`,
        handle: profile.username,
        accessTokenEnc: config.cipher.encrypt(
          accessToken,
          tokenContext('instagram', profile.userId),
        ),
        refreshTokenEnc: null,
        tokenExpiresAt:
          expiresInSeconds === null ? null : new Date(current.receivedAt + expiresInSeconds * 1000),
        refreshTokenExpiresAt: null,
        scopes: INSTAGRAM_SCOPES.join(','),
      });
    });
    return deps.accounts.get(accountId);
  }

  return {
    async start(brandId: number): Promise<{ url: string }> {
      const config = requireConfig();
      await deps.brands.ensureExists(brandId);
      const state = createOAuthState(config.stateSecret, { brandId }, deps.now());
      return {
        url: authorizationUrl({
          clientId: config.appId,
          configId: config.configId,
          redirectUri: config.redirectUri,
          state,
        }),
      };
    },

    async complete(query: {
      code?: string;
      state?: string;
      error?: string;
      error_description?: string;
      error_message?: string;
      /** Id scelto nella pagina di ritorno quando gli account sono più di uno. */
      account?: string;
    }): Promise<SocialAccount | OAuthAccountChoice> {
      const config = requireConfig();
      // Lo state si verifica prima di tutto, anche in caso di errore (protezione CSRF).
      const state = query.state ?? '';
      const { brandId } = verifyOAuthState(config.stateSecret, state, deps.now());
      takeExpiredAway();
      const failure = query.error_description ?? query.error_message ?? query.error;
      if (failure) throw new OAuthDeniedError(failure);

      // Un codice vale una volta: se la pagina si ricarica si riparte dal login già fatto.
      let current = pending.get(state);
      if (!current) {
        if (query.account) {
          throw new OAuthDeniedError('La scelta dell’account è scaduta: ripeti il collegamento');
        }
        if (!query.code) throw new OAuthDeniedError('Codice di autorizzazione mancante');
        current = await login(config, query.code);
      }

      const { accounts } = current;
      if (accounts.length === 0) throw new BusinessRuleError(NO_ACCOUNT_ERROR);
      const chosen =
        accounts.length === 1
          ? accounts[0]
          : accounts.find((account) => account.userId === query.account);
      if (!chosen) {
        pending.set(state, current);
        return {
          choices: accounts.map(({ userId, username }) => ({ id: userId, label: `@${username}` })),
        };
      }
      const account = await connect(config, brandId, current, chosen);
      pending.delete(state);
      return account;
    },

    /**
     * Gli account collegati con il vecchio accesso hanno un token che la Graph API di Facebook
     * non accetta: diventano `scollegato` con l'invito a ricollegarli, prima che un post fallisca.
     */
    async disconnectLegacy(): Promise<number> {
      const result = await deps.db
        .update(socialAccounts)
        .set({ status: 'scollegato', lastError: LEGACY_ACCOUNT_ERROR })
        .where(
          and(
            eq(socialAccounts.platform, 'instagram'),
            ne(socialAccounts.status, 'scollegato'),
            like(socialAccounts.scopes, `%${LEGACY_SCOPE_PREFIX}%`),
          ),
        )
        .returning({ id: socialAccounts.id });
      return result.length;
    },
  };
}

export type InstagramOAuthService = ReturnType<typeof createInstagramOAuthService>;
