export const TARGET_SAMPLE_RATE = 48000;

/**
 * Správce AudioContext - zajišťuje singleton instanci na sjednocené frekvenci 48 kHz.
 * Dynamické zpracování (EQ, Chorus, Convolution Reverb, Soft Limiter) přebírá AudioDspChain.
 */
export class AudioContextManager {
  private static instance: AudioContext | null = null;
  private static masterGainNode: GainNode | null = null;

  /**
   * Získá nebo vytvoří AudioContext (48 kHz, interactive latencyHint).
   */
  static getContext(): AudioContext {
    if (!AudioContextManager.instance) {
      AudioContextManager.instance = new AudioContext({
        sampleRate: TARGET_SAMPLE_RATE,
        latencyHint: 'interactive',
      });
    }
    return AudioContextManager.instance;
  }

  /**
   * Získá nebo vytvoří čistý master výstupní gain uzel napojený přímo na destination.
   * Ponecháno kvůli zpětné kompatibilitě legacy modulů do integrace v Task 8 (#19).
   */
  static getMasterDestination(context: AudioContext): AudioNode {
    if (!AudioContextManager.masterGainNode) {
      const masterGain = context.createGain();
      masterGain.gain.setValueAtTime(1.0, context.currentTime);
      masterGain.connect(context.destination);
      AudioContextManager.masterGainNode = masterGain;
    }
    return AudioContextManager.masterGainNode;
  }

  /**
   * Inicializuje AudioContext (vyžaduje uživatelské gesto).
   */
  static async initialize(): Promise<AudioContext> {
    const context = AudioContextManager.getContext();
    if (context.state === 'suspended') {
      await context.resume();
    }
    return context;
  }

  /**
   * Odpojí master gain uzel a zavře AudioContext.
   */
  static close(): void {
    if (AudioContextManager.masterGainNode) {
      AudioContextManager.masterGainNode.disconnect();
      AudioContextManager.masterGainNode = null;
    }
    if (AudioContextManager.instance) {
      void AudioContextManager.instance.close();
      AudioContextManager.instance = null;
    }
  }

  /**
   * Zkontroluje, zda je AudioContext aktivní.
   */
  static isInitialized(): boolean {
    return (
      AudioContextManager.instance !== null &&
      AudioContextManager.instance.state === 'running'
    );
  }
}
