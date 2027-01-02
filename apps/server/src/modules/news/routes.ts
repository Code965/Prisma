import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { NewsService } from './service.js';

export function newsRoutes(app: FastifyInstance, news: NewsService): void {
  const idOf = (params: unknown) =>
    z.object({ id: z.coerce.number().int().positive() }).parse(params).id;

  app.get('/news', () => news.state());
  app.post('/news/refresh', () => news.refreshNow());
  app.patch('/news/:id', (request) => news.setStatus(idOf(request.params), request.body));
  app.post('/news/:id/study', (request) => news.study(idOf(request.params)));
}
