import { describe, expect, it } from 'vitest';
import {
  activeCategory,
  searchSettings,
  settingsCategories,
  settingsCategoryFromPath,
} from './settings-nav';

const ids = (host: Parameters<typeof settingsCategories>[0]) =>
  settingsCategories(host).map((c) => c.id);

describe('finestra delle impostazioni', () => {
  it('riconosce gli indirizzi delle impostazioni', () => {
    expect(settingsCategoryFromPath('/impostazioni')).toBeNull();
    expect(settingsCategoryFromPath('/impostazioni/ai')).toBe('ai');
    expect(settingsCategoryFromPath('/idee')).toBeUndefined();
    expect(settingsCategoryFromPath('/impostazioni-altro')).toBeUndefined();
  });

  it('mostra solo le categorie che servono e ripiega sulla prima', () => {
    expect(ids('desktop')).toHaveLength(8);
    expect(ids('telefono')).toEqual(['brand', 'account', 'telefono', 'app']);
    expect(ids('browser')).not.toContain('lume');
    expect(activeCategory('ai', settingsCategories('desktop'))).toBe('ai');
    expect(activeCategory('ai', settingsCategories('telefono'))).toBe('brand');
    expect(activeCategory(null, settingsCategories('desktop'))).toBe('brand');
  });

  it('cerca per titolo, categoria e parole collegate', () => {
    expect(searchSettings('  ', 'desktop')).toEqual([]);
    expect(searchSettings('WHISPER', 'desktop').map((r) => r.category)).toEqual(['video']);
    expect(searchSettings('novita', 'desktop')[0]?.anchor).toBe('h-updates');
    expect(searchSettings('chiave pixabay', 'desktop')).toHaveLength(1);
    expect(searchSettings('whisper', 'telefono')).toEqual([]);
    expect(searchSettings('windows', 'browser')).toEqual([]);
    expect(searchSettings('zzz', 'desktop')).toEqual([]);
  });
});
