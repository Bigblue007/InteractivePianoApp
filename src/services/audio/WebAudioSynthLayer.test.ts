import { describe, expect, it } from 'vitest';
import {
  WebAudioSynthLayer,
  type SynthAudioContext,
  type SynthOscillatorNodeLike,
} from './WebAudioSynthLayer';
import type {
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  GainNodeLike,
  StereoPannerNodeLike,
} from './dsp/AudioDspChain';

class MockAudioParam implements AudioParamLike {
  value = 0;
  readonly targetCalls: Array<{ target: number; startTime: number; timeConstant: number }> = [];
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

class MockStereoPannerNode extends MockAudioNode implements StereoPannerNodeLike {
  readonly pan = new MockAudioParam();
}

class MockOscillatorNode extends MockAudioNode implements SynthOscillatorNodeLike {
  type: OscillatorType = 'sine';
  readonly frequency = new MockAudioParam();
  readonly detune = new MockAudioParam();
  onended: (() => void) | null = null;
  startCalls = 0;
  readonly stopTimes: number[] = [];

  start(): void {
    this.startCalls += 1;
  }

  stop(when?: number): void {
    this.stopTimes.push(when ?? 0);
  }
}

interface MockEnv {
  context: SynthAudioContext;
  nodes: MockAudioNode[];
  oscillators: MockOscillatorNode[];
  gains: MockGainNode[];
  setTime: (seconds: number) => void;
}

function createMockEnv(): MockEnv {
  let time = 0;
  const nodes: MockAudioNode[] = [];
  const oscillators: MockOscillatorNode[] = [];
  const gains: MockGainNode[] = [];

  const track = <T extends MockAudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };

  const context: SynthAudioContext = {
    get currentTime() {
      return time;
    },
    sampleRate: 48000,
    createGain() {
      const node = track(new MockGainNode());
      gains.push(node);
      return node;
    },
    createOscillator() {
      const node = track(new MockOscillatorNode());
      oscillators.push(node);
      return node;
    },
    createBiquadFilter() {
      return track(new MockBiquadFilterNode());
    },
    createStereoPanner() {
      return track(new MockStereoPannerNode());
    },
  };

  return {
    context,
    nodes,
    oscillators,
    gains,
    setTime: (seconds: number) => {
      time = seconds;
    },
  };
}

