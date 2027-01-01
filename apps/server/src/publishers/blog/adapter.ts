import { COVER_SECTION, placeInArticle, type ArticleImage, type Variant } from '@prisma-app/shared';
import { articleText, wordCount } from '../../content/article-html.js';
import {
  PublishError,
  type PublishRequest,
  type PublishResult,
  type PublisherAdapter,
  type ValidationIssue,
} from '../types.js';
import { BlogHttpError, isNotConfigured, type BlogClient } from './client.js';

/** Lunghezza massima del titolo prevista dal contratto (`docs/blog-api.md`). */
export const BLOG_MAX_TITLE = 255;
const MIN_WORDS_SUGGESTED = 300;

const fmt = (n: number) => new Intl.NumberFormat('it-IT', { useGrouping: 'always' }).format(n);

/**
 * Adapter del blog personale tramite la Blog API (`docs/blog-api.md`). Per l'account:
 * `externalId` è l'indirizzo base dell'API del sito, il "token" è la sua chiave API.
 *
 * Il contratto chiede al sito di deduplicare con la chiave di idempotenza: a differenza di
 * LinkedIn, ritentare dopo un timeout o un 5xx è sicuro, perché la stessa richiesta non crea
 * mai un secondo articolo.
 */
export function createBlogAdapter(
  client: BlogClient,
  options: { photo?: (pixabayId: number) => Promise<Buffer | null> } = {},
): PublisherAdapter {
  /**
   * Carica le foto sul sito e le mette nell'articolo. Una foto sparita da Pixabay, o un sito che
   * non accetta immagini, non fermano l'articolo: esce senza, con un avviso. Gli errori di rete sì,
   * perché al tentativo dopo la foto c'è (e il sito riconosce quelle già caricate).
   */
  async function illustrate({ variant, account }: PublishRequest) {
    const warnings: string[] = [];
    const figures: { section: number; html: string }[] = [];
    let coverUrl: string | undefined;
    const images = options.photo ? (variant.metadata.images ?? []) : [];
    for (const image of images) {
      const bytes = await options.photo!(image.pixabayId).catch((error: unknown) => {
        const detail = error instanceof Error ? error.message : String(error);
        throw new PublishError(`Foto non scaricata da Pixabay (${detail}), nuovo tentativo`, true);
      });
      if (!bytes) {
        warnings.push(`Una foto non è più su Pixabay: ${image.alt || image.pageUrl}`);
        continue;
      }
      const url = await client.uploadImage(account.externalId, account.accessToken, bytes);
      if (!url) {
        warnings.push('Il sito non accetta ancora immagini: articolo pubblicato senza foto');
        break;
      }
      if (image.section === COVER_SECTION) coverUrl = url;
      else figures.push({ section: image.section, html: figureHtml(image, url) });
    }
    return { html: placeInArticle(variant.body, figures), coverUrl, warnings };
  }

  return {
    platform: 'blog',

    validate(variant: Variant): ValidationIssue[] {
      const issues: ValidationIssue[] = [];
      const title = variant.metadata.title?.trim() ?? '';
      if (variant.format !== 'articolo') {
        issues.push({
          level: 'error',
          message: `Formato "${variant.format}" non valido per il blog`,
        });
      }
      if (!title) {
        issues.push({ level: 'error', message: "Manca il titolo dell'articolo" });
      } else if ([...title].length > BLOG_MAX_TITLE) {
        issues.push({ level: 'error', message: `Titolo oltre ${BLOG_MAX_TITLE} caratteri` });
      } else {
        issues.push({ level: 'ok', message: 'Titolo' });
      }

      const words = wordCount(variant.body);
      if (!articleText(variant.body)) {
        issues.push({ level: 'error', message: "Il testo dell'articolo è vuoto" });
      } else if (words < MIN_WORDS_SUGGESTED) {
        issues.push({
          level: 'warning',
          message: `Articolo di ${fmt(words)} parole: sotto le ${MIN_WORDS_SUGGESTED} consigliate`,
        });
      } else {
        issues.push({ level: 'ok', message: `Articolo di ${fmt(words)} parole` });
      }

      if (!variant.metadata.description?.trim()) {
        issues.push({ level: 'warning', message: 'Manca l’estratto (meta description)' });
      }
      const images = variant.metadata.images ?? [];
      if (images.some((image) => image.section === COVER_SECTION)) {
        issues.push({
          level: 'ok',
          message:
            images.length > 1 ? `Copertina e ${images.length - 1} foto nel testo` : 'Copertina',
        });
      } else {
        issues.push({ level: 'warning', message: 'Manca la copertina' });
      }
      return issues;
    },

    async publish(request: PublishRequest): Promise<PublishResult> {
      const { variant, account } = request;
      try {
        const { html, coverUrl, warnings } = await illustrate(request);
        const article = await client.createArticle(account.externalId, account.accessToken, {
          title: variant.metadata.title?.trim() ?? '',
          html,
          idempotencyKey: request.idempotencyKey,
          ...(variant.metadata.description?.trim()
            ? { description: variant.metadata.description.trim() }
            : {}),
          ...(variant.metadata.hashtags?.length
            ? { tags: variant.metadata.hashtags.map((tag) => tag.replace(/^#/, '')) }
            : {}),
          ...(coverUrl ? { coverUrl } : {}),
        });
        return {
          externalId: String(article.id),
          externalUrl: article.url,
          warnings: article.duplicate
            ? ['Articolo già presente sul sito: registrato quello esistente']
            : warnings,
        };
      } catch (error) {
        throw classifyBlogError(error);
      }
    },
  };
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function figureHtml(image: ArticleImage, url: string): string {
  const author = image.user ? `Foto di ${escapeHtml(image.user)} da Pixabay` : 'Foto da Pixabay';
  return `<figure><img src="${escapeHtml(url)}" alt="${escapeHtml(image.alt)}" /><figcaption><a href="${escapeHtml(image.pageUrl)}" rel="noopener noreferrer">${author}</a></figcaption></figure>`;
}

export function classifyBlogError(error: unknown): PublishError {
  if (error instanceof PublishError) return error;
  if (error instanceof BlogHttpError) {
    if (error.status === 401 || error.status === 403) {
      return new PublishError(
        'Il sito ha rifiutato la chiave API: aggiornala nelle Impostazioni',
        false,
      );
    }
    if (isNotConfigured(error)) {
      return new PublishError('Chiave API non impostata sul server del sito', false);
    }
    if (error.status === 400 || error.status === 404 || error.status === 422) {
      return new PublishError(error.message, false);
    }
    // 429 e 5xx: la chiave di idempotenza rende sicuro il nuovo tentativo.
    return new PublishError(error.message, true);
  }
  const detail = error instanceof Error ? error.message : String(error);
  // Rete o timeout: sicuro ritentare, il sito non duplica.
  return new PublishError(`Sito non raggiungibile (${detail}), nuovo tentativo più tardi`, true);
}
