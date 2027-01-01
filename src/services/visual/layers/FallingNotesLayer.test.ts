import { describe, expect, it } from 'vitest';
import { extractSustainIntervals } from './FallingNotesLayer';

describe('FallingNotesLayer — extractSustainIntervals', () => {
  it('converts CC64 sustain events into non-overlapping active intervals', () => {
    const intervals = extractSustainIntervals(
      [
        { timeSec: 0.2, pedal: 'sustain', value: 127 },
        { timeSec: 0.4, pedal: 'sustain', value: 100 },
        { timeSec: 1.1, pedal: 'sustain', value: 0 },
        { timeSec: 1.5, pedal: 'sustain', value: 64 },
        { timeSec: 2.0, pedal: 'sustain', value: 20 },
      ],
      3.0,
    );

    expect(intervals).toEqual([
      { startSec: 0.2, endSec: 1.1 },
      { startSec: 1.5, endSec: 2.0 },
    ]);
  });

  it('closes an unclosed sustain interval at sequence durationSec', () => {
    const intervals = extractSustainIntervals(
      [{ timeSec: 0.5, pedal: 'sustain', value: 127 }],
      2.5,
    );
    expect(intervals).toEqual([{ startSec: 0.5, endSec: 2.5 }]);
  });

  it('returns empty array when no sustain events exist', () => {
    expect(extractSustainIntervals(undefined, 2.0)).toEqual([]);
    expect(extractSustainIntervals([], 2.0)).toEqual([]);
  });
});
