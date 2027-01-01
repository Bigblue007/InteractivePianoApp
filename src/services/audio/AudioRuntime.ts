import {
  DEFAULT_PRESET_ID,
  getDefaultSoundPresetById,
} from '../../config/defaultSoundPresets';
import {
  DEFAULT_MASTER_VOLUME,
  getEffectiveMasterVolume,
  parseMasterVolume,
  useAudioStore,
} from '../../stores/useAudioStore';
import {
  selectAutoConnectTarget,
  useMIDIStore,
} from '../../stores/useMIDIStore';
import { usePianoStore } from '../../stores/usePianoStore';
import {
  usePracticeStore,
  type RecordingStatus,
  type StageMode,
} from '../../stores/usePracticeStore';
import { useVisualStore } from '../../stores/useVisualStore';
import { logger } from '../../utils/logger';
import {
  QwertyMapper,
  loadStoredQwertyMappingConfig,
  parseQwertyMappingConfig,
  saveQwertyMappingConfig,
  type QwertyMappingConfig,
} from '../input/qwertyMapper';
import { NativeMidiProvider } from '../midi/NativeMidiProvider';
import { WebMidiProvider } from '../midi/WebMidiProvider';
import type { MidiDeviceInfo, MidiEvent, MidiProvider } from '../midi/ports/MidiProvider';
import {
  createMidiSessionRecorder,
  type AutoRecordMidiSessionRecorder,
} from '../practice/midiRecorder';
import {
  PlaybackEngine,
  type PlaybackStateSnapshot,
} from '../practice/playbackEngine';
import type {
  NoteSequence,
  PracticeHandFilter,
} from '../practice/schemas/noteSequence.schema';
import {
  pianoSceneBridge,
  type PianoSceneBridgeImpl,
} from '../visual/pianoSceneBridge';
import type { KeyboardRangePreset } from '../visual/schemas/visualConfig.schema';
import { AudioContextManager } from './AudioContextManager';
import { NativeAudioEngine } from './NativeAudioEngine';
import type { AudioEngine, AudioLatencyStats, PedalType } from './ports/AudioEngine';
import {
  NativeAudioAvailabilitySchema,
  NativeAudioConfigSchema,
  parseNativeAudioDevices,
  type NativeAudioAvailability,
  type NativeAudioConfig,
  type NativeAudioDeviceInfo,
} from './schemas/nativeAudio.schema';
import type { DspFxChainConfig } from './schemas/soundPreset.schema';
import { CachedSoundBankLoader } from './soundBankLoader';
import { SpessaSynthAudioEngine } from './SpessaSynthAudioEngine';

const HUD_SYNC_INTERVAL_MS = 66;
const MAX_PLAYBACK_FRAME_DELTA_SEC = 0.05;

function clampMidiVelocity(velocity: number): number {
  if (!Number.isFinite(velocity)) {
    return 100;
  }
  return Math.max(1, Math.min(127, Math.round(velocity)));
}

function clampControlValue(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(127, Math.round(value)));
}

function extractPendingWaitNotes(snapshot: PlaybackStateSnapshot): readonly number[] {
  const waitTarget = snapshot.waitTarget;
  if (!waitTarget) {
    return [];
  }
  const unique = new Set<number>();
  for (const note of waitTarget.notes) {
    if (!note.matched) {
      unique.add(note.requiredMidi);
    }
  }
  return Array.from(unique).sort((left, right) => left - right);
}

export interface InitializeMidiOptions {
  silent?: boolean;
}

class AudioRuntime {
  private audioEngine: AudioEngine | null = null;
  private readonly soundBankLoader = new CachedSoundBankLoader();
  private midiProvider: MidiProvider | null = null;
  private initAudioPromise: Promise<boolean> | null = null;
  private initMidiPromise: Promise<void> | null = null;
  private midiInitialized = false;
  private midiManuallyDisconnected = false;
  private midiUnsubscribers: Array<() => void> = [];

  private readonly sceneBridge: PianoSceneBridgeImpl = pianoSceneBridge;
  private readonly qwertyMapper: QwertyMapper = new QwertyMapper(
    loadStoredQwertyMappingConfig(),
  );
  private readonly midiRecorder: AutoRecordMidiSessionRecorder = createMidiSessionRecorder({
    autoRecord: true,
  });
  private playbackEngine: PlaybackEngine;
  private playbackRafId: number | null = null;
  private lastPlaybackTickMs: number | null = null;
  private lastHudSyncMs = 0;
  private lastRecorderNowMs = 0;
  private qwertyUnsubscribe: (() => void) | null = null;
  private domKeyDownHandler: ((event: KeyboardEvent) => void) | null = null;
  private domKeyUpHandler: ((event: KeyboardEvent) => void) | null = null;
  private domBlurHandler: (() => void) | null = null;
  private renderStatsUnsubscribe: (() => void) | null = null;
  private scoreStepHandler: ((midi: number) => void) | null = null;

  constructor() {
    this.playbackEngine = this.createPlaybackEngine(
      useVisualStore.getState().visualConfig.keyboardRange,
    );
    usePracticeStore.getState().setQwertyConfig(this.qwertyMapper.getConfig());
    this.renderStatsUnsubscribe = this.sceneBridge.onRenderStats((stats) => {
      useVisualStore.getState().setRenderStats(stats);
    });
  }

