import {
  Check,
  Loader2,
  Play,
  Search,
  Settings,
  Star,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { INTERNAL_SYNTH_PACK_ID } from '../../config/defaultSoundPresets';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import type { SoundPresetCategory } from '../../services/audio/schemas/soundPreset.schema';
import { stageFocusGuard } from '../../services/input/stageFocusGuard';
import { useAppSettingsStore } from '../../stores/useAppSettingsStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { useSampleLibraryStore } from '../../stores/useSampleLibraryStore';
import { logger } from '../../utils/logger';
import {
  DropdownSelect,
  type DropdownSelectOption,
} from '../common/DropdownSelect/DropdownSelect';
import {
  computeCategoryCounts,
  filterInstruments,
  INSTRUMENT_CATEGORY_ORDER,
  resolvePresetPackName,
  resolvePresetSourceBadge,
  type InstrumentBrowserCategoryId,
  type InstrumentSourceFilter,
} from './instrumentFilter';
import { SourceBadge } from './SourceBadge';

const ALL_BANKS_VALUE = 'all';

export function InstrumentBrowserModal() {
  const { t } = useTranslation(['modals', 'music', 'common']);
  const presets = useAudioStore((state) => state.presets);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const loadingPresetId = useAudioStore((state) => state.loadingPresetId);
  const loadingBankName = useAudioStore((state) => state.loadingBankName);
  const audioInitialized = useAudioStore((state) => state.initialized);
  const favoritePresetIds = useAudioStore((state) => state.favoritePresetIds);
  const toggleFavoritePreset = useAudioStore((state) => state.toggleFavoritePreset);

  const installedPacks = useSampleLibraryStore((state) => state.installedPacks);
  const initialBankId = useAppSettingsStore((state) => state.instrumentBrowserBankId);
  const closeInstrumentBrowser = useAppSettingsStore(
    (state) => state.closeInstrumentBrowser,
  );
  const openSettings = useAppSettingsStore((state) => state.openSettings);

  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<InstrumentBrowserCategoryId>('all');
  const [sourceFilter, setSourceFilter] = useState<InstrumentSourceFilter>('all');
  const [bankFilter, setBankFilter] = useState<string>(initialBankId ?? ALL_BANKS_VALUE);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [auditioningId, setAuditioningId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setBankFilter(initialBankId ?? ALL_BANKS_VALUE);
    setCategory('all');
    setFocusedIndex(0);
  }, [initialBankId]);

  useEffect(() => {
    stageFocusGuard.refresh();
    searchInputRef.current?.focus();
    return () => {
      stageFocusGuard.refresh();
    };
  }, []);

  const favoriteIdSet = useMemo(
    () => new Set(favoritePresetIds),
    [favoritePresetIds],
  );

  const categoryLabels = useMemo<Record<SoundPresetCategory, string>>(
    () => ({
      piano: t('music:categories.piano'),
      layered: t('music:categories.layered'),
      epiano: t('music:categories.epiano'),
      organ: t('music:categories.organ'),
      guitar: t('music:categories.guitar'),
      strings: t('music:categories.strings'),
      winds: t('music:categories.winds'),
      bass: t('music:categories.bass'),
      synth: t('music:categories.synth'),
      drums: t('music:categories.drums'),
      other: t('music:categories.other'),
    }),
    [t],
  );

  const bankOptions = useMemo<DropdownSelectOption[]>(() => {
    const uniqueBanks: Array<{ id: string; label: string }> = [];
    for (const pack of installedPacks) {
      uniqueBanks.push({ id: pack.packId, label: pack.name });
    }
    uniqueBanks.push({
      id: INTERNAL_SYNTH_PACK_ID,
      label: t('modals:instrumentBrowser.internalSynthBank'),
    });

    return [
      {
        value: ALL_BANKS_VALUE,
        label: t('modals:instrumentBrowser.allBanks', { count: uniqueBanks.length }),
      },
      ...uniqueBanks.map((bank) => ({
        value: bank.id,
        label: bank.label,
      })),
    ];
  }, [installedPacks, t]);

  const categoryCounts = useMemo(
    () =>
      computeCategoryCounts(presets, {
        searchQuery,
        sourceFilter,
        bankFilter,
        favoriteIds: favoriteIdSet,
        categoryLabels,
      }),
    [presets, searchQuery, sourceFilter, bankFilter, favoriteIdSet, categoryLabels],
  );

  const visiblePresets = useMemo(
    () =>
      filterInstruments(presets, {
        searchQuery,
        category,
        sourceFilter,
        bankFilter,
        favoriteIds: favoriteIdSet,
        categoryLabels,
      }),
    [presets, searchQuery, category, sourceFilter, bankFilter, favoriteIdSet, categoryLabels],
  );

  const clampedFocusedIndex =
    visiblePresets.length === 0
      ? 0
      : Math.min(focusedIndex, visiblePresets.length - 1);

  const handleSelectPreset = useCallback(
    async (presetId: string) => {
      try {
        if (!audioInitialized) {
          await audioRuntime.initializeAudio(presetId);
        } else {
          await audioRuntime.loadPreset(presetId);
        }
      } catch (err) {
        logger.error('InstrumentBrowserModal', 'Failed to activate preset', err);
      }
    },
    [audioInitialized],
  );

  const handleAudition = useCallback(async (presetId: string) => {
    setAuditioningId(presetId);
    try {
      await audioRuntime.auditionPreset(presetId);
    } catch (err) {
      logger.error('InstrumentBrowserModal', 'Failed to audition preset', err);
    } finally {
      setTimeout(() => {
        setAuditioningId((current) => (current === presetId ? null : current));
      }, 450);
    }
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setCategory('all');
    setSourceFilter('all');
    setBankFilter(ALL_BANKS_VALUE);
    setFocusedIndex(0);
    searchInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.querySelector('[data-menu-open="true"]') !== null) {
          return;
        }
        event.preventDefault();
        closeInstrumentBrowser();
        return;
      }

      if (visiblePresets.length === 0) {
        return;
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const nextIndex = Math.min(visiblePresets.length - 1, clampedFocusedIndex + 1);
        setFocusedIndex(nextIndex);
        const row = listRef.current?.querySelector<HTMLElement>(
          `[data-instrument-index="${String(nextIndex)}"]`,
        );
        row?.scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        const nextIndex = Math.max(0, clampedFocusedIndex - 1);
        setFocusedIndex(nextIndex);
        const row = listRef.current?.querySelector<HTMLElement>(
          `[data-instrument-index="${String(nextIndex)}"]`,
        );
        row?.scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'Enter') {
        const target = event.target as HTMLElement | null;
        if (target?.closest('button[data-row-action="true"]')) {
          return;
        }
        const focusedPreset = visiblePresets[clampedFocusedIndex];
        if (focusedPreset) {
          event.preventDefault();
          void handleSelectPreset(focusedPreset.id);
        }
      } else if (
        event.key.toLowerCase() === 's' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        document.activeElement !== searchInputRef.current
      ) {
        const focusedPreset = visiblePresets[clampedFocusedIndex];
        if (focusedPreset) {
          event.preventDefault();
          toggleFavoritePreset(focusedPreset.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    visiblePresets,
    clampedFocusedIndex,
    closeInstrumentBrowser,
    handleSelectPreset,
    toggleFavoritePreset,
  ]);

  const sidebarCategories: ReadonlyArray<{
    id: InstrumentBrowserCategoryId;
    label: string;
    isFav?: boolean;
  }> = [
    { id: 'all', label: t('modals:instrumentBrowser.categoryAll') },
    { id: 'favorites', label: t('modals:instrumentBrowser.categoryFavorites'), isFav: true },
    ...INSTRUMENT_CATEGORY_ORDER.map((catId) => ({
      id: catId,
      label: categoryLabels[catId],
    })),
  ];

  const sourceChips: ReadonlyArray<{ id: InstrumentSourceFilter; label: string }> = [
    { id: 'all', label: t('modals:instrumentBrowser.sourceAll') },
    { id: 'soundfont', label: t('modals:instrumentBrowser.sourceSoundfont') },
    { id: 'synth', label: t('modals:instrumentBrowser.sourceSynth') },
    { id: 'layered', label: t('modals:instrumentBrowser.sourceLayered') },
  ];

  const internalSynthLabel = t('modals:instrumentBrowser.internalSynthBank');
  const isLoading = loadingPresetId !== null;

  return (
    <div
      data-testid="instrument-browser-backdrop"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeInstrumentBrowser();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="instrument-browser-title"
        data-testid="instrument-browser-modal"
        className="relative z-50 flex h-[min(600px,calc(100vh-3rem))] w-[min(860px,100%)] flex-col overflow-hidden rounded-2xl border border-h-border bg-h-surface text-xs text-h-text shadow-2xl"
      >
        {/* Header + Search + Source Filters */}
        <div className="flex shrink-0 flex-col gap-2.5 border-b border-h-border bg-h-surface px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <h2
                id="instrument-browser-title"
                className="truncate text-sm font-semibold text-h-text"
              >
                {t('modals:instrumentBrowser.title')}
              </h2>
              <span className="shrink-0 rounded-full border border-h-border bg-h-elevated px-2.5 py-0.5 font-mono text-[11px] text-h-muted">
                {t('modals:instrumentBrowser.resultsCount', {
                  count: visiblePresets.length,
                })}
              </span>
            </div>
            <button
              type="button"
              onClick={closeInstrumentBrowser}
              aria-label={t('modals:instrumentBrowser.closeAria')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-h-border bg-h-elevated text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex min-w-[220px] flex-1 items-center">
              <Search
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-h-muted"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                data-testid="instrument-browser-search"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setFocusedIndex(0);
                }}
                placeholder={t('modals:instrumentBrowser.searchPlaceholder')}
                aria-label={t('modals:instrumentBrowser.searchAria')}
                className="h-8 w-full rounded-lg border border-h-border bg-h-bg pr-8 pl-8 text-xs text-h-text placeholder:text-h-muted focus:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setFocusedIndex(0);
                    searchInputRef.current?.focus();
                  }}
                  aria-label={t('modals:instrumentBrowser.clearSearchAria')}
                  className="absolute right-1.5 flex h-5 w-5 items-center justify-center rounded text-h-muted hover:text-h-text focus-visible:outline-2 focus-visible:outline-h-brand"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label={t('modals:instrumentBrowser.sourceFilterAria')}
              className="flex flex-wrap items-center gap-1"
            >
              {sourceChips.map((chip) => {
                const active = sourceFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSourceFilter(chip.id);
                      setFocusedIndex(0);
                    }}
                    className={`h-8 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                      active
                        ? 'border-transparent bg-h-brand font-semibold text-h-bg'
                        : 'border-h-border bg-h-elevated text-h-muted hover:border-h-brand hover:text-h-text'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
              <button
                type="button"
                disabled
                title={t('modals:instrumentBrowser.sourceSfzPlannedTitle')}
                className="h-8 cursor-not-allowed rounded-lg border border-dashed border-h-border bg-h-elevated/60 px-2.5 text-xs font-medium whitespace-nowrap text-h-muted opacity-55"
              >
                {t('modals:instrumentBrowser.sourceSfzPlanned')}
              </button>
            </div>
          </div>
        </div>

        {/* Split Body: Sidebar (Bank + Categories) | Instrument List */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <aside
            aria-label={t('modals:instrumentBrowser.categoriesAria')}
            className="flex w-52 shrink-0 flex-col border-r border-h-border bg-h-bg min-h-0"
          >
            <div className="shrink-0 space-y-1.5 border-b border-h-border p-2.5">
              <label
                htmlFor="instrument-browser-bank-select"
                className="block px-1 text-[10px] font-semibold tracking-wider text-h-muted uppercase"
              >
                {t('modals:instrumentBrowser.bankFilterLabel')}
              </label>
              <DropdownSelect
                id="instrument-browser-bank-select"
                ariaLabel={t('modals:instrumentBrowser.bankFilterAria')}
                value={bankFilter}
                options={bankOptions}
                onChange={(nextBank) => {
                  setBankFilter(nextBank);
                  setFocusedIndex(0);
                }}
                inModal
                triggerClassName="w-full h-8 rounded-lg border border-h-border bg-h-elevated px-2 text-xs text-h-text"
              />
            </div>

            <div className="flex-1 space-y-0.5 overflow-y-auto p-2 min-h-0">
              {sidebarCategories.map((cat) => {
                const count = categoryCounts[cat.id];
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`instrument-category-${cat.id}`}
                    aria-pressed={active}
                    onClick={() => {
                      setCategory(cat.id);
                      setFocusedIndex(0);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left font-medium transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                      active
                        ? 'border-h-brand/50 bg-h-elevated font-semibold text-h-text'
                        : 'border-transparent text-h-muted hover:bg-h-elevated/70 hover:text-h-text'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      {cat.isFav && (
                        <Star
                          className="h-3.5 w-3.5 shrink-0 fill-h-wait text-h-wait"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">{cat.label}</span>
                    </span>
                    <span className="shrink-0 rounded-full border border-h-border bg-h-surface px-1.5 py-0.5 font-mono text-[10px] text-h-muted">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right List (Single-Scroll-Owner) */}
          <div
            ref={listRef}
            aria-label={t('modals:instrumentBrowser.listAria')}
            className="flex flex-1 flex-col gap-1 overflow-y-auto p-2.5 min-w-0 min-h-0"
          >
            {visiblePresets.length === 0 ? (
              <div className="m-auto max-w-xs space-y-2 px-4 py-8 text-center">
                <p className="text-sm font-semibold text-h-text">
                  {t('modals:instrumentBrowser.emptyTitle')}
                </p>
                <p className="text-h-muted">
                  {t('modals:instrumentBrowser.emptyDescription')}
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-2 inline-flex h-8 items-center rounded-lg border border-h-border bg-h-elevated px-3 font-medium text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
                >
                  {t('modals:instrumentBrowser.resetFilters')}
                </button>
              </div>
            ) : (
              <ul className="flex flex-col gap-1">
                {visiblePresets.map((preset, index) => {
                  const isActive = preset.id === activePresetId;
                  const isLoadingThis = loadingPresetId === preset.id;
                  const isFav = favoriteIdSet.has(preset.id);
                  const isFocused = index === clampedFocusedIndex;
                  const isAuditioning = auditioningId === preset.id;
                  const badgeKind = resolvePresetSourceBadge(preset);
                  const packName = resolvePresetPackName(preset, internalSynthLabel);
                  const gmInfo =
                    preset.metadata?.gmProgram !== undefined &&
                    preset.metadata?.gmBank !== undefined
                      ? t('modals:instrumentBrowser.gmMeta', {
                          program: String(preset.metadata.gmProgram).padStart(3, '0'),
                          bank: String(preset.metadata.gmBank),
                        })
                      : t('modals:instrumentBrowser.internalDspMeta');

                  return (
                    <li
                      key={preset.id}
                      data-instrument-index={index}
                      className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-2 py-1.5 transition-colors ${
                        isActive
                          ? 'border-h-brand/60 bg-h-elevated'
                          : isFocused
                            ? 'border-h-border bg-h-elevated/80'
                            : 'border-transparent hover:border-h-border hover:bg-h-elevated/60'
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`instrument-row-${preset.id}`}
                        aria-pressed={isActive}
                        onClick={() => {
                          setFocusedIndex(index);
                          void handleSelectPreset(preset.id);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-0.5 py-0.5 text-left focus-visible:outline-2 focus-visible:outline-h-brand"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] ${
                            isLoadingThis
                              ? 'border-h-brand bg-h-bg text-h-brand'
                              : isActive
                                ? 'border-transparent bg-h-success text-h-bg'
                                : 'border-h-border bg-h-bg text-h-muted'
                          }`}
                        >
                          {isLoadingThis ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : isActive ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : null}
                        </span>

                        <span className="min-w-0 flex-1">
                          <span
                            className="block truncate font-semibold text-h-text"
                            title={preset.name}
                          >
                            {preset.name}
                          </span>
                          <span className="block truncate text-[11px] text-h-muted">
                            {packName} · <span className="font-mono">{gmInfo}</span>
                          </span>
                        </span>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <SourceBadge kind={badgeKind} />
                        <button
                          type="button"
                          data-row-action="true"
                          onClick={() => {
                            void handleAudition(preset.id);
                          }}
                          disabled={isLoading}
                          title={t('modals:instrumentBrowser.auditionTitle')}
                          aria-label={t('modals:instrumentBrowser.auditionAria', {
                            name: preset.name,
                          })}
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-h-brand disabled:opacity-45 ${
                            isAuditioning
                              ? 'border-transparent bg-h-brand text-h-bg'
                              : 'border-h-border bg-h-bg text-h-muted hover:border-h-brand hover:text-h-text'
                          }`}
                        >
                          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          data-row-action="true"
                          aria-pressed={isFav}
                          onClick={() => {
                            toggleFavoritePreset(preset.id);
                          }}
                          aria-label={
                            isFav
                              ? t('modals:instrumentBrowser.removeFavoriteAria', {
                                  name: preset.name,
                                })
                              : t('modals:instrumentBrowser.addFavoriteAria', {
                                  name: preset.name,
                                })
                          }
                          className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
                            isFav
                              ? 'border-h-wait/50 bg-h-bg text-h-wait'
                              : 'border-h-border bg-h-bg text-h-muted hover:border-h-brand hover:text-h-text'
                          }`}
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-h-border bg-h-bg px-4 py-2 text-[11px] text-h-muted">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {isLoading ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 font-medium text-h-brand"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {loadingBankName
                  ? t('modals:instrumentBrowser.loadingBankStatus', {
                      bank: loadingBankName,
                    })
                  : t('modals:instrumentBrowser.loadingPresetStatus')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-h-success">
                <span className="h-2 w-2 rounded-full bg-h-success" />
                {t('modals:instrumentBrowser.midiLiveReady')}
              </span>
            )}
            <span className="hidden sm:inline font-mono">
              {t('modals:instrumentBrowser.keyboardHints')}
            </span>
          </div>

          <button
            type="button"
            onClick={() => openSettings('audio')}
            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-text hover:border-h-brand focus-visible:outline-2 focus-visible:outline-h-brand"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
            {t('modals:instrumentBrowser.manageBanks')}
          </button>
        </div>
      </div>
    </div>
  );
}
