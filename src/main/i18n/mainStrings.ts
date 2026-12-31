import type { SupportedLocale } from '../../locales/localePack.schema';

export interface MainStrings {
  readonly importSoundFontTitle: string;
  readonly soundFontFilterName: string;
}

export const MAIN_STRINGS: Record<SupportedLocale, MainStrings> = {
  cs: {
    importSoundFontTitle: 'Importovat zvukový bank (SF3 / SF2 / SFOGG / DLS)',
    soundFontFilterName: 'SoundFont / DLS',
  },
  en: {
    importSoundFontTitle: 'Import SoundFont (SF3 / SF2 / SFOGG / DLS)',
    soundFontFilterName: 'SoundFont / DLS',
  },
};

export function resolveMainLocale(rawLocale?: string): SupportedLocale {
  if (!rawLocale) {
    return 'en';
  }
  const primary = rawLocale.trim().toLowerCase().split(/[-_]/)[0];
  if (primary === 'cs' || primary === 'sk') {
    return 'cs';
  }
  return 'en';
}
