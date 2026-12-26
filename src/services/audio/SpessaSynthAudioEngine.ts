import { MIDIControllers, type MIDIController } from 'spessasynth_core';
import { WorkletSynthesizer } from 'spessasynth_lib';
import { logger } from '../../utils/logger';
import { AudioContextManager } from './AudioContextManager';
import type { AudioDspContext, AudioNodeLike, AudioParamLike } from './dsp/AudioDspChain';
import { AudioDspChain } from './dsp/AudioDspChain';
import type { AudioBufferLike } from './dsp/impulseResponse';
import { LatencyMonitor, type AudioLatencyContextLike } from './latencyMonitor';
import type {
  AudioEngine,
  AudioEngineState,
  AudioLatencyStats,
  PedalType,
  SoundBankLoader,
} from './ports/AudioEngine';
import {
  DspFxChainConfigSchema,
  MidiNoteSchema,
  MidiVelocitySchema,
  parseSoundPreset,
  type DspFxChainConfig,
  type SoundLayer,
  type SoundPreset,
} from './schemas/soundPreset.schema';
import { CachedSoundBankLoader } from './soundBankLoader';
import { applyVelocityCurve } from './velocityCurve';
import { WebAudioSynthLayer, type SynthAudioContext } from './WebAudioSynthLayer';

const WORKLET_MODULE_URL = './spessasynth_processor.min.js';
const MAX_MASTER_VOLUME = 2.0;
const MAX_SOUNDFONT_CHANNELS = 3;

const loadedWorkletContexts = new WeakSet<object>();

export interface SoundBankManagerLike {
  addSoundBank(soundBankBuffer: ArrayBuffer, id: string, bankOffset?: number): Promise<void>;
}

export interface WorkletSynthesizerLike {
  readonly isReady: Promise<void>;
  readonly soundBankManager: SoundBankManagerLike;
  connect(destinationNode: AudioNodeLike): AudioNodeLike;
  disconnect(destinationNode: AudioNodeLike): AudioNodeLike;
  noteOn(channel: number, midiNote: number, velocity: number): void;
  noteOff(channel: number, midiNote: number): void;
  controllerChange(channel: number, controller: MIDIController, value: number): void;
  programChange(channel: number, programNumber: number): void;
  stopAll(force?: boolean): void;
  destroy(): void;
}

export interface SpessaSynthEngineContext
  extends AudioDspContext<AudioBufferLike>,
    AudioLatencyContextLike {
  readonly destination: AudioNodeLike;
  readonly audioWorklet: {
    addModule(moduleURL: string): Promise<void>;
  };
}

function adaptContextForSynthLayer(context: AudioContext): SynthAudioContext {
  return {
    get currentTime() {
      return context.currentTime;
    },
    get sampleRate() {
      return context.sampleRate;
    },
    createGain: () => context.createGain(),
    createBiquadFilter: () => context.createBiquadFilter(),
    createStereoPanner: () => context.createStereoPanner(),
    createOscillator: () => {
      const osc = context.createOscillator();
      let handler: (() => void) | null = null;
      function connect(destinationNode: AudioNodeLike): AudioNodeLike;
      function connect(destinationParam: AudioParamLike): void;
      function connect(destination: AudioNodeLike | AudioParamLike): AudioNodeLike | void {
        if (destination instanceof AudioNode) {
          return osc.connect(destination);
        }
        if (destination instanceof AudioParam) {
          osc.connect(destination);
          return;
        }
        throw new Error('Cílový uzel není nativní AudioNode ani AudioParam');
      }
      return {
        get type() {
          return osc.type;
        },
        set type(value: OscillatorType) {
          osc.type = value;
        },
        frequency: osc.frequency,
        detune: osc.detune,
        get onended() {
          return handler;
        },
        set onended(nextHandler: (() => void) | null) {
          handler = nextHandler;
          osc.onended = nextHandler ? () => nextHandler() : null;
        },
        connect,
        disconnect: () => osc.disconnect(),
        start: (when?: number) => osc.start(when),
        stop: (when?: number) => osc.stop(when),
      };
    },
  };
}

