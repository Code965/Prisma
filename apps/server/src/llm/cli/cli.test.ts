import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AiCliPreset } from '@prisma-app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { findCli } from './find.js';
import { cliEnvironment, runCli, type CliCommand, type CliResult } from './process.js';
import { createCliProvider } from './provider.js';
import { cliStatus } from './status.js';

const schema = z.object({ answer: z.string() });
const messages = [
  { role: 'system' as const, content: 'Sei un copywriter' },
  { role: 'user' as const, content: 'Rispondi in json' },
];
const line = (value: unknown) => `${JSON.stringify(value)}\n`;
const result = (stdout: string, extra: Partial<CliResult> = {}): CliResult => ({
  code: 0,
  stdout,
  stderr: '',
  timedOut: false,
  ...extra,
});

/** CLI finta: restituisce le uscite accodate e registra i comandi. */
function provider(preset: AiCliPreset, results: CliResult[], model = '') {
  const commands: CliCommand[] = [];
  const systemFiles: string[] = [];
  const llm = createCliProvider({
    preset,
    path: '',
    model,
    find: () => 'cli.exe',
    run: async (command) => {
      commands.push(command);
      const file = command.args[command.args.indexOf('--system-prompt-file') + 1];
      if (command.args.includes('--system-prompt-file')) {
        systemFiles.push(await readFile(file!, 'utf8'));
      }
      return results.shift()!;
    },
  });
  return { llm, commands, systemFiles };
}

const codexAnswer = (text: string) =>
  result(
    `avviso non JSON\n${line({ type: 'item.completed', item: { type: 'error', message: 'x' } })}` +
      line({ type: 'item.completed', item: { type: 'agent_message', text } }) +
      line({ type: 'turn.completed' }),
  );

describe('provider delle CLI', () => {
  it('Codex: prompt su stdin, strumenti spenti, risposta validata', async () => {
    const { llm, commands } = provider('codex', [codexAnswer('{"answer":"ok"}')], 'gpt-x');
    await expect(llm.completeJson({ messages, schema })).resolves.toEqual({ answer: 'ok' });
    const { args, input } = commands[0]!;
    expect(args).toEqual(expect.arrayContaining(['read-only', 'features.code_mode_host=false']));
    expect(args.join(' ')).toContain('--model gpt-x');
    expect(args.join(' ')).not.toContain('copywriter');
    expect(input).toMatch(/copywriter[\s\S]*Rispondi in json/);
    expect(llm.name).toBe('Codex CLI:gpt-x');
  });

  it('rimanda alla CLI la risposta sbagliata con gli errori da correggere', async () => {
    const { llm, commands } = provider('codex', [
      codexAnswer('{"risposta":"ok"}'),
      codexAnswer('{"answer":"ok"}'),
    ]);
    await llm.completeJson({ messages, schema });
    expect(commands[1]!.input).toMatch(/Tua risposta precedente[\s\S]*risposta[\s\S]*answer/);
  });

  it('Codex: il motivo di un turno fallito arriva all’utente', async () => {
    const failed = result(line({ type: 'turn.failed', error: { message: 'usage limit' } }), {
      code: 1,
    });
    const { llm } = provider('codex', [failed]);
    await expect(llm.completeJson({ messages, schema })).rejects.toThrow('Codex CLI: usage limit');
  });

  it('Claude Code: prompt di sistema da file, nessuno strumento, accesso scaduto spiegato', async () => {
    const { llm, commands, systemFiles } = provider('claude-code', [
      result(line({ type: 'result', is_error: false, result: '{"answer":"ok"}' })),
      result(line({ type: 'result', is_error: true, result: 'OAuth session expired' }), {
        code: 1,
      }),
    ]);
    await expect(llm.completeJson({ messages, schema })).resolves.toEqual({ answer: 'ok' });
    const { args, input } = commands[0]!;
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args).not.toContain('--bare');
    expect(systemFiles[0]).toContain('copywriter');
    expect(input).toBe('Rispondi in json');
    await expect(llm.completeJson({ messages, schema })).rejects.toThrow('claude auth login');
  });

  it('Antigravity: un messaggio stream-json e tutti gli strumenti vietati', async () => {
    const { llm, commands } = provider('antigravity', [
      result(
        line({ event: 'init', init: {} }) +
          line({ event: 'result', result: { status: 'SUCCESS', response: '{"answer":"ok"}' } }),
      ),
      result(line({ event: 'result', result: { status: 'ERROR', error: 'quota' } }), { code: 1 }),
    ]);
    await expect(llm.completeJson({ messages, schema })).resolves.toEqual({ answer: 'ok' });
    const { args, input } = commands[0]!;
    const settings = JSON.parse(args[args.indexOf('--settings') + 1]!);
    expect(settings.permissions.deny).toEqual(
      expect.arrayContaining(['command(*)', 'read_file(*)', 'write_file(*)', 'mcp(*)']),
    );
    expect(JSON.parse(input!)).toMatchObject({ event: 'user' });
    await expect(llm.completeJson({ messages, schema })).rejects.toThrow('quota');
  });

  it('spiega programma mancante, tempo scaduto e uscita senza risposta', async () => {
    const missing = createCliProvider({ preset: 'codex', path: '', model: '', find: () => null });
    await expect(missing.completeJson({ messages, schema })).rejects.toThrow(/non trovato/);
    const { llm } = provider('codex', [
      result('', { timedOut: true, code: null }),
      result('', { code: 3 }),
    ]);
    await expect(llm.completeJson({ messages, schema })).rejects.toThrow(/entro 5 minuti/);
    await expect(llm.completeJson({ messages, schema })).rejects.toThrow(/codice 3/);
  });
});

