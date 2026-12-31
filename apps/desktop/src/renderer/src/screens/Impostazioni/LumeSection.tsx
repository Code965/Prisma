import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LumeSettings } from '../../../../main/ipc-contract';
import { Button } from '../../components/Button/Button';
import { errorMessage } from '../../services/api/client';
import styles from './Impostazioni.module.css';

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
      <div className={styles.checks}>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={view.enabled}
            disabled={busy}
            onChange={(event) => toggle.mutate(event.target.checked)}
          />
          <span>
            <span className={styles.brandName}>Collega Lume</span>
            <span className={styles.sectionHint}>
              {view.active
                ? `Attivo su ${view.address}, solo da questo computer e con la chiave`
                : 'Funziona mentre Prisma è aperta o in background'}
            </span>
          </span>
        </label>
      </div>
      {view.enabled && (
        <div className={styles.buttons}>
          <Button size={32} disabled={busy} onClick={() => copy.mutate()}>
            Copia la chiave per Lume
          </Button>
          <Button variant="secondary" size={32} disabled={busy} onClick={() => renew.mutate()}>
            Cambia chiave
          </Button>
          <span role="status" className={styles.sectionHint}>
            {copy.isSuccess
              ? 'Copiata: incollala in Lume, nel campo Intestazioni'
              : renew.isSuccess
                ? 'Chiave cambiata: quella di prima non vale più'
                : ''}
          </span>
        </div>
      )}
      {error || view.error ? (
        <p role="alert" className={styles.error}>
          {error ? errorMessage(error) : view.error}
        </p>
      ) : null}
    </section>
  );
}