export interface SpessaSynthAudioEngineOptions {
  soundBankLoader?: SoundBankLoader;
  initializeContext?: () => Promise<SpessaSynthEngineContext>;
  createSynthesizer?: (context: SpessaSynthEngineContext) => WorkletSynthesizerLike;
  createSynthLayer?: (
    context: SpessaSynthEngineContext,
    layer: SoundLayer & { source: { kind: 'synth' } },
    destination: AudioNodeLike,
  ) => WebAudioSynthLayer;
  createDspChain?: (
    context: AudioDspContext<AudioBufferLike>,
    config: DspFxChainConfig,
    destination: AudioNodeLike,
  ) => AudioDspChain<AudioBufferLike>;
  workletModuleUrl?: string;
}

interface SoundFontLayerRoute {
  readonly kind: 'soundfont';
  readonly layer: SoundLayer;
  readonly channel: number;
}

interface SynthLayerRoute {
  readonly kind: 'synth';
  readonly layer: SoundLayer;
  readonly synthLayer: WebAudioSynthLayer;
}

type ActiveLayerRoute = SoundFontLayerRoute | SynthLayerRoute;

interface ActiveNoteTarget {
  readonly kind: 'soundfont' | 'synth';
  readonly channelOrLayerIndex: number;
  readonly transposedMidi: number;
}

function clampMidi(midi: number): number {
  return Math.max(0, Math.min(127, midi));
}

function clampCcValue(value: number): number {
  return Math.max(0, Math.min(127, Math.round(value)));
}

function pedalToController(pedal: PedalType): MIDIController {
  switch (pedal) {
    case 'sustain':
      return MIDIControllers.sustainPedal;
    case 'sostenuto':
      return MIDIControllers.sostenutoPedal;
    case 'soft':
      return MIDIControllers.softPedal;
  }
}

function isInRange(value: number, range: { min: number; max: number }): boolean {
  return value >= range.min && value <= range.max;
}

function defaultCreateSynthesizer(context: SpessaSynthEngineContext): WorkletSynthesizerLike {
  if (!(context instanceof AudioContext)) {
    throw new Error('Výchozí WorkletSynthesizer vyžaduje nativní Web Audio AudioContext');
  }
  const synth = new WorkletSynthesizer(context, {
    eventsEnabled: false,
    convolverMode: false,
  });
  return {
    isReady: synth.isReady.then(() => undefined),
    soundBankManager: synth.soundBankManager,
    connect: (destinationNode) => {
      if (destinationNode instanceof AudioNode) {
        return synth.connect(destinationNode);
      }
      throw new Error('Cílový DSP uzel není nativní AudioNode');
    },
    disconnect: (destinationNode) => {
      if (destinationNode instanceof AudioNode) {
        return synth.disconnect(destinationNode);
      }
      throw new Error('Cílový DSP uzel není nativní AudioNode');
    },
    noteOn: (channel, midiNote, velocity) => synth.noteOn(channel, midiNote, velocity),
    noteOff: (channel, midiNote) => synth.noteOff(channel, midiNote),
    controllerChange: (channel, controller, value) =>
      synth.controllerChange(channel, controller, value),
    programChange: (channel, programNumber) => synth.programChange(channel, programNumber),
    stopAll: (force) => synth.stopAll(force),
    destroy: () => synth.destroy(),
  };
}

function createEmptyLatencyStats(backend: 'webaudio-spessasynth', sampleRate: number): AudioLatencyStats {
  return {
    backend,
    sampleRate,
    baseLatencyMs: null,
    outputLatencyMs: null,
    totalEstimatedLatencyMs: null,
    playbackStatsSupported: false,
    averageLatencyMs: null,
    minimumLatencyMs: null,
    maximumLatencyMs: null,
    underrunCount: null,
    totalDurationSec: null,
    exceedsNativeTriggerThreshold: false,
    measuredAt: new Date().toISOString(),
  };
}

export class SpessaSynthAudioEngine implements AudioEngine {
  readonly backendId = 'webaudio-spessasynth' as const;

  private readonly soundBankLoader: SoundBankLoader;
  private readonly initializeContextFn: () => Promise<SpessaSynthEngineContext>;
  private readonly createSynthesizerFn: (context: SpessaSynthEngineContext) => WorkletSynthesizerLike;
  private readonly createSynthLayerFn: (
    context: SpessaSynthEngineContext,
    layer: SoundLayer & { source: { kind: 'synth' } },
    destination: AudioNodeLike,
  ) => WebAudioSynthLayer;
  private readonly createDspChainFn: (
    context: AudioDspContext<AudioBufferLike>,
    config: DspFxChainConfig,
    destination: AudioNodeLike,
  ) => AudioDspChain<AudioBufferLike>;
  private readonly workletModuleUrl: string;

