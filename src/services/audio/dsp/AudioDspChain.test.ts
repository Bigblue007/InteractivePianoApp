import { describe, expect, it } from 'vitest';
import type { DspFxChainConfig } from '../schemas/soundPreset.schema';
import {
  AudioDspChain,
  type AudioDspContext,
  type AudioNodeLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type ConvolverNodeLike,
  type DelayNodeLike,
  type DynamicsCompressorNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
  type StereoPannerNodeLike,
} from './AudioDspChain';
import type { AudioBufferLike } from './impulseResponse';

interface ParamRecord {
  target: number;
  startTime: number;
  timeConstant: number;
}

class MockAudioParam implements AudioParamLike {
  value = 0;
  readonly targetCalls: ParamRecord[] = [];
  readonly valueCalls: Array<{ value: number; startTime: number }> = [];

  setValueAtTime(value: number, startTime: number): AudioParamLike {
    this.value = value;
    this.valueCalls.push({ value, startTime });
    return this;
  }

  setTargetAtTime(target: number, startTime: number, timeConstant: number): AudioParamLike {
    this.value = target;
    this.targetCalls.push({ target, startTime, timeConstant });
    return this;
  }
}

class MockAudioNode implements AudioNodeLike {
  readonly connectedNodes: AudioNodeLike[] = [];
  readonly connectedParams: AudioParamLike[] = [];
  disconnectCalls = 0;

  connect(destinationNode: AudioNodeLike): AudioNodeLike;
  connect(destinationParam: AudioParamLike): void;
  connect(destination: AudioNodeLike | AudioParamLike): AudioNodeLike | void {
    if ('disconnect' in destination) {
      this.connectedNodes.push(destination);
      return destination;
    }
    this.connectedParams.push(destination);
  }

  disconnect(): void {
    this.disconnectCalls += 1;
  }
}

class MockGainNode extends MockAudioNode implements GainNodeLike {
  readonly gain = new MockAudioParam();
}

class MockBiquadFilterNode extends MockAudioNode implements BiquadFilterNodeLike {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new MockAudioParam();
  readonly Q = new MockAudioParam();
  readonly gain = new MockAudioParam();
}

class MockDelayNode extends MockAudioNode implements DelayNodeLike {
  readonly delayTime = new MockAudioParam();
}

class MockOscillatorNode extends MockAudioNode implements OscillatorNodeLike {
  type: OscillatorType = 'sine';
  readonly frequency = new MockAudioParam();
  startCalls = 0;
  stopCalls = 0;

  start(): void {
    this.startCalls += 1;
  }

  stop(): void {
    this.stopCalls += 1;
  }
}

class MockStereoPannerNode extends MockAudioNode implements StereoPannerNodeLike {
  readonly pan = new MockAudioParam();
}

class MockConvolverNode extends MockAudioNode implements ConvolverNodeLike<AudioBufferLike> {
  buffer: AudioBufferLike | null = null;
}

class MockDynamicsCompressorNode extends MockAudioNode implements DynamicsCompressorNodeLike {
  readonly threshold = new MockAudioParam();
  readonly knee = new MockAudioParam();
  readonly ratio = new MockAudioParam();
  readonly attack = new MockAudioParam();
  readonly release = new MockAudioParam();
}

interface MockAudioEnv {
  context: AudioDspContext<AudioBufferLike>;
  nodes: MockAudioNode[];
  oscillators: MockOscillatorNode[];
  convolvers: MockConvolverNode[];
  gains: MockGainNode[];
  filters: MockBiquadFilterNode[];
  compressors: MockDynamicsCompressorNode[];
  destination: MockAudioNode;
  getCreateBufferCallCount: () => number;
  advanceTime: (seconds: number) => void;
}

