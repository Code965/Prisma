import type { IconName } from '../components/icons/Icon';

/** Finestra delle Impostazioni: categorie, indirizzi `/impostazioni/<categoria>` e ricerca. */

export type SettingsCategoryId =
  'brand' | 'account' | 'ai' | 'video' | 'telefono' | 'lume' | 'dati' | 'app';

export interface SettingsCategory {
  id: SettingsCategoryId;
  label: string;
  icon: IconName;
  /** Le categorie dello stesso gruppo stanno insieme, separate da una linea dalle altre. */
  group: number;
}

const CATEGORIES: SettingsCategory[] = [
  { id: 'brand', label: 'Brand', icon: 'template', group: 1 },
  { id: 'account', label: 'Account', icon: 'concorrenti', group: 1 },
  { id: 'ai', label: 'AI', icon: 'sparkle', group: 2 },
  { id: 'video', label: 'Strumenti video', icon: 'video', group: 2 },
  { id: 'telefono', label: 'Telefono', icon: 'phone', group: 3 },
  { id: 'lume', label: 'Lume', icon: 'plug', group: 3 },
  { id: 'dati', label: 'Dati', icon: 'database', group: 4 },
  { id: 'app', label: 'App', icon: 'monitor', group: 4 },
];

/** Dove gira l'interfaccia: app desktop, app Android o anteprima nel browser. */
export type SettingsHost = 'desktop' | 'telefono' | 'browser';

const HIDDEN: Record<SettingsHost, readonly SettingsCategoryId[]> = {
  desktop: [],
  // Dal telefono chiavi e strumenti si configurano sul PC.
  telefono: ['ai', 'video', 'lume', 'dati'],
  browser: ['telefono', 'lume'],
};

export function settingsCategories(host: SettingsHost): SettingsCategory[] {
  return CATEGORIES.filter((category) => !HIDDEN[host].includes(category.id));
}

const ROOT = '/impostazioni';

/** La categoria dell'indirizzo (`null` = la prima); `undefined` se non sono le Impostazioni. */
export function settingsCategoryFromPath(pathname: string): string | null | undefined {
  if (pathname === ROOT || pathname === `${ROOT}/`) return null;
  return pathname.startsWith(`${ROOT}/`) ? pathname.slice(ROOT.length + 1) : undefined;
}

/** La categoria da mostrare: quella chiesta se esiste qui, altrimenti la prima. */
export function activeCategory(
  requested: string | null,
  categories: readonly SettingsCategory[],
): SettingsCategoryId {
  return (categories.find((category) => category.id === requested) ?? categories[0]!).id;
}

interface SettingsEntry {
  category: SettingsCategoryId;
  title: string;
  /** Id del titolo della sezione o della riga da portare in vista. */
  anchor: string;
  keywords: string;
  hosts?: readonly SettingsHost[];
}

const ENTRIES: SettingsEntry[] = [
  { category: 'brand', title: 'Brand attivo', anchor: 'h-brand', keywords: 'nome fuso orario' },
  {
    category: 'brand',
    title: 'Configurazione guidata',
    anchor: 'h-brand',
    keywords: 'setup argomenti primo avvio',
    hosts: ['desktop', 'browser'],
  },
  {
    category: 'account',
    title: 'Account collegati',
    anchor: 'h-account',
    keywords: 'linkedin instagram tiktok youtube blog social collega app token',
  },
  {
    category: 'account',
    title: 'Archivio file',
    anchor: 'h-r2',
    keywords: 'cloudflare r2 bucket storage pulizia',
    hosts: ['desktop', 'browser'],
  },
  {
    category: 'ai',
    title: 'Servizio AI',
    anchor: 'h-ai',
    keywords: 'modello chiave api ollama lm studio deepseek openai openrouter codex claude gemini',
  },
  {
    category: 'video',
    title: 'Programmi per i video',
    anchor: 'h-tools',
    keywords: 'ffmpeg ffprobe whisper trascrizione voce filmcraft sherpa piper',
  },
  {
    category: 'video',
    title: 'Cartella della musica',
    anchor: 'r-musica',
    keywords: 'brani audio',
  },
  {
    category: 'video',
    title: 'B-roll e Pixabay',
    anchor: 'r-broll',
    keywords: 'cartella spezzoni foto immagini chiave',
  },
  {
    category: 'telefono',
    title: 'Collega il telefono',
    anchor: 'h-telefono',
    keywords: 'android qr tailscale cellulare',
    hosts: ['desktop'],
  },
  {
    category: 'telefono',
    title: 'Collegamento al PC',
    anchor: 'h-collegamento',
    keywords: 'scollega prova server',
    hosts: ['telefono'],
  },
  { category: 'lume', title: 'Collega Lume', anchor: 'h-lume', keywords: 'mcp chiave assistente' },
  {
    category: 'dati',
    title: 'Dove stanno i dati',
    anchor: 'h-server',
    keywords: 'server remoto locale database token indirizzo vps docker',
  },
  {
    category: 'app',
    title: 'Aspetto',
    anchor: 'h-aspetto',
    keywords: 'tema scuro chiaro colori',
  },
  {
    category: 'app',
    title: 'In background',
    anchor: 'h-background',
    keywords: 'avvia con windows area di notifica chiudi finestra',
    hosts: ['desktop'],
  },
  {
    category: 'app',
    title: 'Versione e aggiornamenti',
    anchor: 'h-updates',
    keywords: 'update release novità',
    hosts: ['desktop'],
  },
];

export interface SettingsResult {
  title: string;
  category: SettingsCategoryId;
  categoryLabel: string;
  anchor: string;
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Le impostazioni che contengono tutte le parole cercate (senza accenti né maiuscole). */
export function searchSettings(query: string, host: SettingsHost): SettingsResult[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const categories = new Map(settingsCategories(host).map((c) => [c.id, c.label]));
  return ENTRIES.flatMap((entry) => {
    const categoryLabel = categories.get(entry.category);
    if (!categoryLabel || (entry.hosts && !entry.hosts.includes(host))) return [];
    const text = plain(`${entry.title} ${categoryLabel} ${entry.keywords}`);
    if (!words.every((word) => text.includes(word))) return [];
    return [{ title: entry.title, category: entry.category, categoryLabel, anchor: entry.anchor }];
  });
}
