import { spawn } from 'node:child_process';

export interface CliCommand {
  command: string;
  args: string[];
  cwd: string;
  /** Testo passato su stdin: mai negli argomenti, che su Windows hanno un limite di lunghezza. */
  input?: string;
  timeoutMs: number;
}

export interface CliResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export type CliRunner = (command: CliCommand) => Promise<CliResult>;

/**
 * Variabili passate alla CLI. È un elenco di ammesse, non di escluse: così non arrivano i segreti
 * di Prisma (.env) né le chiavi API (OPENAI_API_KEY, ANTHROPIC_API_KEY…), che farebbero pagare a
 * consumo al posto dell'abbonamento.
 */
const ALLOWED_ENV = new Set(
  [
    'PATH PATHEXT COMSPEC SYSTEMROOT SYSTEMDRIVE WINDIR PROGRAMDATA PROGRAMFILES PROGRAMFILES(X86)',
    'APPDATA LOCALAPPDATA USERPROFILE HOMEDRIVE HOMEPATH HOME USER USERNAME LOGNAME SHELL',
    'TEMP TMP TMPDIR LANG LC_ALL XDG_CONFIG_HOME XDG_DATA_HOME XDG_RUNTIME_DIR',
    'DBUS_SESSION_BUS_ADDRESS HTTP_PROXY HTTPS_PROXY ALL_PROXY NO_PROXY NODE_EXTRA_CA_CERTS',
    'SSL_CERT_FILE CODEX_HOME CLAUDE_CONFIG_DIR CLAUDE_CODE_OAUTH_TOKEN CLAUDE_CODE_GIT_BASH_PATH',
  ]
    .join(' ')
    .split(' '),
);

export function cliEnvironment(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = Object.fromEntries(
    Object.entries(source).filter(([name]) => ALLOWED_ENV.has(name.toUpperCase())),
  );
  return { ...env, NO_COLOR: '1' };
}

/** Avvia la CLI senza shell (gli argomenti restano dati) e raccoglie tutto l'output. */
export const runCli: CliRunner = ({ command, args, cwd, input, timeoutMs }) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: cliEnvironment(),
      windowsHide: true,
      stdio: 'pipe',
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      // Su Windows terminare il padre lascia vivi i processi figli della CLI.
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).on(
          'error',
          () => child.kill(),
        );
      } else {
        child.kill('SIGKILL');
      }
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    // Se la CLI esce prima di leggere tutto, il motivo è nel codice d'uscita e in stderr.
    child.stdin.on('error', () => {});
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        code,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
        timedOut,
      });
    });
    child.stdin.end(input ?? '');
  });