describe('processo', () => {
  it('non passa alla CLI chiavi API né segreti', () => {
    const env = cliEnvironment({
      Path: 'x',
      OPENAI_API_KEY: 'k',
      ANTHROPIC_API_KEY: 'k',
      TOKEN_ENCRYPTION_KEY: 'k',
    });
    expect(env).toEqual({ Path: 'x', NO_COLOR: '1' });
  });

  it('passa il testo UTF-8 su stdin e ferma un processo troppo lento', async () => {
    const run = (code: string, timeoutMs: number) =>
      runCli({
        command: process.execPath,
        args: ['-e', code],
        cwd: tmpdir(),
        input: 'perché 🙂',
        timeoutMs,
      });
    await expect(run('process.stdin.pipe(process.stdout)', 10_000)).resolves.toMatchObject({
      code: 0,
      stdout: 'perché 🙂',
    });
    await expect(run('setInterval(() => {}, 1000)', 300)).resolves.toMatchObject({
      timedOut: true,
    });
  }, 30_000); // avvia due processi: a computer occupato può superare i 5 s predefiniti
});

describe('ricerca del programma', () => {
  const extension = process.platform === 'win32' ? '.exe' : '';
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'prisma-cli-test-'));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it('accetta file o cartella, ma solo con il nome della CLI', () => {
    const path = join(folder, `claude${extension}`);
    const other = join(folder, `altro${extension}`);
    writeFileSync(path, '');
    writeFileSync(other, '');
    expect(findCli('claude-code', path)).toBe(path);
    expect(findCli('claude-code', folder)).toBe(path);
    expect(findCli('claude-code', other)).toBeNull();
    expect(findCli('claude-code', '', ['inesistente', folder])).toBe(path);
    expect(findCli('codex', '', [folder])).toBeNull();
  });

  it.runIf(process.platform === 'win32')(
    'trova il vero eseguibile di Codex installato con npm',
    () => {
      const vendor = join(
        folder,
        `node_modules/@openai/codex/node_modules/@openai/codex-win32-${process.arch}/vendor/t/bin`,
      );
      mkdirSync(vendor, { recursive: true });
      writeFileSync(join(folder, 'codex.cmd'), '');
      writeFileSync(join(vendor, 'codex.exe'), '');
      expect(findCli('codex', '', [folder])).toBe(join(vendor, 'codex.exe'));
    },
  );
});

describe('stato delle CLI', () => {
  const status = (preset: AiCliPreset, outputs: Record<string, Partial<CliResult>>) =>
    cliStatus(
      preset,
      '',
      async ({ args }) => result('', outputs[args.join(' ')] ?? { code: 2 }),
      () => 'cli.exe',
    );

  it('legge versione, accesso e modelli', async () => {
    await expect(
      status('codex', {
        '--version': { stdout: 'codex-cli 0.174.0' },
        'login status': { stderr: 'Logged in using ChatGPT' },
        'debug models': {
          stdout: line({
            models: [
              { slug: 'gpt-x', visibility: 'list' },
              { slug: 'interno', visibility: 'hide' },
            ],
          }),
        },
      }),
    ).resolves.toMatchObject({ version: '0.174.0', login: 'abbonamento', models: ['gpt-x'] });
    await expect(
      status('claude-code', { 'auth status': { code: 1, stdout: '{"loggedIn":false}' } }),
    ).resolves.toMatchObject({ login: 'assente', version: null });
    await expect(
      status('antigravity', {
        'login --status': { code: 0 },
        models: { stdout: 'gemini-x-high     Gemini X (High)\n' },
      }),
    ).resolves.toMatchObject({ login: 'abbonamento', models: ['gemini-x-high'] });
  });

  it('un comando sconosciuto non impedisce di usare la CLI', async () => {
    await expect(status('claude-code', {})).resolves.toMatchObject({
      path: 'cli.exe',
      login: 'sconosciuto',
    });
  });
});
