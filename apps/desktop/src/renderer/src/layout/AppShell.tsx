import { useMemo, useState, type ReactNode } from 'react';
import { Icon } from '../components/icons/Icon';
import { useIsCompact } from '../hooks/useIsCompact';
import { BottomNav } from './BottomNav';
import { Outlet } from 'react-router-dom';
import { Sidebar, type SidebarBrand } from '../components/Sidebar/Sidebar';
import { UpdateDialog } from '../components/UpdateDialog/UpdateDialog';
import { useBrand } from '../hooks/brand';
import { SetupContext } from '../hooks/setup-context';
import { useSetupDone } from '../hooks/useSetup';
import { SetupWizard } from '../screens/Setup/SetupWizard';
import { isMobileApp } from '../services/mobile-app';
import { shouldShowSetup } from '../services/setup';
import { useIdeas } from '../hooks/useIdeas';
import { usePublications } from '../hooks/useCalendar';
import { visibleIdeas } from '../services/ideas';
import { queuedPublications } from '../services/queue';
import styles from './AppShell.module.css';
import { ConnectionNotice } from './ConnectionNotice';

const LOADING_BRAND: SidebarBrand = { initials: '··', name: 'Caricamento…', subtitle: '' };
const NO_BRAND: SidebarBrand = {
  initials: '?',
  name: 'Nessun brand',
  subtitle: 'Server non collegato',
};

/**
 * Telaio dell'app: sidebar fissa a sinistra e area della schermata che scorre da sola,
 * così la navigazione resta sempre visibile anche nelle pagine lunghe. `settings` è la finestra
 * delle Impostazioni, quando è aperta.
 */
export function AppShell({ settings }: { settings: ReactNode }) {
  const { brand, brands, isLoading } = useBrand();
  const [setupDone, setSetupDone] = useSetupDone();
  // Deciso una volta, a brand caricati: salvando il nome del brand la configurazione resta aperta.
  const [setupOpen, setSetupOpen] = useState<boolean | null>(null);
  if (setupOpen === null && !isLoading && brands.length > 0) {
    // Dal telefono non si configura: brand, AI e account si preparano sul PC.
    setSetupOpen(!isMobileApp() && shouldShowSetup(brands, setupDone));
  }
  const setupContext = useMemo(() => ({ openSetup: () => setSetupOpen(true) }), []);
  const compact = useIsCompact();
  const [menuOpen, setMenuOpen] = useState(false);
  const ideas = useIdeas();
  const publications = usePublications();

  const sidebarBrand: SidebarBrand = brand
    ? { initials: brand.initials, name: brand.name, subtitle: 'Brand attivo' }
    : isLoading
      ? LOADING_BRAND
      : NO_BRAND;
  const counts = {
    ...(ideas.data ? { idee: visibleIdeas(ideas.data).length } : {}),
    ...(publications.data ? { coda: queuedPublications(publications.data).length } : {}),
  };

  return (
    <SetupContext.Provider value={setupContext}>
      <div className={styles.shell}>
        {compact ? (
          <header className={styles.topBar}>
            <button
              type="button"
              className={styles.menuButton}
              aria-label="Apri menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Icon name="menu" size={22} />
            </button>
            <span className={styles.topTitle}>{sidebarBrand.name}</span>
          </header>
        ) : null}
        {!compact ? (
          <aside className={styles.side}>
            <Sidebar brand={sidebarBrand} counts={counts} />
          </aside>
        ) : menuOpen ? (
          <div className={styles.backdrop} onClick={() => setMenuOpen(false)}>
            <aside
              className={styles.drawer}
              onClick={(event) => {
                // Una voce scelta chiude il menu (il clic arriva allo sfondo), il resto no.
                if (!(event.target as Element).closest('a')) event.stopPropagation();
              }}
            >
              <Sidebar brand={sidebarBrand} counts={counts} onClose={() => setMenuOpen(false)} />
            </aside>
          </div>
        ) : null}
        <div className={styles.content}>
          <ConnectionNotice />
          <Outlet />
        </div>
        {compact && <BottomNav counts={counts} />}
        {settings}
        <UpdateDialog />
        {setupOpen && (
          <SetupWizard
            onDone={() => {
              setSetupDone(true);
              setSetupOpen(false);
            }}
          />
        )}
      </div>
    </SetupContext.Provider>
  );
}
