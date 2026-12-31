import { z } from 'zod';
import { create } from 'zustand';
import {
  AccidentalPreferenceSchema,
  type AccidentalPreference,
} from '../services/score/schemas/notation.schema';
import { logger } from '../utils/logger';

export const NOTATION_STORAGE_KEY = 'harmonia:notation-preferences:v1';

export const NotationStandardSchema = z.enum(['jazz', 'classical']);
export const NotationPreferencesSchema = z.object({
  standard: NotationStandardSchema,
  accidentalPreference: AccidentalPreferenceSchema.default('auto'),
});

export type NotationStandard = z.infer<typeof NotationStandardSchema>;
export type NotationPreferences = z.infer<typeof NotationPreferencesSchema>;

const DEFAULT_NOTATION_PREFERENCES: NotationPreferences = {
  standard: 'jazz',
  accidentalPreference: 'auto',
};

export function parseNotationStandard(input: unknown): NotationStandard {
  const result = NotationStandardSchema.safeParse(input);
  if (!result.success) {
    throw new Error(`Neplatný standard zápisu akordů: ${String(input)}`);
  }
  return result.data;
}

export function parseAccidentalPreference(input: unknown): AccidentalPreference {
  const result = AccidentalPreferenceSchema.safeParse(input);
  if (!result.success) {
    throw new Error(`Neplatná preference posuvek: ${String(input)}`);
  }
  return result.data;
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredNotationPreferences(): NotationPreferences {
  const storage = getStorage();
  if (!storage) {
    return { ...DEFAULT_NOTATION_PREFERENCES };
  }
  const raw = storage.getItem(NOTATION_STORAGE_KEY);
  if (raw === null) {
    return { ...DEFAULT_NOTATION_PREFERENCES };
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = NotationPreferencesSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn(
        'useNotationStore',
        'Uložené předvolby notace jsou neplatné, obnovuji výchozí jazz/auto',
      );
      return { ...DEFAULT_NOTATION_PREFERENCES };
    }
    return result.data;
  } catch (error) {
    logger.warn(
      'useNotationStore',
      'Nepodařilo se načíst předvolby notace z localStorage',
      error,
    );
    return { ...DEFAULT_NOTATION_PREFERENCES };
  }
}

export function loadStoredNotationStandard(): NotationStandard {
  return loadStoredNotationPreferences().standard;
}

function saveNotationPreferences(preferences: NotationPreferences): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(NOTATION_STORAGE_KEY, JSON.stringify(preferences));
  } catch (error) {
    logger.warn(
      'useNotationStore',
      'Nepodařilo se uložit předvolby notace do localStorage',
      error,
    );
  }
}

interface NotationState {
  standard: NotationStandard;
  accidentalPreference: AccidentalPreference;
  setStandard: (standard: NotationStandard) => void;
  setAccidentalPreference: (preference: AccidentalPreference) => void;
  toggleStandard: () => void;
  normalizeChordName: (chordName: string) => string;
}

const initialPreferences = loadStoredNotationPreferences();

export const useNotationStore = create<NotationState>((set, get) => ({
  standard: initialPreferences.standard,
  accidentalPreference: initialPreferences.accidentalPreference,

  setStandard: (standard) => {
    const valid = parseNotationStandard(standard);
    saveNotationPreferences({
      standard: valid,
      accidentalPreference: get().accidentalPreference,
    });
    set({ standard: valid });
  },

  setAccidentalPreference: (preference) => {
    const valid = parseAccidentalPreference(preference);
    saveNotationPreferences({
      standard: get().standard,
      accidentalPreference: valid,
    });
    set({ accidentalPreference: valid });
  },

  toggleStandard: () => {
    const next: NotationStandard = get().standard === 'jazz' ? 'classical' : 'jazz';
    get().setStandard(next);
  },

  normalizeChordName: (chordName: string) => {
    const { standard } = get();

    if (standard === 'jazz') {
      if (chordName.includes('/')) {
        const parts = chordName.split('/');
        const normalizedParts = parts.map((part) =>
          part.replace(/([A-G][#b]?)M(?!m)/g, '$1'),
        );
        return normalizedParts.join('/');
      }
      return chordName.replace(/([A-G][#b]?)M(?!m)/g, '$1');
    }

    return chordName;
  },
}));
