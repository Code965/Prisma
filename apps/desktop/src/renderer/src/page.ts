// Font inclusi nell'app (niente Google Fonts): l'interfaccia funziona anche offline.
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles/tokens.css';
import './styles/screen-tokens.css';
import './styles/base.css';
import { initialTheme } from './theme/theme';

// Font, stili e tema della pagina, comuni all'app desktop e a quella Android (`apps/mobile`).
// Classe del tema applicata prima del primo render, per evitare un lampo del tema sbagliato.
document.documentElement.classList.replace(
  'th-light',
  initialTheme() === 'dark' ? 'th-dark' : 'th-light',
);
