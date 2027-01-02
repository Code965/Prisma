import { PREFERENCE_KEYS, readPreference, writePreference } from './local-preferences';

/**
 * Sfondo della webcam in «Registra» (fase 6g): la scelta dell'utente e i calcoli, senza browser.
 * Chi disegna i fotogrammi è `camera-effect.ts`.
 */

export const CAMERA_PRESETS = ['studio', 'tramonto', 'bosco', 'chiaro'] as const;
export type CameraPreset = (typeof CAMERA_PRESETS)[number];

export type BlurStrength = 'leggera' | 'forte';

export type CameraBackground =
  | { kind: 'none' }
  | { kind: 'blur'; strength: BlurStrength }
  | { kind: 'preset'; preset: CameraPreset }
  | { kind: 'image'; dataUrl: string };

/** Sfondi pronti: una sfumatura in diagonale con due luci morbide (posizioni e raggi in frazioni). */
export const PRESET_INFO: Record<
  CameraPreset,
  {
    label: string;
    from: string;
    to: string;
    lights: { x: number; y: number; radius: number; color: string }[];
  }
> = {
  studio: {
    label: 'Studio',
    from: '#181b24',
    to: '#0b0d12',
    lights: [
      { x: 0.12, y: 0.2, radius: 0.55, color: 'rgba(79, 70, 229, 0.55)' },
      { x: 0.92, y: 0.75, radius: 0.5, color: 'rgba(14, 165, 233, 0.4)' },
    ],
  },
  tramonto: {
    label: 'Tramonto',
    from: '#43214f',
    to: '#b4532f',
    lights: [
      { x: 0.85, y: 0.25, radius: 0.5, color: 'rgba(251, 191, 36, 0.45)' },
      { x: 0.1, y: 0.9, radius: 0.55, color: 'rgba(219, 39, 119, 0.35)' },
    ],
  },
  bosco: {
    label: 'Bosco',
    from: '#12352c',
    to: '#0c1f1c',
    lights: [
      { x: 0.2, y: 0.15, radius: 0.55, color: 'rgba(52, 211, 153, 0.35)' },
      { x: 0.9, y: 0.8, radius: 0.45, color: 'rgba(163, 230, 53, 0.2)' },
    ],
  },
  chiaro: {
    label: 'Chiaro',
    from: '#f4f5f8',
    to: '#cfd5e1',
    lights: [
      { x: 0.15, y: 0.15, radius: 0.55, color: 'rgba(255, 255, 255, 0.9)' },
      { x: 0.9, y: 0.85, radius: 0.5, color: 'rgba(165, 180, 252, 0.45)' },
    ],
  },
};

/** La scelta salvata; qualsiasi valore non riconosciuto vale «Nessuno». */
export function parseCameraBackground(saved: string | null): CameraBackground {
  try {
    const value = JSON.parse(saved ?? 'null') as Record<string, unknown> | null;
    if (value?.kind === 'blur' && (value.strength === 'leggera' || value.strength === 'forte')) {
      return { kind: 'blur', strength: value.strength };
    }
    const preset = CAMERA_PRESETS.find((id) => id === value?.preset);
    if (value?.kind === 'preset' && preset) return { kind: 'preset', preset };
    if (
      value?.kind === 'image' &&
      typeof value.dataUrl === 'string' &&
      value.dataUrl.startsWith('data:image/jpeg;base64,')
    ) {
      return { kind: 'image', dataUrl: value.dataUrl };
    }
  } catch {
    // Valore rovinato: si riparte senza sfondo.
  }
  return { kind: 'none' };
}

export function loadCameraBackground(): CameraBackground {
  return parseCameraBackground(readPreference(PREFERENCE_KEYS.cameraBackground));
}

export function saveCameraBackground(background: CameraBackground): void {
  writePreference(PREFERENCE_KEYS.cameraBackground, JSON.stringify(background));
}

/**
 * Mentre si registra si può passare da uno sfondo all'altro, ma non da o verso «Nessuno»: la
 * stanza non deve comparire per sbaglio, e senza sfondo la webcam si registra così com'è.
 */
export function canPickBackground(
  next: CameraBackground,
  current: CameraBackground,
  recording: boolean,
): boolean {
  return !recording || (next.kind !== 'none' && current.kind !== 'none');
}

/** Raggio della sfocatura in pixel per un'immagine larga `width`. */
export function blurRadius(strength: BlurStrength, width: number): number {
  return Math.max(1, Math.round(width * (strength === 'forte' ? 0.035 : 0.014)));
}

/** Parte dell'immagine da usare per riempire il riquadro senza deformarla (come `cover`). */
export function coverRect(
  source: { width: number; height: number },
  target: { width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(target.width / source.width, target.height / source.height);
  const width = target.width / scale;
  const height = target.height / scale;
  return { x: (source.width - width) / 2, y: (source.height - height) / 2, width, height };
}

/** Sotto `LOW` è sfondo, sopra `HIGH` è la persona; in mezzo il bordo sfuma. */
const LOW = 0.35;
const HIGH = 0.75;
/** Quanto pesa il fotogramma nuovo: il resto è il precedente, così il bordo non trema. */
const FRESH = 0.65;

/**
 * Aggiorna `smooth` (probabilità «persona» stabilizzate nel tempo) con la maschera nuova e scrive
 * l'opacità nel canale alfa di `pixels` (RGBA).
 */
export function updateMask(
  confidence: Float32Array,
  smooth: Float32Array,
  pixels: Uint8ClampedArray,
  first: boolean,
): void {
  for (let i = 0; i < smooth.length; i++) {
    const fresh = confidence[i]!;
    const value = first ? fresh : smooth[i]! + (fresh - smooth[i]!) * FRESH;
    smooth[i] = value;
    const t = Math.min(1, Math.max(0, (value - LOW) / (HIGH - LOW)));
    pixels[i * 4 + 3] = t * t * (3 - 2 * t) * 255;
  }
}
