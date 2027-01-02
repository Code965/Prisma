import { ImageSegmenter } from '@mediapipe/tasks-vision';
import wasmLoaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import modelUrl from '../assets/models/selfie_segmenter_landscape.tflite?url';
import {
  PRESET_INFO,
  blurRadius,
  coverRect,
  updateMask,
  type CameraBackground,
  type CameraPreset,
} from './camera-background';
import { fetchableUrl } from './face';

/**
 * Sfondo della webcam dal vivo (fase 6g): MediaPipe separa la persona dalla stanza sul computer e
 * ogni fotogramma esce già composto, sia nell'anteprima sia nella registrazione. La stanza non
 * finisce mai nel file: se qualcosa non va non esce nessun fotogramma, mai quello originale.
 *
 * I fotogrammi passano dagli stream (`MediaStreamTrackProcessor`/`Generator` di Chromium) e non da
 * `requestAnimationFrame`, che si ferma quando la finestra è coperta: il caso normale mentre si
 * registra lo schermo.
 */

// API di Chromium non descritte nei tipi DOM di TypeScript.
declare const MediaStreamTrackProcessor: new (init: {
  track: MediaStreamTrack;
  maxBufferSize?: number;
}) => { readable: ReadableStream<VideoFrame> };
declare const MediaStreamTrackGenerator: new (init: {
  kind: 'video';
}) => MediaStreamTrack & { writable: WritableStream<VideoFrame> };

/** Misure d'ingresso del modello. */
const MODEL_WIDTH = 256;
const MODEL_HEIGHT = 144;
/** La stanza si sfoca in piccolo: meno lavoro e nessun dettaglio leggibile. */
const BLUR_WIDTH = 480;
/**
 * Oltre questo tempo (ms) per cercare la persona si salta la ricerca nel fotogramma dopo e si usa
 * la maschera appena fatta: Windows rallenta Prisma quando la finestra è ridotta a icona.
 */
const SLOW_MASK_MS = 20;

function createSegmenter(): Promise<ImageSegmenter> {
  return ImageSegmenter.createFromOptions(
    {
      wasmLoaderPath: new URL(wasmLoaderUrl, location.href).href,
      wasmBinaryPath: fetchableUrl(wasmBinaryUrl),
    },
    {
      baseOptions: { modelAssetPath: fetchableUrl(modelUrl), delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    },
  );
}

/** Disegna uno sfondo pronto; serve anche per le miniature. */
export function drawPreset(
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  preset: CameraPreset,
  width: number,
  height: number,
): void {
  const info = PRESET_INFO[preset];
  const base = context.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, info.from);
  base.addColorStop(1, info.to);
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);
  for (const light of info.lights) {
    const x = light.x * width;
    const y = light.y * height;
    const glow = context.createRadialGradient(x, y, 0, x, y, light.radius * width);
    glow.addColorStop(0, light.color);
    glow.addColorStop(1, light.color.replace(/[\d.]+\)$/, '0)'));
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
  }
}

function surface(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  return { canvas, context: canvas.getContext('2d')! };
}

/** Una webcam con lo sfondo cambiato: `stream` ha il video composto e il microfono originale. */
export class CameraEffect {
  readonly stream: MediaStream;
  private readonly output: MediaStreamTrack & { writable: WritableStream<VideoFrame> };
  private readonly abort = new AbortController();
  private readonly model = surface(MODEL_WIDTH, MODEL_HEIGHT);
  private mask: { canvas: OffscreenCanvas; context: OffscreenCanvasRenderingContext2D } | null =
    null;
  private maskPixels: ImageData | null = null;
  private smooth = new Float32Array(0);
  private background: CameraBackground = { kind: 'none' };
  private picture: ImageBitmap | null = null;
  private request = 0;
  private reuseMask = false;

  constructor(private readonly camera: MediaStream) {
    this.output = new MediaStreamTrackGenerator({ kind: 'video' });
    this.stream = new MediaStream([this.output, ...camera.getAudioTracks()]);
  }

  /** Cambia lo sfondo, anche durante la registrazione: fino a che la foto è pronta resta il precedente. */
  async setBackground(background: CameraBackground): Promise<void> {
    const request = ++this.request;
    let picture: ImageBitmap | null = null;
    if (background.kind === 'image') {
      // Senza fetch: la CSP non lo permette per i data URL.
      const image = new Image();
      image.src = background.dataUrl;
      await image.decode();
      picture = await createImageBitmap(image);
    }
    if (request !== this.request || this.abort.signal.aborted) {
      picture?.close();
      return;
    }
    this.picture?.close();
    this.picture = picture;
    this.background = background;
  }

