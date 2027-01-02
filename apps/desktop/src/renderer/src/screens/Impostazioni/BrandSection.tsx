import { Button } from '../../components/Button/Button';
import { useBrand } from '../../hooks/brand';
import styles from './Impostazioni.module.css';
import { SettingRow } from './SettingRow';

/** Brand attivo e configurazione guidata (`onOpenSetup` null = non disponibile, dal telefono). */
export function BrandSection({ onOpenSetup }: { onOpenSetup: (() => void) | null }) {
  const { brand, brands, selectBrand } = useBrand();
  return (
    <section aria-labelledby="h-brand" className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 id="h-brand" className={styles.sectionTitle}>
          Brand
        </h2>
        <span className={styles.sectionHint}>
          Ogni brand ha i suoi account, template, voce e calendario
        </span>
      </div>
      {brands.map((item) => {
        const active = item.id === brand?.id;
        return (
          <div key={item.id} className={styles.accountRow}>
            <span className={`${styles.brandAvatar} ${active ? styles.brandAvatarOn : ''}`}>
              {item.initials}
            </span>
            <div className={styles.accountText}>
              <span className={styles.accountName}>{item.name}</span>
              <span className={styles.sectionHint}>Fuso orario {item.timezone}</span>
            </div>
            {active ? (
              <span className={styles.ok}>Attivo</span>
            ) : (
              <Button variant="soft" size={32} onClick={() => selectBrand(item.id)}>
                Usa questo
              </Button>
            )}
          </div>
        );
      })}
      {brands.length === 0 && <SettingRow title="Nessun brand caricato" />}
      {onOpenSetup && (
        <SettingRow
          title="Configurazione guidata"
          hint="Brand, argomenti, AI e account, passo passo"
        >
          <Button variant="soft" size={32} onClick={onOpenSetup}>
            Apri
          </Button>
        </SettingRow>
      )}
    </section>
  );
}
