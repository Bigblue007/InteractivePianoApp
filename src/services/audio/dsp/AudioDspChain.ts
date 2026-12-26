import {
  DspFxChainConfigSchema,
  type DspFxChainConfig,
} from '../schemas/soundPreset.schema';
import {
  createImpulseResponseBuffer,
  type AudioBufferLike,
} from './impulseResponse';

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): AudioParamLike;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): AudioParamLike;
}

export interface AudioNodeLike {
  connect(destinationNode: AudioNodeLike): AudioNodeLike;
  connect(destinationParam: AudioParamLike): void;
  disconnect(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
  readonly gain: AudioParamLike;
}

export interface DelayNodeLike extends AudioNodeLike {
  readonly delayTime: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  readonly frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface StereoPannerNodeLike extends AudioNodeLike {
  readonly pan: AudioParamLike;
}

export interface ConvolverNodeLike<TBuffer extends AudioBufferLike = AudioBufferLike>
  extends AudioNodeLike {
  buffer: TBuffer | null;
}

export interface DynamicsCompressorNodeLike extends AudioNodeLike {
  readonly threshold: AudioParamLike;
  readonly knee: AudioParamLike;
  readonly ratio: AudioParamLike;
  readonly attack: AudioParamLike;
  readonly release: AudioParamLike;
}

export interface AudioDspContext<TBuffer extends AudioBufferLike = AudioBufferLike> {
  readonly currentTime: number;
  readonly sampleRate: number;
  createGain(): GainNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createDelay(maxDelayTime?: number): DelayNodeLike;
  createOscillator(): OscillatorNodeLike;
  createStereoPanner(): StereoPannerNodeLike;
  createConvolver(): ConvolverNodeLike<TBuffer>;
  createDynamicsCompressor(): DynamicsCompressorNodeLike;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): TBuffer;
}

const SMOOTH_TIME_CONSTANT_SEC = 0.015;
const LOW_SHELF_FREQ_HZ = 120;
const HIGH_SHELF_FREQ_HZ = 4500;
const MID_PEAK_Q = 1.0;
const CHORUS_BASE_DELAY_SEC = 0.015;
const CHORUS_MAX_DELAY_SEC = 0.06;
const CHORUS_PAN_SPREAD = 0.7;
const MAX_PRE_DELAY_SEC = 0.15;
const LIMITER_KNEE_DB = 2.0;
const LIMITER_RATIO = 20;
const LIMITER_ATTACK_SEC = 0.002;
const DEFAULT_MASTER_VOLUME = 1.0;
const MAX_MASTER_VOLUME = 2.0;

function cloneFxConfig(config: DspFxChainConfig): DspFxChainConfig {
  return {
    eq: { ...config.eq },
    chorus: { ...config.chorus },
    reverb: { ...config.reverb },
    limiter: { ...config.limiter },
  };
}

export class AudioDspChain<TBuffer extends AudioBufferLike = AudioBufferLike> {
  private readonly context: AudioDspContext<TBuffer>;
  private readonly allNodes: AudioNodeLike[] = [];

  private readonly inputNode: GainNodeLike;
  private readonly lowShelf: BiquadFilterNodeLike;
  private readonly midPeak: BiquadFilterNodeLike;
  private readonly highShelf: BiquadFilterNodeLike;
  private readonly eqOut: GainNodeLike;

  private readonly chorusDryGain: GainNodeLike;
  private readonly chorusWetGain: GainNodeLike;
  private readonly chorusDelayL: DelayNodeLike;
  private readonly chorusDelayR: DelayNodeLike;
  private readonly chorusPanL: StereoPannerNodeLike;
  private readonly chorusPanR: StereoPannerNodeLike;
  private readonly chorusLfo: OscillatorNodeLike;
  private readonly chorusLfoGainL: GainNodeLike;
  private readonly chorusLfoGainR: GainNodeLike;
  private readonly chorusMerge: GainNodeLike;

