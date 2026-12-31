/// <reference types="vite/client" />
import type { PrismaApi } from '../../preload/index';
import type { PrismaMobileApi } from './services/mobile-app';

declare global {
  interface Window {
    /** Assente quando il renderer gira nel browser (anteprima con `pnpm dev:web`). */
    prisma?: PrismaApi;
    /** Presente solo nell'app Android (`apps/mobile`), che non ha `prisma`. */
    prismaMobile?: PrismaMobileApi;
  }
}

declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}
