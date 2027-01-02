import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../components/icons/Icon';
import { useOpenSetup } from '../../hooks/setup-context';
import { isMobileApp } from '../../services/mobile-app';
import {
  activeCategory,
  searchSettings,
  settingsCategories,
  type SettingsCategoryId,
  type SettingsHost,
} from '../../services/settings-nav';
import { AccountsSection } from './AccountsSection';
import { AiSettingsSection } from './AiSettingsSection';
import { AppearanceSection } from './AppearanceSection';
import { BackgroundSection } from './BackgroundSection';
import { BrandSection } from './BrandSection';
import { ConnectionSection } from './ConnectionSection';
import { LumeSection } from './LumeSection';
import { MobileAccessSection } from './MobileAccessSection';
import { PhoneConnectionSection } from './PhoneConnectionSection';
import { UpdatesSection } from './UpdatesSection';
import { VideoToolsSection } from './VideoToolsSection';
import styles from './SettingsDialog.module.css';

function settingsHost(): SettingsHost {
  if (isMobileApp()) return 'telefono';
  return window.prisma ? 'desktop' : 'browser';
}

/**
 * Impostazioni: una finestra sopra la schermata in cui si era, con ricerca e categorie a
 * sinistra. Le categorie restano montate, così i campi compilati a metà non si perdono passando
 * dall'una all'altra.
 */
export function SettingsDialog({
  requested,
  onClose,
}: {
  requested: string | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const openSetup = useOpenSetup();
  const dialog = useRef<HTMLDialogElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  /** Sezione da portare in vista dopo una ricerca. */
  const [target, setTarget] = useState<{ anchor: string } | null>(null);
  const host = settingsHost();
  const mobile = host === 'telefono';
  const categories = settingsCategories(host);
  const active = activeCategory(requested, categories);
  const results = searchSettings(query, host);
  const searching = query.trim() !== '';

  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    // Nessun campo già attivo: sul telefono aprirebbe la tastiera.
    element.focus();
  }, []);

  useEffect(() => {
    if (!pane.current) return;
    pane.current.scrollTop = 0;
    if (target) pane.current.querySelector(`#${target.anchor}`)?.scrollIntoView();
  }, [active, target]);

  const open = (id: SettingsCategoryId, anchor: string | null = null) => {
    setTarget(anchor ? { anchor } : null);
    void navigate(`/impostazioni/${id}`, { replace: true });
  };

  const content: Record<SettingsCategoryId, ReactNode> = {
    brand: (
      <BrandSection
        onOpenSetup={
          mobile
            ? null
            : () => {
                onClose();
                openSetup();
              }
        }
      />
    ),
    account: <AccountsSection readOnly={mobile} />,
    ai: <AiSettingsSection />,
    video: <VideoToolsSection />,
    telefono: mobile ? <PhoneConnectionSection /> : <MobileAccessSection />,
    lume: <LumeSection />,
    dati: <ConnectionSection />,
    app: (
      <>
        <AppearanceSection />
        <BackgroundSection />
        <UpdatesSection />
      </>
    ),
  };

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={styles.dialog}
      aria-labelledby="settings-title"
      onCancel={(event) => {
        // Esc; l'evento può arrivare anche da un selettore di file dentro la finestra.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.frame}>
        <header className={styles.head}>
          <h1 id="settings-title" className={styles.title}>
            Impostazioni
          </h1>
          <button type="button" className={styles.close} aria-label="Chiudi" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </header>
        <div className={styles.body}>
          <nav aria-label="Categorie delle impostazioni" className={styles.nav}>
            <label className={styles.search}>
              <Icon name="search" size={16} />
              <input
                type="search"
                aria-label="Cerca nelle impostazioni"
                placeholder="Cerca"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && results[0]) {
                    open(results[0].category, results[0].anchor);
                  }
                  if (event.key === 'Escape' && searching) {
                    // Il primo Esc svuota la ricerca, il secondo chiude la finestra.
                    event.preventDefault();
                    setQuery('');
                  }
                }}
              />
            </label>
            <div className={styles.items}>
              {searching ? (
                <>
                  {results.map((result) => (
                    <button
                      key={result.title}
                      type="button"
                      className={`${styles.item} ${styles.result}`}
                      onClick={() => open(result.category, result.anchor)}
                    >
                      <span>{result.title}</span>
                      <span className={styles.resultCategory}>{result.categoryLabel}</span>
                    </button>
                  ))}
                  {results.length === 0 && (
                    <p role="status" className={styles.empty}>
                      Nessuna impostazione trovata
                    </p>
                  )}
                </>
              ) : (
                categories.map((category, index) => (
                  <button
                    key={category.id}
                    type="button"
                    aria-current={category.id === active ? 'page' : undefined}
                    className={`${styles.item} ${category.id === active ? styles.itemOn : ''} ${
                      index > 0 && categories[index - 1]!.group !== category.group
                        ? styles.groupStart
                        : ''
                    }`}
                    onClick={() => open(category.id)}
                  >
                    <Icon name={category.icon} size={17} />
                    {category.label}
                  </button>
                ))
              )}
            </div>
          </nav>
          <div ref={pane} className={styles.pane}>
            {categories.map((category) => (
              <div key={category.id} hidden={category.id !== active} className={styles.category}>
                {content[category.id]}
              </div>
            ))}
          </div>
        </div>
      </div>
    </dialog>
  );
}
