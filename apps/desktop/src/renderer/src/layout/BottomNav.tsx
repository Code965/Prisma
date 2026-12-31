import { NavLink } from 'react-router-dom';
import { Icon } from '../components/icons/Icon';
import { BOTTOM_NAV, type ScreenId } from '../navigation';
import styles from './AppShell.module.css';

/** Barra in basso del telefono: il flusso di tutti i giorni a portata di pollice. */
export function BottomNav({ counts }: { counts: Partial<Record<ScreenId, number>> }) {
  return (
    <nav aria-label="Schermate principali" className={styles.bottomNav}>
      {BOTTOM_NAV.map((item) => (
        <NavLink
          key={item.id}
          to={item.path}
          end={item.path === '/'}
          className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabOn : ''}`}
        >
          <span className={styles.tabIcon}>
            <Icon name={item.icon} size={22} />
            {counts[item.id] ? <span className={styles.badge}>{counts[item.id]}</span> : null}
          </span>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
