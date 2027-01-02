import type { NewsItem, NewsState, NewsStatus } from '@prisma-app/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '../services/api/endpoints';

const newsKey = ['news'] as const;

const replaceItem = (client: QueryClient, updated: NewsItem) =>
  client.setQueryData<NewsState>(
    newsKey,
    (state) =>
      state && {
        ...state,
        items: state.items.map((item) => (item.id === updated.id ? updated : item)),
      },
  );

export function useNews() {
  return useQuery({ queryKey: newsKey, queryFn: () => api.news() });
}

/** «Aggiorna»: rilegge tutti i feed (qualche secondo). */
export function useRefreshNews() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.refreshNews(),
    onSuccess: (state) => client.setQueryData(newsKey, state),
  });
}

export function useNewsStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: number; status: NewsStatus }) =>
      api.setNewsStatus(input.id, input.status),
    onSuccess: (item) => replaceItem(client, item),
  });
}

/** Scheda di studio dell'AI (decine di secondi). */
export function useStudyNews() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.studyNews(id),
    onSuccess: (item) => replaceItem(client, item),
  });
}
