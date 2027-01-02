import { z } from 'zod';
import { IdSchema, InstantSchema } from './common.js';

/**
 * Notizie da studiare: ultime uscite dai feed ufficiali (RSS/Atom) e dalla prima pagina di Hacker
 * News. Diverse dal radar dei trend, che cerca spunti per i post: qui si legge, si salva e si
 * studia con una scheda dell'AI.
 */

export const NEWS_TOPICS = ['ai', 'sviluppo', 'web', 'cloud'] as const;
export const NewsTopicSchema = z.enum(NEWS_TOPICS);
export type NewsTopic = (typeof NEWS_TOPICS)[number];

export const NEWS_TOPIC_LABELS: Record<NewsTopic, string> = {
  ai: 'AI',
  sviluppo: 'Sviluppo',
  web: 'Web',
  cloud: 'Cloud e dati',
};

export const NEWS_SOURCES = [
  'openai',
  'deepmind',
  'google-ai',
  'huggingface',
  'mistral',
  'simonwillison',
  'hackernews',
  'infoq',
  'stackoverflow',
  'github',
  'github-changelog',
  'vscode',
  'dotnet',
  'typescript',
  'nodejs',
  'python',
  'rust',
  'go',
  'react',
  'chrome',
  'webdev',
  'cloudflare',
  'kubernetes',
  'docker',
  'postgresql',
] as const;
export const NewsSourceSchema = z.enum(NEWS_SOURCES);
export type NewsSource = (typeof NEWS_SOURCES)[number];

export const NEWS_SOURCE_INFO: Record<NewsSource, { label: string; topic: NewsTopic }> = {
  openai: { label: 'OpenAI', topic: 'ai' },
  deepmind: { label: 'Google DeepMind', topic: 'ai' },
  'google-ai': { label: 'Google AI', topic: 'ai' },
  huggingface: { label: 'Hugging Face', topic: 'ai' },
  mistral: { label: 'Mistral', topic: 'ai' },
  simonwillison: { label: 'Simon Willison', topic: 'ai' },
  hackernews: { label: 'Hacker News', topic: 'sviluppo' },
  infoq: { label: 'InfoQ', topic: 'sviluppo' },
  stackoverflow: { label: 'Stack Overflow Blog', topic: 'sviluppo' },
  github: { label: 'GitHub', topic: 'sviluppo' },
  'github-changelog': { label: 'GitHub Changelog', topic: 'sviluppo' },
  vscode: { label: 'VS Code', topic: 'sviluppo' },
  dotnet: { label: '.NET', topic: 'sviluppo' },
  typescript: { label: 'TypeScript', topic: 'sviluppo' },
  nodejs: { label: 'Node.js', topic: 'sviluppo' },
  python: { label: 'Python', topic: 'sviluppo' },
  rust: { label: 'Rust', topic: 'sviluppo' },
  go: { label: 'Go', topic: 'sviluppo' },
  react: { label: 'React', topic: 'web' },
  chrome: { label: 'Chrome', topic: 'web' },
  webdev: { label: 'web.dev', topic: 'web' },
  cloudflare: { label: 'Cloudflare', topic: 'cloud' },
  kubernetes: { label: 'Kubernetes', topic: 'cloud' },
  docker: { label: 'Docker', topic: 'cloud' },
  postgresql: { label: 'PostgreSQL', topic: 'cloud' },
};

/** «Aggiorna» non prima di questo intervallo dall'ultima lettura. */
export const NEWS_REFRESH_COOLDOWN_MS = 5 * 60_000;

export const NEWS_STATUSES = ['nuova', 'da_studiare', 'studiata'] as const;
export const NewsStatusSchema = z.enum(NEWS_STATUSES);
export type NewsStatus = (typeof NEWS_STATUSES)[number];

/** Scheda di studio scritta dall'AI sul testo della notizia. */
export const NewsStudySchema = z.object({
  summary: z.string(),
  why: z.string(),
  concepts: z.array(z.object({ term: z.string(), explanation: z.string() })),
  questions: z.array(z.object({ question: z.string(), answer: z.string() })),
  /** `articolo`: letta la pagina; `estratto`: solo il testo breve del feed. */
  basis: z.enum(['articolo', 'estratto']),
  model: z.string(),
  createdAt: InstantSchema,
});
export type NewsStudy = z.infer<typeof NewsStudySchema>;

export const NewsItemSchema = z.object({
  id: IdSchema,
  source: NewsSourceSchema,
  topic: NewsTopicSchema,
  title: z.string(),
  url: z.string(),
  /** Estratto del feed; null se non c'è. */
  excerpt: z.string().nullable(),
  /** Punti e commenti di Hacker News; null per le altre fonti. */
  points: z.int().nonnegative().nullable(),
  comments: z.int().nonnegative().nullable(),
  publishedAt: InstantSchema,
  status: NewsStatusSchema,
  study: NewsStudySchema.nullable(),
});
export type NewsItem = z.infer<typeof NewsItemSchema>;

export const NewsStatusInputSchema = z.object({ status: NewsStatusSchema });

export const NewsStateSchema = z.object({
  items: z.array(NewsItemSchema),
  /** Ultima lettura dei feed; null se non sono mai stati letti. */
  checkedAt: InstantSchema.nullable(),
  /** Fonti che non hanno risposto all'ultima lettura. */
  failed: z.array(z.object({ source: NewsSourceSchema, error: z.string() })),
  /** Perché non si possono fare le schede (AI non configurata); null se si può. */
  studyBlocked: z.string().nullable(),
});
export type NewsState = z.infer<typeof NewsStateSchema>;
