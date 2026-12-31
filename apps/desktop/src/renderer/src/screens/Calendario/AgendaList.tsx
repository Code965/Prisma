import { STATUS_DISPLAY } from '@prisma-app/shared';
import { PlatformIcon } from '../../components/PlatformIcon/PlatformIcon';
import { weekColumns, type PlacedPublication } from '../../services/calendar';
import { agendaDays } from '../../services/touch-planning';
import { zonedParts, type DayKey } from '../../services/zoned-time';
import styles from './Calendario.module.css';

interface AgendaListProps {
  weekStart: DayKey;
  placed: PlacedPublication[];
  now: Date;
  onSelect: (contentId: number) => void;
}

/** Settimana sul telefono: le uscite in elenco, giorno per giorno. */
export function AgendaList({ weekStart, placed, now, onSelect }: AgendaListProps) {
  const today = zonedParts(now).day;
  const columns = weekColumns(weekStart);
  return (
    <div>
      {agendaDays(weekStart, placed).map(({ day, items }, index) => (
        <div key={day} className={styles.agendaDay} data-past={day < today || undefined}>
          <div className={styles.agendaDate}>
            <span className={styles.dayName}>{columns[index]!.name}</span>
            <span className={`${styles.dayNumber} ${day === today ? styles.dayToday : ''}`}>
              {columns[index]!.number}
            </span>
          </div>
          <div className={styles.agendaItems}>
            {items.length === 0 && <span className={styles.hint}>Nessuna uscita</span>}
            {items.map(({ publication, time }) => {
              const status = STATUS_DISPLAY[publication.status];
              return (
                <button
                  key={publication.id}
                  type="button"
                  className={styles.agendaItem}
                  style={{ background: `var(--s-${status.token}Bg)` }}
                  onClick={() => onSelect(publication.contentId)}
                >
                  <PlatformIcon platform={publication.platform} size={22} />
                  <span className={styles.groupText}>
                    <span className={styles.postTitle}>{publication.contentTitle}</span>
                    <span
                      className={styles.postStatus}
                      style={{ color: `var(--s-${status.token})` }}
                    >
                      {status.label}
                    </span>
                  </span>
                  <span className={`${styles.postTime} mono`}>{time}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