  getAudioEngine(): AudioEngine {
    if (!this.audioEngine || this.audioEngine.getState() === 'disposed') {
      this.audioEngine = new SpessaSynthAudioEngine({
        soundBankLoader: this.soundBankLoader,
      });
    }
    return this.audioEngine;
  }

  getMidiProvider(): MidiProvider {
    if (!this.midiProvider) {
      this.midiProvider = new WebMidiProvider();
    }
    return this.midiProvider;
  }

  isMidiSupported(): boolean {
    if (this.midiProvider) {
      return this.midiProvider.isSupported();
    }
    const hasNativeBridge =
      typeof window !== 'undefined' && Boolean(window.electronAPI?.audioNative);
    const hasWebMidi =
      typeof navigator !== 'undefined' &&
      typeof navigator.requestMIDIAccess === 'function';
    return hasNativeBridge || hasWebMidi;
  }

  async probeNativeAudioAvailability(): Promise<NativeAudioAvailability> {
    const api = typeof window !== 'undefined' ? window.electronAPI?.audioNative : undefined;
    if (!api) {
      const unavailable: NativeAudioAvailability = {
        available: false,
        reason: 'Electron native audio bridge is not available in browser mode',
        platform: 'web',
      };
      useAudioStore.getState().setNativeAvailability(unavailable);
      return unavailable;
    }
    try {
      const raw = await api.isAvailable();
      const parsed = NativeAudioAvailabilitySchema.parse(raw);
      useAudioStore.getState().setNativeAvailability(parsed);
      return parsed;
    } catch (error) {
      const fallback: NativeAudioAvailability = {
        available: false,
        reason: error instanceof Error ? error.message : String(error),
        platform: window.electronAPI?.platform ?? 'unknown',
      };
      useAudioStore.getState().setNativeAvailability(fallback);
      return fallback;
    }
  }

  async refreshNativeAudioDevices(): Promise<NativeAudioDeviceInfo[]> {
    const api = typeof window !== 'undefined' ? window.electronAPI?.audioNative : undefined;
    if (!api) {
      useAudioStore.getState().setNativeOutputDevices([]);
      return [];
    }
    const availability =
      useAudioStore.getState().nativeAvailability ?? (await this.probeNativeAudioAvailability());
    if (!availability.available) {
      useAudioStore.getState().setNativeOutputDevices([]);
      return [];
    }
    try {
      const raw = await api.listOutputDevices();
      const devices = parseNativeAudioDevices(raw);
      useAudioStore.getState().setNativeOutputDevices(devices);
      return devices;
    } catch (error) {
      logger.warn('AudioRuntime', 'Failed to enumerate native audio output devices', error);
      return [];
    }
  }

  private createEngineForBackend(
    backend: 'webaudio-spessasynth' | 'native-napi-rs',
    nativeConfig: NativeAudioConfig,
  ): AudioEngine {
    if (backend === 'native-napi-rs') {
      return new NativeAudioEngine({
        config: nativeConfig,
        onTelemetryUpdate: (stats) => {
          useAudioStore.getState().setLatencyStats(stats);
        },
      });
    }
    return new SpessaSynthAudioEngine({
      soundBankLoader: this.soundBankLoader,
    });
  }

  private async initializeSelectedEngine(
    preferredConfig: NativeAudioConfig,
  ): Promise<AudioEngine> {
    const store = useAudioStore.getState();

    if (preferredConfig.backend === 'native-napi-rs') {
      const availability = await this.probeNativeAudioAvailability();
      if (availability.available) {
        const nativeEngine = this.createEngineForBackend('native-napi-rs', preferredConfig);
        try {
          await nativeEngine.initialize();
          this.audioEngine = nativeEngine;
          store.setActiveBackend('native-napi-rs');
          store.setNativeFallbackReason(null);
          void this.refreshNativeAudioDevices();
          return nativeEngine;
        } catch (error) {
          nativeEngine.dispose();
          const reason =
            error instanceof Error ? error.message : 'Native audio backend failed to start';
          logger.warn(
            'AudioRuntime',
            `Native low-latency audio failed (${reason}), falling back to WebAudio`,
          );
          store.setNativeFallbackReason(reason);
        }
      } else {
        store.setNativeFallbackReason(availability.reason);
      }
    } else {
      store.setNativeFallbackReason(null);
    }

    const webEngine = this.createEngineForBackend('webaudio-spessasynth', preferredConfig);
    await webEngine.initialize();
    this.audioEngine = webEngine;
    store.setActiveBackend('webaudio-spessasynth');
    return webEngine;
  }

  getSceneBridge(): PianoSceneBridgeImpl {
    return this.sceneBridge;
  }

  getPlaybackEngine(): PlaybackEngine {
    return this.playbackEngine;
  }

  getMidiRecorder(): AutoRecordMidiSessionRecorder {
    return this.midiRecorder;
  }

