import { AI_CLI_INFO, AI_PRESET_INFO, type AiCliPreset } from '@prisma-app/shared';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { completeValidatedJson } from '../json-completion.js';
import {
  LlmError,
  type JsonCompletionRequest,
  type LlmMessage,
  type LlmProvider,
} from '../types.js';
import { CLI_ADAPTERS } from './adapters.js';
import { findCli } from './find.js';
import { runCli, type CliRunner } from './process.js';

/** Una CLI si avvia, ragiona e poi risponde: più lenta di una chiamata API. */
const CLI_TIMEOUT_MS = 5 * 60_000;

export interface CliProviderOptions {
  preset: AiCliPreset;
  /** File o cartella del programma; vuoto = si cerca da solo. */
  path: string;
  /** Vuoto = il modello predefinito della CLI. */
  model: string;
  /** Solo per i test. */
  run?: CliRunner;
  find?: typeof findCli;
}

/** Esegue qualcosa in una cartella vuota, così la CLI non vede i file di nessun progetto. */
export async function withWorkspace<T>(action: (workspace: string) => Promise<T>): Promise<T> {
  const workspace = await mkdtemp(join(tmpdir(), 'prisma-ai-'));
  try {
    return await action(workspace);
  } finally {
    // Su Windows un processo appena chiuso può tenere la cartella ancora per un attimo.
    await rm(workspace, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(
      () => {},
    );
  }
}

const NOT_LOGGED_IN =
  /not logged in|log ?in|sign(ed)? ?in|authenticat|oauth|unauthori[sz]ed|\b401\b/i;

/**
 * Provider che usa l'abbonamento dell'utente tramite la CLI ufficiale già installata e con
 * l'accesso già fatto: Prisma avvia il programma così com'è e non legge mai le sue credenziali.
 * `maxTokens` e `temperature` non si possono impostare e vengono ignorati.
 */
export function createCliProvider(options: CliProviderOptions): LlmProvider {
  const { preset, model } = options;
  const { label } = AI_PRESET_INFO[preset];
  const info = AI_CLI_INFO[preset];
  const adapter = CLI_ADAPTERS[preset];
  const run = options.run ?? runCli;

  async function complete(messages: LlmMessage[]): Promise<string> {
    const command = (options.find ?? findCli)(preset, options.path);
    if (!command) {
      throw new LlmError(
        `${label} non trovato: installalo con «${info.install}» o indica il percorso in Impostazioni › AI`,
      );
    }
    return withWorkspace(async (cwd) => {
      const { args, input } = await adapter.prepare({ messages, model, workspace: cwd });
      const result = await run({ command, args, cwd, input, timeoutMs: CLI_TIMEOUT_MS }).catch(
        (error: unknown) => {
          const detail = error instanceof Error ? error.message : String(error);
          throw new LlmError(`${label} non si avvia: ${detail}`, { cause: error });
        },
      );
      if (result.timedOut) {
        throw new LlmError(`${label} non ha risposto entro ${CLI_TIMEOUT_MS / 60_000} minuti`);
      }
      const answer = adapter.parse(result);
      if ('text' in answer) return answer.text;
      const detail =
        answer.error || result.stderr.trim().slice(-500) || `uscita con codice ${result.code}`;
      const hint = NOT_LOGGED_IN.test(detail)
        ? `. Apri un terminale ed esegui «${info.login}», poi riprova`
        : '';
      throw new LlmError(`${label}: ${detail}${hint}`);
    });
  }

  return {
    name: `${label}:${model || 'predefinito'}`,
    completeJson: <T>(request: JsonCompletionRequest<T>) =>
      completeValidatedJson(complete, request.messages, request.schema),
  };
}
