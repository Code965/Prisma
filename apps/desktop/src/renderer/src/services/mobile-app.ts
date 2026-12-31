import type { ApiRequest, ApiResponse } from '../../../main/ipc-contract';

/**
 * Ponte verso l'app Android: solo ciò che il telefono sa fare. Il token resta nel codice nativo,
 * come nel main di Electron. Le funzioni del desktop (video, export, strumenti) restano spente
 * perché cercano `window.prisma`.
 */
export interface PrismaMobileApi {
  request(request: ApiRequest): Promise<ApiResponse>;
  openExternal(url: string): Promise<void>;
  /** Indirizzo della Prisma a cui il telefono è collegato. */
  serverUrl: string;
  /** Dimentica il collegamento e torna alla schermata iniziale. */
  disconnect(): Promise<void>;
}

export function isMobileApp(): boolean {
  return typeof window !== 'undefined' && Boolean(window.prismaMobile);
}
