import { INTERNAL_SYNTH_PACK_ID } from '../../config/defaultSoundPresets';
import type {
  SoundPreset,
  SoundPresetCategory,
  SoundSourceBadgeKind,
} from '../../services/audio/schemas/soundPreset.schema';
import { DEFAULT_BUNDLED_PRESET_ID } from '../../services/sampleLibrary/gmPresetClassifier';

export type InstrumentSourceFilter = 'all' | 'soundfont' | 'synth' | 'layered';
export type InstrumentBrowserCategoryId = 'all' | 'favorites' | SoundPresetCategory;

export const INSTRUMENT_CATEGORY_ORDER: readonly SoundPresetCategory[] = [
  'piano',
  'layered',
  'epiano',
  'organ',
  'guitar',
  'strings',
  'winds',
  'bass',
  'synth',
  'drums',
  'other',
];

export function resolvePresetSourceBadge(preset: SoundPreset): SoundSourceBadgeKind {
  if (preset.metadata?.sourceBadge) {
    return preset.metadata.sourceBadge;
  }
  const enabledLayers = preset.layers.filter((layer) => layer.enabled);
  if (enabledLayers.length > 1 || preset.category === 'layered') {
    return 'layered';
  }
  const firstLayer = enabledLayers[0];
  if (!firstLayer || firstLayer.source.kind === 'synth') {
    return 'synth';
  }
  const lowerPath = firstLayer.source.relativePath.toLowerCase();
  if (lowerPath.endsWith('.sf3')) return 'sf3';
  if (lowerPath.endsWith('.sfogg')) return 'sfogg';
  if (lowerPath.endsWith('.dls')) return 'dls';
  return 'sf2';
}

export function resolvePresetSourceGroup(
  preset: SoundPreset,
): Exclude<InstrumentSourceFilter, 'all'> {
  const badge = resolvePresetSourceBadge(preset);
  if (badge === 'layered') return 'layered';
  if (badge === 'synth') return 'synth';
  return 'soundfont';
}

export function resolvePresetPackId(preset: SoundPreset): string {
  return preset.metadata?.packId ?? INTERNAL_SYNTH_PACK_ID;
}

export function resolvePresetPackName(
  preset: SoundPreset,
  internalSynthLabel: string,
): string {
  return preset.metadata?.packName ?? internalSynthLabel;
}

function getFeaturedPriority(preset: SoundPreset): number {
  if (preset.id === DEFAULT_BUNDLED_PRESET_ID) return 0;
  if (preset.id === 'concert-grand-warm-pad') return 1;
  if (preset.id === 'musescore-general-electric-piano') return 2;
  if (preset.id === 'musescore-general-warm-strings') return 3;
  return 10;
}

function isDrumPreset(preset: SoundPreset): boolean {
  return preset.category === 'drums' || preset.metadata?.gmBank === 128;
}

/**
 * Řadí presety pro Instrument Browser: hlavní kurátorovaná piana nahoře,
 * melodické nástroje uprostřed a bicí (Bank 128 / kategorie `drums`) vždy na konci.
 */
export function sortPresetsForBrowser(presets: readonly SoundPreset[]): SoundPreset[] {
  return [...presets].sort((left, right) => {
    const leftDrum = isDrumPreset(left) ? 1 : 0;
    const rightDrum = isDrumPreset(right) ? 1 : 0;
    if (leftDrum !== rightDrum) {
      return leftDrum - rightDrum;
    }

    const leftPriority = getFeaturedPriority(left);
    const rightPriority = getFeaturedPriority(right);
    if (leftPriority !== rightPriority) {
      return leftPriority - rightPriority;
    }

    const leftBank = left.metadata?.gmBank ?? 9999;
    const rightBank = right.metadata?.gmBank ?? 9999;
    if (leftBank !== rightBank) {
      return leftBank - rightBank;
    }

    const leftProg = left.metadata?.gmProgram ?? 9999;
    const rightProg = right.metadata?.gmProgram ?? 9999;
    if (leftProg !== rightProg) {
      return leftProg - rightProg;
    }

    return left.name.localeCompare(right.name);
  });
}

export interface InstrumentFilterCriteria {
  readonly searchQuery: string;
  readonly category: InstrumentBrowserCategoryId;
  readonly sourceFilter: InstrumentSourceFilter;
  readonly bankFilter: string;
  readonly favoriteIds: ReadonlySet<string>;
  readonly categoryLabels?: Readonly<Partial<Record<SoundPresetCategory, string>>>;
}

export function matchesBaseInstrumentFilters(
  preset: SoundPreset,
  criteria: Omit<InstrumentFilterCriteria, 'category' | 'favoriteIds'>,
): boolean {
  if (
    criteria.sourceFilter !== 'all' &&
    resolvePresetSourceGroup(preset) !== criteria.sourceFilter
  ) {
    return false;
  }

  if (criteria.bankFilter !== 'all' && resolvePresetPackId(preset) !== criteria.bankFilter) {
    return false;
  }

  const normalizedQuery = criteria.searchQuery.trim().toLowerCase();
  if (normalizedQuery.length === 0) {
    return true;
  }

  const nameMatch = preset.name.toLowerCase().includes(normalizedQuery);
  if (nameMatch) return true;

  const packMatch = (preset.metadata?.packName ?? '')
    .toLowerCase()
    .includes(normalizedQuery);
  if (packMatch) return true;

  const categoryLabel = criteria.categoryLabels?.[preset.category] ?? '';
  if (categoryLabel.toLowerCase().includes(normalizedQuery)) return true;

  if (preset.metadata?.gmProgram !== undefined) {
    const rawProg = String(preset.metadata.gmProgram);
    const paddedProg = rawProg.padStart(3, '0');
    if (paddedProg.includes(normalizedQuery) || rawProg === normalizedQuery) {
      return true;
    }
  }

  return false;
}

export function filterInstruments(
  presets: readonly SoundPreset[],
  criteria: InstrumentFilterCriteria,
): SoundPreset[] {
  const sorted = sortPresetsForBrowser(presets);
  return sorted.filter((preset) => {
    if (!matchesBaseInstrumentFilters(preset, criteria)) {
      return false;
    }
    if (criteria.category === 'all') {
      return true;
    }
    if (criteria.category === 'favorites') {
      return criteria.favoriteIds.has(preset.id);
    }
    return preset.category === criteria.category;
  });
}

export function computeCategoryCounts(
  presets: readonly SoundPreset[],
  criteria: Omit<InstrumentFilterCriteria, 'category'>,
): Record<InstrumentBrowserCategoryId, number> {
  const counts: Record<InstrumentBrowserCategoryId, number> = {
    all: 0,
    favorites: 0,
    piano: 0,
    layered: 0,
    epiano: 0,
    organ: 0,
    guitar: 0,
    strings: 0,
    winds: 0,
    bass: 0,
    synth: 0,
    drums: 0,
    other: 0,
  };

  for (const preset of presets) {
    if (!matchesBaseInstrumentFilters(preset, criteria)) {
      continue;
    }
    counts.all += 1;
    if (criteria.favoriteIds.has(preset.id)) {
      counts.favorites += 1;
    }
    counts[preset.category] += 1;
  }

  return counts;
}
