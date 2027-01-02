import {
  NEWS_REFRESH_COOLDOWN_MS,
  NEWS_SOURCE_INFO,
  type IdeaInspiration,
  type NewsItem,
  type NewsState,
  type NewsTopic,
} from '@prisma-app/shared';
import { UI_TIME_ZONE } from './dates';

export type NewsView = 'tutte' | 'da_studiare' | 'studiata';

export const NEWS_VIEWS: Array<{ id: NewsView; label: string }> = [
  { id: 'tutte', label: 'Ultime' },
  { id: 'da_studiare', label: 'Da studiare' },
  { id: 'studiata', label: 'Studiate' },
];

export interface NewsFilter {
  view: NewsView;
  topic: NewsTopic | null;
  query: string;
}

const inView = (item: NewsItem, view: NewsView) => view === 'tutte' || item.status === view;

/** Tutte le parole cercate devono comparire in titolo, estratto o fonte. */
export function filterNews(items: readonly NewsItem[], filter: NewsFilter): NewsItem[] {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (!inView(item, filter.view) || (filter.topic && item.topic !== filter.topic)) return false;
    const text =
      `${item.title} ${item.excerpt ?? ''} ${NEWS_SOURCE_INFO[item.source].label}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export const countNews = (items: readonly NewsItem[], view: NewsView): number =>
  items.filter((item) => inView(item, view)).length;

const dayKey = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: UI_TIME_ZONE }).format(date);

/** Notizie per giorno italiano: «Oggi», «Ieri», poi «mercoledì 30 dicembre». */
export function newsByDay(
  items: readonly NewsItem[],
  now: Date,
): Array<{ key: string; label: string; items: NewsItem[] }> {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000));
  const days = new Map<string, NewsItem[]>();
  for (const item of items) {
    const key = dayKey(new Date(item.publishedAt));
    days.set(key, [...(days.get(key) ?? []), item]);
  }
  return [...days].map(([key, list]) => ({
    key,
    label:
      key === today
        ? 'Oggi'
        : key === yesterday
          ? 'Ieri'
          : new Intl.DateTimeFormat('it-IT', {
              timeZone: UI_TIME_ZONE,
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            }).format(new Date(list[0]!.publishedAt)),
    items: list,
  }));
}

export function newsSubtitle(state: NewsState | undefined): string {
  const base = 'Le ultime uscite su AI e sviluppo, da leggere e studiare';
  if (!state?.checkedAt) return base;
  const time = new Intl.DateTimeFormat('it-IT', {
    timeZone: UI_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(state.checkedAt));
  return `${base} · aggiornate ${time}`;
}

/** Minuti prima di poter aggiornare di nuovo; null se si può già. */
export function newsCooldown(state: NewsState | undefined, now: Date): number | null {
  if (!state?.checkedAt) return null;
  const wait = new Date(state.checkedAt).getTime() + NEWS_REFRESH_COOLDOWN_MS - now.getTime();
  return wait > 0 ? Math.ceil(wait / 60_000) : null;
}

/** Idea per un post nata da una notizia: il link all'originale resta nell'idea. */
export function newsIdea(item: NewsItem): {
  text: string;
  tagIds: number[];
  inspiration: IdeaInspiration;
} {
  return {
    text: item.study ? `${item.title}\n\n${item.study.summary}` : item.title,
    tagIds: [],
    inspiration: {
      kind: 'testo',
      competitorPostId: null,
      label: NEWS_SOURCE_INFO[item.source].label,
      platform: null,
      title: item.title.slice(0, 200),
      url: item.url,
    },
  };
}
