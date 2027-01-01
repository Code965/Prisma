import {
  ARTICLE_IMAGES_MAX,
  COVER_SECTION,
  InvalidTransitionError,
  articleSections,
  canTransitionVariant,
  type ArticleImage,
  type StockItem,
  type Variant,
} from '@prisma-app/shared';
import { z } from 'zod';
import { articleText } from '../../content/article-html.js';
import {
  BusinessRuleError,
  NotFoundError,
  VersionConflictError,
} from '../../http/error-handler.js';
import type { PromptLibrary } from '../../llm/prompts.js';
import { LlmNotConfiguredError, type LlmProvider, type LlmSource } from '../../llm/types.js';
import type { StockService } from '../stock/service.js';
import type { VariantService } from '../variants/service.js';

const TEXT_FOR_MODEL = 6000;

const WantedImagesSchema = z.object({
  images: z
    .array(
      z.object({
        section: z.int().min(COVER_SECTION),
        query: z.string().trim().min(2).max(100),
        alt: z.string().trim().default(''),
      }),
    )
    .min(1),
});

export interface ArticleToIllustrate {
  title: string;
  description?: string | undefined;
  body: string;
}

interface Deps {
  llm: LlmSource;
  prompts: PromptLibrary;
  stock: StockService;
  variants: VariantService;
}

/** Foto per gli articoli del blog: l'AI decide cosa cercare e dove, Pixabay dà le foto. */
export function createArticleImagesService({ llm, prompts, stock, variants }: Deps) {
  async function choose(
    provider: LlmProvider,
    article: ArticleToIllustrate,
  ): Promise<ArticleImage[]> {
    const sections = articleSections(article.body);
    const wanted = await provider.completeJson({
      schema: WantedImagesSchema,
      maxTokens: 1024,
      messages: [
        { role: 'system', content: prompts.render('article-images.system') },
        {
          role: 'user',
          content: prompts.render('article-images.user', {
            title: article.title,
            description: article.description ?? 'nessuno',
            sections:
              sections.map((heading, i) => `${i + 1}. ${heading}`).join('\n') ||
              'nessuna: un testo solo',
            text: articleText(article.body).slice(0, TEXT_FOR_MODEL),
          }),
        },
      ],
    });

    const taken = new Set<number>();
    const images: ArticleImage[] = [];
    const seen = new Set<number>();
    for (const { section, query, alt } of wanted.images) {
      if (images.length === ARTICLE_IMAGES_MAX) break;
      if (section > Math.max(1, sections.length) || seen.has(section)) continue;
      const { items } = await stock.search({ q: query, kind: 'image', orientation: 'horizontal' });
      const photo = items.find((item) => !taken.has(item.id) && isUsable(item));
      if (!photo) continue;
      taken.add(photo.id);
      seen.add(section);
      images.push(toArticleImage(photo, section, alt));
    }
    return images.sort((a, b) => a.section - b.section);
  }

  return {
    /**
     * Foto per un articolo appena scritto. Senza chiave di Pixabay, o se qualcosa non riesce,
     * l'articolo resta senza foto: non deve andare perso per questo.
     */
    async illustrate(provider: LlmProvider, article: ArticleToIllustrate): Promise<ArticleImage[]> {
      try {
        if (!(await stock.isConfigured())) return [];
        return await choose(provider, article);
      } catch (error) {
        console.warn(
          'Foto dell’articolo non scelte:',
          error instanceof Error ? error.message : error,
        );
        return [];
      }
    },

    /** «Scegli le foto» su una bozza esistente: sostituisce quelle che ha (la bozza va riapprovata). */
    async pick(variantId: number, expectedVersion: number): Promise<Variant> {
      const variant = await variants.get(variantId);
      if (variant.platform !== 'blog') {
        throw new BusinessRuleError('Le foto si scelgono solo per gli articoli del blog');
      }
      if (variant.version !== expectedVersion) throw new VersionConflictError('Variant', variantId);
      if (!canTransitionVariant(variant.status, 'edit')) {
        throw new InvalidTransitionError('variant', variant.status, 'edit');
      }
      if (!articleText(variant.body)) throw new BusinessRuleError('L’articolo è ancora vuoto');
      await stock.requireKey();
      const provider = await llm.current();
      if (!provider) throw new LlmNotConfiguredError();
      const images = await choose(provider, {
        title: variant.metadata.title ?? '',
        description: variant.metadata.description,
        body: variant.body,
      });
      if (images.length === 0) {
        throw new NotFoundError('Foto adatta su Pixabay per l’articolo', variantId);
      }
      return variants.edit(variantId, {
        body: variant.body,
        metadata: { ...variant.metadata, images },
        expectedVersion,
      });
    },
  };
}

/** Abbastanza larga da fare da copertina. */
const isUsable = (item: StockItem) =>
  item.width >= 900 && item.width > item.height && item.pageUrl.startsWith('https://pixabay.com/');

const toArticleImage = (photo: StockItem, section: number, alt: string): ArticleImage => ({
  pixabayId: photo.id,
  section,
  alt: alt.slice(0, 200),
  user: photo.user.slice(0, 100),
  pageUrl: photo.pageUrl,
});

export type ArticleImagesService = ReturnType<typeof createArticleImagesService>;