  /** Lavora finché non si chiama `stop`; `onReady` al primo fotogramma composto. */
  async run(onReady: () => void): Promise<void> {
    const { signal } = this.abort;
    const segmenter = await createSegmenter();
    const [track] = this.camera.getVideoTracks();
    const writer = this.output.writable.getWriter();
    // Un solo fotogramma in attesa: se il computer è lento se ne salta qualcuno, senza ritardo.
    const reader = new MediaStreamTrackProcessor({
      track: track!,
      maxBufferSize: 1,
    }).readable.getReader();
    const cancel = () => void reader.cancel().catch(() => undefined);
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    const scene = surface(2, 2);
    const person = surface(2, 2);
    const blurred = surface(2, 2);
    let ready = false;
    try {
      for (;;) {
        const { value: frame, done } = await reader.read();
        if (done) break;
        let composed: VideoFrame | null;
        try {
          composed = this.compose(segmenter, frame, scene, person, blurred);
        } finally {
          frame.close();
        }
        if (!composed) continue;
        await writer.write(composed);
        if (!ready) {
          ready = true;
          onReady();
        }
      }
    } finally {
      signal.removeEventListener('abort', cancel);
      cancel();
      this.output.stop();
      this.picture?.close();
      this.picture = null;
      segmenter.close();
    }
  }

  stop(): void {
    this.abort.abort();
  }

  private compose(
    segmenter: ImageSegmenter,
    frame: VideoFrame,
    scene: ReturnType<typeof surface>,
    person: ReturnType<typeof surface>,
    blurred: ReturnType<typeof surface>,
  ): VideoFrame | null {
    if (this.background.kind === 'none') return null;
    const width = frame.displayWidth;
    const height = frame.displayHeight;
    if (scene.canvas.width !== width || scene.canvas.height !== height) {
      scene.canvas.width = person.canvas.width = width;
      scene.canvas.height = person.canvas.height = height;
      blurred.canvas.width = BLUR_WIDTH;
      blurred.canvas.height = Math.max(1, Math.round((height / width) * BLUR_WIDTH));
    }
    this.findPerson(segmenter, frame);

    // Solo la persona: la maschera ingrandita ritaglia il fotogramma.
    const cut = person.context;
    cut.globalCompositeOperation = 'copy';
    cut.imageSmoothingQuality = 'high';
    cut.drawImage(this.mask!.canvas, 0, 0, width, height);
    cut.globalCompositeOperation = 'source-in';
    cut.drawImage(frame, 0, 0, width, height);

    this.drawBackground(scene.context, frame, blurred, width, height);
    scene.context.drawImage(person.canvas, 0, 0);
    return new VideoFrame(scene.canvas, {
      timestamp: frame.timestamp,
      duration: frame.duration ?? undefined,
      alpha: 'discard',
    });
  }

  private findPerson(segmenter: ImageSegmenter, frame: VideoFrame): void {
    if (this.reuseMask) {
      this.reuseMask = false;
      return;
    }
    const startedAt = performance.now();
    const { context } = this.model;
    // La riduzione la fa la scheda grafica: molto più veloce che leggere il fotogramma intero.
    context.drawImage(frame, 0, 0, MODEL_WIDTH, MODEL_HEIGHT);
    segmenter.segment(context.getImageData(0, 0, MODEL_WIDTH, MODEL_HEIGHT), (result) => {
      const mask = result.confidenceMasks?.[0];
      if (!mask) throw new Error('Maschera della persona assente');
      this.readMask(mask.getAsFloat32Array(), mask.width, mask.height);
    });
    this.reuseMask = performance.now() - startedAt > SLOW_MASK_MS;
  }

  private readMask(confidence: Float32Array, width: number, height: number): void {
    const first = this.smooth.length !== confidence.length;
    if (first) {
      this.smooth = new Float32Array(confidence.length);
      this.mask = surface(width, height);
      this.maskPixels = new ImageData(width, height);
    }
    updateMask(confidence, this.smooth, this.maskPixels!.data, first);
    this.mask!.context.putImageData(this.maskPixels!, 0, 0);
  }

  private drawBackground(
    context: OffscreenCanvasRenderingContext2D,
    frame: VideoFrame,
    blurred: ReturnType<typeof surface>,
    width: number,
    height: number,
  ): void {
    const background = this.background;
    if (background.kind === 'preset') {
      drawPreset(context, background.preset, width, height);
    } else if (background.kind === 'image' && this.picture) {
      const part = coverRect(this.picture, { width, height });
      context.drawImage(
        this.picture,
        ...([part.x, part.y, part.width, part.height] as const),
        ...([0, 0, width, height] as const),
      );
    } else if (background.kind === 'blur') {
      const small = blurred.canvas;
      const radius = blurRadius(background.strength, small.width);
      blurred.context.filter = `blur(${radius}px)`;
      // Un po' più grande del riquadro: la sfocatura non deve schiarire i bordi.
      const margin = radius * 2;
      blurred.context.drawImage(
        frame,
        -margin,
        -margin,
        small.width + margin * 2,
        small.height + margin * 2,
      );
      context.drawImage(small, 0, 0, width, height);
    }
  }
}
