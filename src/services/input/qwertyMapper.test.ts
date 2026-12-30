import { describe, expect, it } from 'vitest';
import type { MidiEvent } from '../midi/ports/MidiProvider';
import {
  DEFAULT_QWERTY_MAPPING_CONFIG,
  QWERTY_KEY_BINDINGS,
  QwertyMapper,
  QwertyMappingConfigSchema,
  createBrowserQwertyEnvironment,
  parseQwertyMappingConfig,
  resolveQwertyMidi,
  type QwertyEnvironment,
  type QwertyKeyEventLike,
  type QwertyMappingConfig,
} from './qwertyMapper';

const PERMISSIVE_ENVIRONMENT: QwertyEnvironment = {
  shouldIgnoreTarget: () => false,
  isModalOpen: () => false,
};

class FakeElementTarget extends EventTarget {
  readonly tagName: string | undefined;
  readonly type: string | undefined;
  contentEditable: string | undefined;

  constructor(tagName?: string, type?: string) {
    super();
    this.tagName = tagName;
    this.type = type;
  }

  closest(_selector: string): EventTarget | null {
    return null;
  }
}

class FakeModalDescendantTarget extends EventTarget {
  closest(): EventTarget {
    return this;
  }
}

function keyEvent(
  code: string,
  overrides: Partial<QwertyKeyEventLike> = {},
): QwertyKeyEventLike {
  return { code, timeStamp: 100, ...overrides };
}

function setup(
  config: QwertyMappingConfig = DEFAULT_QWERTY_MAPPING_CONFIG,
  environment: QwertyEnvironment = PERMISSIVE_ENVIRONMENT,
): { mapper: QwertyMapper; events: MidiEvent[] } {
  const mapper = new QwertyMapper(config, environment);
  const events: MidiEvent[] = [];
  mapper.onEvent((event) => {
    events.push(event);
  });
  return { mapper, events };
}

describe('qwertyMapper — konfigurace', () => {
  it('parses a valid config and fails fast on invalid values', () => {
    expect(parseQwertyMappingConfig(DEFAULT_QWERTY_MAPPING_CONFIG)).toEqual(
      DEFAULT_QWERTY_MAPPING_CONFIG,
    );
    expect(QwertyMappingConfigSchema.safeParse(DEFAULT_QWERTY_MAPPING_CONFIG).success).toBe(true);

    expect(() => parseQwertyMappingConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, baseOctave: 0 })).toThrow(
      /Neplatná konfigurace QWERTY mapování: baseOctave:/,
    );
    expect(() => parseQwertyMappingConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, baseOctave: 7 })).toThrow(
      /Neplatná konfigurace QWERTY mapování: baseOctave:/,
    );
    expect(() =>
      parseQwertyMappingConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, baseOctave: 4.5 }),
    ).toThrow(/Neplatná konfigurace QWERTY mapování: baseOctave:/);
    expect(() =>
      parseQwertyMappingConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, defaultVelocity: 0 }),
    ).toThrow(/Neplatná konfigurace QWERTY mapování: defaultVelocity:/);
    expect(() =>
      parseQwertyMappingConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, defaultVelocity: 128 }),
    ).toThrow(/Neplatná konfigurace QWERTY mapování: defaultVelocity:/);
    expect(() =>
      parseQwertyMappingConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, shiftVelocityBoost: 41 }),
    ).toThrow(/Neplatná konfigurace QWERTY mapování: shiftVelocityBoost:/);
    expect(() =>
      parseQwertyMappingConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, enabled: 'yes' }),
    ).toThrow(/Neplatná konfigurace QWERTY mapování: enabled:/);
    expect(() => parseQwertyMappingConfig(null)).toThrow(
      /Neplatná konfigurace QWERTY mapování:/,
    );
  });

  it('covers two chromatic octaves via physical KeyboardEvent.code', () => {
    expect(QWERTY_KEY_BINDINGS).toHaveLength(24);
    expect(resolveQwertyMidi('KeyZ', 4)).toBe(60);
    expect(resolveQwertyMidi('KeyS', 4)).toBe(61);
    expect(resolveQwertyMidi('KeyX', 4)).toBe(62);
    expect(resolveQwertyMidi('KeyM', 4)).toBe(71);
    expect(resolveQwertyMidi('KeyQ', 4)).toBe(72);
    expect(resolveQwertyMidi('Digit2', 4)).toBe(73);
    expect(resolveQwertyMidi('KeyW', 4)).toBe(74);
    expect(resolveQwertyMidi('KeyU', 4)).toBe(83);
    expect(resolveQwertyMidi('KeyZ', 1)).toBe(24);
    expect(resolveQwertyMidi('KeyU', 6)).toBe(107);
    expect(resolveQwertyMidi('KeyZ', 4, 1)).toBe(72);
    expect(resolveQwertyMidi('KeyZ', 4, -1)).toBe(48);
    expect(resolveQwertyMidi('KeyA', 4)).toBeNull();
    expect(() => resolveQwertyMidi('KeyZ', 0)).toThrow(/Neplatná základní oktáva QWERTY/);
    expect(() => resolveQwertyMidi('KeyZ', 4, 4)).toThrow(/Neplatný posun oktáv QWERTY/);
    expect(() => resolveQwertyMidi('KeyZ', 6, 3)).toThrow(/mimo MIDI rozsah/);
  });
});

