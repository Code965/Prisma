import {
  NEWS_REFRESH_COOLDOWN_MS,
  NEWS_SOURCES,
  NEWS_SOURCE_INFO,
  NewsStatusInputSchema,
  type NewsItem,
  type NewsSource,
  type NewsState,
} from '@prisma-app/shared';
import { and, desc, eq, gte, lt, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { toIso, type DbExecutor } from '../../db/executor.js';
import { newsFeeds, newsItems } from '../../db/schema.js';
import { BusinessRuleError, NotFoundError } from '../../http/error-handler.js';
import type { PromptLibrary } from '../../llm/prompts.js';
import { LlmNotConfiguredError, type LlmSource } from '../../llm/types.js';
import {
  FEED_URLS,
  HACKER_NEWS_URL,
  clip,
  parseHackerNews,
  parseNewsFeed,
  type FeedEntry,
} from './feeds.js';
import { NEWS_USER_AGENT, readArticle, readLimited } from './reader.js';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** Si raccolgono le notizie degli ultimi 30 giorni; poi restano solo quelle scelte per studiare. */
export const NEWS_KEEP_DAYS = 30;
/** Il giro automatico rilegge i feed ogni 6 ore. */
export const NEWS_AUTO_INTERVAL_MS = 6 * HOUR;
const FEED_MAX_BYTES = 5_000_000;
const MAX_LISTED = 500;
/** Testo mandato al modello al massimo. */
const STUDY_MAX_CHARS = 16_000;
/** Sotto questa lunghezza la pagina letta non è l'articolo (paywall, pagina fatta di script). */
const MIN_ARTICLE_CHARS = 500;
const PARALLEL_FEEDS = 6;

export interface NewsConfig {
  fetch?: typeof fetch;
  /** Lettura della pagina sostituibile nei test. */
  readArticle?: (url: string) => Promise<string>;
}

const text = (max: number) => z.string().trim().min(1).max(max);
/** Risposta del modello per una scheda di studio. */
export const GeneratedStudySchema = z.object({
  summary: text(1200),
  why: text(500),
  concepts: z
    .array(z.object({ term: text(80), explanation: text(500) }))
    .min(1)
    .max(6),
  questions: z
    .array(z.object({ question: text(300), answer: text(600) }))
    .min(2)
    .max(5),
});

export function createNewsService(deps: {
  db: DbExecutor;
  llm: LlmSource;
  prompts: PromptLibrary;
  now: () => Date;
  config?: NewsConfig | null;
}) {
  const { db, now } = deps;
  const fetchFn = deps.config?.fetch ?? fetch;
  const read = deps.config?.readArticle ?? ((url: string) => readArticle(url, { fetch: fetchFn }));
  let running: Promise<void> | null = null;
  const studying = new Map<number, Promise<NewsItem>>();

  const toItem = (row: typeof newsItems.$inferSelect): NewsItem => ({
    id: row.id,
    source: row.source,
    topic: NEWS_SOURCE_INFO[row.source].topic,
    title: row.title,
    url: row.url,
    excerpt: row.excerpt,
    points: row.points,
    comments: row.comments,
    publishedAt: toIso(row.publishedAt),
    status: row.status,
    study: row.study,
  });

  async function load(id: number) {
    const [row] = await db.select().from(newsItems).where(eq(newsItems.id, id));
    if (!row) throw new NotFoundError('Notizia', id);
    return row;
  }

  async function fetchSource(source: NewsSource): Promise<FeedEntry[]> {
    const response = await fetchFn(source === 'hackernews' ? HACKER_NEWS_URL : FEED_URLS[source], {
      headers: { 'User-Agent': NEWS_USER_AGENT },
      signal: AbortSignal.timeout(20_000),
    }).catch(() => {
      throw new Error('non raggiungibile');
    });
    if (!response.ok) throw new Error(`ha risposto ${response.status}`);
    const body = await readLimited(response, FEED_MAX_BYTES);
    const entries =
      source === 'hackernews'
        ? parseHackerNews(JSON.parse(body) as Parameters<typeof parseHackerNews>[0])
        : parseNewsFeed(body);
    if (entries.length === 0 && source !== 'hackernews') throw new Error('feed vuoto');
    return entries;
  }

  async function readSource(source: NewsSource): Promise<void> {
    const at = now();
    const since = at.getTime() - NEWS_KEEP_DAYS * DAY;
    let error: string | null = null;
    try {
      const entries = (await fetchSource(source)).filter(
        // Alcuni feed annunciano uscite con la data di domani: si aspetta il giorno giusto.
        ({ publishedAt }) =>
          publishedAt.getTime() >= since && publishedAt.getTime() <= at.getTime() + HOUR,
      );
      for (const entry of entries) {
        await db
          .insert(newsItems)
          .values({ source, ...entry })
          .onConflictDoUpdate({
            target: newsItems.url,
            // Lo stesso articolo può arrivare da più fonti: resta la prima, i punti si aggiornano.
            set: {
              points: sql`coalesce(excluded.points, ${newsItems.points})`,
              comments: sql`coalesce(excluded.comments, ${newsItems.comments})`,
              updatedAt: at,
            },
          });
      }
    } catch (e) {
      error = e instanceof Error ? clip(e.message, 200) : 'errore inatteso';
    }
    await db
      .insert(newsFeeds)
      .values({ source, checkedAt: at, error })
      .onConflictDoUpdate({ target: newsFeeds.source, set: { checkedAt: at, error } });
  }

  async function collect(): Promise<void> {
    const queue = [...NEWS_SOURCES];
    await Promise.all(
      Array.from({ length: PARALLEL_FEEDS }, async () => {
        for (let source = queue.shift(); source; source = queue.shift()) await readSource(source);
      }),
    );
    await db
      .delete(newsItems)
      .where(
        and(
          eq(newsItems.status, 'nuova'),
          lt(newsItems.publishedAt, new Date(now().getTime() - NEWS_KEEP_DAYS * DAY)),
        ),
      );
  }

  /** Una lettura alla volta: una seconda richiesta aspetta quella in corso. */
  function refresh(): Promise<void> {
    running ??= collect().finally(() => {
      running = null;
    });
    return running;
  }

  async function lastCheck(): Promise<number> {
    const rows = await db.select({ at: newsFeeds.checkedAt }).from(newsFeeds);
    return Math.max(0, ...rows.map((row) => row.at.getTime()));
  }

  async function state(): Promise<NewsState> {
    const [rows, feeds, llm] = await Promise.all([
      db
        .select()
        .from(newsItems)
        .where(
          or(
            ne(newsItems.status, 'nuova'),
            gte(newsItems.publishedAt, new Date(now().getTime() - NEWS_KEEP_DAYS * DAY)),
          ),
        )
        .orderBy(
          // Le notizie scelte per studiare non escono mai dall'elenco.
          sql`${newsItems.status} = 'nuova'`,
          desc(newsItems.publishedAt),
          desc(newsItems.id),
        )
        .limit(MAX_LISTED),
      db.select().from(newsFeeds),
      deps.llm.current(),
    ]);
    const checked = Math.max(0, ...feeds.map((feed) => feed.checkedAt.getTime()));
    return {
      items: rows.map(toItem).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)),
      checkedAt: checked ? new Date(checked).toISOString() : null,
      failed: feeds.flatMap((feed) =>
        feed.error ? [{ source: feed.source, error: feed.error }] : [],
      ),
      studyBlocked: llm ? null : 'AI non configurata: scegli il servizio in Impostazioni › AI',
    };
  }

  async function createStudy(id: number): Promise<NewsItem> {
    const row = await load(id);
    const llm = await deps.llm.current();
    if (!llm) throw new LlmNotConfiguredError();
    const article = await read(row.url).catch(() => '');
    const basis = article.length >= MIN_ARTICLE_CHARS ? 'articolo' : 'estratto';
    const content = basis === 'articolo' ? article : row.excerpt;
    if (!content) {
      throw new BusinessRuleError(
        'Il sito non lascia leggere la pagina e il feed non ha un estratto: aprila nel browser',
      );
    }
    const generated = await llm.completeJson({
      schema: GeneratedStudySchema,
      messages: [
        { role: 'system', content: deps.prompts.render('study-news.system') },
        {
          role: 'user',
          content: deps.prompts.render('study-news.user', {
            source: NEWS_SOURCE_INFO[row.source].label,
            title: row.title,
            basis:
              basis === 'articolo'
                ? 'testo della pagina'
                : 'solo un breve estratto: dillo nel riassunto e non completare ciò che manca',
            content: clip(content, STUDY_MAX_CHARS),
          }),
        },
      ],
    });
    await db
      .update(newsItems)
      .set({
        study: { ...generated, basis, model: llm.name, createdAt: now().toISOString() },
        // Mentre l'AI scriveva lo stato può essere cambiato: si tocca solo quello di partenza.
        status: sql`case when ${newsItems.status} = 'nuova' then 'da_studiare' else ${newsItems.status} end`,
        updatedAt: now(),
      })
      .where(eq(newsItems.id, id));
    return toItem(await load(id));
  }

  return {
    state,

    async refreshNow(): Promise<NewsState> {
      const wait = (await lastCheck()) + NEWS_REFRESH_COOLDOWN_MS - now().getTime();
      if (wait > 0 && !running) {
        const minutes = Math.ceil(wait / 60_000);
        throw new BusinessRuleError(
          `Notizie appena aggiornate: riprova tra ${minutes} minut${minutes === 1 ? 'o' : 'i'}`,
        );
      }
      await refresh();
      return state();
    },

    async setStatus(id: number, input: unknown): Promise<NewsItem> {
      const { status } = NewsStatusInputSchema.parse(input);
      await load(id);
      await db.update(newsItems).set({ status, updatedAt: now() }).where(eq(newsItems.id, id));
      return toItem(await load(id));
    },

    /** Scheda di studio; due clic sulla stessa notizia non chiamano due volte l'AI. */
    study(id: number): Promise<NewsItem> {
      const current = studying.get(id);
      if (current) return current;
      const job = createStudy(id).finally(() => studying.delete(id));
      studying.set(id, job);
      return job;
    },

    /** Giro orario: rilegge i feed se l'ultima lettura ha più di 6 ore. */
    async refreshDue(): Promise<boolean> {
      if (now().getTime() - (await lastCheck()) < NEWS_AUTO_INTERVAL_MS) return false;
      await refresh();
      return true;
    },
  };
}
export type NewsService = ReturnType<typeof createNewsService>;
