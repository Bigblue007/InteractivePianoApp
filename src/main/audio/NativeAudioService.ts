import {
  MessageChannelMain,
  utilityProcess,
  type UtilityProcess,
  type WebContents,
} from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  NativeAudioConfigSchema,
  type NativeAudioAvailability,
  type NativeAudioDeviceInfo,
  type NativeMidiDeviceInfo,
  type NativeTelemetrySnapshot,
} from '../../services/audio/schemas/nativeAudio.schema';
import {
  SoundFontRelativePathSchema,
  SoundPresetSchema,
  type SoundPreset,
} from '../../services/audio/schemas/soundPreset.schema';

export interface NativeAudioServiceOptions {
  isPackaged: boolean;
  resourcesPath: string;
  workerScriptPath: string;
  resolveVerifiedSoundFontPath: (
    sourceRoot: 'resources' | 'userData',
    relativePath: string,
  ) => Promise<string>;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeoutId: ReturnType<typeof setTimeout>;
}

const RPC_TIMEOUT_MS = 15_000;

function getPlatformBinaryCandidates(): string[] {
  if (process.platform === 'win32' && process.arch === 'x64') {
    return ['harmonia-audio.win32-x64-msvc.node', 'harmonia-audio.node'];
  }
  if (process.platform === 'linux' && process.arch === 'x64') {
    return ['harmonia-audio.linux-x64-gnu.node', 'harmonia-audio.node'];
  }
  return ['harmonia-audio.node'];
}

export function resolveNativeAddonBinaryPath(
  isPackaged: boolean,
  resourcesPath: string,
  cwd: string = process.cwd(),
): string | null {
  const candidates = getPlatformBinaryCandidates();
  const baseDirs = isPackaged
    ? [join(resourcesPath, 'native')]
    : [
        join(cwd, 'native', 'harmonia-audio'),
        join(resourcesPath, 'native'),
      ];

  for (const dir of baseDirs) {
    for (const fileName of candidates) {
      const fullPath = join(dir, fileName);
      if (existsSync(fullPath)) {
        return fullPath;
      }
    }
  }
  return null;
}

export class NativeAudioService {
  private readonly options: NativeAudioServiceOptions;
  private worker: UtilityProcess | null = null;
  private workerReadyPromise: Promise<void> | null = null;
  private nextRpcId = 1;
  private readonly pendingRpcs = new Map<number, PendingRpc>();
  private readonly cachedBankKeysByAbsPath = new Map<string, string>();

  constructor(options: NativeAudioServiceOptions) {
    this.options = options;
  }

  getAvailability(): NativeAudioAvailability {
    const binaryPath = resolveNativeAddonBinaryPath(
      this.options.isPackaged,
      this.options.resourcesPath,
    );
    if (!binaryPath) {
      return {
        available: false,
        reason: `Native audio module binary was not found for ${process.platform}-${process.arch}`,
        platform: process.platform,
      };
    }
    if (!existsSync(this.options.workerScriptPath)) {
      return {
        available: false,
        reason: 'Native audio worker entrypoint is missing from build output',
        platform: process.platform,
      };
    }
    return {
      available: true,
      reason: null,
      platform: process.platform,
    };
  }

