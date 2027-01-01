import type { FastifyInstance } from 'fastify';
import { ARTICLE_IMAGES_MAX } from '@prisma-app/shared';
import { z } from 'zod';
import type { StockService } from './service.js';

const PhotosQuerySchema = z.object({
  ids: z
    .string()
    .transform((ids) => ids.split(',').map(Number))
    .pipe(z.array(z.int().positive()).min(1).max(ARTICLE_IMAGES_MAX)),
});

/** Archivio di B-roll (Pixabay): chiave dell'utente e ricerca. La chiave non torna mai al desktop. */
export function stockRoutes(app: FastifyInstance, stock: StockService): void {
  app.get('/stock/status', () => stock.status());
  app.put('/stock/key', (request) => stock.setKey(request.body));
  app.delete('/stock/key', () => stock.removeKey());
  // Gli indirizzi attuali delle foto già scelte; quelle sparite da Pixabay mancano dalla risposta.
  app.get('/stock/photos', async (request) => {
    const { ids } = PhotosQuerySchema.parse(request.query);
    const found = await Promise.all(ids.map((id) => stock.photo(id)));
    return { source: 'pixabay', items: found.filter((item) => item !== null) };
  });
  app.get('/stock/search', (request) => stock.search(request.query as never));
}
