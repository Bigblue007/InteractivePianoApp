import { MIDIControllers, type MIDIController } from 'spessasynth_core';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PRESET_ID,
  DEFAULT_SOUND_PRESETS,
  getDefaultSoundPresetById,
} from '../../config/defaultSoundPresets';
import type {
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  ConvolverNodeLike,
  DelayNodeLike,
  DynamicsCompressorNodeLike,
  GainNodeLike,
  StereoPannerNodeLike,
} from './dsp/AudioDspChain';
import type { AudioBufferLike } from './dsp/impulseResponse';
import { SoundPresetSchema } from './schemas/soundPreset.schema';
import {
  SpessaSynthAudioEngine,
  type SpessaSynthEngineContext,
  type WorkletSynthesizerLike,
} from './SpessaSynthAudioEngine';
import { WebAudioSynthLayer, type SynthAudioContext, type SynthOscillatorNodeLike } from './WebAudioSynthLayer';

class FakeParam implements AudioParamLike {
  value = 0;
  setValueAtTime(value: number): AudioParamLike {
    this.value = value;
    return this;
  }
  setTargetAtTime(target: number): AudioParamLike {
    this.value = target;
    return this;
  }
}

class FakeNode implements AudioNodeLike {
  disconnectCalls = 0;
  connect(destinationNode: AudioNodeLike): AudioNodeLike;
  connect(destinationParam: AudioParamLike): void;
  connect(destination: AudioNodeLike | AudioParamLike): AudioNodeLike | void {
    if ('disconnect' in destination) {
      return destination;
    }
  }
  disconnect(): void {
    this.disconnectCalls += 1;
  }
}

class FakeGainNode extends FakeNode implements GainNodeLike {
  readonly gain = new FakeParam();
}

class FakeFilterNode extends FakeNode implements BiquadFilterNodeLike {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new FakeParam();
  readonly Q = new FakeParam();
  readonly gain = new FakeParam();
}

class FakeDelayNode extends FakeNode implements DelayNodeLike {
  readonly delayTime = new FakeParam();
}

class FakeOscillatorNode extends FakeNode implements SynthOscillatorNodeLike {
  type: OscillatorType = 'sine';
  readonly frequency = new FakeParam();
  readonly detune = new FakeParam();
  onended: (() => void) | null = null;
  start(): void {}
  stop(): void {
    this.onended?.();
  }
}

class FakePannerNode extends FakeNode implements StereoPannerNodeLike {
  readonly pan = new FakeParam();
}

class FakeConvolverNode extends FakeNode implements ConvolverNodeLike<AudioBufferLike> {
  buffer: AudioBufferLike | null = null;
}

class FakeCompressorNode extends FakeNode implements DynamicsCompressorNodeLike {
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
}

function createFakeContext(): SpessaSynthEngineContext & SynthAudioContext {
  const destination = new FakeNode();
  return {
    currentTime: 0,
    sampleRate: 48000,
    baseLatency: 0.005,
    outputLatency: 0.007,
    destination,
    audioWorklet: {
      addModule: vi.fn(async () => undefined),
    },
    createGain: () => new FakeGainNode(),
    createBiquadFilter: () => new FakeFilterNode(),
    createDelay: () => new FakeDelayNode(),
    createOscillator: () => new FakeOscillatorNode(),
    createStereoPanner: () => new FakePannerNode(),
    createConvolver: () => new FakeConvolverNode(),
    createDynamicsCompressor: () => new FakeCompressorNode(),
    createBuffer: (numberOfChannels: number, length: number, sampleRate: number) => {
      const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
      return {
        sampleRate,
        length,
        numberOfChannels,
        getChannelData: (ch: number) => channels[ch] ?? new Float32Array(length),
      };
    },
  };
}

interface SynthSpy {
  synth: WorkletSynthesizerLike;
  addSoundBank: ReturnType<typeof vi.fn>;
  noteOn: ReturnType<typeof vi.fn>;
  noteOff: ReturnType<typeof vi.fn>;
  controllerChange: ReturnType<typeof vi.fn>;
  programChange: ReturnType<typeof vi.fn>;
  stopAll: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}

