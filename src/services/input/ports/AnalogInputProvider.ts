export type AnalogBackendId = 'webhid-analogsense';

export interface AnalogKeySample {
  readonly code: string;
  readonly depth: number;
  readonly timestampMs: number;
}

export interface AnalogDeviceInfo {
  readonly id: string;
  readonly name: string;
  readonly vendorId: number;
  readonly productId: number;
}

export type AnalogKeySampleHandler = (sample: AnalogKeySample) => void;

export interface AnalogInputProvider {
  readonly backendId: AnalogBackendId;
  isSupported(): boolean;
  requestDevice(): Promise<AnalogDeviceInfo | null>;
  onSample(handler: AnalogKeySampleHandler): () => void;
  dispose(): void;
}

export interface AnalogInputEnvironment {
  hasWebHid(): boolean;
}

export interface AnalogInputCapabilities {
  readonly webHidSupported: boolean;
  readonly available: boolean;
}

export function createBrowserAnalogInputEnvironment(): AnalogInputEnvironment {
  return {
    hasWebHid(): boolean {
      if (typeof navigator === 'undefined') {
        return false;
      }
      const hid: unknown = Reflect.get(navigator, 'hid');
      if (typeof hid !== 'object' || hid === null) {
        return false;
      }
      const requestDevice: unknown = Reflect.get(hid, 'requestDevice');
      return typeof requestDevice === 'function';
    },
  };
}

export function detectAnalogInputCapabilities(
  environment: AnalogInputEnvironment = createBrowserAnalogInputEnvironment(),
): AnalogInputCapabilities {
  const webHidSupported = environment.hasWebHid();
  return {
    webHidSupported,
    available: webHidSupported,
  };
}
