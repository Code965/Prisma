import { AI_CLI_INFO, type AiCliPreset } from '@prisma-app/shared';
import { readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';

const isWindows = process.platform === 'win32';

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

function subfolders(path: string): string[] {
  try {
    return readdirSync(path).map((name) => join(path, name));
  } catch {
    return [];
  }
}

/**
 * Con npm su Windows il comando è uno script `.cmd`, che vorrebbe una shell: si cerca il vero
 * eseguibile dentro il pacchetto.
 */
function npmExecutable(preset: AiCliPreset, folder: string): string | null {
  const modules = join(folder, 'node_modules');
  if (preset === 'claude-code') {
    const path = join(modules, '@anthropic-ai', 'claude-code', 'bin', 'claude.exe');
    return isFile(path) ? path : null;
  }
  if (preset !== 'codex') return null;
  const scopes = [
    join(modules, '@openai', 'codex', 'node_modules', '@openai'),
    join(modules, '@openai'),
  ];
  for (const vendor of scopes.flatMap((scope) => [
    join(scope, `codex-win32-${process.arch}`, 'vendor'),
    join(scope, 'codex', 'vendor'),
  ])) {
    for (const target of subfolders(vendor)) {
      for (const inner of ['bin', 'codex']) {
        const path = join(target, inner, 'codex.exe');
        if (isFile(path)) return path;
      }
    }
  }
  return null;
}

function findInFolder(preset: AiCliPreset, folder: string): string | null {
  const { command } = AI_CLI_INFO[preset];
  const native = join(folder, isWindows ? `${command}.exe` : command);
  if (isFile(native)) return native;
  return isWindows && isFile(join(folder, `${command}.cmd`)) ? npmExecutable(preset, folder) : null;
}

/** Cartelle degli installer ufficiali: un'app già aperta non vede le aggiunte recenti al PATH. */
function defaultFolders(): string[] {
  const { APPDATA, LOCALAPPDATA } = process.env;
  return [
    ...(process.env.PATH ?? process.env.Path ?? '').split(delimiter),
    join(homedir(), '.local', 'bin'),
    ...(APPDATA ? [join(APPDATA, 'npm')] : []),
    ...(LOCALAPPDATA
      ? [join(LOCALAPPDATA, 'agy', 'bin'), join(LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')]
      : []),
  ]
    .map((folder) => folder.replace(/^"|"$/g, '').trim())
    .filter(Boolean);
}

/**
 * Programma della CLI, o null. Un percorso indicato può essere il file o la sua cartella, ma il
 * nome deve essere quello della CLI: dalle Impostazioni non si avviano programmi qualsiasi.
 */
export function findCli(
  preset: AiCliPreset,
  customPath = '',
  folders: string[] = defaultFolders(),
): string | null {
  if (customPath) {
    if (!isFile(customPath)) return findInFolder(preset, customPath);
    const name = basename(customPath)
      .toLowerCase()
      .replace(/\.(exe|cmd|ps1)$/, '');
    return name === AI_CLI_INFO[preset].command ? findInFolder(preset, dirname(customPath)) : null;
  }
  for (const folder of folders) {
    const found = findInFolder(preset, folder);
    if (found) return found;
  }
  return null;
}
