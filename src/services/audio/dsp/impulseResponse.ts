export interface AudioBufferLike {
  readonly sampleRate: number;
  readonly length: number;
  readonly numberOfChannels: number;
  getChannelData(channel: number): Float32Array;
}

export interface ImpulseResponseContext<TBuffer extends AudioBufferLike = AudioBufferLike> {
  readonly sampleRate: number;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): TBuffer;
}

export interface ImpulseResponseOptions {
  sampleRate: number;
  decaySec: number;
  dampingHz: number;
  seed?: number;
}

export interface ImpulseResponseSamples {
  left: Float32Array;
  right: Float32Array;
  length: number;
}

export const DEFAULT_IR_SEED = 0x4841524d;

const RT60_LN = 6.907755278982137;
const TARGET_PEAK = 0.5;
const EARLY_REFLECTIONS_MS: ReadonlyArray<{ delayMs: number; gain: number; stereoOffsetMs: number }> = [
  { delayMs: 6.5, gain: 0.45, stereoOffsetMs: 0.8 },
  { delayMs: 11.2, gain: 0.36, stereoOffsetMs: -1.1 },
  { delayMs: 17.8, gain: 0.28, stereoOffsetMs: 1.4 },
  { delayMs: 24.5, gain: 0.22, stereoOffsetMs: -1.7 },
  { delayMs: 32.1, gain: 0.16, stereoOffsetMs: 2.0 },
  { delayMs: 38.4, gain: 0.12, stereoOffsetMs: -1.3 },
];

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertPositiveFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`Parametr ${name} musí být kladné konečné číslo (získáno: ${String(value)})`);
  }
}

function renderChannel(
  length: number,
  sampleRate: number,
  dampingHz: number,
  seed: number,
  isRight: boolean,
): Float32Array {
  const output = new Float32Array(length);
  const nextRand = createMulberry32(seed);
  const fadeInSamples = Math.max(1, Math.round(sampleRate * 0.002));
  const effectiveCutoff = Math.min(dampingHz, sampleRate * 0.45);
  const alpha = 1 - Math.exp((-2 * Math.PI * effectiveCutoff) / sampleRate);

  let lpState = 0;

  for (let i = 0; i < length; i += 1) {
    const white = nextRand() * 2 - 1;
    const fadeIn = i < fadeInSamples ? i / fadeInSamples : 1;
    const envelope = Math.exp((-RT60_LN * i) / length) * fadeIn;
    const dampedInput = white * envelope;
    lpState += alpha * (dampedInput - lpState);
    output[i] = lpState;
  }

  for (const tap of EARLY_REFLECTIONS_MS) {
    const tapDelayMs = tap.delayMs + (isRight ? tap.stereoOffsetMs : -tap.stereoOffsetMs);
    const index = Math.round((Math.max(0.5, tapDelayMs) / 1000) * sampleRate);
    if (index >= 0 && index < length) {
      output[index] += isRight ? tap.gain * 0.96 : tap.gain;
    }
  }

  return output;
}

export function generateImpulseResponseSamples(options: ImpulseResponseOptions): ImpulseResponseSamples {
  assertPositiveFinite(options.sampleRate, 'sampleRate');
  assertPositiveFinite(options.decaySec, 'decaySec');
  assertPositiveFinite(options.dampingHz, 'dampingHz');

  const seed = options.seed ?? DEFAULT_IR_SEED;
  if (!Number.isFinite(seed)) {
    throw new RangeError(`Parametr seed musí být konečné číslo (získáno: ${String(seed)})`);
  }

  const length = Math.max(1, Math.round(options.sampleRate * options.decaySec));
  const left = renderChannel(length, options.sampleRate, options.dampingHz, seed, false);
  const right = renderChannel(
    length,
    options.sampleRate,
    options.dampingHz,
    (seed ^ 0x9e3779b9) >>> 0,
    true,
  );

  let peak = 0;
  for (let i = 0; i < length; i += 1) {
    const absL = Math.abs(left[i]);
    const absR = Math.abs(right[i]);
    if (absL > peak) peak = absL;
    if (absR > peak) peak = absR;
  }

  if (peak > TARGET_PEAK) {
    const scale = TARGET_PEAK / peak;
    for (let i = 0; i < length; i += 1) {
      left[i] *= scale;
      right[i] *= scale;
    }
  }

  return { left, right, length };
}

export function createImpulseResponseBuffer<TBuffer extends AudioBufferLike>(
  context: ImpulseResponseContext<TBuffer>,
  options: Omit<ImpulseResponseOptions, 'sampleRate'>,
): TBuffer {
  const samples = generateImpulseResponseSamples({
    sampleRate: context.sampleRate,
    decaySec: options.decaySec,
    dampingHz: options.dampingHz,
    seed: options.seed,
  });

  const buffer = context.createBuffer(2, samples.length, context.sampleRate);
  buffer.getChannelData(0).set(samples.left);
  buffer.getChannelData(1).set(samples.right);
  return buffer;
}
