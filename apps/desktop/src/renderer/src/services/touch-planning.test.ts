import type { PublicationView, SlotMap, Variant } from '@prisma-app/shared';
import { describe, expect, it } from 'vitest';
import type { PlanningRow } from './calendar';
import {
  agendaDays,
  fromLocalInput,
  planAction,
  toLocalInput,
  upcomingSlots,
} from './touch-planning';

const slots = {
  linkedin: [
    { weekday: 1, hour: 8 },
    { weekday: 3, hour: 8 },
  ],
} as unknown as SlotMap;

describe('pianificazione dal telefono', () => {
  it('propone i prossimi slot, saltando quelli già passati', () => {
    // Martedì 1 dicembre 2026, 09:00 a Roma: lo slot delle 8 è passato.
    expect(upcomingSlots('linkedin', new Date('2026-12-01T08:00:00Z'), slots, 2)).toEqual([
      '2026-12-03T07:00:00.000Z',
      '2026-12-08T07:00:00.000Z',
    ]);
  });

  it('il campo data parla in ora italiana, anche d’estate', () => {
    expect(toLocalInput('2026-12-03T07:00:00.000Z')).toBe('2026-12-03T08:00');
    expect(fromLocalInput('2026-07-03T08:30')).toBe('2026-07-03T06:30:00.000Z');
    expect(fromLocalInput('')).toBeNull();
  });

  it('programma solo le bozze approvate e sposta solo le uscite programmate', () => {
    const row = (status: string, publication: string | null): PlanningRow =>
      ({
        variant: { status } as Variant,
        publication: publication ? ({ status: publication } as PublicationView) : null,
      }) as PlanningRow;
    expect(planAction(row('approvato', null))).toBe('programma');
    expect(planAction(row('bozza', null))).toBeNull();
    expect(planAction(row('da_approvare', null))).toBeNull();
    expect(planAction(row('programmato', 'programmato'))).toBe('sposta');
    expect(planAction(row('pubblicato', 'pubblicato'))).toBeNull();
    expect(planAction(row('in_pubblicazione', 'in_pubblicazione'))).toBeNull();
  });

  it('la settimana ha sempre sette giorni', () => {
    expect(agendaDays('2026-11-30', []).map((d) => d.day)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
  });
});
