import type { ReactNode } from 'react';
import styles from './Impostazioni.module.css';

/** Riga delle Impostazioni: nome e spiegazione a sinistra, controllo a destra. */
export function SettingRow({
  title,
  hint,
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={styles.accountRow}>
      <div className={styles.accountText}>
        <span className={styles.accountName}>{title}</span>
        {hint && <span className={styles.sectionHint}>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

/** Riga con interruttore: si può premere ovunque. */
export function SwitchRow({
  title,
  hint,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={`${styles.accountRow} ${styles.switchRow}`}>
      <span className={styles.accountText}>
        <span className={styles.accountName}>{title}</span>
        {hint && <span className={styles.sectionHint}>{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className={styles.switch}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

/** Scelta tra poche voci affiancate. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={styles.segmented}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={`${styles.segment} ${option.value === value ? styles.segmentOn : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