function createSynthSpy(): SynthSpy {
  const addSoundBank = vi.fn(async (_buf: ArrayBuffer, _id: string, _offset?: number) => undefined);
  const noteOn = vi.fn((_ch: number, _note: number, _vel: number) => undefined);
  const noteOff = vi.fn((_ch: number, _note: number) => undefined);
  const controllerChange = vi.fn(
    (_ch: number, _cc: MIDIController, _val: number) => undefined,
  );
  const programChange = vi.fn((_ch: number, _prog: number) => undefined);
  const stopAll = vi.fn((_force?: boolean) => undefined);
  const destroy = vi.fn(() => undefined);

  const synth: WorkletSynthesizerLike = {
    isReady: Promise.resolve(),
    soundBankManager: { addSoundBank },
    connect: (dest) => dest,
    disconnect: (dest) => dest,
    noteOn,
    noteOff,
    controllerChange,
    programChange,
    stopAll,
    destroy,
  };

  return {
    synth,
    addSoundBank,
    noteOn,
    noteOff,
    controllerChange,
    programChange,
    stopAll,
    destroy,
  };
}

describe('defaultSoundPresets', () => {
  it('contains valid built-in synth and layered presets matching SoundPresetSchema without legacy SF2 files', () => {
    expect(DEFAULT_SOUND_PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const preset of DEFAULT_SOUND_PRESETS) {
      const parsed = SoundPresetSchema.safeParse(preset);
      expect(parsed.success).toBe(true);
    }

    const defaultPreset = getDefaultSoundPresetById(DEFAULT_PRESET_ID);
    expect(defaultPreset).toBeDefined();
    expect(defaultPreset?.name).toBe('Acoustic Piano (Synth)');
    expect(defaultPreset?.layers[0]?.source).toEqual({
      kind: 'synth',
      engine: 'acoustic-piano',
    });
  });

  it('keeps chorus Doppler pitch wobble within musical bounds (< ±17 cents)', () => {
    for (const preset of DEFAULT_SOUND_PRESETS) {
      if (!preset.fx.chorus.enabled) {
        continue;
      }
      const maxFreqRatioShift = 2 * Math.PI * preset.fx.chorus.rateHz * (preset.fx.chorus.depthMs / 1000);
      expect(maxFreqRatioShift).toBeLessThan(0.01);
    }
  });
});

function createTestSfPreset(id: string, relativePath: string, withPad = false) {
  return SoundPresetSchema.parse({
    schemaVersion: 1,
    id,
    name: id,
    category: withPad ? 'layered' : 'piano',
    velocityCurve: { kind: 'linear' },
    layers: [
      {
        id: `${id}-sf`,
        name: 'SF Layer',
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot: 'resources',
          relativePath,
          bank: 0,
          program: 0,
        },
        gain: 1.0,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { min: 0, max: 127 },
        keyRange: { min: 0, max: 127 },
        releaseMs: 240,
      },
      ...(withPad
        ? [
            {
              id: `${id}-pad`,
              name: 'Warm Pad',
              enabled: true,
              source: {
                kind: 'synth' as const,
                engine: 'warm-pad' as const,
              },
              gain: 0.35,
              pan: 0,
              transpose: 0,
              detuneCents: 5,
              velocityRange: { min: 0, max: 127 },
              keyRange: { min: 0, max: 127 },
              releaseMs: 500,
            },
          ]
        : []),
    ],
    fx: {
      eq: { enabled: true, lowGainDb: 0.5, midGainDb: 0, midFrequencyHz: 1100, highGainDb: 0.5 },
      chorus: { enabled: false, mix: 0, rateHz: 0.8, depthMs: 2 },
      reverb: { enabled: true, mix: 0.22, decaySec: 1.8, preDelayMs: 18, dampingHz: 6500 },
      limiter: { enabled: true, thresholdDb: -1.5, releaseMs: 120 },
    },
  });
}

