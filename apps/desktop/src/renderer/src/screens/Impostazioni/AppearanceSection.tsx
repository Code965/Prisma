import { useTheme, type Theme } from '../../theme/theme';
import styles from './Impostazioni.module.css';
import { Segmented, SettingRow } from './SettingRow';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Chiaro' },
  { value: 'dark', label: 'Scuro' },
];

export function AppearanceSection() {
  const { theme, toggleTheme } = useTheme();
  return (
    <section aria-labelledby="h-aspetto" className={styles.section}>
      <h2 id="h-aspetto" className={styles.sectionTitle}>
        Aspetto
      </h2>
      <SettingRow title="Tema">
        <Segmented
          label="Tema"
          options={THEMES}
          value={theme}
          onChange={(next) => next !== theme && toggleTheme()}
        />
      </SettingRow>
    </section>
  );
}