describe('qwertyMapper — mapování kláves a eventy', () => {
  it('emits noteOn on keydown and noteOff on keyup', () => {
    const { mapper, events } = setup();

    expect(mapper.handleKeyDown(keyEvent('KeyZ'))).toBe(true);
    expect(mapper.getActiveNotes()).toEqual([60]);
    expect(events).toEqual([
      { type: 'noteOn', channel: 0, note: 60, velocity: 100, timestampMs: 100 },
    ]);

    expect(mapper.handleKeyUp(keyEvent('KeyZ', { timeStamp: 140 }))).toBe(true);
    expect(mapper.getActiveNotes()).toEqual([]);
    expect(events).toEqual([
      { type: 'noteOn', channel: 0, note: 60, velocity: 100, timestampMs: 100 },
      { type: 'noteOff', channel: 0, note: 60, timestampMs: 140 },
    ]);

    expect(mapper.handleKeyUp(keyEvent('KeyZ', { timeStamp: 150 }))).toBe(false);
    expect(events).toHaveLength(2);
  });

  it('maps the second octave and applies shift velocity boost with clamp', () => {
    const { mapper, events } = setup({
      ...DEFAULT_QWERTY_MAPPING_CONFIG,
      defaultVelocity: 110,
      shiftVelocityBoost: 30,
    });

    mapper.handleKeyDown(keyEvent('KeyQ', { shiftKey: true }));
    mapper.handleKeyDown(keyEvent('KeyU'));
    expect(events).toEqual([
      { type: 'noteOn', channel: 0, note: 72, velocity: 127, timestampMs: 100 },
      { type: 'noteOn', channel: 0, note: 83, velocity: 110, timestampMs: 100 },
    ]);
  });

  it('emits four simultaneous noteOn events and releases them (4-note chord reproduction)', () => {
    const chords: readonly { readonly codes: readonly string[]; readonly notes: readonly number[] }[] =
      [
        { codes: ['KeyZ', 'KeyC', 'KeyB', 'KeyE'], notes: [60, 64, 67, 76] },
        { codes: ['KeyZ', 'KeyV', 'KeyN', 'KeyQ'], notes: [60, 65, 69, 72] },
      ];

    for (const chord of chords) {
      const { mapper, events } = setup();
      for (const code of chord.codes) {
        expect(mapper.handleKeyDown(keyEvent(code))).toBe(true);
      }
      expect(mapper.getActiveNotes()).toEqual(chord.notes);
      expect(events).toEqual(
        chord.notes.map((note) => ({
          type: 'noteOn',
          channel: 0,
          note,
          velocity: 100,
          timestampMs: 100,
        })),
      );

      for (const code of chord.codes) {
        expect(mapper.handleKeyUp(keyEvent(code, { timeStamp: 150 }))).toBe(true);
      }
      expect(mapper.getActiveNotes()).toEqual([]);
      expect(events).toHaveLength(8);
    }
  });

  it('ignores key repeats, duplicate keydowns, modifiers and unknown codes', () => {
    const { mapper, events } = setup();

    expect(mapper.handleKeyDown(keyEvent('KeyZ', { repeat: true }))).toBe(false);
    expect(mapper.handleKeyDown(keyEvent('KeyZ'))).toBe(true);
    expect(mapper.handleKeyDown(keyEvent('KeyZ'))).toBe(false);
    expect(mapper.handleKeyDown(keyEvent('KeyX', { ctrlKey: true }))).toBe(false);
    expect(mapper.handleKeyDown(keyEvent('KeyX', { metaKey: true }))).toBe(false);
    expect(mapper.handleKeyDown(keyEvent('KeyX', { altKey: true }))).toBe(false);
    expect(mapper.handleKeyDown(keyEvent('KeyA'))).toBe(false);
    expect(mapper.handleKeyUp(keyEvent('KeyZ', { repeat: true }))).toBe(false);
    expect(events).toHaveLength(1);
    expect(mapper.getActiveNotes()).toEqual([60]);
  });

  it('does nothing while disabled but still releases already held notes', () => {
    const { mapper, events } = setup();
    mapper.handleKeyDown(keyEvent('KeyZ'));

    mapper.setConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, enabled: false });
    expect(mapper.isEnabled()).toBe(false);
    expect(mapper.handleKeyDown(keyEvent('KeyX'))).toBe(false);
    expect(mapper.handleKeyUp(keyEvent('KeyZ', { timeStamp: 200 }))).toBe(true);
    expect(events).toEqual([
      { type: 'noteOn', channel: 0, note: 60, velocity: 100, timestampMs: 100 },
      { type: 'noteOff', channel: 0, note: 60, timestampMs: 200 },
    ]);
    expect(() => mapper.setConfig({ ...DEFAULT_QWERTY_MAPPING_CONFIG, baseOctave: 9 })).toThrow(
      /Neplatná konfigurace QWERTY mapování: baseOctave:/,
    );
  });

  it('maps Space to sustain CC64 with repeat protection', () => {
    const { mapper, events } = setup();

    expect(mapper.handleKeyDown(keyEvent('Space'))).toBe(true);
    expect(mapper.isSustainActive()).toBe(true);
    expect(mapper.handleKeyDown(keyEvent('Space'))).toBe(false);
    expect(mapper.handleKeyDown(keyEvent('Space', { repeat: true }))).toBe(false);
    expect(mapper.handleKeyUp(keyEvent('Space', { timeStamp: 180 }))).toBe(true);
    expect(mapper.isSustainActive()).toBe(false);
    expect(mapper.handleKeyUp(keyEvent('Space', { timeStamp: 190 }))).toBe(false);

    expect(events).toEqual([
      {
        type: 'pedal',
        channel: 0,
        pedal: 'sustain',
        value: 127,
        active: true,
        timestampMs: 100,
      },
      {
        type: 'pedal',
        channel: 0,
        pedal: 'sustain',
        value: 0,
        active: false,
        timestampMs: 180,
      },
    ]);
  });

  it('unsubscribes event listeners', () => {
    const mapper = new QwertyMapper();
    const events: MidiEvent[] = [];
    const unsubscribe = mapper.onEvent((event) => events.push(event));
    mapper.handleKeyDown(keyEvent('KeyZ'));
    unsubscribe();
    mapper.handleKeyUp(keyEvent('KeyZ'));
    expect(events).toHaveLength(1);
  });
});

