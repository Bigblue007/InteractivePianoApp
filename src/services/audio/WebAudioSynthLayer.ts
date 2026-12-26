import {
  MidiNoteSchema,
  MidiVelocitySchema,
} from './schemas/soundPreset.schema';
import type { PedalType } from './ports/AudioEngine';
import type {
  AudioNodeLike,
  AudioParamLike,
  BiquadFilterNodeLike,
  GainNodeLike,
  OscillatorNodeLike,
  StereoPannerNodeLike,
} from './dsp/AudioDspChain';

export type SynthEngineKind = 'acoustic-piano' | 'fm-epiano' | 'warm-pad';

export const MIN_RELEASE_MS = 20;
const MAX_VOICES = 64;
const MIDI_A4 = 69;
const A4_FREQUENCY_HZ = 440;
const SOFT_PEDAL_GAIN_FACTOR = 0.7;

export interface SynthOscillatorNodeLike extends OscillatorNodeLike {
  readonly detune: AudioParamLike;
  onended: (() => void) | null;
}

export interface SynthAudioContext {
  readonly currentTime: number;
  readonly sampleRate: number;
  createGain(): GainNodeLike;
  createOscillator(): SynthOscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createStereoPanner(): StereoPannerNodeLike;
}

export interface WebAudioSynthLayerOptions {
  engine: SynthEngineKind;
  gain: number;
  pan: number;
  detuneCents: number;
  releaseMs: number;
}

interface Voice {
  readonly midi: number;
  readonly nodes: AudioNodeLike[];
  readonly oscillators: SynthOscillatorNodeLike[];
  readonly envelope: GainNodeLike;
  physicalHeld: boolean;
  sostenutoLatched: boolean;
  releasing: boolean;
  cleaned: boolean;
}

function midiToFrequencyHz(midi: number): number {
  return A4_FREQUENCY_HZ * Math.pow(2, (midi - MIDI_A4) / 12);
}

function validateOptions(options: WebAudioSynthLayerOptions): void {
  if (!Number.isFinite(options.gain) || options.gain < 0 || options.gain > 2) {
    throw new RangeError(`Gain vrstvy musí být v rozsahu 0..2 (získáno: ${String(options.gain)})`);
  }
  if (!Number.isFinite(options.pan) || options.pan < -1 || options.pan > 1) {
    throw new RangeError(`Pan vrstvy musí být v rozsahu -1..1 (získáno: ${String(options.pan)})`);
  }
  if (!Number.isFinite(options.detuneCents) || options.detuneCents < -100 || options.detuneCents > 100) {
    throw new RangeError(
      `Detune vrstvy musí být v rozsahu -100..100 centů (získáno: ${String(options.detuneCents)})`,
    );
  }
  if (!Number.isFinite(options.releaseMs) || options.releaseMs < MIN_RELEASE_MS) {
    throw new RangeError(
      `Release musí být alespoň ${String(MIN_RELEASE_MS)} ms (získáno: ${String(options.releaseMs)})`,
    );
  }
}

export class WebAudioSynthLayer {
  private readonly context: SynthAudioContext;
  private readonly options: WebAudioSynthLayerOptions;
  private readonly layerGain: GainNodeLike;
  private readonly panner: StereoPannerNodeLike;
  private readonly voices: Voice[] = [];

  private sustainActive = false;
  private sostenutoActive = false;
  private softActive = false;
  private disposed = false;

  constructor(
    context: SynthAudioContext,
    options: WebAudioSynthLayerOptions,
    destination?: AudioNodeLike,
  ) {
    validateOptions(options);
    this.context = context;
    this.options = { ...options };

    this.layerGain = context.createGain();
    this.layerGain.gain.setValueAtTime(options.gain, context.currentTime);
    this.panner = context.createStereoPanner();
    this.panner.pan.setValueAtTime(options.pan, context.currentTime);
    this.layerGain.connect(this.panner);
    if (destination) {
      this.panner.connect(destination);
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('WebAudioSynthLayer is disposed');
    }
  }

