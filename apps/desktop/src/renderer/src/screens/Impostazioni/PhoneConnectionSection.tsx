import { Button } from '../../components/Button/Button';
import { useTestConnection } from '../../hooks/useConnection';
import { errorMessage } from '../../services/api/client';
import styles from './Impostazioni.module.css';

/** Nell'app Android: a quale Prisma è collegato il telefono. */
export function PhoneConnectionSection() {
  const test = useTestConnection();
  const mobile = window.prismaMobile;
  if (!mobile) return null;
  return (
    <section aria-labelledby="h-collegamento" className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 id="h-collegamento" className={styles.sectionTitle}>
          Collegamento
        </h2>
        <span className={styles.sectionHint}>
          Idee, bozze e calendario stanno sul PC: deve essere acceso, con Prisma aperta. AI, chiavi
          e account si configurano da lì.
        </span>
      </div>
      <span className={`${styles.accountStatus} ${styles.toolPath} mono`}>{mobile.serverUrl}</span>
      <div className={styles.buttons}>
        <Button variant="secondary" onClick={() => test.mutate()} disabled={test.isPending}>
          {test.isPending ? 'Provo…' : 'Prova'}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            if (window.confirm('Scollegare il telefono? Per usarlo servirà un nuovo QR dal PC.')) {
              void mobile.disconnect();
            }
          }}
        >
          Scollega
        </Button>
        {test.isSuccess && <span className={styles.ok}>Funziona</span>}
        {test.error ? <span className={styles.error}>{errorMessage(test.error)}</span> : null}
      </div>
    </section>
  );
}