  private context: SpessaSynthEngineContext | null = null;
  private synth: WorkletSynthesizerLike | null = null;
  private synthConnectedToDsp = false;
  private dspChain: AudioDspChain<AudioBufferLike> | null = null;
  private latencyMonitor: LatencyMonitor | null = null;

  private state: AudioEngineState = 'uninitialized';
  private activePreset: SoundPreset | null = null;
  private activeRoutes: ActiveLayerRoute[] = [];
  private readonly activeNotes = new Map<number, ActiveNoteTarget[]>();
  private readonly loadedBankByChannel = new Map<number, string>();
  private readonly pedalStates: Record<PedalType, number> = {
    sustain: 0,
    sostenuto: 0,
    soft: 0,
  };
  private masterVolume = 1.0;

  constructor(options: SpessaSynthAudioEngineOptions = {}) {
    this.soundBankLoader = options.soundBankLoader ?? new CachedSoundBankLoader();
    this.initializeContextFn =
      options.initializeContext ?? (() => AudioContextManager.initialize());
    this.createSynthesizerFn = options.createSynthesizer ?? defaultCreateSynthesizer;
    this.createSynthLayerFn =
      options.createSynthLayer ??
      ((context, layer, destination) => {
        if (!(context instanceof AudioContext)) {
          throw new Error('Výchozí WebAudioSynthLayer vyžaduje nativní Web Audio AudioContext');
        }
        return new WebAudioSynthLayer(
          adaptContextForSynthLayer(context),
          {
            engine: layer.source.engine,
            gain: layer.gain,
            pan: layer.pan,
            detuneCents: layer.detuneCents,
            releaseMs: layer.releaseMs,
          },
          destination,
        );
      });
    this.createDspChainFn =
      options.createDspChain ??
      ((context, config, destination) => new AudioDspChain(context, config, destination));
    this.workletModuleUrl = options.workletModuleUrl ?? WORKLET_MODULE_URL;
  }

  getState(): AudioEngineState {
    return this.state;
  }

  async initialize(): Promise<void> {
    if (this.state === 'disposed') {
      throw new Error('SpessaSynthAudioEngine is disposed');
    }
    if (this.state === 'ready' || this.state === 'initializing') {
      return;
    }

    this.state = 'initializing';
    try {
      const context = await this.initializeContextFn();
      this.context = context;
      this.latencyMonitor = new LatencyMonitor(context, this.backendId);

      if (!loadedWorkletContexts.has(context)) {
        await context.audioWorklet.addModule(this.workletModuleUrl);
        loadedWorkletContexts.add(context);
      }

      const synth = this.createSynthesizerFn(context);
      await synth.isReady;
      this.synth = synth;
      this.state = 'ready';
      logger.info('SpessaSynthAudioEngine', `Inicializován (${String(context.sampleRate)} Hz)`);
    } catch (error) {
      this.state = 'error';
      logger.error('SpessaSynthAudioEngine', 'Inicializace selhala', error);
      throw error;
    }
  }

