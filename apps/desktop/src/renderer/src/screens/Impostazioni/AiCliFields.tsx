import { AI_CLI_INFO, AI_PRESET_INFO, type AiCliPreset } from '@prisma-app/shared';
import { useState } from 'react';
import { useAiCliStatus } from '../../hooks/useAiSettings';
import { cliView, type AiForm } from '../../services/ai-settings';
import { errorMessage } from '../../services/api/client';
import { openExternal } from '../../services/external';
import styles from './Impostazioni.module.css';

interface AiCliFieldsProps {
  preset: AiCliPreset;
  form: AiForm;
  onChange: (patch: Partial<AiForm>) => void;
}

/** CLI di un abbonamento: stato del programma, modello e percorso, entrambi facoltativi. */
export function AiCliFields({ preset, form, onChange }: AiCliFieldsProps) {
  // Lo stato si chiede quando si lascia il campo, non a ogni lettera del percorso.
  const [path, setPath] = useState(form.baseUrl);
  const status = useAiCliStatus(preset, path);
  const view = status.data ? cliView(status.data) : null;

  return (
    <>
      <div className={styles.cliStatus} role="status">
        {status.error ? (
          <span className={styles.error}>{errorMessage(status.error)}</span>
        ) : view ? (
          <span className={view.ready ? styles.ok : styles.error}>{view.text}</span>
        ) : (
          <span className={styles.sectionHint}>Cerco il programma…</span>
        )}
        {view?.command && <code className={`${styles.cliCommand} mono`}>{view.command}</code>}
        <span className={styles.cliActions}>
          <button
            type="button"
            className={styles.inlineLink}
            disabled={status.isFetching}
            onClick={() => void status.refetch()}
          >
            {status.isFetching ? 'Controllo…' : 'Ricontrolla'}
          </button>
          <button
            type="button"
            className={styles.inlineLink}
            onClick={() => void openExternal(AI_CLI_INFO[preset].guideUrl)}
          >
            Apri la guida
          </button>
        </span>
      </div>
      <div className={styles.fields}>
        <div className={styles.field}>
          <label htmlFor="ai-cli-model" className={styles.label}>
            Modello (facoltativo)
          </label>
          <input
            id="ai-cli-model"
            list="ai-cli-models"
            className={`${styles.input} mono`}
            value={form.model}
            onChange={(event) => onChange({ model: event.target.value })}
            placeholder={AI_PRESET_INFO[preset].modelHint}
          />
          <datalist id="ai-cli-models">
            {status.data?.models.map((model) => (
              <option key={model} value={model} />
            ))}
          </datalist>
        </div>
        <div className={styles.field}>
          <label htmlFor="ai-cli-path" className={styles.label}>
            Percorso del programma (facoltativo)
          </label>
          <input
            id="ai-cli-path"
            className={`${styles.input} mono`}
            value={form.baseUrl}
            onChange={(event) => onChange({ baseUrl: event.target.value })}
            onBlur={() => setPath(form.baseUrl.trim())}
            placeholder={status.data?.path ?? 'Vuoto = lo cerca Prisma'}
          />
        </div>
      </div>
    </>
  );
}
