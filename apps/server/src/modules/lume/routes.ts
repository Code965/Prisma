import type { FastifyInstance } from 'fastify';
import { handleMcp, type McpTool } from './mcp.js';

const INFO = {
  name: 'prisma',
  title: 'Prisma',
  version: '1.0.0',
  instructions:
    'Prisma gestisce i contenuti dell’utente per LinkedIn, Instagram, TikTok, YouTube e blog. Percorso: crea_idea, genera_bozze, eventuali modifica_bozza, manda_in_revisione. Approvazione e pubblicazione le fa solo l’utente, in Prisma.',
};

/** Ingresso MCP per Lume. Nell'app desktop ci arriva solo chi ha la chiave di Lume. */
export function lumeRoutes(app: FastifyInstance, tools: readonly McpTool[]): void {
  app.post('/mcp', async (request, reply) => {
    const answer = await handleMcp(tools, INFO, request.body, (error) =>
      request.log.error({ err: error }, 'Strumento di Lume non riuscito'),
    );
    return answer ? reply.send(answer) : reply.code(202).send();
  });
}
