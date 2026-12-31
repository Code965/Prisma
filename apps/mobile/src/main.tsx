import { App as NativeApp } from '@capacitor/app';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@renderer/page';
import { App } from '@renderer/App';
import { ConnectScreen } from './ConnectScreen';
import { connection, createMobileApi } from './connection';

const container = document.getElementById('root');
if (!container) throw new Error('Elemento #root mancante');
const root = createRoot(container);

/** Collegato: l'interfaccia di Prisma. Altrimenti la schermata per collegarsi. */
async function start(): Promise<void> {
  const { serverUrl } = await connection.status();
  if (serverUrl) {
    window.prismaMobile = createMobileApi(connection, serverUrl, () =>
      window.location.replace('/'),
    );
  }
  root.render(
    <StrictMode>
      {serverUrl ? <App /> : <ConnectScreen onConnected={() => void start()} />}
    </StrictMode>,
  );
}

/** Icone di sistema leggibili sul tema di Prisma, che può essere diverso da quello del telefono. */
function syncSystemBars(): void {
  const dark = document.documentElement.classList.contains('th-dark');
  void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
}
syncSystemBars();
new MutationObserver(syncSystemBars).observe(document.documentElement, {
  attributeFilter: ['class'],
});

// «Indietro» torna alla schermata precedente; dalla prima l'app va in secondo piano.
void NativeApp.addListener('backButton', ({ canGoBack }) => {
  if (canGoBack) window.history.back();
  else void NativeApp.minimizeApp();
});

void start();