  async loadPreset(preset: SoundPreset): Promise<void> {
    if (this.state === 'disposed') {
      throw new Error('SpessaSynthAudioEngine is disposed');
    }
    if (!this.context || !this.synth) {
      throw new Error('SpessaSynthAudioEngine není inicializován');
    }

    const validatedPreset = parseSoundPreset(preset);
    const enabledLayers = validatedPreset.layers.filter((layer) => layer.enabled);
    if (enabledLayers.length === 0) {
      throw new Error(`Preset "${validatedPreset.id}" neobsahuje žádnou aktivní vrstvu`);
    }

    const previousState = this.state;
    this.state = 'loading-preset';

    try {
      this.stopAllNotes(true);
      this.disposeSynthLayers();

      if (!this.dspChain) {
        this.dspChain = this.createDspChainFn(
          this.context,
          validatedPreset.fx,
          this.context.destination,
        );
        this.dspChain.setMasterVolume(this.masterVolume);
      } else {
        this.dspChain.updateConfig(validatedPreset.fx);
      }

      if (!this.synthConnectedToDsp) {
        this.synth.connect(this.dspChain.getInputNode());
        this.synthConnectedToDsp = true;
      }

      const nextRoutes: ActiveLayerRoute[] = [];
      let nextSoundFontChannel = 0;

      for (const layer of enabledLayers) {
        if (layer.source.kind === 'soundfont') {
          if (nextSoundFontChannel >= MAX_SOUNDFONT_CHANNELS) {
            throw new Error(
              `Preset "${validatedPreset.id}" překračuje maximální počet soundfont vrstev (${String(MAX_SOUNDFONT_CHANNELS)})`,
            );
          }
          const channel = nextSoundFontChannel;
          nextSoundFontChannel += 1;

          const bankId = `layer-ch-${String(channel)}`;
          const bankKey = `${layer.source.sourceRoot}:${layer.source.relativePath}`;
          if (this.loadedBankByChannel.get(channel) !== bankKey) {
            const buffer = await this.soundBankLoader.loadSoundBank(
              layer.source.sourceRoot,
              layer.source.relativePath,
            );
            await this.synth.soundBankManager.addSoundBank(buffer, bankId, channel);
            this.loadedBankByChannel.set(channel, bankKey);
          }

          const bankMsb = clampCcValue(channel + ((layer.source.bank >> 7) & 0x7f));
          const bankLsb = layer.source.bank & 0x7f;
          this.synth.controllerChange(channel, MIDIControllers.bankSelect, bankMsb);
          this.synth.controllerChange(channel, MIDIControllers.bankSelectLSB, bankLsb);
          this.synth.programChange(channel, layer.source.program);
          this.synth.controllerChange(
            channel,
            MIDIControllers.mainVolume,
            clampCcValue(Math.min(1, layer.gain) * 127),
          );
          this.synth.controllerChange(
            channel,
            MIDIControllers.pan,
            clampCcValue((layer.pan + 1) * 63.5),
          );
          // Vypnout interní reverb/chorus ve WorkletSynthesizeru, FX řídí AudioDspChain
          this.synth.controllerChange(channel, MIDIControllers.reverbDepth, 0);
          this.synth.controllerChange(channel, MIDIControllers.chorusDepth, 0);

          nextRoutes.push({
            kind: 'soundfont',
            layer,
            channel,
          });
        } else {
          const synthLayer = this.createSynthLayerFn(
            this.context,
            { ...layer, source: layer.source },
            this.dspChain.getInputNode(),
          );
          nextRoutes.push({
            kind: 'synth',
            layer,
            synthLayer,
          });
        }
      }

      this.activeRoutes = nextRoutes;
      this.activePreset = validatedPreset;
      this.reapplyPedalStates();
      this.state = 'ready';
      logger.info('SpessaSynthAudioEngine', `Preset načten: ${validatedPreset.name}`);
    } catch (error) {
      this.state = previousState === 'ready' && this.activePreset ? 'ready' : 'error';
      logger.error('SpessaSynthAudioEngine', `Nepodařilo se načíst preset ${preset.id}`, error);
      throw error;
    }
  }

  getActivePreset(): SoundPreset | null {
    return this.activePreset;
  }

  updateFx(fx: DspFxChainConfig): void {
    const validatedFx = DspFxChainConfigSchema.parse(fx);
    if (!this.dspChain) {
      throw new Error('AudioDspChain ještě není inicializován');
    }
    this.dspChain.updateConfig(validatedFx);
    if (this.activePreset) {
      this.activePreset = {
        ...this.activePreset,
        fx: validatedFx,
      };
    }
  }

  setMasterVolume(volume: number): void {
    if (!Number.isFinite(volume) || volume < 0 || volume > MAX_MASTER_VOLUME) {
      throw new RangeError(
        `Master volume musí být v rozsahu 0..${String(MAX_MASTER_VOLUME)} (získáno: ${String(volume)})`,
      );
    }
    this.masterVolume = volume;
    if (this.dspChain && !this.dspChain.isDisposed()) {
      this.dspChain.setMasterVolume(volume);
    }
  }

