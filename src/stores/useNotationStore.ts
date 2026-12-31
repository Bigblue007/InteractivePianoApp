import { z } from 'zod';
import { create } from 'zustand';
import { logger } from '../utils/logger';

export const NOTATION_STORAGE_KEY = 'harmonia:notation-preferences:v1';

export const NotationStandardSchema = z.enum(['jazz', 'classical']);
export const NotationPreferencesSchema = z.object({
  standard: NotationStandardSchema,
});

export type NotationStandard = z.infer<typeof NotationStandardSchema>;
export type NotationPreferences = z.infer<typeof NotationPreferencesSchema>;

export function parseNotationStandard(input: unknown): NotationStandard {
  const result = NotationStandardSchema.safeParse(input);
  if (!result.success) {
    throw new Error(`Neplatný standard zápisu akordů: ${String(input)}`);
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

export function loadStoredNotationStandard(): NotationStandard {
  const storage = getStorage();
  if (!storage) {
    return 'jazz';
  }
  const raw = storage.getItem(NOTATION_STORAGE_KEY);
  if (raw === null) {
    return 'jazz';
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = NotationPreferencesSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn(
        'useNotationStore',
        'Uložené předvolby notace jsou neplatné, obnovuji výchozí jazz',
      );
      return 'jazz';
    }
    return result.data.standard;
  } catch (error) {
    logger.warn(
      'useNotationStore',
      'Nepodařilo se načíst předvolby notace z localStorage',
      error,
    );
    return 'jazz';
  }
}

function saveNotationStandard(standard: NotationStandard): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    const payload: NotationPreferences = { standard };
    storage.setItem(NOTATION_STORAGE_KEY, JSON.stringify(payload));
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
  setStandard: (standard: NotationStandard) => void;
  toggleStandard: () => void;
  normalizeChordName: (chordName: string) => string;
}

export const useNotationStore = create<NotationState>((set, get) => ({
  standard: loadStoredNotationStandard(),

  setStandard: (standard) => {
    const valid = parseNotationStandard(standard);
    saveNotationStandard(valid);
    set({ standard: valid });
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