describe('WebAudioSynthLayer', () => {
  it('supports all three engines', () => {
    for (const engine of ['acoustic-piano', 'fm-epiano', 'warm-pad'] as const) {
      const env = createMockEnv();
      const layer = new WebAudioSynthLayer(env.context, {
        engine,
        gain: 1,
        pan: 0,
        detuneCents: 0,
        releaseMs: 250,
      });

      layer.noteOn(60, 100);
      expect(layer.getActiveVoiceCount()).toBe(1);
      layer.dispose();
    }
  });

  it('releases damper smoothly without a gain=0 jump', () => {
    const env = createMockEnv();
    const layer = new WebAudioSynthLayer(env.context, {
      engine: 'acoustic-piano',
      gain: 1,
      pan: 0,
      detuneCents: 0,
      releaseMs: 200,
    });
    layer.noteOn(60, 100);
    const envelope = env.gains[1];

    env.setTime(1);
    layer.noteOff(60);

    const releaseCall = envelope.gain.targetCalls[envelope.gain.targetCalls.length - 1];
    expect(releaseCall).toBeDefined();
    expect(releaseCall?.target).toBe(0);
    expect(releaseCall?.timeConstant).toBeGreaterThan(0);
    expect(releaseCall?.startTime).toBe(1);
    expect(envelope.gain.valueCalls.some((call) => call.value === 0 && call.startTime === 1)).toBe(false);

    for (const oscillator of env.oscillators) {
      expect(oscillator.stopTimes).toHaveLength(1);
      expect(oscillator.stopTimes[0]).toBeGreaterThanOrEqual(1.2 - 1e-9);
    }
    layer.dispose();
  });

  it('holds noteOff while sustain pedal is down and releases on pedal up', () => {
    const env = createMockEnv();
    const layer = new WebAudioSynthLayer(env.context, {
      engine: 'fm-epiano',
      gain: 1,
      pan: 0,
      detuneCents: 0,
      releaseMs: 120,
    });

    layer.noteOn(64, 90);
    layer.setPedal('sustain', 127);
    layer.noteOff(64);
    const envelope = env.gains[1];
    expect(envelope.gain.targetCalls.some((call) => call.target === 0)).toBe(false);

    layer.setPedal('sustain', 0);
    expect(envelope.gain.targetCalls.some((call) => call.target === 0)).toBe(true);
    layer.dispose();
  });

  it('implements sostenuto latching', () => {
    const env = createMockEnv();
    const layer = new WebAudioSynthLayer(env.context, {
      engine: 'warm-pad',
      gain: 1,
      pan: 0,
      detuneCents: 0,
      releaseMs: 100,
    });

    layer.noteOn(60, 80);
    layer.setPedal('sostenuto', 127);
    layer.noteOff(60);
    expect(env.gains[1].gain.targetCalls.some((call) => call.target === 0)).toBe(false);

    layer.setPedal('sostenuto', 0);
    expect(env.gains[1].gain.targetCalls.some((call) => call.target === 0)).toBe(true);
    layer.dispose();
  });

  it('reduces peak gain with soft pedal', () => {
    const normalEnv = createMockEnv();
    const softEnv = createMockEnv();
    const options = {
      engine: 'acoustic-piano' as const,
      gain: 1,
      pan: 0,
      detuneCents: 0,
      releaseMs: 100,
    };
    const normal = new WebAudioSynthLayer(normalEnv.context, options);
    const soft = new WebAudioSynthLayer(softEnv.context, options);

    normal.noteOn(60, 100);
    soft.setPedal('soft', 127);
    soft.noteOn(60, 100);

    const normalAttack = normalEnv.gains[1].gain.targetCalls[0].target;
    const softAttack = softEnv.gains[1].gain.targetCalls[0].target;
    expect(softAttack).toBeLessThan(normalAttack);

    normal.dispose();
    soft.dispose();
  });

  it('disconnects nodes on oscillator ended', () => {
    const env = createMockEnv();
    const layer = new WebAudioSynthLayer(env.context, {
      engine: 'acoustic-piano',
      gain: 1,
      pan: 0,
      detuneCents: 0,
      releaseMs: 100,
    });
    layer.noteOn(60, 100);
    layer.noteOff(60);

    for (const oscillator of [...env.oscillators]) {
      oscillator.onended?.();
    }

    expect(layer.getActiveVoiceCount()).toBe(0);
    const voiceNodes = env.nodes.slice(2);
    for (const node of voiceNodes) {
      expect(node.disconnectCalls).toBeGreaterThanOrEqual(1);
    }
    layer.dispose();
  });

  it('disconnects all nodes on dispose without leaks', () => {
    const env = createMockEnv();
    const layer = new WebAudioSynthLayer(env.context, {
      engine: 'acoustic-piano',
      gain: 1,
      pan: 0,
      detuneCents: 0,
      releaseMs: 100,
    });
    layer.noteOn(60, 100);
    layer.noteOn(64, 100);

    layer.dispose();
    layer.dispose();

    expect(layer.isDisposed()).toBe(true);
    expect(layer.getActiveVoiceCount()).toBe(0);
    for (const node of env.nodes) {
      expect(node.disconnectCalls).toBeGreaterThanOrEqual(1);
    }
    expect(() => layer.noteOn(60, 100)).toThrow(/disposed/);
  });

  it('fails fast on invalid options and input', () => {
    const env = createMockEnv();
    expect(
      () =>
        new WebAudioSynthLayer(env.context, {
          engine: 'acoustic-piano',
          gain: 1,
          pan: 0,
          detuneCents: 0,
          releaseMs: 5,
        }),
    ).toThrow(/Release/);

    const layer = new WebAudioSynthLayer(env.context, {
      engine: 'acoustic-piano',
      gain: 1,
      pan: 0,
      detuneCents: 0,
      releaseMs: 100,
    });
    expect(() => layer.noteOn(200, 100)).toThrow();
    expect(() => layer.setPedal('sustain', 128)).toThrow();
    layer.dispose();
  });
});