  noteOn(midi: number, velocity: number): void {
    const note = MidiNoteSchema.parse(midi);
    const rawVelocity = MidiVelocitySchema.parse(velocity);

    if (rawVelocity === 0) {
      this.noteOff(note);
      return;
    }

    if (this.state !== 'ready' || !this.activePreset || !this.synth) {
      throw new Error('SpessaSynthAudioEngine není připraven pro přehrávání');
    }

    const shapedVelocity = applyVelocityCurve(rawVelocity, this.activePreset.velocityCurve);
    if (shapedVelocity <= 0) {
      return;
    }

    const targets: ActiveNoteTarget[] = [];
    for (let i = 0; i < this.activeRoutes.length; i += 1) {
      const route = this.activeRoutes[i];
      if (
        !isInRange(note, route.layer.keyRange) ||
        !isInRange(rawVelocity, route.layer.velocityRange)
      ) {
        continue;
      }

      const transposedMidi = clampMidi(note + route.layer.transpose);
      if (route.kind === 'soundfont') {
        this.synth.noteOn(route.channel, transposedMidi, shapedVelocity);
        targets.push({
          kind: 'soundfont',
          channelOrLayerIndex: route.channel,
          transposedMidi,
        });
      } else {
        route.synthLayer.noteOn(transposedMidi, shapedVelocity);
        targets.push({
          kind: 'synth',
          channelOrLayerIndex: i,
          transposedMidi,
        });
      }
    }

    if (targets.length > 0) {
      this.activeNotes.set(note, targets);
    }
  }

  noteOff(midi: number): void {
    const note = MidiNoteSchema.parse(midi);
    const targets = this.activeNotes.get(note);
    if (!targets) {
      return;
    }
    this.activeNotes.delete(note);

    for (const target of targets) {
      if (target.kind === 'soundfont') {
        this.synth?.noteOff(target.channelOrLayerIndex, target.transposedMidi);
      } else {
        const route = this.activeRoutes[target.channelOrLayerIndex];
        if (route && route.kind === 'synth') {
          route.synthLayer.noteOff(target.transposedMidi);
        }
      }
    }
  }

  setPedal(pedal: PedalType, value: number): void {
    const validatedValue = MidiVelocitySchema.parse(value);
    this.pedalStates[pedal] = validatedValue;

    const controller = pedalToController(pedal);
    for (const route of this.activeRoutes) {
      if (route.kind === 'soundfont') {
        this.synth?.controllerChange(route.channel, controller, validatedValue);
      } else {
        route.synthLayer.setPedal(pedal, validatedValue);
      }
    }
  }

  stopAllNotes(force = false): void {
    this.activeNotes.clear();
    if (this.synth) {
      this.synth.stopAll(force);
    }
    for (const route of this.activeRoutes) {
      if (route.kind === 'synth') {
        route.synthLayer.stopAllNotes(force);
      }
    }
  }

  getLatencyStats(): AudioLatencyStats {
    if (!this.latencyMonitor) {
      return createEmptyLatencyStats(this.backendId, this.context?.sampleRate ?? 48000);
    }
    return this.latencyMonitor.getStats();
  }

  resetLatencyStats(): void {
    this.latencyMonitor?.reset();
  }

  dispose(): void {
    if (this.state === 'disposed') {
      return;
    }

    this.stopAllNotes(true);
    this.disposeSynthLayers();

    if (this.synth && this.dspChain && this.synthConnectedToDsp) {
      this.synth.disconnect(this.dspChain.getInputNode());
      this.synthConnectedToDsp = false;
    }

    if (this.synth) {
      this.synth.destroy();
      this.synth = null;
    }

    if (this.dspChain) {
      this.dspChain.dispose();
      this.dspChain = null;
    }

    this.loadedBankByChannel.clear();
    this.activeRoutes = [];
    this.activePreset = null;
    this.latencyMonitor = null;
    this.context = null;
    this.state = 'disposed';
  }

  private disposeSynthLayers(): void {
    for (const route of this.activeRoutes) {
      if (route.kind === 'synth') {
        route.synthLayer.dispose();
      }
    }
  }

  private reapplyPedalStates(): void {
    const pedals: readonly PedalType[] = ['sustain', 'sostenuto', 'soft'];
    for (const pedal of pedals) {
      const value = this.pedalStates[pedal];
      const controller = pedalToController(pedal);
      for (const route of this.activeRoutes) {
        if (route.kind === 'soundfont') {
          this.synth?.controllerChange(route.channel, controller, value);
        } else {
          route.synthLayer.setPedal(pedal, value);
        }
      }
    }
  }
}
