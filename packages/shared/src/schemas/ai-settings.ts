import { z } from 'zod';

/**
 * Programmi ufficiali a riga di comando che usano l'abbonamento dell'utente (ChatGPT, Claude,
 * Google AI): niente chiave API, l'accesso si fa nel programma e resta lì.
 */
export const AI_CLI_PRESETS = ['codex', 'claude-code', 'antigravity'] as const;
export type AiCliPreset = (typeof AI_CLI_PRESETS)[number];

/**
 * Servizi AI che l'utente può scegliere: le CLI degli abbonamenti e i servizi con l'API
 * «compatibile OpenAI» (`/chat/completions`), dove cambia solo l'indirizzo, il modello e se serve
 * una chiave.
 */
export const AI_PRESETS = [
  'deepseek',
  'ollama',
  'lmstudio',
  ...AI_CLI_PRESETS,
  'openai',
  'openrouter',
  'personalizzato',
] as const;
export type AiPreset = (typeof AI_PRESETS)[number];

export function isAiCliPreset(preset: AiPreset): preset is AiCliPreset {
  return (AI_CLI_PRESETS as readonly string[]).includes(preset);
}

export interface AiCliInfo {
  /** Nome del programma, senza estensione. */
  command: string;
  /** Comandi da eseguire in PowerShell. */
  install: string;
  login: string;
  guideUrl: string;
}

export const AI_CLI_INFO: Record<AiCliPreset, AiCliInfo> = {
  codex: {
    command: 'codex',
    install: 'npm install -g @openai/codex',
    login: 'codex login',
    guideUrl: 'https://developers.openai.com/codex/cli/',
  },
  'claude-code': {
    command: 'claude',
    install: 'irm https://claude.ai/install.ps1 | iex',
    login: 'claude auth login',
    guideUrl: 'https://code.claude.com/docs/en/setup',
  },
  // Dal 18 giugno 2026 sostituisce Gemini CLI per gli account Google personali, Pro e Ultra.
  antigravity: {
    command: 'agy',
    install: 'irm https://antigravity.google/cli/install.ps1 | iex',
    login: 'agy login',
    guideUrl: 'https://antigravity.google/docs/getting-started?tab=cli',
  },
};

export interface AiPresetInfo {
  label: string;
  baseUrl: string;
  /** Modello proposto; vuoto = lo sceglie l'utente (dipende da cosa ha installato o attivato). */
  model: string;
  modelHint: string;
  needsKey: boolean;
  /** Gira sul computer dell'utente: gratis e senza inviare i testi a terzi. */
  local: boolean;
  description: string;
}

export const AI_PRESET_INFO: Record<AiPreset, AiPresetInfo> = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    modelHint: 'deepseek-flash o deepseek-v4-pro',
    needsKey: true,
    local: false,
    description:
      'Servizio a pagamento, pochi centesimi per contenuto. Chiave da platform.deepseek.com.',
  },
  ollama: {
    label: 'Ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: '',
    modelHint: 'Il nome di un modello scaricato con «ollama pull»',
    needsKey: false,
    local: true,
    description: 'Gratis, sul tuo computer. Installa Ollama e scarica un modello.',
  },
  lmstudio: {
    label: 'LM Studio',
    baseUrl: 'http://localhost:1234/v1',
    model: '',
    modelHint: 'L’identificativo del modello caricato in LM Studio',
    needsKey: false,
    local: true,
    description: 'Gratis, sul tuo computer. Avvia il server locale di LM Studio.',
  },
  codex: {
    label: 'Codex CLI',
    baseUrl: '',
    model: '',
    modelHint: 'Vuoto = predefinito',
    needsKey: false,
    local: false,
    description:
      'Usa il tuo abbonamento ChatGPT tramite Codex CLI, senza chiave API. Valgono limiti e condizioni del tuo piano.',
  },
  'claude-code': {
    label: 'Claude Code',
    baseUrl: '',
    model: '',
    modelHint: 'Vuoto = predefinito, o es. opus',
    needsKey: false,
    local: false,
    description:
      'Usa il tuo abbonamento Claude tramite Claude Code, senza chiave API. Anthropic lo prevede per l’uso personale: per un servizio rivolto ad altri chiede una chiave API.',
  },
  antigravity: {
    label: 'Antigravity CLI',
    baseUrl: '',
    model: '',
    modelHint: 'Vuoto = predefinito',
    needsKey: false,
    local: false,
    description:
      'Usa il tuo abbonamento Google AI tramite Antigravity CLI, che per gli account personali ha sostituito Gemini CLI. Valgono limiti e condizioni del tuo piano.',
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: '',
    modelHint: 'Un modello del tuo account OpenAI',
    needsKey: true,
    local: false,
    description: 'Servizio a pagamento. Chiave da platform.openai.com.',
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: '',
    modelHint: 'L’identificativo del modello su OpenRouter (anche quelli gratuiti)',
    needsKey: true,
    local: false,
    description: 'Molti modelli con una sola chiave, alcuni gratuiti. Chiave da openrouter.ai.',
  },
  personalizzato: {
    label: 'Altro servizio compatibile',
    baseUrl: '',
    model: '',
    modelHint: 'Il nome del modello',
    needsKey: false,
    local: false,
    description: 'Qualsiasi servizio con l’API compatibile OpenAI (/chat/completions).',
  },
};