  private readonly reverbDryGain: GainNodeLike;
  private readonly reverbWetGain: GainNodeLike;
  private readonly reverbPreDelay: DelayNodeLike;
  private readonly reverbDamping: BiquadFilterNodeLike;
  private readonly reverbConvolver: ConvolverNodeLike<TBuffer>;
  private readonly reverbMerge: GainNodeLike;

  private readonly limiter: DynamicsCompressorNodeLike;
  private readonly masterGain: GainNodeLike;
  private readonly outputNode: GainNodeLike;

  private config: DspFxChainConfig;
  private currentIrDecaySec: number | null = null;
  private currentIrDampingHz: number | null = null;
  private disposed = false;

  constructor(
    context: AudioDspContext<TBuffer>,
    initialConfig: DspFxChainConfig,
    destination?: AudioNodeLike,
  ) {
    const parsedConfig = DspFxChainConfigSchema.parse(initialConfig);
    this.context = context;
    this.config = cloneFxConfig(parsedConfig);

    this.inputNode = this.trackNode(context.createGain());
    this.lowShelf = this.trackNode(context.createBiquadFilter());
    this.midPeak = this.trackNode(context.createBiquadFilter());
    this.highShelf = this.trackNode(context.createBiquadFilter());
    this.eqOut = this.trackNode(context.createGain());

    this.lowShelf.type = 'lowshelf';
    this.lowShelf.frequency.setValueAtTime(LOW_SHELF_FREQ_HZ, context.currentTime);
    this.midPeak.type = 'peaking';
    this.midPeak.Q.setValueAtTime(MID_PEAK_Q, context.currentTime);
    this.highShelf.type = 'highshelf';
    this.highShelf.frequency.setValueAtTime(HIGH_SHELF_FREQ_HZ, context.currentTime);

    this.chorusDryGain = this.trackNode(context.createGain());
    this.chorusWetGain = this.trackNode(context.createGain());
    this.chorusDelayL = this.trackNode(context.createDelay(CHORUS_MAX_DELAY_SEC));
    this.chorusDelayR = this.trackNode(context.createDelay(CHORUS_MAX_DELAY_SEC));
    this.chorusDelayL.delayTime.setValueAtTime(CHORUS_BASE_DELAY_SEC, context.currentTime);
    this.chorusDelayR.delayTime.setValueAtTime(CHORUS_BASE_DELAY_SEC, context.currentTime);

    this.chorusPanL = this.trackNode(context.createStereoPanner());
    this.chorusPanR = this.trackNode(context.createStereoPanner());
    this.chorusPanL.pan.setValueAtTime(-CHORUS_PAN_SPREAD, context.currentTime);
    this.chorusPanR.pan.setValueAtTime(CHORUS_PAN_SPREAD, context.currentTime);

    this.chorusLfo = this.trackNode(context.createOscillator());
    this.chorusLfo.type = 'sine';
    this.chorusLfoGainL = this.trackNode(context.createGain());
    this.chorusLfoGainR = this.trackNode(context.createGain());
    this.chorusMerge = this.trackNode(context.createGain());

    this.reverbDryGain = this.trackNode(context.createGain());
    this.reverbWetGain = this.trackNode(context.createGain());
    this.reverbPreDelay = this.trackNode(context.createDelay(MAX_PRE_DELAY_SEC));
    this.reverbDamping = this.trackNode(context.createBiquadFilter());
    this.reverbDamping.type = 'lowpass';
    this.reverbConvolver = this.trackNode(context.createConvolver());
    this.reverbMerge = this.trackNode(context.createGain());

    this.limiter = this.trackNode(context.createDynamicsCompressor());
    this.limiter.attack.setValueAtTime(LIMITER_ATTACK_SEC, context.currentTime);

    this.masterGain = this.trackNode(context.createGain());
    this.masterGain.gain.setValueAtTime(DEFAULT_MASTER_VOLUME, context.currentTime);
    this.outputNode = this.trackNode(context.createGain());

    // 3-Band EQ
    this.inputNode.connect(this.lowShelf);
    this.lowShelf.connect(this.midPeak);
    this.midPeak.connect(this.highShelf);
    this.highShelf.connect(this.eqOut);

    // Stereo Chorus (dry + L/R modulated delay lines)
    this.eqOut.connect(this.chorusDryGain);
    this.chorusDryGain.connect(this.chorusMerge);

    this.eqOut.connect(this.chorusDelayL);
    this.chorusDelayL.connect(this.chorusPanL);
    this.chorusPanL.connect(this.chorusWetGain);

    this.eqOut.connect(this.chorusDelayR);
    this.chorusDelayR.connect(this.chorusPanR);
    this.chorusPanR.connect(this.chorusWetGain);

    this.chorusWetGain.connect(this.chorusMerge);

    this.chorusLfo.connect(this.chorusLfoGainL);
    this.chorusLfoGainL.connect(this.chorusDelayL.delayTime);
    this.chorusLfo.connect(this.chorusLfoGainR);
    this.chorusLfoGainR.connect(this.chorusDelayR.delayTime);

    // Convolution Reverb (dry + pre-delay -> damping -> convolver)
    this.chorusMerge.connect(this.reverbDryGain);
    this.reverbDryGain.connect(this.reverbMerge);

    this.chorusMerge.connect(this.reverbPreDelay);
    this.reverbPreDelay.connect(this.reverbDamping);
    this.reverbDamping.connect(this.reverbConvolver);
    this.reverbConvolver.connect(this.reverbWetGain);
    this.reverbWetGain.connect(this.reverbMerge);

    // Soft Limiter -> Master Gain -> Output
    this.reverbMerge.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(this.outputNode);

    if (destination) {
      this.outputNode.connect(destination);
    }

    this.chorusLfo.start();
    this.applyConfig(parsedConfig);
  }

