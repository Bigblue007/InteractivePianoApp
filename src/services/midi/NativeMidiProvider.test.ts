import { describe, expect, it, vi } from 'vitest';
import type { NativeAudioAPI } from '../../preload/types';
import type { NativeRealtimeCommand, NativeRealtimeEvent } from '../audio/schemas/nativeAudio.schema';
import { NativeMidiProvider } from './NativeMidiProvider';

describe('NativeMidiProvider', () => {
  it('enumerates devices, selects input, and forwards MIDI events with alreadyRoutedToAudio metadata', async () => {
    const sent: NativeRealtimeCommand[] = [];
    const listenerHolder: { handler: ((event: NativeRealtimeEvent) => void) | null } = {
      handler: null,
    };

    const api: NativeAudioAPI = {
      isAvailable: vi.fn(),
      listOutputDevices: vi.fn(),
      listMidiInputs: vi.fn().mockResolvedValue([
        {
          id: 'midir:0:Digital Piano',
          name: 'Digital Piano',
          manufacturer: null,
          state: 'connected',
        },
      ]),
      start: vi.fn(),
      stop: vi.fn(),
      loadPreset: vi.fn(),
      prewarmSoundFont: vi.fn(),
      listCachedSoundFonts: vi.fn().mockResolvedValue([]),
      evictCachedSoundFont: vi.fn(),
      playTestTone: vi.fn(),
      getTelemetry: vi.fn(),
      resetTelemetry: vi.fn(),
      connectRealtimePort: vi.fn().mockResolvedValue(undefined),
      sendRealtimeCommand: vi.fn((cmd: NativeRealtimeCommand) => {
        sent.push(cmd);
      }),
      onRealtimeEvent: vi.fn((listener: (event: NativeRealtimeEvent) => void) => {
        listenerHolder.handler = listener;
        return () => {
          listenerHolder.handler = null;
        };
      }),
    };

    const provider = new NativeMidiProvider({ api });
    expect(provider.isSupported()).toBe(true);

    const seenMeta: Array<{ note: number; alreadyRouted: boolean; timestampMs: number }> = [];
    provider.onEventWithMeta((event, alreadyRouted) => {
      if (event.type === 'noteOn') {
        seenMeta.push({
          note: event.note,
          alreadyRouted,
          timestampMs: event.timestampMs,
        });
      }
    });

    await provider.initialize();
    expect(provider.getInputs()).toHaveLength(1);
    expect(provider.getInputs()[0].backend).toBe('native-midir');

    provider.selectInput('midir:0:Digital Piano');
    expect(sent).toContainEqual({
      type: 'midiSelectInput',
      deviceId: 'midir:0:Digital Piano',
    });

    const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(25_432.5);
    try {
      listenerHolder.handler?.({
        type: 'midiEvent',
        alreadyRoutedToAudio: true,
        event: {
          type: 'noteOn',
          channel: 0,
          note: 64,
          velocity: 96,
          timestampMs: 12.4,
        },
      });
    } finally {
      nowSpy.mockRestore();
    }

    // Native midir timestamps are port-relative; provider must align them to renderer performance.now()
    expect(seenMeta).toEqual([{ note: 64, alreadyRouted: true, timestampMs: 25_432.5 }]);

    provider.dispose();
  });
});