function createMockAudioEnv(): MockAudioEnv {
  let currentTime = 1.0;
  let createBufferCallCount = 0;
  const nodes: MockAudioNode[] = [];
  const oscillators: MockOscillatorNode[] = [];
  const convolvers: MockConvolverNode[] = [];
  const gains: MockGainNode[] = [];
  const filters: MockBiquadFilterNode[] = [];
  const compressors: MockDynamicsCompressorNode[] = [];
  const destination = new MockAudioNode();

  const register = <T extends MockAudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const context: AudioDspContext<AudioBufferLike> = {
    get currentTime() {
      return currentTime;
    },
    sampleRate: 48000,
    createGain: () => {
      const node = register(new MockGainNode());
      gains.push(node);
      return node;
    },
    createBiquadFilter: () => {
      const node = register(new MockBiquadFilterNode());
      filters.push(node);
      return node;
    },
    createDelay: () => register(new MockDelayNode()),
    createOscillator: () => {
      const node = register(new MockOscillatorNode());
      oscillators.push(node);
      return node;
    },
    createStereoPanner: () => register(new MockStereoPannerNode()),
    createConvolver: () => {
      const node = register(new MockConvolverNode());
      convolvers.push(node);
      return node;
    },
    createDynamicsCompressor: () => {
      const node = register(new MockDynamicsCompressorNode());
      compressors.push(node);
      return node;
    },
    createBuffer: (numberOfChannels: number, length: number, sampleRate: number) => {
      createBufferCallCount += 1;
      const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
      return {
        sampleRate,
        length,
        numberOfChannels,
        getChannelData(channel: number): Float32Array {
          const data = channels[channel];
          if (!data) {
            throw new RangeError(`Channel ${String(channel)} out of bounds`);
          }
          return data;
        },
      };
    },
  };

  return {
    context,
    nodes,
    oscillators,
    convolvers,
    gains,
    filters,
    compressors,
    destination,
    getCreateBufferCallCount: () => createBufferCallCount,
    advanceTime: (seconds: number) => {
      currentTime += seconds;
    },
  };
}

function createBaseConfig(): DspFxChainConfig {
  return {
    eq: {
      enabled: true,
      lowGainDb: 2,
      midGainDb: -1,
      midFrequencyHz: 1200,
      highGainDb: 3,
    },
    chorus: {
      enabled: true,
      mix: 0.3,
      rateHz: 1.2,
      depthMs: 4.0,
    },
    reverb: {
      enabled: true,
      mix: 0.25,
      decaySec: 1.5,
      preDelayMs: 20,
      dampingHz: 6000,
    },
    limiter: {
      enabled: true,
      thresholdDb: -1.5,
      releaseMs: 120,
    },
  };
}

