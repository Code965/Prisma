import { z } from 'zod';
import { IdSchema } from './common.js';

/** La copertina e le foto nel testo di un articolo del blog. */
export const ARTICLE_IMAGES_MAX = 6;
/** `section` della copertina; 1 è il primo titolo <h2> dell'articolo, 2 il secondo… */
export const COVER_SECTION = 0;

/**
 * Una foto di Pixabay scelta per l'articolo. Si salva il suo numero e non l'indirizzo, che Pixabay
 * fa scadere dopo 24 ore: anteprima e pubblicazione chiedono ogni volta quello attuale.
 */
export const ArticleImageSchema = z.object({
  pixabayId: IdSchema,
  section: z.int().min(COVER_SECTION).max(50),
  /** Descrizione per chi non vede la foto e per i motori di ricerca. */
  alt: z.string().trim().max(200).default(''),
  user: z.string().trim().max(100).default(''),
  pageUrl: z
    .url()
    .max(500)
    .refine((url) => url.startsWith('https://pixabay.com/'), 'Serve una pagina di Pixabay'),
});
export type ArticleImage = z.infer<typeof ArticleImageSchema>;

export const ArticleImagesSchema = z
  .array(ArticleImageSchema)
  .max(ARTICLE_IMAGES_MAX)
  .refine(
    (list) => list.filter((image) => image.section === COVER_SECTION).length <= 1,
    'La copertina è una sola',
  );

/** «Scegli le foto»: l'AI decide cosa cercare, Prisma prende le foto da Pixabay. */
export const PickArticleImagesSchema = z.object({ expectedVersion: z.int().nonnegative() });
export type PickArticleImages = z.infer<typeof PickArticleImagesSchema>;