describe('qwertyMapper — ignorování vstupů a modálů', () => {
  it('ignores text inputs and modal/menu descendants while allowing non-text controls', () => {
    const environment = createBrowserQwertyEnvironment();
    expect(environment.shouldIgnoreTarget(new FakeElementTarget('INPUT', 'text'))).toBe(true);
    expect(environment.shouldIgnoreTarget(new FakeElementTarget('INPUT', 'search'))).toBe(true);
    expect(environment.shouldIgnoreTarget(new FakeElementTarget('TEXTAREA'))).toBe(true);
    expect(environment.shouldIgnoreTarget(new FakeElementTarget('SELECT'))).toBe(false);
    expect(environment.shouldIgnoreTarget(new FakeElementTarget('BUTTON'))).toBe(false);
    expect(environment.shouldIgnoreTarget(new FakeElementTarget('INPUT', 'range'))).toBe(false);
    expect(environment.shouldIgnoreTarget(new FakeElementTarget('INPUT', 'checkbox'))).toBe(false);
    expect(environment.shouldIgnoreTarget(new FakeElementTarget('DIV'))).toBe(false);
    expect(environment.shouldIgnoreTarget(new FakeModalDescendantTarget())).toBe(true);

    const editable = new FakeElementTarget('DIV');
    editable.contentEditable = 'true';
    expect(environment.shouldIgnoreTarget(editable)).toBe(true);
    expect(environment.shouldIgnoreTarget(null)).toBe(false);
    expect(environment.isModalOpen()).toBe(false);

    const mapper = new QwertyMapper(DEFAULT_QWERTY_MAPPING_CONFIG, environment);
    const events: MidiEvent[] = [];
    mapper.onEvent((event) => events.push(event));
    expect(
      mapper.handleKeyDown(keyEvent('KeyZ', { target: new FakeElementTarget('INPUT', 'text') })),
    ).toBe(false);
    expect(
      mapper.handleKeyDown(keyEvent('KeyZ', { target: new FakeModalDescendantTarget() })),
    ).toBe(false);
    // Musical key plays even if focus happens to be on a non-text control
    expect(
      mapper.handleKeyDown(keyEvent('KeyZ', { target: new FakeElementTarget('BUTTON') })),
    ).toBe(true);
    // Space yields to focused interactive button/checkbox for WCAG keyboard activation
    expect(
      mapper.handleKeyDown(keyEvent('Space', { target: new FakeElementTarget('BUTTON') })),
    ).toBe(false);
    expect(
      mapper.handleKeyDown(
        keyEvent('Space', { target: new FakeElementTarget('INPUT', 'checkbox') }),
      ),
    ).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('noteOn');
  });

  it('ignores all keys while a modal is open', () => {
    const { mapper, events } = setup(DEFAULT_QWERTY_MAPPING_CONFIG, {
      shouldIgnoreTarget: () => false,
      isModalOpen: () => true,
    });

    expect(mapper.handleKeyDown(keyEvent('KeyZ'))).toBe(false);
    expect(mapper.handleKeyDown(keyEvent('Space'))).toBe(false);
    expect(events).toHaveLength(0);
  });

  it('rejects invalid event timestamps fail-fast', () => {
    const { mapper } = setup();
    expect(() => mapper.handleKeyDown(keyEvent('KeyZ', { timeStamp: -1 }))).toThrow(
      /QWERTY timestamp musí být nezáporné konečné číslo/,
    );
    expect(() => mapper.handleKeyUp(keyEvent('KeyZ', { timeStamp: Number.NaN }))).toThrow(
      /QWERTY timestamp musí být nezáporné konečné číslo/,
    );
    expect(() => mapper.handleBlur(-5)).toThrow(/QWERTY timestamp musí být nezáporné/);
  });
});

