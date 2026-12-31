import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

const KEY = ['mobile-access'] as const;

/** Accesso dal telefono (solo app desktop). `watch`: aggiorna spesso mentre si aspetta l'utente. */
export function useMobileAccess(watch: boolean) {
  return useQuery({
    queryKey: KEY,
    queryFn: () => window.prisma!.mobile.status(),
    enabled: Boolean(window.prisma?.mobile),
    refetchInterval: watch ? 3_000 : false,
  });
}

export function useMobileAccessActions() {
  const client = useQueryClient();
  const onSuccess = (status: unknown) => client.setQueryData(KEY, status);
  return {
    setEnabled: useMutation({
      mutationFn: (enabled: boolean) => window.prisma!.mobile.setEnabled(enabled),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: (id: string) => window.prisma!.mobile.removeDevice(id),
      onSuccess,
    }),
    pair: useMutation({ mutationFn: () => window.prisma!.mobile.startPairing() }),
  };
}
