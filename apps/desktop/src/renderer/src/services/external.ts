/** Apre un indirizzo nel browser di sistema (in Electron passa dal main, che lo verifica). */
export async function openExternal(url: string): Promise<void> {
  const app = window.prisma ?? window.prismaMobile;
  if (app) {
    await app.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener');
}
