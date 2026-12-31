import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './page';
import { App } from './App';

const container = document.getElementById('root');
if (!container) throw new Error('Elemento #root mancante');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
