import { describe, expect, it } from 'vitest';
import {
  BASS_STAVE_Y,
  LiveGrandStaffRenderer,
  TREBLE_STAVE_Y,
  type GrandStaffFrame,
} from './LiveGrandStaffRenderer';

interface FakeScheduler {
  pendingCount: () => number;
  flushNext: () => void;
  scheduleFrame: (callback: () => void) => number;
  cancelFrame: (handle: number) => void;
  cancelledHandles: number[];
}

function createFakeScheduler(): FakeScheduler {
  let nextId = 1;
  const callbacks = new Map<number, () => void>();
  const cancelledHandles: number[] = [];

  return {
    pendingCount: () => callbacks.size,
    flushNext: () => {
      const first = callbacks.entries().next();
      if (first.done) {
        return;
      }
      const [id, callback] = first.value;
      callbacks.delete(id);
      callback();
    },
    scheduleFrame: (callback: () => void) => {
      const id = nextId;
      nextId += 1;
      callbacks.set(id, callback);
      return id;
    },
    cancelFrame: (handle: number) => {
      cancelledHandles.push(handle);
      callbacks.delete(handle);
    },
    cancelledHandles,
  };
}

function createFakeContainer(initialWidth = 280): HTMLDivElement {
  return {
    clientWidth: initialWidth,
    innerHTML: '',
  } as HTMLDivElement;
}

async function waitForFontsTick(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('LiveGrandStaffRenderer', () => {
  it('always places treble staff above bass staff', async () => {
    const scheduler = createFakeScheduler();
    const frames: GrandStaffFrame[] = [];
    const renderer = new LiveGrandStaffRenderer(createFakeContainer(), {
      scheduleFrame: scheduler.scheduleFrame,
      cancelFrame: scheduler.cancelFrame,
      fontsReady: Promise.resolve(),
      drawFrame: (frame) => frames.push(frame),
    });

    await waitForFontsTick();
    renderer.renderNotes([48, 60, 64, 67]);
    scheduler.flushNext();

    expect(frames).toHaveLength(1);
    expect(frames[0].trebleY).toBe(TREBLE_STAVE_Y);
    expect(frames[0].bassY).toBe(BASS_STAVE_Y);
    expect(frames[0].trebleY).toBeLessThan(frames[0].bassY);
    expect(frames[0].mapping.bassNotes.map((note) => note.midi)).toEqual([48]);
    expect(frames[0].mapping.trebleNotes.map((note) => note.midi)).toEqual([60, 64, 67]);
  });

  it('coalesces multiple rapid renderNotes calls into one rAF draw', async () => {
    const scheduler = createFakeScheduler();
    const frames: GrandStaffFrame[] = [];
    const renderer = new LiveGrandStaffRenderer(createFakeContainer(), {
      scheduleFrame: scheduler.scheduleFrame,
      cancelFrame: scheduler.cancelFrame,
      fontsReady: Promise.resolve(),
      drawFrame: (frame) => frames.push(frame),
    });

    await waitForFontsTick();
    scheduler.flushNext();
    frames.length = 0;

    renderer.renderNotes([60]);
    renderer.renderNotes([60, 64]);
    renderer.renderNotes([60, 64, 67]);

    expect(scheduler.pendingCount()).toBe(1);
    scheduler.flushNext();

    expect(frames).toHaveLength(1);
    expect(frames[0].mapping.trebleNotes.map((note) => note.midi)).toEqual([60, 64, 67]);
  });

  it('skips redraws on unchanged state and redraws on note, key, theme or width change', async () => {
    const scheduler = createFakeScheduler();
    const frames: GrandStaffFrame[] = [];
    const renderer = new LiveGrandStaffRenderer(createFakeContainer(280), {
      scheduleFrame: scheduler.scheduleFrame,
      cancelFrame: scheduler.cancelFrame,
      fontsReady: Promise.resolve(),
      drawFrame: (frame) => frames.push(frame),
    });

    await waitForFontsTick();
    renderer.renderNotes([60, 64, 67]);
    scheduler.flushNext();
    expect(frames).toHaveLength(1);

    // Same notes (different input order) -> dirty-check skips redraw
    renderer.renderNotes([67, 60, 64]);
    scheduler.flushNext();
    expect(frames).toHaveLength(1);

    // Change key signature
    renderer.setOptions({ keySignature: 'G' });
    scheduler.flushNext();
    expect(frames).toHaveLength(2);

    // Change theme
    renderer.setOptions({ theme: 'dark' });
    scheduler.flushNext();
    expect(frames).toHaveLength(3);

    // Change width
    renderer.setWidth(360);
    scheduler.flushNext();
    expect(frames).toHaveLength(4);
    expect(frames[3].width).toBe(360);
  });

  it('detects 8va/8vb brackets and filters notes outside MIDI 21..108', async () => {
    const scheduler = createFakeScheduler();
    const frames: GrandStaffFrame[] = [];
    const renderer = new LiveGrandStaffRenderer(createFakeContainer(), {
      scheduleFrame: scheduler.scheduleFrame,
      cancelFrame: scheduler.cancelFrame,
      fontsReady: Promise.resolve(),
      drawFrame: (frame) => frames.push(frame),
    });

    await waitForFontsTick();
    renderer.renderNotes([10, 30, 60, 96, 120, 60]);
    scheduler.flushNext();

    expect(frames).toHaveLength(1);
    expect(frames[0].mapping.needsOttavaBassa).toBe(true);
    expect(frames[0].mapping.needsOttavaAlta).toBe(true);
    expect(frames[0].mapping.bassNotes.map((note) => note.midi)).toEqual([30]);
    expect(frames[0].mapping.trebleNotes.map((note) => note.midi)).toEqual([60, 96]);
  });

  it('cancels pending frame and ignores future calls after dispose()', async () => {
    const scheduler = createFakeScheduler();
    const frames: GrandStaffFrame[] = [];
    const container = createFakeContainer();
    container.innerHTML = '<svg></svg>';
    const renderer = new LiveGrandStaffRenderer(container, {
      scheduleFrame: scheduler.scheduleFrame,
      cancelFrame: scheduler.cancelFrame,
      fontsReady: Promise.resolve(),
      drawFrame: (frame) => frames.push(frame),
    });

    await waitForFontsTick();
    renderer.renderNotes([60, 64]);
    expect(scheduler.pendingCount()).toBe(1);

    renderer.dispose();
    expect(scheduler.cancelledHandles.length).toBeGreaterThanOrEqual(1);
    expect(container.innerHTML).toBe('');

    renderer.renderNotes([62, 65]);
    scheduler.flushNext();
    expect(frames).toHaveLength(0);
  });
});
