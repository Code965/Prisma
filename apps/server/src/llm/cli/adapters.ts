import type { AiCliPreset } from '@prisma-app/shared';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LlmMessage } from '../types.js';
import type { CliResult } from './process.js';

/**
 * Come si usa ogni CLI per una sola risposta di testo, senza strumenti: nei prompt entrano testi
 * scritti da altri (post dei concorrenti, trend), che non devono poter far leggere file o eseguire
 * comandi. Opzioni verificate su documentazione e `--help` (dicembre 2026).
 */
export interface CliAdapter {
  prepare(request: {
    messages: LlmMessage[];
    model: string;
    /** Cartella vuota creata per questa chiamata e poi cancellata. */
    workspace: string;
  }): Promise<{ args: string[]; input: string }>;
  /** Testo della risposta, o il motivo dell'errore scritto dalla CLI. */
  parse(result: CliResult): { text: string } | { error: string };
}

const TEXT_ONLY =
  'Rispondi solo con il testo richiesto: non usare strumenti, non leggere file e non eseguire comandi.';

const ROLE_LABELS = { user: 'Richiesta', assistant: 'Tua risposta precedente' } as const;

export function systemPrompt(messages: LlmMessage[]): string {
  const system = messages.filter((message) => message.role === 'system');
  return [...system.map((message) => message.content), TEXT_ONLY].join('\n\n');
}

/** Le CLI ricevono un solo messaggio: una conversazione (i tentativi di correzione) si etichetta. */
export function conversationText(messages: LlmMessage[]): string {
  const turns = messages.filter((message) => message.role !== 'system');
  if (turns.length === 1) return turns[0]!.content;
  return turns
    .map((turn) => `## ${ROLE_LABELS[turn.role as keyof typeof ROLE_LABELS]}\n\n${turn.content}`)
    .join('\n\n');
}

const singlePrompt = (messages: LlmMessage[]) =>
  `${systemPrompt(messages)}\n\n---\n\n${conversationText(messages)}`;

interface CliEvent {
  type?: string;
  event?: string;
  message?: unknown;
  item?: { type?: string; text?: string };
  error?: { message?: string };
  result?: unknown;
  is_error?: boolean;
}

/** Una riga JSON per evento; le altre righe (avvisi) si ignorano. */
function events(stdout: string): CliEvent[] {
  return stdout.split(/\r?\n/).flatMap((line) => {
    try {
      const value: unknown = JSON.parse(line);
      return value && typeof value === 'object' ? [value as CliEvent] : [];
    } catch {
      return [];
    }
  });
}

/**
 * Funzioni di Codex spente. `code_mode_host` è ciò che esegue gli strumenti nei modelli recenti:
 * senza, ogni strumento viene rifiutato. I nomi che una versione non conosce vengono ignorati.
 */
const CODEX_DISABLED = [
  'shell_tool',
  'unified_exec',
  'code_mode_host',
  'apps',
  'plugins',
  'remote_plugin',
  'hooks',
  'multi_agent',
  'multi_agent_v2',
  'goals',
  'sleep_tool',
  'view_image',
  'image_generation',
  'browser_use',
  'computer_use',
];

const codex: CliAdapter = {
  async prepare({ messages, model }) {
    return {
      args: [
        'exec',
        '--json',
        '--ephemeral',
        '--ignore-user-config',
        '--ignore-rules',
        '--skip-git-repo-check',
        '--sandbox',
        'read-only',
        '-c',
        'approval_policy="never"',
        '-c',
        'web_search="disabled"',
        ...CODEX_DISABLED.flatMap((feature) => ['-c', `features.${feature}=false`]),
        ...(model ? ['--model', model] : []),
        '-',
      ],
      input: singlePrompt(messages),
    };
  },
  parse({ stdout }) {
    let text = '';
    let error = '';
    for (const event of events(stdout)) {
      if (event.type === 'item.completed' && event.item?.type === 'agent_message') {
        text = event.item.text ?? '';
      } else if (event.type === 'turn.failed') {
        error = event.error?.message ?? 'risposta non riuscita';
      } else if (event.type === 'error' && typeof event.message === 'string') {
        // Può essere solo un nuovo tentativo di connessione: conta se poi non arriva il testo.
        error ||= event.message;
      } else if (event.type === 'turn.completed') {
        error = '';
      }
    }
    return error || !text ? { error } : { text };
  },
};

const claudeCode: CliAdapter = {
  async prepare({ messages, model, workspace }) {
    // In un file: il prompt di sistema può superare la lunghezza ammessa per un argomento.
    const systemFile = join(workspace, 'sistema.md');
    await writeFile(systemFile, systemPrompt(messages), 'utf8');
    return {
      args: [
        '-p',
        '--output-format',
        'json',
        // Senza le personalizzazioni dell'utente (CLAUDE.md, plugin, hook, MCP); l'accesso resta.
        // Non `--bare`, che ignora l'abbonamento.
        '--safe-mode',
        '--tools',
        '',
        '--strict-mcp-config',
        '--disable-slash-commands',
        '--no-session-persistence',
        '--system-prompt-file',
        systemFile,
        ...(model ? ['--model', model] : []),
      ],
      input: conversationText(messages),
    };
  },
  parse({ stdout }) {
    const result = events(stdout).findLast((event) => event.type === 'result');
    const text = typeof result?.result === 'string' ? result.result : '';
    return !result || result.is_error || !text ? { error: text } : { text };
  },
};

/** Ogni famiglia di strumenti di Antigravity vietata: «deny» vince su tutte le altre regole. */
const ANTIGRAVITY_SETTINGS = JSON.stringify({
  permissions: {
    allow: [],
    deny: ['command', 'read_file', 'write_file', 'read_url', 'execute_url', 'mcp'].map(
      (action) => `${action}(*)`,
    ),
  },
});

const antigravity: CliAdapter = {
  async prepare({ messages, model }) {
    return {
      // Il prompt su stdin è ammesso solo in stream-json (con -p sarebbe un argomento).
      args: [
        '--input-format',
        'stream-json',
        '--output-format',
        'stream-json',
        '--disable-slash-commands',
        '--settings',
        ANTIGRAVITY_SETTINGS,
        ...(model ? ['--model', model] : []),
      ],
      input: `${JSON.stringify({ event: 'user', message: { content: singlePrompt(messages) } })}\n`,
    };
  },
  parse({ stdout }) {
    const event = events(stdout).findLast((item) => item.event === 'result');
    const result = (event?.result ?? {}) as {
      status?: string;
      response?: string;
      error?: unknown;
    };
    if (result.status === 'SUCCESS' && result.response) return { text: result.response };
    const { error } = result;
    return { error: typeof error === 'string' ? error : error ? JSON.stringify(error) : '' };
  },
};

export const CLI_ADAPTERS: Record<AiCliPreset, CliAdapter> = {
  codex,
  'claude-code': claudeCode,
  antigravity,
};
