import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Tailscale Serve (verificato su tailscale.com/docs, dicembre 2026): espone in https una porta di
 * 127.0.0.1 ai soli dispositivi della propria rete. `--bg` resta attivo anche dopo un riavvio. Si
 * usa una porta tutta di Prisma: 443 e 8443 sono quelle che l'utente può già usare per altro.
 */
export const SERVE_PORT = 47617;

export type TailscaleState = 'assente' | 'spento' | 'pronto';

export interface TailscaleInfo {
  state: TailscaleState;
  /** Nome del PC nella rete, per esempio `pc.rete.ts.net`. */
  dnsName: string | null;
}

export interface CommandOutput {
  ok: boolean;
  output: string;
}
export type TailscaleRunner = (args: string[]) => Promise<CommandOutput>;

function executable(): string {
  const installed = join(process.env['ProgramFiles'] ?? '', 'Tailscale', 'tailscale.exe');
  return existsSync(installed) ? installed : 'tailscale';
}

/** Con un limite: `serve` resta in attesa se l'https della rete non è ancora attivo. */
export const runTailscale: TailscaleRunner = (args) =>
  new Promise((resolve) => {
    execFile(
      executable(),
      args,
      { windowsHide: true, timeout: 20_000, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ok: !error, output: `${stdout}\n${stderr}`.trim() }),
    );
  });

export function parseTailscaleStatus({ output }: CommandOutput): TailscaleInfo {
  const start = output.indexOf('{');
  const end = output.lastIndexOf('}');
  if (start < 0 || end < start) return { state: 'assente', dnsName: null };
  try {
    const data = JSON.parse(output.slice(start, end + 1)) as {
      BackendState?: string;
      Self?: { DNSName?: string };
    };
    const dnsName = data.Self?.DNSName?.replace(/\.$/, '') || null;
    return { state: data.BackendState === 'Running' && dnsName ? 'pronto' : 'spento', dnsName };
  } catch {
    return { state: 'assente', dnsName: null };
  }
}

/**
 * Dove porta la porta di Prisma adesso: l'indirizzo locale, null se è libera, «altro» se ospita
 * anche percorsi non nostri (spegnerla li toglierebbe).
 */
export function parseServeTarget({ output }: CommandOutput): string | null {
  const start = output.indexOf('{');
  if (start < 0) return null;
  try {
    const data = JSON.parse(output.slice(start, output.lastIndexOf('}') + 1)) as {
      TCP?: Record<string, unknown>;
      Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }>;
    };
    const web = Object.entries(data.Web ?? {}).find(([host]) => host.endsWith(`:${SERVE_PORT}`));
    if (web) {
      const handlers = web[1].Handlers ?? {};
      return (Object.keys(handlers).length === 1 && handlers['/']?.Proxy) || 'altro';
    }
    return data.TCP?.[String(SERVE_PORT)] ? 'altro' : null;
  } catch {
    return null;
  }
}

/** Pagina di Tailscale dove l'utente attiva Serve e l'https della sua rete (una volta sola). */
export function consentUrl(output: string): string | null {
  return /https:\/\/login\.tailscale\.com\/\S+/.exec(output)?.[0] ?? null;
}