  private trackNode<T extends AudioNodeLike>(node: T): T {
    this.allNodes.push(node);
    return node;
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('AudioDspChain is disposed');
    }
  }

  private applyConfig(config: DspFxChainConfig): void {
    const now = this.context.currentTime;

    // 3-Band EQ
    if (config.eq.enabled) {
      this.lowShelf.gain.setTargetAtTime(config.eq.lowGainDb, now, SMOOTH_TIME_CONSTANT_SEC);
      this.midPeak.frequency.setTargetAtTime(
        config.eq.midFrequencyHz,
        now,
        SMOOTH_TIME_CONSTANT_SEC,
      );
      this.midPeak.gain.setTargetAtTime(config.eq.midGainDb, now, SMOOTH_TIME_CONSTANT_SEC);
      this.highShelf.gain.setTargetAtTime(config.eq.highGainDb, now, SMOOTH_TIME_CONSTANT_SEC);
    } else {
      this.lowShelf.gain.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
      this.midPeak.gain.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
      this.highShelf.gain.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
    }

    // Stereo Chorus
    if (config.chorus.enabled) {
      const wet = config.chorus.mix;
      const depthSec = config.chorus.depthMs / 1000;
      this.chorusDryGain.gain.setTargetAtTime(1 - wet * 0.5, now, SMOOTH_TIME_CONSTANT_SEC);
      this.chorusWetGain.gain.setTargetAtTime(wet, now, SMOOTH_TIME_CONSTANT_SEC);
      this.chorusLfo.frequency.setTargetAtTime(
        config.chorus.rateHz,
        now,
        SMOOTH_TIME_CONSTANT_SEC,
      );
      this.chorusLfoGainL.gain.setTargetAtTime(depthSec, now, SMOOTH_TIME_CONSTANT_SEC);
      this.chorusLfoGainR.gain.setTargetAtTime(-depthSec, now, SMOOTH_TIME_CONSTANT_SEC);
    } else {
      this.chorusDryGain.gain.setTargetAtTime(1, now, SMOOTH_TIME_CONSTANT_SEC);
      this.chorusWetGain.gain.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
      this.chorusLfoGainL.gain.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
      this.chorusLfoGainR.gain.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
    }

    // Convolution Reverb
    const needsNewIr =
      this.reverbConvolver.buffer === null ||
      this.currentIrDecaySec !== config.reverb.decaySec ||
      this.currentIrDampingHz !== config.reverb.dampingHz;

    if (needsNewIr) {
      this.reverbConvolver.buffer = createImpulseResponseBuffer(this.context, {
        decaySec: config.reverb.decaySec,
        dampingHz: config.reverb.dampingHz,
      });
      this.currentIrDecaySec = config.reverb.decaySec;
      this.currentIrDampingHz = config.reverb.dampingHz;
    }

    this.reverbPreDelay.delayTime.setTargetAtTime(
      config.reverb.preDelayMs / 1000,
      now,
      SMOOTH_TIME_CONSTANT_SEC,
    );
    this.reverbDamping.frequency.setTargetAtTime(
      config.reverb.dampingHz,
      now,
      SMOOTH_TIME_CONSTANT_SEC,
    );

    if (config.reverb.enabled) {
      const wet = config.reverb.mix;
      this.reverbDryGain.gain.setTargetAtTime(1 - wet * 0.5, now, SMOOTH_TIME_CONSTANT_SEC);
      this.reverbWetGain.gain.setTargetAtTime(wet, now, SMOOTH_TIME_CONSTANT_SEC);
    } else {
      this.reverbDryGain.gain.setTargetAtTime(1, now, SMOOTH_TIME_CONSTANT_SEC);
      this.reverbWetGain.gain.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
    }

    // Soft Limiter
    if (config.limiter.enabled) {
      this.limiter.threshold.setTargetAtTime(
        config.limiter.thresholdDb,
        now,
        SMOOTH_TIME_CONSTANT_SEC,
      );
      this.limiter.knee.setTargetAtTime(LIMITER_KNEE_DB, now, SMOOTH_TIME_CONSTANT_SEC);
      this.limiter.ratio.setTargetAtTime(LIMITER_RATIO, now, SMOOTH_TIME_CONSTANT_SEC);
      this.limiter.release.setTargetAtTime(
        config.limiter.releaseMs / 1000,
        now,
        SMOOTH_TIME_CONSTANT_SEC,
      );
    } else {
      this.limiter.threshold.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
      this.limiter.knee.setTargetAtTime(0, now, SMOOTH_TIME_CONSTANT_SEC);
      this.limiter.ratio.setTargetAtTime(1, now, SMOOTH_TIME_CONSTANT_SEC);
    }
  }