  async initializeAudio(presetId?: string): Promise<boolean> {
    if (this.initAudioPromise) {
      return this.initAudioPromise;
    }

    const audioStore = useAudioStore.getState();
    const targetPresetId = presetId ?? audioStore.activePresetId ?? DEFAULT_PRESET_ID;

    this.initAudioPromise = (async () => {
      try {
        audioStore.setError(null);
        audioStore.setLoadingPreset(targetPresetId);

        let engine: AudioEngine;
        if (this.audioEngine && this.audioEngine.getState() === 'ready') {
          engine = this.audioEngine;
        } else {
          engine = await this.initializeSelectedEngine(audioStore.nativeConfig);
        }

        engine.setMasterVolume(
          getEffectiveMasterVolume(audioStore.masterVolume, audioStore.muted),
        );

        const preset =
          audioStore.presets.find((item) => item.id === targetPresetId) ??
          getDefaultSoundPresetById(targetPresetId) ??
          audioStore.presets[0];

        if (!preset) {
          throw new Error(`Preset "${targetPresetId}" nebyl nalezen`);
        }

        await engine.loadPreset(preset);

        const nextStore = useAudioStore.getState();
        nextStore.setActivePreset(preset.id);
        nextStore.setInitialized(true);
        nextStore.setLoadingPreset(null);
        nextStore.setLatencyStats(engine.getLatencyStats());

        // If native backend started and MIDI was previously initialized on WebMIDI, upgrade MIDI provider to midir.
        if (
          engine.backendId === 'native-napi-rs' &&
          this.midiInitialized &&
          this.midiProvider?.backendId !== 'native-midir'
        ) {
          void this.rebindMidiProviderForBackend('native-napi-rs');
        }
        return true;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Nepodařilo se inicializovat audio';
        logger.error('AudioRuntime', 'Inicializace audia selhala', error);
        const nextStore = useAudioStore.getState();
        nextStore.setError(message);
        nextStore.setLoadingPreset(null);
        nextStore.setInitialized(false);
        return false;
      } finally {
        this.initAudioPromise = null;
      }
    })();

    return this.initAudioPromise;
  }

  async loadPreset(presetId: string): Promise<void> {
    const audioStore = useAudioStore.getState();
    const preset =
      audioStore.presets.find((item) => item.id === presetId) ??
      getDefaultSoundPresetById(presetId);

    if (!preset) {
      const error = new Error(`Preset "${presetId}" nebyl nalezen`);
      audioStore.setError(error.message);
      throw error;
    }

    audioStore.setActivePreset(preset.id);
    audioStore.setError(null);

    if (!audioStore.initialized) {
      return;
    }

    audioStore.setLoadingPreset(preset.id);
    try {
      const engine = this.getAudioEngine();
      if (engine.getState() !== 'ready') {
        await engine.initialize();
      }
      await engine.loadPreset(preset);
      const nextStore = useAudioStore.getState();
      nextStore.setLoadingPreset(null);
      nextStore.setLatencyStats(engine.getLatencyStats());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Nepodařilo se načíst preset';
      logger.error('AudioRuntime', `Chyba při načítání presetu ${presetId}`, error);
      const nextStore = useAudioStore.getState();
      nextStore.setError(message);
      nextStore.setLoadingPreset(null);
      throw error;
    }
  }

  async handleSamplePackUninstalled(
    relativePath: string,
    removedPresetIds: readonly string[],
  ): Promise<void> {
    this.soundBankLoader.evictCacheEntry('userData', relativePath);

    const audioStore = useAudioStore.getState();
    if (!removedPresetIds.includes(audioStore.activePresetId)) {
      return;
    }

    try {
      await this.loadPreset(DEFAULT_PRESET_ID);
    } catch (error) {
      logger.error(
        'AudioRuntime',
        'Nepodařilo se bezpečně přepnout na výchozí preset po odinstalaci zvukového banku',
        error,
      );
    }
  }

  updateActiveFx(fx: DspFxChainConfig): void {
    const engine = this.audioEngine;
    if (!engine || engine.getState() !== 'ready') {
      return;
    }
    try {
      engine.updateFx(fx);
    } catch (error) {
      logger.error('AudioRuntime', 'Aktualizace DSP FX řetězce selhala', error);
    }
  }

  setMasterVolume(volume: number): void {
    const validated = parseMasterVolume(volume);
    const store = useAudioStore.getState();
    store.setMasterVolume(validated);
    if (validated > 0 && store.muted) {
      store.setMuted(false);
    }
    this.syncEngineMasterVolume();
  }

  setMuted(muted: boolean): void {
    const store = useAudioStore.getState();
    if (!muted && store.masterVolume === 0) {
      store.setMasterVolume(DEFAULT_MASTER_VOLUME);
    }
    store.setMuted(muted);
    this.syncEngineMasterVolume();
  }

  toggleMute(): void {
    const store = useAudioStore.getState();
    const isEffectivelyMuted = store.muted || store.masterVolume === 0;
    this.setMuted(!isEffectivelyMuted);
  }

  resetAudioOutputPreferences(): void {
    useAudioStore.getState().resetOutputPreferences();
    this.syncEngineMasterVolume();
  }

  private syncEngineMasterVolume(): void {
    const engine = this.audioEngine;
    if (!engine || engine.getState() === 'disposed') {
      return;
    }
    const { masterVolume, muted } = useAudioStore.getState();
    try {
      engine.setMasterVolume(getEffectiveMasterVolume(masterVolume, muted));
    } catch (error) {
      logger.error('AudioRuntime', 'Aktualizace master volume selhala', error);
    }
  }

