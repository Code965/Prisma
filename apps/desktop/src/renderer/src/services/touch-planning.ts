import type { Platform, SlotMap } from '@prisma-app/shared';
import { isMovable, type PlacedPublication, type PlanningRow } from './calendar';
import { addDays, weekDays, zonedParts, zonedToUtc, type DayKey } from './zoned-time';

/** Pianificazione senza trascinare, per il telefono: orario scelto a mano o tra i consigliati. */

const pad = (n: number) => String(n).padStart(2, '0');

/** Prossimi slot consigliati ancora da venire (nelle prossime due settimane). */
export function upcomingSlots(platform: Platform, now: Date, slots: SlotMap, count = 3): string[] {
  const today = zonedParts(now).day;
  return Array.from({ length: 15 }, (_, i) => addDays(today, i))
    .flatMap((day) => {
      const { weekday } = zonedParts(zonedToUtc(day, 12));
      return slots[platform]
        .filter((slot) => slot.weekday === weekday)
        .map((slot) => zonedToUtc(day, slot.hour));
    })
    .filter((date) => date.getTime() > now.getTime())
    .sort((a, b) => a.getTime() - b.getTime())
    .slice(0, count)
    .map((date) => date.toISOString());
}

/** Valore di `<input type="datetime-local">` in ora italiana, qualunque sia il fuso del telefono. */
export function toLocalInput(iso: string): string {
  const parts = zonedParts(new Date(iso));
  return `${parts.day}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function fromLocalInput(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(value);
  return match ? zonedToUtc(match[1]!, Number(match[2]), Number(match[3])).toISOString() : null;
}

/** Cosa si può fare su un'uscita: si programma solo ciò che è approvato (regola fondamentale). */
export function planAction(row: PlanningRow): 'programma' | 'sposta' | null {
  if (row.publication) return isMovable(row.publication) ? 'sposta' : null;
  return row.variant.status === 'approvato' ? 'programma' : null;
}

/** Settimana come elenco: un gruppo per giorno, anche quelli vuoti. */
export function agendaDays(
  weekStart: DayKey,
  placed: readonly PlacedPublication[],
): Array<{ day: DayKey; items: PlacedPublication[] }> {
  return weekDays(weekStart).map((day) => ({ day, items: placed.filter((p) => p.day === day) }));
}
