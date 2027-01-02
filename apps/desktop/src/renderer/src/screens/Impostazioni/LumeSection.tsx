import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LumeSettings } from '../../../../main/ipc-contract';
import { Button } from '../../components/Button/Button';
import { errorMessage } from '../../services/api/client';
import styles from './Impostazioni.module.css';
import { SettingRow, SwitchRow } from './SettingRow';

const KEY = ['lume'] as const;

/** Collegamento con Lume: prepara idee e bozze, l'approvazione resta in Prisma. Solo nell'app desktop. */
export function LumeSection() {
  const bridge = window.prisma?.lume;
  const client = useQueryClient();
  const settings = useQuery({
    queryKey: KEY,
    queryFn: () => bridge!.get(),
    enabled: Boolean(bridge),
  });
  const store = (view: LumeSettings) => client.setQueryData(KEY, view);
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => bridge!.set({ enabled }),
    onSuccess: store,
  });
  const copy = useMutation({ mutationFn: () => bridge!.copyKey() });
  const renew = useMutation({
    mutationFn: () => bridge!.renewKey(),
    onSuccess: (view) => {
      copy.reset();
      store(view);
    },
  });
  const view = settings.data;
  if (!bridge || !view) return null;
  const busy = toggle.isPending || renew.isPending;
  const error = toggle.error ?? renew.error ?? copy.error;

  return (
    <section aria-labelledby="h-lume" className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 id="h-lume" className={styles.sectionTitle}>
          Lume
        </h2>
        <span className={styles.sectionHint}>
          Lume può leggere i contenuti, aggiungere idee e preparare bozze. Non può approvare,
          programmare, pubblicare o eliminare.
        </span>
      </div>
      <SwitchRow
        title="Collega Lume"
        hint={
          view.active
            ? `Attivo su ${view.address}, solo da questo computer e con la chiave`
            : 'Funziona mentre Prisma è aperta o in background'
        }
        checked={view.enabled}
        disabled={busy}
        onChange={(enabled) => toggle.mutate(enabled)}
      />
      {view.enabled && (
        <SettingRow
          title="Chiave"
          hint={
            <span role="status">
              {copy.isSuccess
                ? 'Copiata: incollala in Lume, nel campo Intestazioni'
                : renew.isSuccess
                  ? 'Chiave cambiata: quella di prima non vale più'
                  : 'Da incollare in Lume, nel campo Intestazioni'}
            </span>
          }
        >
          <Button variant="soft" size={32} disabled={busy} onClick={() => copy.mutate()}>
            Copia
          </Button>
          <Button variant="soft" size={32} disabled={busy} onClick={() => renew.mutate()}>
            Cambia chiave
          </Button>
        </SettingRow>
      )}
      {error || view.error ? (
        <p role="alert" className={styles.error}>
          {error ? errorMessage(error) : view.error}
        </p>
      ) : null}
    </section>
  );
}