describe('qwertyMapper — blur cleanup a oktávy', () => {
  it('releases all held notes and sustain on blur', () => {
    const { mapper, events } = setup();
    mapper.handleKeyDown(keyEvent('KeyZ'));
    mapper.handleKeyDown(keyEvent('KeyX'));
    mapper.handleKeyDown(keyEvent('Space'));

    mapper.handleBlur(500);

    expect(mapper.getActiveNotes()).toEqual([]);
    expect(mapper.isSustainActive()).toBe(false);
    expect(events.slice(3)).toEqual([
      {
        type: 'pedal',
        channel: 0,
        pedal: 'sustain',
        value: 0,
        active: false,
        timestampMs: 500,
      },
      { type: 'noteOff', channel: 0, note: 60, timestampMs: 500 },
      { type: 'noteOff', channel: 0, note: 62, timestampMs: 500 },
    ]);

    expect(mapper.handleKeyUp(keyEvent('KeyZ', { timeStamp: 600 }))).toBe(false);
    mapper.handleBlur(700);
    expect(events).toHaveLength(6);

    mapper.handleKeyDown(keyEvent('KeyQ', { timeStamp: 800 }));
    expect(events[events.length - 1]).toEqual({
      type: 'noteOn',
      channel: 0,
      note: 72,
      velocity: 100,
      timestampMs: 800,
    });
  });

  it('shifts octaves and releases held notes at their original MIDI pitch', () => {
    const { mapper, events } = setup();
    mapper.handleKeyDown(keyEvent('KeyZ'));
    expect(mapper.getMappedRange()).toEqual({ lowMidi: 60, highMidi: 83 });

    mapper.shiftOctave(1);
    expect(mapper.getOctaveOffset()).toBe(1);
    expect(mapper.getMappedRange()).toEqual({ lowMidi: 72, highMidi: 95 });
    expect(mapper.handleKeyUp(keyEvent('KeyZ', { timeStamp: 150 }))).toBe(true);
    expect(mapper.handleKeyUp(keyEvent('KeyZ'))).toBe(false);

    mapper.handleKeyDown(keyEvent('KeyZ', { timeStamp: 200 }));
    expect(mapper.handleKeyDown(keyEvent('KeyQ', { timeStamp: 210 }))).toBe(true);
    mapper.shiftOctave(-2);
    expect(mapper.getOctaveOffset()).toBe(-1);
    expect(mapper.getMappedRange()).toEqual({ lowMidi: 48, highMidi: 71 });
    expect(mapper.handleKeyDown(keyEvent('KeyQ', { timeStamp: 220 }))).toBe(false);
    expect(mapper.handleKeyUp(keyEvent('KeyQ', { timeStamp: 230 }))).toBe(true);
    expect(mapper.handleKeyDown(keyEvent('KeyZ', { timeStamp: 240 }))).toBe(false);

    expect(events).toEqual([
      { type: 'noteOn', channel: 0, note: 60, velocity: 100, timestampMs: 100 },
      { type: 'noteOff', channel: 0, note: 60, timestampMs: 150 },
      { type: 'noteOn', channel: 0, note: 72, velocity: 100, timestampMs: 200 },
      { type: 'noteOn', channel: 0, note: 84, velocity: 100, timestampMs: 210 },
      { type: 'noteOff', channel: 0, note: 84, timestampMs: 230 },
    ]);
  });

  it('validates octave offsets and MIDI bounds fail-fast', () => {
    const { mapper } = setup();
    expect(() => mapper.setOctaveOffset(4)).toThrow(/Neplatný posun oktáv QWERTY: 4/);
    expect(() => mapper.setOctaveOffset(-4)).toThrow(/Neplatný posun oktáv QWERTY: -4/);
    expect(() => mapper.setOctaveOffset(0.5)).toThrow(/Neplatný posun oktáv QWERTY/);
    expect(() => mapper.shiftOctave(0.5)).toThrow(/Posun oktáv musí být celé číslo/);
    expect(() => mapper.shiftOctave(4)).toThrow(/Neplatný posun oktáv QWERTY: 4/);

    const lowMapper = new QwertyMapper({
      ...DEFAULT_QWERTY_MAPPING_CONFIG,
      baseOctave: 1,
    });
    expect(() => lowMapper.setOctaveOffset(-3)).toThrow(/mimo MIDI rozsah/);
    expect(lowMapper.setOctaveOffset(0)).toBeUndefined();

    const highMapper = new QwertyMapper({
      ...DEFAULT_QWERTY_MAPPING_CONFIG,
      baseOctave: 6,
    });
    expect(() => highMapper.setOctaveOffset(3)).toThrow(/mimo MIDI rozsah/);
    expect(highMapper.getMappedRange()).toEqual({ lowMidi: 84, highMidi: 107 });
  });
});