describe('SpessaSynthAudioEngine', () => {
  it('initializes, loads layered preset, disables duplicate internal FX, routes notes & pedals, and disposes cleanly', async () => {
    const context = createFakeContext();
    const synthSpy = createSynthSpy();
    const loadSoundBank = vi.fn(async () => new Uint8Array([1, 2, 3, 4]).buffer);

    const engine = new SpessaSynthAudioEngine({
      initializeContext: async () => context,
      createSynthesizer: () => synthSpy.synth,
      soundBankLoader: { loadSoundBank },
      createSynthLayer: (ctx, layer, destination) =>
        new WebAudioSynthLayer(
          ctx as SpessaSynthEngineContext & SynthAudioContext,
          {
            engine: layer.source.engine,
            gain: layer.gain,
            pan: layer.pan,
            detuneCents: layer.detuneCents,
            releaseMs: layer.releaseMs,
          },
          destination,
        ),
    });

    expect(engine.getState()).toBe('uninitialized');
    await engine.initialize();
    expect(engine.getState()).toBe('ready');

    const layeredPreset = createTestSfPreset(
      'concert-grand-warm-pad',
      'soundfonts/MuseScore_General.sf3',
      true,
    );

    await engine.loadPreset(layeredPreset);
    expect(engine.getActivePreset()?.id).toBe('concert-grand-warm-pad');
    expect(loadSoundBank).toHaveBeenCalledTimes(1);
    expect(synthSpy.addSoundBank).toHaveBeenCalledTimes(1);
    expect(synthSpy.controllerChange).toHaveBeenCalledWith(0, MIDIControllers.reverbDepth, 0);
    expect(synthSpy.controllerChange).toHaveBeenCalledWith(0, MIDIControllers.chorusDepth, 0);

    // Note on/off
    engine.noteOn(60, 80);
    expect(synthSpy.noteOn).toHaveBeenCalledTimes(1);
    expect(synthSpy.noteOn.mock.calls[0]?.[0]).toBe(0);
    expect(synthSpy.noteOn.mock.calls[0]?.[1]).toBe(60);

    engine.noteOff(60);
    expect(synthSpy.noteOff).toHaveBeenCalledWith(0, 60);

    // Pedals CC64 / CC66 / CC67
    engine.setPedal('sustain', 100);
    engine.setPedal('sostenuto', 127);
    engine.setPedal('soft', 90);
    expect(synthSpy.controllerChange).toHaveBeenCalledWith(0, MIDIControllers.sustainPedal, 100);
    expect(synthSpy.controllerChange).toHaveBeenCalledWith(0, MIDIControllers.sostenutoPedal, 127);
    expect(synthSpy.controllerChange).toHaveBeenCalledWith(0, MIDIControllers.softPedal, 90);

    // Latency stats fallback (base 5ms + output 7ms = 12ms <= 15ms)
    const stats = engine.getLatencyStats();
    expect(stats.sampleRate).toBe(48000);
    expect(stats.totalEstimatedLatencyMs).toBeCloseTo(12, 4);
    expect(stats.exceedsNativeTriggerThreshold).toBe(false);

    // Update FX live
    engine.updateFx({
      ...layeredPreset.fx,
      reverb: { ...layeredPreset.fx.reverb, mix: 0.4 },
    });
    expect(engine.getActivePreset()?.fx.reverb.mix).toBe(0.4);

    // Stop all & dispose
    engine.stopAllNotes(true);
    expect(synthSpy.stopAll).toHaveBeenCalledWith(true);

    engine.dispose();
    expect(engine.getState()).toBe('disposed');
    expect(synthSpy.destroy).toHaveBeenCalledTimes(1);
    expect(() => engine.noteOn(60, 100)).toThrow();
  });

  it('replaces the per-channel soundbank when switching presets', async () => {
    const context = createFakeContext();
    const synthSpy = createSynthSpy();
    const loadSoundBank = vi.fn(async () => new Uint8Array([1, 2, 3, 4]).buffer);

    const engine = new SpessaSynthAudioEngine({
      initializeContext: async () => context,
      createSynthesizer: () => synthSpy.synth,
      soundBankLoader: { loadSoundBank },
    });

    await engine.initialize();
    const piano = createTestSfPreset('bank-a', 'soundfonts/MuseScore_General.sf3');
    const organ = createTestSfPreset('bank-b', 'soundfonts/Custom_Organ.sf2');

    await engine.loadPreset(piano);
    await engine.loadPreset(organ);

    expect(synthSpy.addSoundBank).toHaveBeenCalledTimes(2);
    expect(synthSpy.addSoundBank.mock.calls[0]?.[1]).toBe('layer-ch-0');
    expect(synthSpy.addSoundBank.mock.calls[1]?.[1]).toBe('layer-ch-0');
    expect(synthSpy.addSoundBank.mock.calls[0]?.[2]).toBe(0);
    expect(synthSpy.addSoundBank.mock.calls[1]?.[2]).toBe(0);
  });

  it('rejects noteOn when engine is not ready or has no active preset', async () => {
    const context = createFakeContext();
    const synthSpy = createSynthSpy();
    const engine = new SpessaSynthAudioEngine({
      initializeContext: async () => context,
      createSynthesizer: () => synthSpy.synth,
      soundBankLoader: { loadSoundBank: async () => new Uint8Array([1, 2]).buffer },
    });

    expect(() => engine.noteOn(60, 100)).toThrow();
    await engine.initialize();
    expect(() => engine.noteOn(60, 100)).toThrow();
  });
});
