import type { AiCliPreset, AiCliStatus } from '@prisma-app/shared';
import { findCli } from './find.js';
import { runCli, type CliResult, type CliRunner } from './process.js';
import { withWorkspace } from './provider.js';

type Login = AiCliStatus['login'];

interface StatusCommands {
  login: { args: string[]; parse(result: CliResult): Login };
  models: { args: string[]; parse(stdout: string): string[] } | string[];
}

const COMMANDS: Record<AiCliPreset, StatusCommands> = {
  codex: {
    login: {
      args: ['login', 'status'],
      parse({ code, stdout, stderr }) {
        const text = stdout + stderr;
        if (/using chatgpt/i.test(text)) return 'abbonamento';
        if (/api key/i.test(text)) return 'chiave';
        return code !== 0 || /not logged in/i.test(text) ? 'assente' : 'sconosciuto';
      },
    },
    models: {
      args: ['debug', 'models'],
      parse(stdout) {
        const { models } = JSON.parse(stdout) as { models: { slug: string; visibility: string }[] };
        return models.filter((model) => model.visibility === 'list').map((model) => model.slug);
      },
    },
  },
  'claude-code': {
    login: {
      args: ['auth', 'status'],
      parse({ stdout }) {
        const status = JSON.parse(stdout) as { loggedIn?: boolean; authMethod?: string };
        if (!status.loggedIn) return 'assente';
        return /^(claude\.ai|oauth_token)$/.test(status.authMethod ?? '')
          ? 'abbonamento'
          : 'chiave';
      },
    },
    // Nomi brevi che seguono sempre l'ultima versione.
    models: ['opus', 'sonnet', 'haiku', 'fable'],
  },
  antigravity: {
    login: {
      args: ['login', '--status'],
      parse: ({ code }) => (code === 0 ? 'abbonamento' : 'assente'),
    },
    models: {
      args: ['models'],
      // Una riga per modello: identificativo, spazi, nome.
      parse: (stdout) =>
        stdout
          .split(/\r?\n/)
          .map((line) => /^([a-z0-9][\w.-]*)\s{2,}\S/.exec(line)?.[1])
          .filter((slug) => slug !== undefined),
    },
  },
};

/** Cosa sa dire la CLI di sé: trovata, versione, accesso, modelli. Non fa domande al modello. */
export async function cliStatus(
  preset: AiCliPreset,
  path: string,
  run: CliRunner = runCli,
  find: typeof findCli = findCli,
): Promise<AiCliStatus> {
  const command = find(preset, path);
  if (!command) return { preset, path: null, version: null, login: 'sconosciuto', models: [] };

  return withWorkspace(async (cwd) => {
    /** Un comando che una versione non conosce non deve impedire di usare la CLI. */
    const ask = async <T>(args: string[], parse: (result: CliResult) => T, fallback: T) => {
      try {
        const result = await run({ command, args, cwd, timeoutMs: 20_000 });
        return result.timedOut ? fallback : parse(result);
      } catch {
        return fallback;
      }
    };
    const { login, models } = COMMANDS[preset];
    const [version, access, names] = await Promise.all([
      ask(['--version'], ({ stdout }) => /\d+(?:\.\d+)+/.exec(stdout)?.[0] ?? null, null),
      ask<Login>(login.args, login.parse, 'sconosciuto'),
      Array.isArray(models)
        ? models
        : ask<string[]>(models.args, ({ stdout }) => models.parse(stdout), []),
    ]);
    return { preset, path: command, version, login: access, models: names };
  });
}
