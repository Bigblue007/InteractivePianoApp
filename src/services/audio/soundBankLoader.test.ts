import { describe, expect, it, vi } from 'vitest';
import { CachedSoundBankLoader, type SoundBankTransport } from './soundBankLoader';

function createBuffer(byte: number, length = 8): ArrayBuffer {
  const bytes = new Uint8Array(length);
  bytes.fill(byte);
  return bytes.buffer;
}

describe('CachedSoundBankLoader', () => {
  it('loads and caches soundbanks, returning independent copies on each read', async () => {
    const loadSpy = vi.fn<SoundBankTransport['load']>(async () => createBuffer(0x42));
    const loader = new CachedSoundBankLoader({ load: loadSpy });

    const first = await loader.loadSoundBank('resources', 'soundfonts/Piano.SF2');
    new Uint8Array(first)[0] = 0xff;

    const second = await loader.loadSoundBank('resources', 'soundfonts/Piano.SF2');

    expect(loadSpy).toHaveBeenCalledTimes(1);
    expect(loadSpy).toHaveBeenCalledWith('resources', 'soundfonts/Piano.SF2');
    expect(loader.getCacheSize()).toBe(1);
    expect(new Uint8Array(second)[0]).toBe(0x42);

    loader.clearCache();
    expect(loader.getCacheSize()).toBe(0);
  });

  it('deduplicates concurrent loads for the same sourceRoot and path', async () => {
    let resolveLoad: ((value: ArrayBuffer) => void) | undefined;
    const loadSpy = vi.fn<SoundBankTransport['load']>(
      () =>
        new Promise<ArrayBuffer>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    const loader = new CachedSoundBankLoader({ load: loadSpy });

    const p1 = loader.loadSoundBank('userData', 'banks/custom.sf3');
    const p2 = loader.loadSoundBank('userData', 'banks/custom.sf3');

    expect(loadSpy).toHaveBeenCalledTimes(1);
    resolveLoad?.(createBuffer(0x7a));

    const [b1, b2] = await Promise.all([p1, p2]);
    expect(new Uint8Array(b1)[0]).toBe(0x7a);
    expect(new Uint8Array(b2)[0]).toBe(0x7a);
    expect(b1).not.toBe(b2);
  });

  it('keeps separate cache entries for resources and userData', async () => {
    const loadSpy = vi.fn<SoundBankTransport['load']>(async (sourceRoot) =>
      createBuffer(sourceRoot === 'resources' ? 1 : 2),
    );
    const loader = new CachedSoundBankLoader({ load: loadSpy });

    const res = await loader.loadSoundBank('resources', 'soundfonts/Piano.sf2');
    const usr = await loader.loadSoundBank('userData', 'soundfonts/Piano.sf2');

    expect(loadSpy).toHaveBeenCalledTimes(2);
    expect(loader.getCacheSize()).toBe(2);
    expect(new Uint8Array(res)[0]).toBe(1);
    expect(new Uint8Array(usr)[0]).toBe(2);
  });

  it('rejects unsupported extensions and path traversal attempts', async () => {
    const loadSpy = vi.fn<SoundBankTransport['load']>(async () => createBuffer(1));
    const loader = new CachedSoundBankLoader({ load: loadSpy });

    await expect(loader.loadSoundBank('resources', '../secret.sf2')).rejects.toThrow();
    await expect(loader.loadSoundBank('resources', '/abs/Piano.sf2')).rejects.toThrow();
    await expect(loader.loadSoundBank('resources', 'samples/piano.mp3')).rejects.toThrow();
    expect(loadSpy).not.toHaveBeenCalled();
  });

  it('evicts only the requested sourceRoot and path and reloads from transport afterwards', async () => {
    const loadSpy = vi.fn<SoundBankTransport['load']>(async () => createBuffer(0x31));
    const loader = new CachedSoundBankLoader({ load: loadSpy });

    await loader.loadSoundBank('userData', 'soundfonts/packs/demo/Demo.sf3');
    await loader.loadSoundBank('resources', 'soundfonts/packs/demo/Demo.sf3');
    expect(loader.getCacheSize()).toBe(2);

    expect(loader.evictCacheEntry('userData', 'soundfonts/packs/demo/Demo.sf3')).toBe(true);
    expect(loader.evictCacheEntry('userData', 'soundfonts/packs/demo/Demo.sf3')).toBe(false);
    expect(loader.getCacheSize()).toBe(1);

    await loader.loadSoundBank('userData', 'soundfonts/packs/demo/Demo.sf3');
    expect(loadSpy).toHaveBeenCalledTimes(3);
    expect(loader.getCacheSize()).toBe(2);
  });

  it('prevents an in-flight load from repopulating cache after eviction', async () => {
    const resolvers: Array<(value: ArrayBuffer) => void> = [];
    const loadSpy = vi.fn<SoundBankTransport['load']>(
      () =>
        new Promise<ArrayBuffer>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const loader = new CachedSoundBankLoader({ load: loadSpy });

    const pendingLoad = loader.loadSoundBank('userData', 'soundfonts/packs/demo/Demo.sf3');
    loader.evictCacheEntry('userData', 'soundfonts/packs/demo/Demo.sf3');
    expect(resolvers).toHaveLength(1);
    resolvers[0](createBuffer(0x55));

    const loaded = await pendingLoad;
    expect(new Uint8Array(loaded)[0]).toBe(0x55);
    expect(loader.getCacheSize()).toBe(0);
    expect(loadSpy).toHaveBeenCalledTimes(1);

    const secondLoad = loader.loadSoundBank('userData', 'soundfonts/packs/demo/Demo.sf3');
    expect(resolvers).toHaveLength(2);
    resolvers[1](createBuffer(0x66));
    await secondLoad;
    expect(loadSpy).toHaveBeenCalledTimes(2);
    expect(loader.getCacheSize()).toBe(1);
  });
});
