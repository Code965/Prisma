import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** L'interfaccia è quella del desktop: qui c'è solo l'ingresso con il ponte verso Android. */
const renderer = resolve(import.meta.dirname, '../desktop/src/renderer/src');

/** Le richieste passano dal codice nativo: la pagina non si collega a nessun indirizzo. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
].join('; ');

const cspMeta: Plugin = {
  name: 'prisma-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
    ),
};

export default defineConfig({
  plugins: [react(), cspMeta],
  resolve: { alias: { '@renderer': renderer }, dedupe: ['react', 'react-dom'] },
  server: { port: 5175, strictPort: true, fs: { allow: ['../..'] } },
});
