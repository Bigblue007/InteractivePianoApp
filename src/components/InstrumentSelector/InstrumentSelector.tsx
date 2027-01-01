import {
  Check,
  ChevronDown,
  Loader2,
  Search,
  Settings,
  Star,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { audioRuntime } from '../../services/audio/AudioRuntime';
import { returnFocusToStage, stageFocusGuard } from '../../services/input/stageFocusGuard';
import { useAppSettingsStore } from '../../stores/useAppSettingsStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { logger } from '../../utils/logger';
import { resolvePresetSourceBadge } from '../InstrumentBrowser/instrumentFilter';
import { SourceBadge } from '../InstrumentBrowser/SourceBadge';

const POPOVER_WIDTH_PX = 310;

interface PopoverPosition {
  top: number;
  left: number;
}

export function InstrumentSelector() {
  const { t } = useTranslation('hud');
  const presets = useAudioStore((state) => state.presets);
  const activePresetId = useAudioStore((state) => state.activePresetId);
  const loadingPresetId = useAudioStore((state) => state.loadingPresetId);
  const loadingBankName = useAudioStore((state) => state.loadingBankName);
  const audioInitialized = useAudioStore((state) => state.initialized);
  const favoritePresetIds = useAudioStore((state) => state.favoritePresetIds);
  const recentPresetIds = useAudioStore((state) => state.recentPresetIds);
  const toggleFavoritePreset = useAudioStore((state) => state.toggleFavoritePreset);
  const error = useAudioStore((state) => state.error);

  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const presetById = useMemo(
    () => new Map(presets.map((preset) => [preset.id, preset] as const)),
    [presets],
  );

  const activePreset = presetById.get(activePresetId) ?? presets[0];

  const favoritePresets = useMemo(
    () =>
      favoritePresetIds
        .map((id) => presetById.get(id))
        .filter((preset): preset is NonNullable<typeof preset> => preset !== undefined),
    [favoritePresetIds, presetById],
  );

  const recentPresets = useMemo(
    () =>
      recentPresetIds
        .map((id) => presetById.get(id))
        .filter((preset): preset is NonNullable<typeof preset> => preset !== undefined)
        .slice(0, 5),
    [recentPresetIds, presetById],
  );

  const closePopover = useCallback((returnToStage = false) => {
    setOpen(false);
    if (returnToStage) {
      queueMicrotask(() => {
        returnFocusToStage();
        stageFocusGuard.refresh();
      });
    }
  }, []);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) {
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - POPOVER_WIDTH_PX - 8);
    const clampedLeft = Math.max(8, Math.min(rect.left, maxLeft));
    setPosition({
      top: rect.bottom + 6,
      left: clampedLeft,
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    updatePosition();
    stageFocusGuard.refresh();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      stageFocusGuard.refresh();
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (triggerRef.current?.contains(target) || popoverRef.current?.contains(target))
      ) {
        return;
      }
      closePopover(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closePopover(true);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, closePopover]);

  if (!activePreset) {
    return null;
  }

  const handleSelect = async (presetId: string) => {
    closePopover(true);
    try {
      await audioRuntime.loadPreset(presetId);
    } catch (err) {
      logger.error('InstrumentSelector', 'Failed to load preset', err);
    }
  };

  const handleOpenBrowser = () => {
    closePopover(false);
    useAppSettingsStore.getState().openInstrumentBrowser();
  };

  const handleManageBanks = () => {
    closePopover(false);
    useAppSettingsStore.getState().openSettings('audio');
  };

  const isLoading = loadingPresetId !== null;
  const activeBadge = resolvePresetSourceBadge(activePreset);
  const triggerTitle = error
    ? t('instrument.errorTitle', { error })
    : isLoading && loadingBankName
      ? t('instrument.loadingBank', { bank: loadingBankName })
      : t('instrument.selectTitle');

  const renderQuickRow = (preset: typeof activePreset) => {
    const isActive = preset.id === activePresetId;
    const isFav = favoritePresetIds.includes(preset.id);
    const badge = resolvePresetSourceBadge(preset);
    return (
      <div
        key={preset.id}
        className={`flex min-w-0 items-center gap-1 rounded-lg border transition-colors ${
          isActive
            ? 'border-h-brand/50 bg-h-elevated'
            : 'border-transparent hover:border-h-border hover:bg-h-elevated/70'
        }`}
      >
        <button
          type="button"
          aria-current={isActive ? 'true' : undefined}
          onClick={() => {
            void handleSelect(preset.id);
          }}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-h-brand"
        >
          <span className="flex min-w-0 items-center gap-2">
            <SourceBadge kind={badge} />
            <span className="truncate font-medium text-h-text" title={preset.name}>
              {preset.name}
            </span>
          </span>
          {isActive && audioInitialized && (
            <Check className="h-3.5 w-3.5 shrink-0 text-h-success" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={() => toggleFavoritePreset(preset.id)}
          aria-label={t('instrument.toggleFavoriteAria')}
          aria-pressed={isFav}
          className={`mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-h-bg focus-visible:outline-2 focus-visible:outline-h-brand ${
            isFav ? 'text-h-wait' : 'text-h-muted hover:text-h-text'
          }`}
        >
          <Star
            className={`h-3 w-3 ${isFav ? 'fill-current' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>
    );
  };

  return (
    <div className="flex min-w-0 items-center">
      <button
        ref={triggerRef}
        id="instrument-select"
        type="button"
        aria-label={t('instrument.ariaLabel')}
        aria-haspopup="true"
        aria-expanded={open}
        title={triggerTitle}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex h-8 max-w-[205px] min-w-0 items-center gap-1.5 rounded-lg border bg-h-elevated px-2 text-xs text-h-text transition-colors focus-visible:outline-2 focus-visible:outline-h-brand ${
          error
            ? 'border-h-danger'
            : open
              ? 'border-h-brand'
              : 'border-h-border hover:border-h-brand'
        }`}
      >
        {isLoading ? (
          <Loader2
            className="h-3.5 w-3.5 shrink-0 animate-spin text-h-brand"
            aria-hidden="true"
          />
        ) : (
          <SourceBadge kind={activeBadge} />
        )}
        <span className="truncate font-medium">
          {isLoading ? t('instrument.loadingShort') : activePreset.name}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-h-muted transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        position !== null &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="region"
            data-menu-open="true"
            data-testid="instrument-quick-popover"
            aria-label={t('instrument.popoverAria')}
            style={{ top: `${String(position.top)}px`, left: `${String(position.left)}px` }}
            className="fixed z-50 flex w-[310px] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-h-border bg-h-surface text-xs text-h-text shadow-2xl"
          >
            {/* Favorites */}
            <div className="border-b border-h-border p-2">
              <div className="flex items-center justify-between px-1.5 pb-1.5 text-[10px] font-semibold tracking-wider text-h-muted uppercase">
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3 w-3 fill-h-wait text-h-wait" aria-hidden="true" />
                  {t('instrument.favoritesHeading')}
                </span>
                <span className="font-mono">{favoritePresets.length}</span>
              </div>
              {favoritePresets.length === 0 ? (
                <p className="px-1.5 py-2 text-[11px] text-h-muted">
                  {t('instrument.favoritesEmpty')}
                </p>
              ) : (
                <div className="max-h-44 space-y-0.5 overflow-y-auto">
                  {favoritePresets.map((preset) => renderQuickRow(preset))}
                </div>
              )}
            </div>

            {/* Recently used */}
            {recentPresets.length > 0 && (
              <div className="border-b border-h-border p-2">
                <div className="flex items-center justify-between px-1.5 pb-1.5 text-[10px] font-semibold tracking-wider text-h-muted uppercase">
                  <span>{t('instrument.recentHeading')}</span>
                  <span className="font-mono">{recentPresets.length}</span>
                </div>
                <div className="max-h-36 space-y-0.5 overflow-y-auto">
                  {recentPresets.map((preset) => renderQuickRow(preset))}
                </div>
              </div>
            )}

            {/* Footer actions */}
            <div className="flex flex-col gap-1.5 bg-h-bg p-2">
              <button
                type="button"
                data-testid="open-instrument-browser-button"
                onClick={handleOpenBrowser}
                className="flex h-8 w-full items-center justify-between gap-2 rounded-lg bg-h-brand px-2.5 font-semibold text-h-bg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-h-brand"
              >
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                  <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {t('instrument.browseAll', { count: presets.length })}
                  </span>
                </span>
                <span className="shrink-0 rounded border border-h-bg/40 px-1.5 py-0.5 font-mono text-[10px]">
                  Ctrl+K
                </span>
              </button>

              <button
                type="button"
                onClick={handleManageBanks}
                className="flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-h-border bg-h-elevated px-2.5 font-medium text-h-muted transition-colors hover:border-h-brand hover:text-h-text focus-visible:outline-2 focus-visible:outline-h-brand"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('instrument.manageBanks')}</span>
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
