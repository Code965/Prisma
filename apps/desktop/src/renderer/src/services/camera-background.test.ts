import { describe, expect, it } from 'vitest';
import {
  blurRadius,
  canPickBackground,
  coverRect,
  parseCameraBackground,
  updateMask,
} from './camera-background';

describe('sfondo della webcam', () => {
  it('legge la scelta salvata e scarta i valori non validi', () => {
    for (const value of [
      { kind: 'blur', strength: 'forte' },
      { kind: 'preset', preset: 'studio' },
      { kind: 'image', dataUrl: 'data:image/jpeg;base64,AAAA' },
    ]) {
      expect(parseCameraBackground(JSON.stringify(value))).toEqual(value);
    }
    for (const saved of [
      null,
      '{rotto',
      '{"kind":"preset","preset":"altro"}',
      '{"kind":"image","dataUrl":"https://esempio.it/a.jpg"}',
    ]) {
      expect(parseCameraBackground(saved)).toEqual({ kind: 'none' });
    }
  });

  it('mentre si registra non si passa da o verso «Nessuno»', () => {
    const none = { kind: 'none' } as const;
    const blur = { kind: 'blur', strength: 'forte' } as const;
    const studio = { kind: 'preset', preset: 'studio' } as const;
    expect(canPickBackground(none, blur, false)).toBe(true);
    expect(canPickBackground(studio, blur, true)).toBe(true);
    expect(canPickBackground(none, blur, true)).toBe(false);
    expect(canPickBackground(blur, none, true)).toBe(false);
  });

  it('riempie il riquadro senza deformare e sfoca in proporzione', () => {
    expect(coverRect({ width: 1000, height: 1000 }, { width: 1920, height: 1080 })).toEqual({
      x: 0,
      y: 218.75,
      width: 1000,
      height: 562.5,
    });
    expect(blurRadius('forte', 480)).toBeGreaterThan(blurRadius('leggera', 480));
  });

  it('maschera: sfondo trasparente, persona opaca, bordo stabile nel tempo', () => {
    const smooth = new Float32Array(3);
    const pixels = new Uint8ClampedArray(12);
    updateMask(new Float32Array([0.1, 0.55, 0.95]), smooth, pixels, true);
    expect(pixels[3]).toBe(0);
    expect(pixels[7]).toBeGreaterThan(100);
    expect(pixels[7]).toBeLessThan(160);
    expect(pixels[11]).toBe(255);
    updateMask(new Float32Array([1, 0.55, 0.95]), smooth, pixels, false);
    expect(smooth[0]).toBeCloseTo(0.685);
  });
});
