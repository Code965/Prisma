import type { AiCliPreset, AiSettingsInput } from '@prisma-app/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api/endpoints';
import { queryKeys } from './query-client';

export function useAiSettings() {
  return useQuery({ queryKey: queryKeys.aiSettings, queryFn: api.aiSettings });
}

/** Stato della CLI scelta. Si ricontrolla tornando alla finestra, per esempio dopo il login. */
export function useAiCliStatus(preset: AiCliPreset, path: string) {
  return useQuery({
    queryKey: queryKeys.aiCli(preset, path),
    queryFn: () => api.aiCliStatus({ preset, path }),
    refetchOnWindowFocus: 'always',
  });
}

export function useSaveAiSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AiSettingsInput) => api.saveAiSettings(input),
    onSuccess: (view) => client.setQueryData(queryKeys.aiSettings, view),
  });
}

export function useRemoveAiSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.removeAiSettings(),
    onSuccess: (view) => client.setQueryData(queryKeys.aiSettings, view),
  });
}

export function useTestAiSettings() {
  return useMutation({ mutationFn: (input?: AiSettingsInput) => api.testAiSettings(input) });
}