  private async ensureWorker(): Promise<UtilityProcess> {
    if (this.worker && this.workerReadyPromise) {
      await this.workerReadyPromise;
      return this.worker;
    }

    const binaryPath = resolveNativeAddonBinaryPath(
      this.options.isPackaged,
      this.options.resourcesPath,
    );
    if (!binaryPath) {
      throw new Error(
        `Native audio binary is not available for ${process.platform}-${process.arch}`,
      );
    }

    const child = utilityProcess.fork(this.options.workerScriptPath, [], {
      serviceName: 'Harmonia Native Audio',
      stdio: 'pipe',
    });
    this.worker = child;

    this.workerReadyPromise = new Promise<void>((resolve, reject) => {
      const initTimeout = setTimeout(() => {
        reject(new Error('Native audio worker initialization timed out'));
      }, RPC_TIMEOUT_MS);

      const handleMessage = (rawMessage: unknown): void => {
        const msg = rawMessage as {
          type?: string;
          ok?: boolean;
          id?: number;
          value?: unknown;
          error?: string;
        };

        if (msg.type === 'init-result') {
          clearTimeout(initTimeout);
          if (msg.ok) {
            resolve();
          } else {
            reject(new Error(msg.error ?? 'Failed to initialize native audio addon'));
          }
          return;
        }

        if (msg.type === 'rpc-result' && typeof msg.id === 'number') {
          const pending = this.pendingRpcs.get(msg.id);
          if (!pending) {
            return;
          }
          clearTimeout(pending.timeoutId);
          this.pendingRpcs.delete(msg.id);
          if (msg.ok) {
            pending.resolve(msg.value);
          } else {
            pending.reject(new Error(msg.error ?? 'Native audio RPC failed'));
          }
        }
      };

      child.on('message', handleMessage);
      child.on('exit', (code) => {
        clearTimeout(initTimeout);
        this.rejectAllPending(new Error(`Native audio worker exited unexpectedly (code ${String(code)})`));
        if (this.worker === child) {
          this.worker = null;
          this.workerReadyPromise = null;
        }
      });

      child.postMessage({
        type: 'init',
        addonPath: binaryPath,
      });
    });

    try {
      await this.workerReadyPromise;
      return child;
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private rejectAllPending(error: Error): void {
    for (const pending of this.pendingRpcs.values()) {
      clearTimeout(pending.timeoutId);
      pending.reject(error);
    }
    this.pendingRpcs.clear();
  }

  private async invokeRpc<T>(method: string, payload?: unknown): Promise<T> {
    const child = await this.ensureWorker();
    const id = this.nextRpcId;
    this.nextRpcId += 1;

    return await new Promise<T>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        this.pendingRpcs.delete(id);
        reject(new Error(`Native audio RPC "${method}" timed out`));
      }, RPC_TIMEOUT_MS);

      this.pendingRpcs.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timeoutId,
      });

      child.postMessage({
        type: 'rpc',
        id,
        method,
        payload,
      });
    });
  }

  async connectRealtimePort(sender: WebContents): Promise<void> {
    const child = await this.ensureWorker();
    const { port1, port2 } = new MessageChannelMain();
    child.postMessage({ type: 'attach-port' }, [port1]);
    if (!sender.isDestroyed()) {
      sender.postMessage('audio-native:port', null, [port2]);
    } else {
      port2.close();
    }
  }

  async listOutputDevices(): Promise<NativeAudioDeviceInfo[]> {
    return await this.invokeRpc<NativeAudioDeviceInfo[]>('listOutputDevices');
  }

  async listMidiInputs(): Promise<NativeMidiDeviceInfo[]> {
    return await this.invokeRpc<NativeMidiDeviceInfo[]>('listMidiInputs');
  }

  async start(rawConfig: unknown): Promise<NativeTelemetrySnapshot> {
    const config = NativeAudioConfigSchema.parse(rawConfig);
    return await this.invokeRpc<NativeTelemetrySnapshot>('start', config);
  }

  async stop(): Promise<void> {
    if (!this.worker) {
      return;
    }
    await this.invokeRpc<null>('stop');
  }

  async loadPreset(rawPreset: unknown): Promise<void> {
    const preset: SoundPreset = SoundPresetSchema.parse(rawPreset);
    const resolvedLayers = await Promise.all(
      preset.layers.map(async (layer) => {
        if (layer.source.kind === 'soundfont') {
          const verifiedPath = await this.options.resolveVerifiedSoundFontPath(
            layer.source.sourceRoot,
            layer.source.relativePath,
          );
          this.cachedBankKeysByAbsPath.set(
            verifiedPath,
            `${layer.source.sourceRoot}:${layer.source.relativePath}`,
          );
          return {
            id: layer.id,
            name: layer.name,
            enabled: layer.enabled,
            source: {
              kind: 'soundfont' as const,
              resolvedPath: verifiedPath,
              bank: layer.source.bank,
              program: layer.source.program,
            },
            gain: layer.gain,
            pan: layer.pan,
            transpose: layer.transpose,
            detuneCents: layer.detuneCents,
            velocityRange: layer.velocityRange,
            keyRange: layer.keyRange,
            releaseMs: layer.releaseMs,
          };
        }
        return {
          id: layer.id,
          name: layer.name,
          enabled: layer.enabled,
          source: {
            kind: 'synth' as const,
            engine: layer.source.engine,
          },
          gain: layer.gain,
          pan: layer.pan,
          transpose: layer.transpose,
          detuneCents: layer.detuneCents,
          velocityRange: layer.velocityRange,
          keyRange: layer.keyRange,
          releaseMs: layer.releaseMs,
        };
      }),
    );

    await this.invokeRpc<null>('loadPreset', {
      id: preset.id,
      name: preset.name,
      velocityCurve: preset.velocityCurve,
      layers: resolvedLayers,
      fx: preset.fx,
    });
  }

  async prewarmSoundFont(
    sourceRoot: 'resources' | 'userData',
    rawRelativePath: string,
  ): Promise<void> {
    const relativePath = SoundFontRelativePathSchema.parse(rawRelativePath);
    const verifiedPath = await this.options.resolveVerifiedSoundFontPath(
      sourceRoot,
      relativePath,
    );
    this.cachedBankKeysByAbsPath.set(verifiedPath, `${sourceRoot}:${relativePath}`);
    await this.invokeRpc<null>('prewarmSoundFont', verifiedPath);
  }

  async listCachedSoundFonts(): Promise<string[]> {
    if (!this.worker) {
      return [];
    }
    const absPaths = await this.invokeRpc<string[]>('listCachedSoundFonts');
    return absPaths
      .map((absPath) => this.cachedBankKeysByAbsPath.get(absPath))
      .filter((key): key is string => typeof key === 'string');
  }

  async evictCachedSoundFont(
    sourceRoot: 'resources' | 'userData',
    rawRelativePath: string,
  ): Promise<void> {
    if (!this.worker) {
      return;
    }
    const relativePath = SoundFontRelativePathSchema.parse(rawRelativePath);
    const bankKey = `${sourceRoot}:${relativePath}`;
    for (const [absPath, key] of this.cachedBankKeysByAbsPath.entries()) {
      if (key === bankKey) {
        await this.invokeRpc<null>('evictCachedSoundFont', absPath);
        this.cachedBankKeysByAbsPath.delete(absPath);
      }
    }
  }

  async playTestTone(): Promise<void> {
    await this.invokeRpc<null>('playTestTone');
  }

  async getTelemetry(): Promise<NativeTelemetrySnapshot> {
    return await this.invokeRpc<NativeTelemetrySnapshot>('getTelemetry');
  }

  async resetTelemetry(): Promise<NativeTelemetrySnapshot> {
    return await this.invokeRpc<NativeTelemetrySnapshot>('resetTelemetry');
  }

  dispose(): void {
    this.rejectAllPending(new Error('NativeAudioService disposed'));
    if (this.worker) {
      try {
        this.worker.kill();
      } catch {
        // Ignore if worker already terminated
      }
      this.worker = null;
      this.workerReadyPromise = null;
    }
  }
}