  getInputNode(): GainNodeLike {
    return this.inputNode;
  }

  getOutputNode(): GainNodeLike {
    return this.outputNode;
  }

  connect(destination: AudioNodeLike): void {
    this.assertNotDisposed();
    this.outputNode.connect(destination);
  }

  updateConfig(config: DspFxChainConfig): void {
    this.assertNotDisposed();
    const parsedConfig = DspFxChainConfigSchema.parse(config);
    this.config = cloneFxConfig(parsedConfig);
    this.applyConfig(parsedConfig);
  }

  setMasterVolume(volume: number): void {
    this.assertNotDisposed();
    if (!Number.isFinite(volume) || volume < 0 || volume > MAX_MASTER_VOLUME) {
      throw new RangeError(
        `Master volume musí být v rozsahu 0 až ${String(MAX_MASTER_VOLUME)} (získáno: ${String(volume)})`,
      );
    }
    this.masterGain.gain.setTargetAtTime(volume, this.context.currentTime, SMOOTH_TIME_CONSTANT_SEC);
  }

  getConfig(): DspFxChainConfig {
    return cloneFxConfig(this.config);
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.chorusLfo.stop();
    this.reverbConvolver.buffer = null;
    for (const node of this.allNodes) {
      node.disconnect();
    }
  }
}
