import type { SlotMap } from '@prisma-app/shared';
import { useState } from 'react';
import { Button } from '../../components/Button/Button';
import { whenLabel, type PlanningRow } from '../../services/calendar';
import {
  fromLocalInput,
  planAction,
  toLocalInput,
  upcomingSlots,
} from '../../services/touch-planning';
import styles from './Calendario.module.css';

interface TouchPlannerProps {
  row: PlanningRow;
  slots: SlotMap;
  now: Date;
  busy: boolean;
  onPlan: (row: PlanningRow, scheduledAt: string) => void;
}

/** «Programma» o «Sposta» senza trascinare: slot consigliati o data e ora a scelta. */
export function TouchPlanner({ row, slots, now, busy, onPlan }: TouchPlannerProps) {
  const action = planAction(row);
  const suggested = upcomingSlots(row.variant.platform, now, slots);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  if (!action) return null;

  const label = action === 'programma' ? 'Programma' : 'Sposta';
  const chosen = fromLocalInput(value);
  const past = chosen !== null && new Date(chosen).getTime() <= now.getTime();
  if (!open) {
    return (
      <Button
        variant="secondary"
        onClick={() => {
          setValue(toLocalInput(row.publication?.scheduledAt ?? suggested[0] ?? now.toISOString()));
          setOpen(true);
        }}
      >
        {label}
      </Button>
    );
  }
  return (
    <div className={styles.planner}>
      {suggested.length > 0 && (
        <div role="group" aria-label="Orari consigliati" className={styles.filters}>
          {suggested.map((iso) => (
            <button
              key={iso}
              type="button"
              aria-pressed={iso === chosen}
              className={styles.slotChip}
              data-on={iso === chosen || undefined}
              onClick={() => setValue(toLocalInput(iso))}
            >
              {whenLabel(iso)}
            </button>
          ))}
        </div>
      )}
      <input
        type="datetime-local"
        aria-label="Giorno e ora (Italia)"
        className={styles.plannerInput}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      {past && <span className={styles.error}>Scegli un orario futuro</span>}
      <div className={styles.sideActions}>
        <Button
          disabled={!chosen || past || busy}
          onClick={() => {
            onPlan(row, chosen!);
            setOpen(false);
          }}
        >
          {label}
        </Button>
        <Button variant="secondary" onClick={() => setOpen(false)}>
          Annulla
        </Button>
      </div>
    </div>
  );
}
