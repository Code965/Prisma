import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  CAMERA_PRESETS,
  PRESET_INFO,
  canPickBackground,
  type CameraBackground,
  type CameraPreset,
} from '../../services/camera-background';
import { drawPreset } from '../../services/camera-effect';
import {
  BACKGROUND_TYPES,
  backgroundFileError,
  prepareBackgroundImage,
} from '../../services/template-editor';
import styles from './Registra.module.css';

/** Lato lungo della foto: la webcam è al massimo 1920×1080. */
const PHOTO_MAX_SIDE = 1920;

/** Sfondo della webcam: sfocatura, sfondi pronti o una foto propria. */
export function BackgroundPicker({
  value,
  recording,
  onChange,
}: {
  value: CameraBackground;
  recording: boolean;
  onChange: (background: CameraBackground) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  async function pickPhoto(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const problem = backgroundFileError(file);
    if (problem) return setError(problem);
    try {
      const dataUrl = await prepareBackgroundImage(file, PHOTO_MAX_SIDE);
      setError(null);
      onChange({ kind: 'image', dataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'La foto non si apre');
    }
  }

  const option = (label: string, next: CameraBackground, on: boolean, sample: ReactNode) => (
    <button
      key={label}
      type="button"
      aria-pressed={on}
      className={`${styles.source} ${on ? styles.sourceOn : ''}`}
      disabled={!canPickBackground(next, value, recording)}
      onClick={() => {
        setError(null);
        onChange(next);
      }}
    >
      {sample}
      <span>{label}</span>
    </button>
  );
  const isBlur = (strength: 'leggera' | 'forte') =>
    value.kind === 'blur' && value.strength === strength;

  return (
    <div className={styles.field} role="group" aria-label="Sfondo della webcam">
      <span>Sfondo della webcam</span>
      <div className={styles.backgrounds}>
        {option(
          'Nessuno',
          { kind: 'none' },
          value.kind === 'none',
          <i className={styles.sample} />,
        )}
        {option(
          'Sfoca poco',
          { kind: 'blur', strength: 'leggera' },
          isBlur('leggera'),
          <i className={`${styles.sample} ${styles.sampleBlur}`} />,
        )}
        {option(
          'Sfoca tanto',
          { kind: 'blur', strength: 'forte' },
          isBlur('forte'),
          <i className={`${styles.sample} ${styles.sampleBlurStrong}`} />,
        )}
        {CAMERA_PRESETS.map((preset) =>
          option(
            PRESET_INFO[preset].label,
            { kind: 'preset', preset },
            value.kind === 'preset' && value.preset === preset,
            <PresetSample preset={preset} />,
          ),
        )}
        <button
          type="button"
          aria-pressed={value.kind === 'image'}
          className={`${styles.source} ${value.kind === 'image' ? styles.sourceOn : ''}`}
          disabled={recording && value.kind === 'none'}
          onClick={() => fileInput.current?.click()}
        >
          {value.kind === 'image' ? (
            <img src={value.dataUrl} alt="" />
          ) : (
            <i className={styles.sample}>+</i>
          )}
          <span>{value.kind === 'image' ? 'Cambia foto…' : 'La tua foto…'}</span>
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept={BACKGROUND_TYPES.join(',')}
        hidden
        onChange={(event) => void pickPhoto(event)}
      />
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <p className={styles.note}>
        {value.kind === 'none'
          ? 'Si vede la stanza. Per coprirla scegli uno sfondo prima di registrare.'
          : 'Applicato sul tuo computer mentre registri: la stanza originale non viene salvata. Controlla l’anteprima: lungo i contorni può intravedersi qualcosa.'}
      </p>
    </div>
  );
}

function PresetSample({ preset }: { preset: CameraPreset }) {
  return (
    <canvas
      className={styles.sample}
      width={128}
      height={72}
      ref={(canvas) => {
        const context = canvas?.getContext('2d');
        if (context) drawPreset(context, preset, 128, 72);
      }}
    />
  );
}
