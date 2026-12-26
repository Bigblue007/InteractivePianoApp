import {
  DEFAULT_PRESET_ID,
  getDefaultSoundPresetById,
} from '../../config/defaultSoundPresets';
import { useAudioStore } from '../../stores/useAudioStore';
import { useMIDIStore } from '../../stores/useMIDIStore';
import { usePianoStore } from '../../stores/usePianoStore';
import { logger } from '../../utils/logger';
import { WebMidiProvider } from '../midi/WebMidiProvider';
import type { MidiDeviceInfo, MidiProvider } from '../midi/ports/MidiProvider';
import { AudioContextManager } from './AudioContextManager';
import type { AudioEngine, AudioLatencyStats } from './ports/AudioEngine';
import { SpessaSynthAudioEngine } from './SpessaSynthAudioEngine';

class AudioRuntime {
  private audioEngine: AudioEngine | null = null;
  private midiProvider: MidiProvider | null = null;
  private initAudioPromise: Promise<boolean> | null = null;
  private midiInitialized = false;
  private midiUnsubscribers: Array<() => void> = [];

  getAudioEngine(): AudioEngine {
    if (!this.audioEngine || this.audioEngine.getState() === 'disposed') {
      this.audioEngine = new SpessaSynthAudioEngine();
    }
    return this.audioEngine;
  }

  getMidiProvider(): MidiProvider {
    if (!this.midiProvider) {
      this.midiProvider = new WebMidiProvider();
    }
    return this.midiProvider;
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

        const engine = this.getAudioEngine();
        await engine.initialize();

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

  refreshLatencyStats(): AudioLatencyStats | null {
    if (!this.audioEngine || this.audioEngine.getState() === 'disposed') {
      return null;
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

  async initializeMidi(): Promise<void> {
    const midiStore = useMIDIStore.getState();
    const provider = this.getMidiProvider();

    if (!provider.isSupported()) {
      midiStore.setAvailable(false);
      midiStore.setError('Web MIDI API není v tomto prostředí dostupné.');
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
            store.selectInput(null);
            provider.selectInput(null);
          }
        }
      });

      const unsubEvents = provider.onEvent((event) => {
        const engine = this.audioEngine;
        const engineReady = engine !== null && engine.getState() === 'ready';
        const pianoStore = usePianoStore.getState();

        switch (event.type) {
          case 'noteOn': {
            if (engineReady) {
              try {
                engine.noteOn(event.note, event.velocity, event.timestampMs);
              } catch (error) {
                logger.error('AudioRuntime', 'MIDI noteOn selhal', error);
                return;
              }
            }
            pianoStore.setNoteVisual(event.note, true);
            break;
          }
          case 'noteOff': {
            if (engineReady) {
              try {
                engine.noteOff(event.note, event.timestampMs);
              } catch (error) {
                logger.error('AudioRuntime', 'MIDI noteOff selhal', error);
              }
            }
            pianoStore.setNoteVisual(event.note, false);
            break;
          }
          case 'pedal': {
            if (engineReady) {
              try {
                engine.setPedal(event.pedal, event.value);
              } catch (error) {
                logger.error('AudioRuntime', 'MIDI pedal selhal', error);
              }
            }
            if (event.pedal === 'sustain') {
              pianoStore.setSustainVisual(event.active);
            }
            break;
          }
          case 'controlChange':
          case 'pitchBend':
            break;
        }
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

      const connectedInputs = inputs.filter((input) => input.state === 'connected');
      if (connectedInputs.length === 1 && !store.selectedInputId) {
        const firstId = connectedInputs[0].id;
        store.selectInput(firstId);
        provider.selectInput(firstId);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Nepodařilo se připojit k MIDI';
      logger.error('AudioRuntime', 'Inicializace MIDI selhala', error);
      useMIDIStore.getState().setError(message);
      throw error;
    }
  }

  selectMidiInput(deviceId: string | null): void {
    const provider = this.getMidiProvider();
    provider.selectInput(deviceId);
    useMIDIStore.getState().selectInput(deviceId);
  }

  dispose(): void {
    this.cleanupMidiListeners();
    if (this.midiProvider) {
      this.midiProvider.dispose();
      this.midiProvider = null;
    }
    this.midiInitialized = false;

    if (this.audioEngine) {
      this.audioEngine.dispose();
      this.audioEngine = null;
    }

    AudioContextManager.close();
    useAudioStore.getState().setInitialized(false);
    useMIDIStore.getState().setInitialized(false);
  }

  private cleanupMidiListeners(): void {
    for (const unsubscribe of this.midiUnsubscribers) {
      unsubscribe();
    }
    this.midiUnsubscribers = [];
  }
}

export const audioRuntime = new AudioRuntime();