const BaseUrlSchema = z
  .string()
  .trim()
  .pipe(z.url())
  .refine((url) => /^https?:\/\//i.test(url), 'Serve un indirizzo http o https')
  .transform((url) => url.replace(/\/+$/, ''));

/** Impostazioni inviate dal desktop. `apiKey` assente = lascia quella salvata; "" = toglila. */
const ServiceSettingsInputSchema = z.object({
  preset: z.enum(AI_PRESETS).exclude([...AI_CLI_PRESETS]),
  baseUrl: BaseUrlSchema,
  model: z.string().trim().min(1, 'Indica il modello').max(200),
  apiKey: z.string().trim().max(1000).optional(),
});

/** Percorso del programma: file o cartella; vuoto = si cerca da solo. */
const CliPathSchema = z
  .string()
  .trim()
  .max(500)
  .transform((path) => path.replace(/^["']+|["']+$/g, '').trim());

/** Per le CLI `baseUrl` è il percorso del programma e il modello può restare vuoto. */
const CliSettingsInputSchema = z.object({
  preset: z.enum(AI_CLI_PRESETS),
  baseUrl: CliPathSchema.default(''),
  // Diventa un argomento del programma: non può iniziare con «-» né contenere spazi.
  model: z
    .string()
    .trim()
    .max(200)
    .regex(/^(?:[a-z0-9][\w.:/[\]-]*)?$/i, 'Nome del modello non valido')
    .default(''),
  apiKey: z.string().trim().max(1000).optional(),
});

export const AiSettingsInputSchema = z.discriminatedUnion('preset', [
  ServiceSettingsInputSchema,
  CliSettingsInputSchema,
]);
export type AiSettingsInput = z.infer<typeof AiSettingsInputSchema>;

export const AI_SETTINGS_SOURCES = ['impostazioni', 'env', 'nessuna'] as const;

/** Cosa vede il desktop: mai la chiave, solo se c'è. */
export const AiSettingsViewSchema = z.object({
  /** Da dove arriva l'AI in uso: le Impostazioni, il .env del server o nessuna. */
  source: z.enum(AI_SETTINGS_SOURCES),
  preset: z.enum(AI_PRESETS).nullable(),
  baseUrl: z.string().nullable(),
  model: z.string().nullable(),
  hasKey: z.boolean(),
  updatedAt: z.string().nullable(),
});
export type AiSettingsView = z.infer<typeof AiSettingsViewSchema>;

export const AiSettingsTestResultSchema = z.object({
  ok: z.literal(true),
  model: z.string(),
  durationMs: z.number().int().nonnegative(),
});
export type AiSettingsTestResult = z.infer<typeof AiSettingsTestResultSchema>;

export const AiCliStatusInputSchema = z.object({
  preset: z.enum(AI_CLI_PRESETS),
  path: CliPathSchema.default(''),
});
export type AiCliStatusInput = z.input<typeof AiCliStatusInputSchema>;

/** `chiave` = il programma usa una chiave API (si paga a consumo), non l'abbonamento. */
export const AI_CLI_LOGINS = ['abbonamento', 'chiave', 'assente', 'sconosciuto'] as const;

export const AiCliStatusSchema = z.object({
  preset: z.enum(AI_CLI_PRESETS),
  /** Programma trovato; null = non installato (o percorso sbagliato). */
  path: z.string().nullable(),
  version: z.string().nullable(),
  login: z.enum(AI_CLI_LOGINS),
  /** Modelli da proporre; vuoto se il programma non li elenca. */
  models: z.array(z.string()),
});
export type AiCliStatus = z.infer<typeof AiCliStatusSchema>;