  async updateNativeAudioConfig(patch: Partial<NativeAudioConfig>): Promise<void> {
    const store = useAudioStore.getState();
    const nextConfig = NativeAudioConfigSchema.parse({
      ...store.nativeConfig,
      ...patch,
    });
    store.setNativeConfig(nextConfig);

    if (!store.initialized) {
      return;
    }

    store.setSwitchingBackend(true);
    store.setError(null);
    try {
      const currentEngine = this.audioEngine;
      const activePreset =
        store.presets.find((item) => item.id === store.activePresetId) ??
        getDefaultSoundPresetById(store.activePresetId) ??
        store.presets[0];

      if (
        nextConfig.backend === 'native-napi-rs' &&
        currentEngine instanceof NativeAudioEngine &&
        currentEngine.getState() === 'ready'
      ) {
        try {
          await currentEngine.reconfigure(nextConfig);
          store.setNativeFallbackReason(null);
          store.setLatencyStats(currentEngine.getLatencyStats());
          return;
        } catch (error) {
          const reason =
            error instanceof Error ? error.message : 'Failed to apply native audio settings';
          store.setError(reason);
          throw error;
        }
      }

      if (currentEngine) {
        currentEngine.dispose();
        this.audioEngine = null;
      }

      const nextEngine = await this.initializeSelectedEngine(nextConfig);
      nextEngine.setMasterVolume(
        getEffectiveMasterVolume(store.masterVolume, store.muted),
      );
      if (activePreset) {
        await nextEngine.loadPreset(activePreset);
      }
      const updatedStore = useAudioStore.getState();
      updatedStore.setLatencyStats(nextEngine.getLatencyStats());

      if (this.midiInitialized) {
        await this.rebindMidiProviderForBackend(nextEngine.backendId);
      }
    } finally {
      useAudioStore.getState().setSwitchingBackend(false);
    }
  }

  playTestTone(): void {
    const engine = this.audioEngine;
    if (!engine || engine.getState() !== 'ready') {
      return;
    }
    if (engine instanceof NativeAudioEngine) {
      engine.playTestTone();
      return;
    }
    // Brief A4 preview tone on WebAudio backend
    engine.noteOn(69, 88);
    setTimeout(() => {
      if (this.audioEngine === engine && engine.getState() === 'ready') {
        engine.noteOff(69);
      }
    }, 450);
  }

  refreshLatencyStats(): AudioLatencyStats | null {
    if (!this.audioEngine || this.audioEngine.getState() === 'disposed') {
      return null;
    }
    if (this.audioEngine instanceof NativeAudioEngine) {
      void this.audioEngine
        .refreshTelemetryAsync()
        .then((fresh) => {
          useAudioStore.getState().setLatencyStats(fresh);
        })
        .catch((error) => {
          logger.debug('AudioRuntime', 'Async native telemetry refresh failed', error);
        });
    }
    const stats = this.audioEngine.getLatencyStats();
    useAudioStore.getState().setLatencyStats(stats);
    return stats;
  }

  resetLatencyStats(): void {
    if (!this.audioEngine || this.audioEngine.getState() === 'disposed') {
      return;
    }
    this.audioEngine.resetLatencyStats();
    useAudioStore.getState().setLatencyStats(this.audioEngine.getLatencyStats());
  }

  private applyAutoConnectIfEligible(
    devices: readonly MidiDeviceInfo[],
    provider: MidiProvider,
  ): void {
    const store = useMIDIStore.getState();
    const target = selectAutoConnectTarget(
      devices,
      store.selectedInputId,
      {
        autoConnect: store.autoConnect,
        preferredDeviceName: store.preferredDeviceName,
      },
      this.midiManuallyDisconnected,
    );
    if (!target) {
      return;
    }
    provider.selectInput(target.id);
    store.selectInput(target.id);
    if (store.preferredDeviceName === null) {
      store.setPreferredDeviceName(target.name);
    }
    logger.info(
      'AudioRuntime',
      `Auto-connected MIDI input: ${target.name} (${provider.backendId})`,
    );
  }

  private async rebindMidiProviderForBackend(
    backendId: 'webaudio-spessasynth' | 'native-napi-rs',
  ): Promise<void> {
    const storeBefore = useMIDIStore.getState();
    const previousSelectedId = storeBefore.selectedInputId;
    const previousSelectedName =
      storeBefore.inputs.find((device) => device.id === previousSelectedId)?.name ?? null;

    this.cleanupMidiListeners();
    if (this.midiProvider) {
      this.midiProvider.dispose();
      this.midiProvider = null;
    }
    this.midiInitialized = false;
    this.initMidiPromise = null;
    storeBefore.selectInput(null);

    if (backendId === 'native-napi-rs') {
      const nativeProvider = new NativeMidiProvider();
      if (nativeProvider.isSupported()) {
        this.midiProvider = nativeProvider;
      }
    }
    if (!this.midiProvider) {
      this.midiProvider = new WebMidiProvider();
    }

    await this.initializeMidi({ silent: true });
    if (previousSelectedName && !useMIDIStore.getState().selectedInputId) {
      const matching = this.midiProvider
        .getInputs()
        .find((device) => device.name === previousSelectedName && device.state === 'connected');
      if (matching) {
        this.selectMidiInput(matching.id);
      }
    }
  }

