import type { SoundBankLoader } from './ports/AudioEngine';
import { SoundFontRelativePathSchema } from './schemas/soundPreset.schema';

export type SoundBankSourceRoot = 'resources' | 'userData';

export interface SoundBankTransport {
  load(sourceRoot: SoundBankSourceRoot, relativePath: string): Promise<ArrayBuffer>;
}

function joinPath(basePath: string, relativePath: string): string {
  const normalizedBase = basePath.replace(/[\\/]+$/, '');
  const separator = normalizedBase.includes('\\') ? '\\' : '/';
  const normalizedRelative = relativePath.replace(/^\/+/, '').replace(/\//g, separator);
  return `${normalizedBase}${separator}${normalizedRelative}`;
}

export function createDefaultSoundBankTransport(): SoundBankTransport {
  return {
    async load(sourceRoot: SoundBankSourceRoot, relativePath: string): Promise<ArrayBuffer> {
      const electronAPI = typeof window !== 'undefined' ? window.electronAPI : undefined;

      if (electronAPI) {
        if (sourceRoot === 'resources') {
          const absPath = await electronAPI.resolveResourcePath(relativePath);
          return electronAPI.readSampleFile(absPath);
        }
        const appDataPath = await electronAPI.getAppDataPath();
        const absPath = joinPath(appDataPath, relativePath);
        return electronAPI.readSampleFile(absPath);
      }

      if (sourceRoot === 'userData') {
        throw new Error(
          `Načítání soundbanku ze složky userData (${relativePath}) vyžaduje desktopové prostředí Electron`,
        );
      }

      const url = `/${relativePath.replace(/^\/+/, '')}`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(
          `Nepodařilo se načíst soundbank ${relativePath}: ${String(response.status)} ${response.statusText}`,
        );
      }
      return response.arrayBuffer();
    },
  };
}

export class CachedSoundBankLoader implements SoundBankLoader {
  private readonly transport: SoundBankTransport;
  private readonly cache = new Map<string, ArrayBuffer>();
  private readonly inFlight = new Map<string, Promise<ArrayBuffer>>();
  private readonly cacheGeneration = new Map<string, number>();

  constructor(transport?: SoundBankTransport) {
    this.transport = transport ?? createDefaultSoundBankTransport();
  }

  async loadSoundBank(
    sourceRoot: SoundBankSourceRoot,
    relativePath: string,
  ): Promise<ArrayBuffer> {
    const validatedPath = SoundFontRelativePathSchema.parse(relativePath);
    const cacheKey = `${sourceRoot}:${validatedPath}`;

    const cached = this.cache.get(cacheKey);
    if (cached) {
      return cached.slice(0);
    }

    const existingLoad = this.inFlight.get(cacheKey);
    if (existingLoad) {
      const buffer = await existingLoad;
      return buffer.slice(0);
    }

    const generation = this.cacheGeneration.get(cacheKey) ?? 0;
    const loadPromise = this.transport
      .load(sourceRoot, validatedPath)
      .then((buffer) => {
        const storedCopy = buffer.slice(0);
        if ((this.cacheGeneration.get(cacheKey) ?? 0) === generation) {
          this.cache.set(cacheKey, storedCopy);
        }
        return storedCopy;
      })
      .finally(() => {
        if (this.inFlight.get(cacheKey) === loadPromise) {
          this.inFlight.delete(cacheKey);
        }
      });

    this.inFlight.set(cacheKey, loadPromise);
    const loaded = await loadPromise;
    return loaded.slice(0);
  }

  evictCacheEntry(sourceRoot: SoundBankSourceRoot, relativePath: string): boolean {
    const validatedPath = SoundFontRelativePathSchema.parse(relativePath);
    const cacheKey = `${sourceRoot}:${validatedPath}`;
    this.cacheGeneration.set(cacheKey, (this.cacheGeneration.get(cacheKey) ?? 0) + 1);
    this.inFlight.delete(cacheKey);
    return this.cache.delete(cacheKey);
  }

  clearCache(): void {
    this.cache.clear();
    this.inFlight.clear();
    for (const cacheKey of this.cacheGeneration.keys()) {
      this.cacheGeneration.set(cacheKey, (this.cacheGeneration.get(cacheKey) ?? 0) + 1);
    }
  }

  getCacheSize(): number {
    return this.cache.size;
  }

  getCachedKeys(): string[] {
    return Array.from(this.cache.keys());
  }
}