  private releaseTimeConstantSec(): number {
    const releaseSec = Math.max(MIN_RELEASE_MS, this.options.releaseMs) / 1000;
    return releaseSec / 5;
  }

  noteOn(midi: number, velocity: number): void {
    this.assertNotDisposed();
    const note = MidiNoteSchema.parse(midi);
    const vel = MidiVelocitySchema.parse(velocity);

    if (vel === 0) {
      this.noteOff(note);
      return;
    }

    if (this.voices.length >= MAX_VOICES) {
      const oldest = this.voices[0];
      if (oldest) {
        this.releaseVoice(oldest, MIN_RELEASE_MS);
      }
    }

    const now = this.context.currentTime;
    const frequency = midiToFrequencyHz(note);
    const envelope = this.context.createGain();
    const envelopeGain = envelope.gain;
    const softFactor = this.softActive ? SOFT_PEDAL_GAIN_FACTOR : 1;
    const normalizedVelocity = vel / 127;
    const peakGain = Math.max(0.0001, Math.pow(normalizedVelocity, 1.5) * 0.35 * softFactor);

    const nodes: AudioNodeLike[] = [];
    const oscillators: SynthOscillatorNodeLike[] = [];

    switch (this.options.engine) {
      case 'acoustic-piano': {
        const fundamental = this.context.createOscillator();
        fundamental.type = 'triangle';
        fundamental.frequency.setValueAtTime(frequency, now);
        const harmonic = this.context.createOscillator();
        harmonic.type = 'sine';
        harmonic.frequency.setValueAtTime(frequency * 2, now);
        const harmonicGain = this.context.createGain();
        harmonicGain.gain.setValueAtTime(0.22, now);
        const filter = this.context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(
          Math.min(16000, Math.max(800, frequency * 7)),
          now,
        );
        filter.Q.setValueAtTime(0.7, now);

        fundamental.connect(envelope);
        harmonic.connect(harmonicGain);
        harmonicGain.connect(envelope);
        envelope.connect(filter);
        filter.connect(this.layerGain);

        nodes.push(envelope, filter, harmonicGain);
        oscillators.push(fundamental, harmonic);
        envelopeGain.setValueAtTime(0, now);
        envelopeGain.setTargetAtTime(peakGain, now, 0.004);
        break;
      }
      case 'fm-epiano': {
        const carrier = this.context.createOscillator();
        carrier.type = 'sine';
        carrier.frequency.setValueAtTime(frequency, now);
        const modulator = this.context.createOscillator();
        modulator.type = 'sine';
        modulator.frequency.setValueAtTime(frequency * 14, now);
        const modulationGain = this.context.createGain();
        modulationGain.gain.setValueAtTime(frequency * (1.2 + normalizedVelocity * 2.2), now);
        modulator.connect(modulationGain);
        modulationGain.connect(carrier.frequency);

        const filter = this.context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(9000, now);
        filter.Q.setValueAtTime(0.5, now);

        carrier.connect(envelope);
        envelope.connect(filter);
        filter.connect(this.layerGain);

        nodes.push(envelope, filter, modulationGain);
        oscillators.push(carrier, modulator);
        envelopeGain.setValueAtTime(0, now);
        envelopeGain.setTargetAtTime(peakGain, now, 0.003);
        break;
      }
      case 'warm-pad': {
        const left = this.context.createOscillator();
        left.type = 'sawtooth';
        left.frequency.setValueAtTime(frequency, now);
        const right = this.context.createOscillator();
        right.type = 'sawtooth';
        right.frequency.setValueAtTime(frequency, now);
        right.detune.setValueAtTime(this.options.detuneCents, now);

        const filter = this.context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(2200, now);
        filter.Q.setValueAtTime(0.8, now);

        left.connect(envelope);
        right.connect(envelope);
        envelope.connect(filter);
        filter.connect(this.layerGain);

        nodes.push(envelope, filter);
        oscillators.push(left, right);
        envelopeGain.setValueAtTime(0, now);
        envelopeGain.setTargetAtTime(peakGain, now, 0.12);
        break;
      }
    }

    const voice: Voice = {
      midi: note,
      nodes,
      oscillators,
      envelope,
      physicalHeld: true,
      sostenutoLatched: false,
      releasing: false,
      cleaned: false,
    };
    this.voices.push(voice);

    for (const oscillator of oscillators) {
      oscillator.onended = () => {
        this.cleanupVoice(voice);
      };
      oscillator.start(now);
    }
  }