describe('AudioDspChain', () => {
  it('initializes nodes, starts chorus LFO, generates IR buffer, and connects to destination', () => {
    const env = createMockAudioEnv();
    const chain = new AudioDspChain(env.context, createBaseConfig(), env.destination);

    expect(env.oscillators).toHaveLength(1);
    expect(env.oscillators[0].startCalls).toBe(1);
    expect(env.convolvers).toHaveLength(1);
    expect(env.convolvers[0].buffer).not.toBeNull();
    expect(env.getCreateBufferCallCount()).toBe(1);
    expect(chain.getOutputNode()).toBeDefined();
    expect(env.gains[env.gains.length - 1].connectedNodes).toContain(env.destination);
    expect(env.compressors[0].threshold.value).toBe(-1.5);
    expect(env.compressors[0].ratio.value).toBe(20);
  });

  it('updates FX smoothly via setTargetAtTime and bypasses disabled stages', () => {
    const env = createMockAudioEnv();
    const chain = new AudioDspChain(env.context, createBaseConfig());
    env.advanceTime(0.5);

    const disabledConfig: DspFxChainConfig = {
      eq: {
        enabled: false,
        lowGainDb: 6,
        midGainDb: 4,
        midFrequencyHz: 900,
        highGainDb: 5,
      },
      chorus: {
        enabled: false,
        mix: 0.8,
        rateHz: 2.5,
        depthMs: 8.0,
      },
      reverb: {
        enabled: false,
        mix: 0.7,
        decaySec: 1.5,
        preDelayMs: 35,
        dampingHz: 6000,
      },
      limiter: {
        enabled: false,
        thresholdDb: -6,
        releaseMs: 200,
      },
    };

    chain.updateConfig(disabledConfig);

    // EQ gains bypassed to 0 dB
    expect(env.filters[0].gain.value).toBe(0);
    expect(env.filters[1].gain.value).toBe(0);
    expect(env.filters[2].gain.value).toBe(0);
    const lowShelfCalls = env.filters[0].gain.targetCalls;
    expect(lowShelfCalls[lowShelfCalls.length - 1]?.startTime).toBe(1.5);

    // Limiter bypassed (threshold 0, knee 0, ratio 1)
    expect(env.compressors[0].threshold.value).toBe(0);
    expect(env.compressors[0].knee.value).toBe(0);
    expect(env.compressors[0].ratio.value).toBe(1);

    // IR buffer NOT regenerated when decaySec and dampingHz are unchanged
    expect(env.getCreateBufferCallCount()).toBe(1);
    expect(chain.getConfig()).toEqual(disabledConfig);
  });

  it('regenerates IR buffer only when decaySec or dampingHz changes', () => {
    const env = createMockAudioEnv();
    const chain = new AudioDspChain(env.context, createBaseConfig());
    expect(env.getCreateBufferCallCount()).toBe(1);

    const sameIr = createBaseConfig();
    sameIr.reverb.mix = 0.5;
    sameIr.reverb.preDelayMs = 40;
    chain.updateConfig(sameIr);
    expect(env.getCreateBufferCallCount()).toBe(1);

    const newDecay = createBaseConfig();
    newDecay.reverb.decaySec = 2.5;
    chain.updateConfig(newDecay);
    expect(env.getCreateBufferCallCount()).toBe(2);

    const newDamping = { ...newDecay, reverb: { ...newDecay.reverb, dampingHz: 4000 } };
    chain.updateConfig(newDamping);
    expect(env.getCreateBufferCallCount()).toBe(3);
  });

  it('updates master volume smoothly and rejects out-of-range values', () => {
    const env = createMockAudioEnv();
    const chain = new AudioDspChain(env.context, createBaseConfig());
    const masterGain = env.gains[env.gains.length - 2];

    chain.setMasterVolume(0.6);
    expect(masterGain.gain.value).toBe(0.6);
    expect(masterGain.gain.targetCalls.length).toBeGreaterThan(0);

    expect(() => chain.setMasterVolume(-0.1)).toThrow(RangeError);
    expect(() => chain.setMasterVolume(2.5)).toThrow(RangeError);
    expect(() => chain.setMasterVolume(Number.NaN)).toThrow(RangeError);
  });

  it('stops LFO, clears IR buffer, disconnects every node, and is idempotent on dispose()', () => {
    const env = createMockAudioEnv();
    const chain = new AudioDspChain(env.context, createBaseConfig());

    chain.dispose();
    expect(chain.isDisposed()).toBe(true);
    expect(env.oscillators[0].stopCalls).toBe(1);
    expect(env.convolvers[0].buffer).toBeNull();
    expect(env.nodes.every((node) => node.disconnectCalls === 1)).toBe(true);

    // Idempotent second call
    chain.dispose();
    expect(env.oscillators[0].stopCalls).toBe(1);
    expect(env.nodes.every((node) => node.disconnectCalls === 1)).toBe(true);

    // Rejects operations after dispose
    expect(() => chain.updateConfig(createBaseConfig())).toThrow('AudioDspChain is disposed');
    expect(() => chain.setMasterVolume(0.5)).toThrow('AudioDspChain is disposed');
    expect(() => chain.connect(env.destination)).toThrow('AudioDspChain is disposed');
  });
});