  async initializeMidi(options: InitializeMidiOptions = {}): Promise<void> {
    const silent = options.silent ?? false;
    if (this.initMidiPromise) {
      return this.initMidiPromise;
    }

    this.initMidiPromise = (async () => {
      const midiStore = useMIDIStore.getState();

      // Prefer native midir when native audio addon is available and selected
      if (!this.midiProvider) {
        const audioStore = useAudioStore.getState();
        const wantNative = audioStore.nativeConfig.backend === 'native-napi-rs';
        if (wantNative) {
          const availability =
            audioStore.nativeAvailability ?? (await this.probeNativeAudioAvailability());
          if (availability.available) {
            const candidate = new NativeMidiProvider();
            if (candidate.isSupported()) {
              this.midiProvider = candidate;
            }
          }
        }
      }

      const provider = this.getMidiProvider();

      if (!provider.isSupported()) {
        midiStore.setAvailable(false);
        if (!silent) {
          midiStore.setError('Web MIDI API není v tomto prostředí dostupné.');
        }
        return;
      }

      midiStore.setAvailable(true);
      midiStore.setError(null);

      if (!this.midiInitialized) {
        this.cleanupMidiListeners();

        const unsubDevices = provider.onDevicesChange((devices: MidiDeviceInfo[]) => {
          const store = useMIDIStore.getState();
          store.setInputs(devices);

          const activeSelectedId = store.selectedInputId;
          if (activeSelectedId) {
            const activeDevice = devices.find((device) => device.id === activeSelectedId);
            if (!activeDevice || activeDevice.state === 'disconnected') {
              logger.info(
                'AudioRuntime',
                `MIDI input disconnected: ${activeDevice?.name ?? activeSelectedId}`,
              );
              store.selectInput(null);
              provider.selectInput(null);
            }
          }

          const hasAnyConnected = devices.some((device) => device.state === 'connected');
          if (!hasAnyConnected) {
            this.midiManuallyDisconnected = false;
          }

          this.applyAutoConnectIfEligible(devices, provider);
        });

        const unsubEvents =
          provider instanceof NativeMidiProvider
            ? provider.onEventWithMeta((event: MidiEvent, alreadyRoutedToAudio: boolean) => {
                this.routeInputEvent(event, alreadyRoutedToAudio);
              })
            : provider.onEvent((event: MidiEvent) => {
                this.routeInputEvent(event, false);
              });

        this.midiUnsubscribers.push(unsubDevices, unsubEvents);
        this.midiInitialized = true;
      }

      try {
        await provider.initialize();
        const inputs = provider.getInputs();
        const store = useMIDIStore.getState();
        store.setInputs(inputs);
        store.setInitialized(true);
        this.applyAutoConnectIfEligible(inputs, provider);
      } catch (error) {
        if (silent) {
          logger.debug('AudioRuntime', 'Silent startup MIDI initialization skipped', error);
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Nepodařilo se připojit k MIDI';
        logger.error('AudioRuntime', 'Inicializace MIDI selhala', error);
        useMIDIStore.getState().setError(message);
        throw error;
      }
    })();

    try {
      await this.initMidiPromise;
    } finally {
      this.initMidiPromise = null;
    }
  }

  selectMidiInput(deviceId: string | null): void {
    const provider = this.getMidiProvider();
    provider.selectInput(deviceId);

    const store = useMIDIStore.getState();
    store.selectInput(deviceId);

    if (deviceId === null) {
      this.midiManuallyDisconnected = true;
      return;
    }

    this.midiManuallyDisconnected = false;
    const selectedDevice =
      provider.getInputs().find((device) => device.id === deviceId) ??
      store.inputs.find((device) => device.id === deviceId);
    if (selectedDevice) {
      store.setPreferredDeviceName(selectedDevice.name);
    }
  }

  setMidiAutoConnect(enabled: boolean): void {
    useMIDIStore.getState().setAutoConnect(enabled);
    if (enabled) {
      this.midiManuallyDisconnected = false;
      if (this.midiProvider && this.midiInitialized) {
        this.applyAutoConnectIfEligible(this.midiProvider.getInputs(), this.midiProvider);
      }
    }
  }

  handleUserNoteOn(
    midi: number,
    velocity = 100,
    timestampMs?: number,
    skipAudioEngine = false,
  ): void {
    const clampedVelocity = clampMidiVelocity(velocity);
    const nowMs = timestampMs ?? performance.now();
    const engine = this.audioEngine;

    if (!skipAudioEngine && engine && engine.getState() === 'ready') {
      try {
        engine.noteOn(midi, clampedVelocity, nowMs);
      } catch (error) {
        logger.error('AudioRuntime', `noteOn(${String(midi)}) selhal`, error);
        return;
      }
    }

    const mode = usePracticeStore.getState().mode;
    this.sceneBridge.noteOn(midi, clampedVelocity, nowMs, mode === 'free');

    if (mode === 'free') {
      this.midiRecorder.recordNoteOn(midi, clampedVelocity, this.getMonotonicRecorderNowMs());
      this.syncRecordingStore();
    } else if (this.playbackEngine.isWaitMode()) {
      const result = this.playbackEngine.handleUserNoteOn(midi);
      if (result.matched || result.waitCompleted) {
        this.syncPlaybackToBridgeAndStore(true);
      }
    }

    if (this.scoreStepHandler) {
      this.scoreStepHandler(midi);
    }

    usePianoStore.getState().setNoteVisual(midi, true);
  }

  handleUserNoteOff(midi: number, timestampMs?: number, skipAudioEngine = false): void {
    const nowMs = timestampMs ?? performance.now();
    const engine = this.audioEngine;

    if (!skipAudioEngine && engine && engine.getState() === 'ready') {
      try {
        engine.noteOff(midi, nowMs);
      } catch (error) {
        logger.error('AudioRuntime', `noteOff(${String(midi)}) selhal`, error);
      }
    }

    this.sceneBridge.noteOff(midi, nowMs);

    if (usePracticeStore.getState().mode === 'free' && this.midiRecorder.isRecording()) {
      this.midiRecorder.recordNoteOff(midi, this.getMonotonicRecorderNowMs());
      this.syncRecordingStore();
    }

    usePianoStore.getState().setNoteVisual(midi, false);
  }

  handleUserPedal(pedal: PedalType, value: number, skipAudioEngine = false): void {
    const clampedValue = clampControlValue(value);
    const engine = this.audioEngine;

    if (!skipAudioEngine && engine && engine.getState() === 'ready') {
      try {
        engine.setPedal(pedal, clampedValue);
      } catch (error) {
        logger.error('AudioRuntime', `setPedal(${pedal}) selhal`, error);
      }
    }

    this.sceneBridge.setPedal(pedal, clampedValue);

    if (pedal === 'sustain') {
      if (usePracticeStore.getState().mode === 'free') {
        this.midiRecorder.recordSustain(clampedValue, this.getMonotonicRecorderNowMs());
        this.syncRecordingStore();
      }
      usePianoStore.getState().setSustainVisual(clampedValue >= 64);
    }
  }

  attachQwertyInput(): void {
    if (this.qwertyUnsubscribe !== null || typeof window === 'undefined') {
      return;
    }

    this.qwertyUnsubscribe = this.qwertyMapper.onEvent((event: MidiEvent) => {
      this.routeInputEvent(event);
    });

    this.domKeyDownHandler = (event: KeyboardEvent) => {
      const handled = this.qwertyMapper.handleKeyDown(event);
      if (handled && event.code === 'Space') {
        event.preventDefault();
      }
    };
    this.domKeyUpHandler = (event: KeyboardEvent) => {
      this.qwertyMapper.handleKeyUp(event);
    };
    this.domBlurHandler = () => {
      this.qwertyMapper.handleBlur(performance.now());
    };

    window.addEventListener('keydown', this.domKeyDownHandler);
    window.addEventListener('keyup', this.domKeyUpHandler);
    window.addEventListener('blur', this.domBlurHandler);
  }

  detachQwertyInput(): void {
    if (typeof window !== 'undefined') {
      if (this.domKeyDownHandler) {
        window.removeEventListener('keydown', this.domKeyDownHandler);
        this.domKeyDownHandler = null;
      }
      if (this.domKeyUpHandler) {
        window.removeEventListener('keyup', this.domKeyUpHandler);
        this.domKeyUpHandler = null;
      }
      if (this.domBlurHandler) {
        window.removeEventListener('blur', this.domBlurHandler);
        this.domBlurHandler = null;
      }
    }

    if (this.qwertyUnsubscribe) {
      this.qwertyUnsubscribe();
      this.qwertyUnsubscribe = null;
    }
  }

  releaseQwertyNotes(): void {
    this.qwertyMapper.handleBlur(performance.now());
  }

  setQwertyConfig(patch: Partial<QwertyMappingConfig>): void {
    const nextConfig = parseQwertyMappingConfig({
      ...this.qwertyMapper.getConfig(),
      ...patch,
    });
    this.qwertyMapper.setConfig(nextConfig);
    saveQwertyMappingConfig(nextConfig);
    usePracticeStore.getState().setQwertyConfig(nextConfig);
    usePracticeStore.getState().setQwertyOctaveOffset(this.qwertyMapper.getOctaveOffset());
  }

  shiftQwertyOctave(delta: number): void {
    try {
      this.qwertyMapper.shiftOctave(delta);
      usePracticeStore.getState().setQwertyOctaveOffset(this.qwertyMapper.getOctaveOffset());
    } catch (error) {
      if (!(error instanceof RangeError)) {
        throw error;
      }
      logger.debug('AudioRuntime', `Posun QWERTY oktávy mimo rozsah ignorován (${String(delta)})`);
    }
  }

  setStageMode(mode: StageMode): void {
    const practiceStore = usePracticeStore.getState();
    const previousMode = practiceStore.mode;
    if (previousMode === mode) {
      return;
    }

    if (mode === 'free' || mode === 'score') {
      this.pausePractice();
      this.sceneBridge.clearAutoNotes();
      this.sceneBridge.setWaitTargetNotes([]);
    }

    if (mode === 'free') {
      this.midiRecorder.setAutoRecordEnabled(practiceStore.autoRecordInFreePlay);
    } else if (previousMode === 'free' && this.midiRecorder.isRecording()) {
      this.stopFreePlayRecording();
    }

    if (previousMode === 'score' && mode !== 'score') {
      this.syncScoreCursorHighlights([]);
    }

    practiceStore.setMode(mode);
    this.syncRecordingStore();
  }

  loadPracticeSequence(sequence: NoteSequence): void {
    this.stopPlaybackLoop();
    this.playbackEngine.loadSequence(sequence);
    this.sceneBridge.clearAutoNotes();
    this.sceneBridge.setActiveSequence(sequence);
    this.sceneBridge.setPlaybackTimeSec(0);
    this.sceneBridge.setWaitTargetNotes([]);

    const store = usePracticeStore.getState();
    store.setActiveSequence(sequence);
    store.setLastError(null);
    store.syncPlaybackSnapshot(this.playbackEngine.getState());
  }

  playPractice(): void {
    try {
      this.playbackEngine.play();
      usePracticeStore.getState().setLastError(null);
      this.syncPlaybackToBridgeAndStore(true);
      this.startPlaybackLoop();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Nepodařilo se spustit přehrávání';
      usePracticeStore.getState().setLastError(message);
      logger.warn('AudioRuntime', message);
    }
  }

  pausePractice(): void {
    this.stopPlaybackLoop();
    this.playbackEngine.pause();
    this.sceneBridge.clearAutoNotes();
    this.syncPlaybackToBridgeAndStore(true);
  }

  stopPractice(): void {
    this.stopPlaybackLoop();
    this.playbackEngine.stop();
    this.sceneBridge.clearAutoNotes();
    this.sceneBridge.setWaitTargetNotes([]);
    this.syncPlaybackToBridgeAndStore(true);
  }

  seekPractice(positionSec: number): void {
    if (!this.playbackEngine.getSequence()) {
      return;
    }
    this.playbackEngine.seek(positionSec);
    this.sceneBridge.clearAutoNotes();
    this.syncPlaybackToBridgeAndStore(true);
  }

  setTempoMultiplier(multiplier: number): void {
    this.playbackEngine.setTempoMultiplier(multiplier);
    this.syncPlaybackToBridgeAndStore(true);
  }

  setHandFilter(filter: PracticeHandFilter): void {
    this.playbackEngine.setHandFilter(filter);
    this.syncPlaybackToBridgeAndStore(true);
  }

  setWaitMode(enabled: boolean): void {
    this.playbackEngine.setWaitMode(enabled);
    this.syncPlaybackToBridgeAndStore(true);
  }

  setPracticeLoop(a: number | null, b: number | null): void {
    this.playbackEngine.setLoop(a, b);
    this.syncPlaybackToBridgeAndStore(true);
  }

  syncKeyboardRange(range: KeyboardRangePreset): void {
    const previous = this.playbackEngine;
    const sequence = previous.getSequence();
    const snapshot = previous.getState();
    previous.dispose();

    const nextEngine = this.createPlaybackEngine(range);
    nextEngine.setTempoMultiplier(snapshot.tempoMultiplier);
    nextEngine.setHandFilter(snapshot.handFilter);
    nextEngine.setWaitMode(snapshot.waitMode);
    nextEngine.setWaitToleranceMs(snapshot.waitToleranceMs);

    if (sequence) {
      nextEngine.loadSequence(sequence);
      if (snapshot.loopA !== null && snapshot.loopB !== null) {
        nextEngine.setLoop(snapshot.loopA, snapshot.loopB);
      }
      if (snapshot.positionSec > 0) {
        nextEngine.seek(Math.min(snapshot.positionSec, sequence.durationSec));
      }
      if (snapshot.status === 'playing') {
        nextEngine.play();
      }
    }

    this.playbackEngine = nextEngine;
    this.syncPlaybackToBridgeAndStore(true);
  }

  setAutoRecordInFreePlay(enabled: boolean): void {
    this.midiRecorder.setAutoRecordEnabled(enabled);
    usePracticeStore.getState().setAutoRecordInFreePlay(enabled);
    this.syncRecordingStore();
  }

  startFreePlayRecording(): void {
    if (this.midiRecorder.isRecording()) {
      return;
    }
    this.midiRecorder.start(this.getMonotonicRecorderNowMs());
    this.syncRecordingStore();
  }

  stopFreePlayRecording(): void {
    if (!this.midiRecorder.isRecording()) {
      return;
    }
    this.midiRecorder.stop(this.getMonotonicRecorderNowMs());
    this.syncRecordingStore();
  }

  clearFreePlayRecording(): void {
    this.midiRecorder.clear();
    this.sceneBridge.clearFreePlayNotes();
    this.syncRecordingStore();
  }

  loadRecordingIntoPractice(title?: string): NoteSequence {
    if (this.midiRecorder.isRecording()) {
      this.midiRecorder.stop(this.getMonotonicRecorderNowMs());
    }
    const sequence = this.midiRecorder.toNoteSequence(title);
    this.loadPracticeSequence(sequence);
    usePracticeStore.getState().setMode('practice');
    this.syncRecordingStore();
    return sequence;
  }

  exportFreePlayMidi(bpm?: number): Uint8Array {
    if (this.midiRecorder.isRecording()) {
      this.midiRecorder.stop(this.getMonotonicRecorderNowMs());
      this.syncRecordingStore();
    }
    return this.midiRecorder.exportStandardMidiFile(bpm);
  }

  registerScoreStepHandler(handler: ((midi: number) => void) | null): () => void {
    this.scoreStepHandler = handler;
    return () => {
      if (this.scoreStepHandler === handler) {
        this.scoreStepHandler = null;
      }
    };
  }

  syncScoreCursorHighlights(notes: readonly number[]): void {
    this.sceneBridge.setHighlightedNotes(new Set(notes));
  }

  dispose(): void {
    this.stopPlaybackLoop();
    this.detachQwertyInput();
    this.scoreStepHandler = null;

    if (this.renderStatsUnsubscribe) {
      this.renderStatsUnsubscribe();
      this.renderStatsUnsubscribe = null;
    }

    if (this.midiRecorder.isRecording()) {
      this.midiRecorder.stop(this.getMonotonicRecorderNowMs());
    }
    this.playbackEngine.dispose();
    this.sceneBridge.clearAllNotes();

    this.cleanupMidiListeners();
    if (this.midiProvider) {
      this.midiProvider.dispose();
      this.midiProvider = null;
    }
    this.midiInitialized = false;
    this.midiManuallyDisconnected = false;
    this.initMidiPromise = null;

    if (this.audioEngine) {
      this.audioEngine.dispose();
      this.audioEngine = null;
    }

    AudioContextManager.close();
    useAudioStore.getState().setInitialized(false);
    useMIDIStore.getState().setInitialized(false);
    useMIDIStore.getState().setInputs([]);
    useMIDIStore.getState().selectInput(null);
  }

  private createPlaybackEngine(keyboardRange: KeyboardRangePreset): PlaybackEngine {
    return new PlaybackEngine({
      keyboardRange,
      autoPlayPracticedHand: true,
      audioSink: {
        noteOn: (midi: number, velocity: number) => {
          const clampedVelocity = clampMidiVelocity(velocity);
          const engine = this.audioEngine;
          if (engine && engine.getState() === 'ready') {
            try {
              engine.noteOn(midi, clampedVelocity);
            } catch (error) {
              logger.error('AudioRuntime', `Playback noteOn(${String(midi)}) selhal`, error);
            }
          }
          this.sceneBridge.setAutoNote(midi, clampedVelocity);
        },
        noteOff: (midi: number) => {
          const engine = this.audioEngine;
          if (engine && engine.getState() === 'ready') {
            try {
              engine.noteOff(midi);
            } catch (error) {
              logger.error('AudioRuntime', `Playback noteOff(${String(midi)}) selhal`, error);
            }
          }
          this.sceneBridge.setAutoNote(midi, 0);
        },
      },
    });
  }

  private routeInputEvent(event: MidiEvent, skipAudioEngine = false): void {
    switch (event.type) {
      case 'noteOn':
        this.handleUserNoteOn(event.note, event.velocity, event.timestampMs, skipAudioEngine);
        break;
      case 'noteOff':
        this.handleUserNoteOff(event.note, event.timestampMs, skipAudioEngine);
        break;
      case 'pedal':
        this.handleUserPedal(event.pedal, event.value, skipAudioEngine);
        break;
      case 'controlChange':
      case 'pitchBend':
        break;
    }
  }

  private getMonotonicRecorderNowMs(): number {
    const now = performance.now();
    const next = now > this.lastRecorderNowMs ? now : this.lastRecorderNowMs + 0.5;
    this.lastRecorderNowMs = next;
    return next;
  }

  private syncRecordingStore(): void {
    const eventCount = this.midiRecorder.getEventCount();
    const status: RecordingStatus = this.midiRecorder.isRecording()
      ? 'recording'
      : eventCount > 0
        ? 'stopped'
        : 'idle';
    const durationSec = this.midiRecorder.getDurationSec(
      this.midiRecorder.isRecording() ? this.getMonotonicRecorderNowMs() : undefined,
    );
    usePracticeStore.getState().syncRecordingState(status, eventCount, durationSec);
  }

  private startPlaybackLoop(): void {
    if (this.playbackRafId !== null || typeof requestAnimationFrame === 'undefined') {
      return;
    }
    this.lastPlaybackTickMs = performance.now();
    const tick = (nowMs: number) => {
      const previousMs = this.lastPlaybackTickMs ?? nowMs;
      this.lastPlaybackTickMs = nowMs;
      const deltaSec = Math.min(
        MAX_PLAYBACK_FRAME_DELTA_SEC,
        Math.max(0, (nowMs - previousMs) / 1000),
      );

      const prevState = this.playbackEngine.getState();
      this.playbackEngine.update(deltaSec);
      const nextState = this.playbackEngine.getState();
      const urgent =
        prevState.status !== nextState.status ||
        prevState.isWaiting !== nextState.isWaiting ||
        nowMs - this.lastHudSyncMs >= HUD_SYNC_INTERVAL_MS;

      this.syncPlaybackToBridgeAndStore(urgent, nextState, nowMs);

      if (nextState.status === 'playing') {
        this.playbackRafId = requestAnimationFrame(tick);
      } else {
        this.playbackRafId = null;
        this.lastPlaybackTickMs = null;
      }
    };
    this.playbackRafId = requestAnimationFrame(tick);
  }

  private stopPlaybackLoop(): void {
    if (this.playbackRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.playbackRafId);
    }
    this.playbackRafId = null;
    this.lastPlaybackTickMs = null;
  }

  private syncPlaybackToBridgeAndStore(
    syncStore: boolean,
    snapshotInput?: PlaybackStateSnapshot,
    nowMs?: number,
  ): void {
    const snapshot = snapshotInput ?? this.playbackEngine.getState();
    this.sceneBridge.setPlaybackTimeSec(snapshot.positionSec);
    this.sceneBridge.setWaitTargetNotes(extractPendingWaitNotes(snapshot));

    if (syncStore) {
      this.lastHudSyncMs = nowMs ?? performance.now();
      usePracticeStore.getState().syncPlaybackSnapshot(snapshot);
    }
  }

  private cleanupMidiListeners(): void {
    for (const unsubscribe of this.midiUnsubscribers) {
      unsubscribe();
    }
    this.midiUnsubscribers = [];
  }
}

export const audioRuntime = new AudioRuntime();
