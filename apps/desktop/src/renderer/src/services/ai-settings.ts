import {
  AI_CLI_INFO,
  AI_PRESET_INFO,
  AI_PRESETS,
  isAiCliPreset,
  type AiCliStatus,
  type AiPreset,
  type AiSettingsInput,
  type AiSettingsView,
} from '@prisma-app/shared';

/** Campi del modulo «AI». `apiKey` vuoto = lascia quella salvata (se c'è). */
export interface AiForm {
  preset: AiPreset;
  baseUrl: string;
  model: string;
  apiKey: string;
}

/** Ordine nel modulo: servizi gratuiti sul computer, CLI degli abbonamenti, servizi in rete. */
export const AI_PRESET_ORDER: readonly AiPreset[] = [
  ...AI_PRESETS.filter((preset) => AI_PRESET_INFO[preset].local),
  ...AI_PRESETS.filter(isAiCliPreset),
  ...AI_PRESETS.filter((preset) => !AI_PRESET_INFO[preset].local && !isAiCliPreset(preset)),
];

export function presetTag(preset: AiPreset): string {
  const info = AI_PRESET_INFO[preset];
  if (info.local) return 'Gratis · sul tuo PC';
  if (isAiCliPreset(preset)) return 'Con il tuo abbonamento';
  return info.needsKey ? 'Con chiave' : 'In rete';
}

/** Cosa mostra il riquadro della CLI: stato, e il comando da eseguire se manca qualcosa. */
export interface CliView {
  ready: boolean;
  text: string;
  command: string | null;
}

export function cliView(status: AiCliStatus): CliView {
  const info = AI_CLI_INFO[status.preset];
  const { label } = AI_PRESET_INFO[status.preset];
  if (!status.path) {
    return {
      ready: false,
      text: `${label} non trovato. Installalo da PowerShell, poi fai l’accesso con «${info.login}»:`,
      command: info.install,
    };
  }
  const name = [label, status.version].filter(Boolean).join(' ');
  switch (status.login) {
    case 'assente':
      return {
        ready: false,
        text: `${name} trovato, ma manca l’accesso (o è scaduto). Esegui in PowerShell:`,
        command: info.login,
      };
    case 'chiave':
      return {
        ready: true,
        text: `${name} usa una chiave API, quindi si paga a consumo. Per usare l’abbonamento esegui:`,
        command: info.login,
      };
    case 'abbonamento':
      return { ready: true, text: `${name} · accesso fatto con il tuo account`, command: null };
    case 'sconosciuto':
      return {
        ready: true,
        text: `${name} trovato · verifica l’accesso con «Prova»`,
        command: null,
      };
  }
}

export function presetForm(preset: AiPreset): AiForm {
  const info = AI_PRESET_INFO[preset];
  return { preset, baseUrl: info.baseUrl, model: info.model, apiKey: '' };
}

/** Il modulo parte dal servizio salvato; senza, da Ollama (gratis, sul computer). */
export function initialAiForm(view: AiSettingsView | undefined): AiForm {
  if (view?.source === 'impostazioni' && view.preset) {
    return {
      preset: view.preset,
      baseUrl: view.baseUrl ?? '',
      model: view.model ?? '',
      apiKey: '',
    };
  }
  return presetForm('ollama');
}

/**
 * Cambio di servizio: indirizzo e modello passano ai valori del nuovo servizio, salvo quelli che
 * l'utente aveva già cambiato rispetto ai valori proposti. Da e verso una CLI si riparte sempre dai
 * valori proposti: lì l'indirizzo è il percorso di un programma.
 */
export function switchPreset(form: AiForm, preset: AiPreset): AiForm {
  if (preset === form.preset) return form;
  if (isAiCliPreset(form.preset) || isAiCliPreset(preset)) return presetForm(preset);
  const previous = AI_PRESET_INFO[form.preset];
  const next = AI_PRESET_INFO[preset];
  return {
    preset,
    baseUrl: !form.baseUrl || form.baseUrl === previous.baseUrl ? next.baseUrl : form.baseUrl,
    model: !form.model || form.model === previous.model ? next.model : form.model,
    apiKey: '',
  };
}

/** Il servizio del modulo è quello già salvato (la chiave vuota vuol dire «tieni quella»). */
function sameSavedPreset(form: AiForm, view: AiSettingsView | undefined): boolean {
  return view?.source === 'impostazioni' && view.preset === form.preset;
}

/** Cosa manca per provare o salvare; null se il modulo è completo. */
export function aiFormProblem(form: AiForm, view: AiSettingsView | undefined): string | null {
  if (isAiCliPreset(form.preset)) return null;
  if (!/^https?:\/\/\S+$/i.test(form.baseUrl.trim())) return 'Indica l’indirizzo del servizio';
  if (!form.model.trim()) return 'Indica il modello';
  const info = AI_PRESET_INFO[form.preset];
  const keyAvailable = form.apiKey.trim() || (sameSavedPreset(form, view) && view?.hasKey);
  if (info.needsKey && !keyAvailable) return `Inserisci la chiave API di ${info.label}`;
  return null;
}

/** Dati da inviare: senza chiave nuova si tiene quella salvata, cambiando servizio si toglie. */
export function aiFormInput(form: AiForm, view: AiSettingsView | undefined): AiSettingsInput {
  if (isAiCliPreset(form.preset)) {
    return { preset: form.preset, baseUrl: form.baseUrl.trim(), model: form.model.trim() };
  }
  const apiKey = form.apiKey.trim();
  return {
    preset: form.preset,
    baseUrl: form.baseUrl.trim(),
    model: form.model.trim(),
    ...(apiKey ? { apiKey } : sameSavedPreset(form, view) ? {} : { apiKey: '' }),
  };
}

/** Riga di stato: quale AI è in uso adesso e da dove arriva. */
export function aiStatusLabel(view: AiSettingsView): string {
  if (view.source === 'nessuna' || !view.preset) {
    return 'Nessuna AI configurata: generazione e modifica dei contenuti non sono disponibili';
  }
  const where = view.source === 'env' ? ' · dal file .env (ripiego)' : '';
  return `In uso: ${AI_PRESET_INFO[view.preset].label} · ${view.model || 'modello predefinito'}${where}`;
}