  noteOff(midi: number): void {
    this.assertNotDisposed();
    const note = MidiNoteSchema.parse(midi);
    for (const voice of this.voices) {
      if (voice.midi !== note || voice.releasing) {
        continue;
      }
      voice.physicalHeld = false;
      if (this.sustainActive || voice.sostenutoLatched) {
        continue;
      }
      this.releaseVoice(voice, this.options.releaseMs);
    }
  }

  setPedal(pedal: PedalType, value: number): void {
    this.assertNotDisposed();
    const parsedValue = MidiVelocitySchema.parse(value);
    const active = parsedValue >= 64;

    switch (pedal) {
      case 'sustain': {
        const wasActive = this.sustainActive;
        this.sustainActive = active;
        if (wasActive && !active) {
          this.releasePedaledVoices();
        }
        break;
      }
      case 'sostenuto': {
        if (active && !this.sostenutoActive) {
          for (const voice of this.voices) {
            if (voice.physicalHeld && !voice.releasing) {
              voice.sostenutoLatched = true;
            }
          }
        } else if (!active && this.sostenutoActive) {
          for (const voice of this.voices) {
            if (!voice.sostenutoLatched) {
              continue;
            }
            voice.sostenutoLatched = false;
            if (!voice.physicalHeld && !this.sustainActive && !voice.releasing) {
              this.releaseVoice(voice, this.options.releaseMs);
            }
          }
        }
        this.sostenutoActive = active;
        break;
      }
      case 'soft': {
        this.softActive = active;
        break;
      }
    }
  }

  private releasePedaledVoices(): void {
    for (const voice of this.voices) {
      if (
        !voice.physicalHeld &&
        !voice.sostenutoLatched &&
        !voice.releasing
      ) {
        this.releaseVoice(voice, this.options.releaseMs);
      }
    }
  }

  private releaseVoice(voice: Voice, releaseMs: number): void {
    if (voice.releasing || voice.cleaned) {
      return;
    }
    voice.releasing = true;
    voice.physicalHeld = false;

    const now = this.context.currentTime;
    const releaseSec = Math.max(MIN_RELEASE_MS, releaseMs) / 1000;
    const timeConstant = releaseMs === this.options.releaseMs
      ? this.releaseTimeConstantSec()
      : releaseSec / 5;

    voice.envelope.gain.setTargetAtTime(0, now, timeConstant);
    for (const oscillator of voice.oscillators) {
      oscillator.stop(now + releaseSec);
    }
  }

  private cleanupVoice(voice: Voice): void {
    if (voice.cleaned) {
      return;
    }
    voice.cleaned = true;
    for (const oscillator of voice.oscillators) {
      oscillator.onended = null;
    }
    for (const node of voice.nodes) {
      node.disconnect();
    }
    for (const oscillator of voice.oscillators) {
      oscillator.disconnect();
    }
    const index = this.voices.indexOf(voice);
    if (index >= 0) {
      this.voices.splice(index, 1);
    }
  }

  stopAllNotes(force = false): void {
    if (this.disposed) {
      return;
    }
    for (const voice of [...this.voices]) {
      this.releaseVoice(voice, force ? MIN_RELEASE_MS : this.options.releaseMs);
    }
  }

  connect(destination: AudioNodeLike): void {
    this.assertNotDisposed();
    this.panner.connect(destination);
  }

  getActiveVoiceCount(): number {
    return this.voices.length;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    for (const voice of [...this.voices]) {
      this.cleanupVoice(voice);
    }
    this.layerGain.disconnect();
    this.panner.disconnect();
    this.disposed = true;
  }
}
