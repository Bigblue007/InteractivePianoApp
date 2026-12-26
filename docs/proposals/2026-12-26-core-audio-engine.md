# Spec Proposal: Core Audio Engine & MidiProvider (SpessaSynth v4.4 SF3 + DSP + Zod Presets)

- **ID:** `PROP-20261226-core-audio-engine`
- **Autor / Iniciátor:** Antigravity (na základě GitHub Issue `#8` a `ADR-0001`)
- **Datum návrhu:** `2026-12-26`
- **Status:** `IMPLEMENTED` (Archivováno do [core-audio-engine-spec.md](../specs/core-audio-engine-spec.md) `2026-12-26`; Gate G2 schváleno `2026-12-26`)
- **Vazby:** GitHub Epic `#8` | [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md) | [CONSTRAINTS.md](../CONSTRAINTS.md) | [Audit Report](../audit/2026-12-26-audit-report.md) | [QA Backlog](../audit/2026-12-26-qa-issues-backlog.md)
- **Dotčené moduly:** `src/services/audio/`, `src/services/midi/`, `src/config/`, `src/stores/`, `src/components/`, `electron.vite.config.ts`, `package.json`, `eslint.config.mjs`, `docs/CONSTRAINTS.md`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext

Současná audio a MIDI vrstva baseline `v0.5.1` je podle read-only auditu z `2026-12-26` hlavní příčinou špatného zvuku piana a technického dluhu:

- **7 kořenových příčin špatného zvuku v `SimpleSampler.ts`:**
  1. Samply jsou ořezány na 2,5 s bez loopu a bez fade-outu (držená nota náhle zmlkne).
  2. `noteOff` i re-trigger stahují gain na `0` za `0 ms` (slyšitelné digitální clicks/pops).
  3. MP3 priming ticho + agresivní `trimStartSilence(0.01)` (`-40 dB`), které buď uřízne tichý nástup kladívka, nebo selže.
  4. ~210 paralelních IPC čtení a `decodeAudioData` při načtení akustického piana.
  5. Pouze 2 velocity vrstvy s ostrým skokem bez crossfadu.
  6. Řídké samplování (24 not) s naivním `playbackRate` pitch-shiftingem a chybějícími vrstvami (`A5`/`A#5`).
  7. Žádný konvoluční reverb a přebuzený kompresor (`-12 dB`, poměr `4:1`, `masterGain = 1.8`).
- **Architektonický a kvalitativní dluh:**
  - `C1`: Orphaned `AudioNode` memory leaks v 696řádkovém `SoundFontEngine.ts` (porušení SRP — `L3`).
  - `C2`: Race condition v `ended` handleru a chybějící odpojení nodů v `SimpleSampler.ts`.
  - `C4`: `usePianoStore.clearAll()` volá `engine.setSustain(false)` až po `engine.dispose()`.
  - `C5`: Chybějící error handling v `noteOn()` (UI rozsvítí klávesu i bez aktivního zvuku).
  - `M1` / `EX-001` / `M5`: `@ts-ignore` a `as unknown as` v `SoundFontEngine.ts`.
  - `L4`: Roztroušené hardcodované audio konstanty bez validačního schématu.

Navazující [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md) přijalo **Variantu C+** — čistý Electron Modern Rewrite (100 % TypeScript v Fázi 1, `sandbox: true`, `contextIsolation: true`) s přísně oddělenými porty `AudioEngine` a `MidiProvider`, které ponechávají otevřený escape hatch pro případný nativní Rust `napi-rs` modul (`cpal` + `midir` + `sfizz`) v Fázi 2+ bez zásahu do UI nebo Zustand storu.

### 1.2 Klíčové požadavky (Must-Have)

- [ ] Jednotné, od UI, DOM/WebAudio i Zustand storu oddělené porty **`AudioEngine`** a **`MidiProvider`** připravené na případnou Fázi 2+ (`napi-rs` Rust modul).
- [ ] **SpessaSynth v4.4 (`spessasynth_lib ^4.4.13` + `spessasynth_core ^4.4.16`)** v `AudioWorklet` s plnou podporou **SF3 / SF2 / SFOGG / DLS** a automatizovanou synchronizací `spessasynth_processor.min.js`.
- [ ] WebAudio **DSP FX řetězec (`AudioDspChain`)**: **3-pásmový EQ**, **stereo chorus**, **konvoluční reverb** (`ConvolverNode` s pre-delay, damping filtrem a deterministickým stereo IR generátorem bez síťových závislostí), **transparentní soft limiter (`-1.5 dB`)** (náhrada pumpujícího `-12 dB / 4:1` kompresoru) a sjednocená vzorkovací frekvence `48000 Hz`.
- [ ] Deklarativní **JSON / Zod v4 Sound Preset** schéma (`SoundPresetSchema`): multi-layering (1–3 vrstvy se zdrojem `soundfont` i bez-lupancovým `synth`), konfigurovatelná velocity křivka (`linear | soft | hard | gamma`), FX řetězec, Fail-Fast validace a připravenost pro OpenRouter JSON Schema (`z.toJSONSchema`) v Epic `#11`.
- [ ] Plynulý **damper release bez lupanců** (`releaseMs >= 20 ms`, exponenciální/target ramp bez `gain = 0` skoků) a deterministický cleanup všech `AudioNode` (eliminace `C1` a `C2`).
- [ ] Podpora všech **3 klavírních pedálů** (`CC64` sustain/damper, `CC66` sostenuto, `CC67` soft/una corda) včetně half-pedaling hodnoty `0..127` a čistý desktop-first `WebMidiProvider` s hotplugem a auto-reconnectem (bez Firefox/Safari dead-code).
- [ ] Reálné měření latence a audio zdraví přes **`AudioPlaybackStats`** (`AudioContext.playbackStats` + fallback `baseLatency` / `outputLatency`), automatické vyhodnocení triggeru z `ADR-0001` (> 15–20 ms → `napi-rs`) a zobrazení v `DiagnosticsModal` včetně Markdown exportu.
- [ ] Kompletní odstranění legacy souborů (`SoundFontEngine.ts`, `SimpleSampler.ts`, `SampleLoader.ts`, `NativeSampleLoader.ts`, `AudioEngineInstance.ts`, `MIDIManager.ts`, `MIDIManager.test.ts`, `instrumentPresets.ts`, nepoužívaný `sampleNameParser.ts`), oprava `C4` a `C5` v `usePianoStore.ts` a **odstranění výjimky `EX-001`** z [CONSTRAINTS.md](../CONSTRAINTS.md) a `eslint.config.mjs`.

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)

- Nativní Rust `napi-rs` modul (`cpal` + `midir` + `sfizz` SFZ disk-streaming) — Fáze 2+ až při splnění měřitelného triggeru latence nebo požadavku na multi-GB SFZ knihovny.
- Stahování SF3 sample bank z internetu, SHA-256 verifikace a správa v `userData` — řeší Epic `#10` (`sample-manager-notation`).
- Migrace UI na React 19 + Tailwind CSS v4 + Zustand v5, PixiJS v8 Falling Notes, QWERTY klaviatura, WebHID (`AnalogSense`), adaptace na 25/49/61 kláves — řeší Epic `#9` (`modern-ui-pixijs`).
- AI Sound Designer přes OpenRouter — řeší Epic `#11` (`ai-piano-coach-openrouter`).
- Multiplayer, cloudová synchronizace a webový deploy (Vercel).

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Datové struktury & Schémata (Zod v4 / TypeScript)

#### A. Sound Preset schéma (`src/services/audio/schemas/soundPreset.schema.ts`)

```typescript
import { z } from 'zod';

export const MidiNoteSchema = z.number().int().min(0).max(127);
export const MidiVelocitySchema = z.number().int().min(0).max(127);
export const MidiChannelSchema = z.number().int().min(0).max(15);

export const VelocityCurveSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('linear') }),
  z.object({ kind: z.literal('soft') }),
  z.object({ kind: z.literal('hard') }),
  z.object({
    kind: z.literal('gamma'),
    exponent: z.number().min(0.25).max(4.0),
  }),
]);

export const SoundFontRelativePathSchema = z
  .string()
  .min(1)
  .regex(/^[a-zA-Z0-9._/\- ]+\.(sf2|SF2|sf3|SF3|sfogg|dls|DLS)$/, {
    message: 'Cesta musí ukazovat na podporovaný soubor (.sf2, .sf3, .sfogg, .dls)',
  })
  .refine(
    (path) => !path.includes('..') && !path.startsWith('/') && !path.includes('\\'),
    { message: 'Cesta musí být bezpečná relativní cesta bez path traversal' },
  );

export const SoundLayerSourceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('soundfont'),
    sourceRoot: z.enum(['resources', 'userData']),
    relativePath: SoundFontRelativePathSchema,
    bank: z.number().int().min(0).max(16383),
    program: z.number().int().min(0).max(127),
  }),
  z.object({
    kind: z.literal('synth'),
    engine: z.enum(['acoustic-piano', 'fm-epiano', 'warm-pad']),
  }),
]);

export const MidiRangeSchema = z
  .object({
    min: MidiNoteSchema,
    max: MidiNoteSchema,
  })
  .refine((range) => range.min <= range.max, {
    message: 'Dolní mez rozsahu (min) nesmí být vyšší než horní mez (max)',
  });

export const SoundLayerSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  enabled: z.boolean(),
  source: SoundLayerSourceSchema,
  gain: z.number().min(0).max(2),
  pan: z.number().min(-1).max(1),
  transpose: z.number().int().min(-24).max(24),
  detuneCents: z.number().min(-100).max(100),
  velocityRange: MidiRangeSchema,
  keyRange: MidiRangeSchema,
  releaseMs: z.number().min(20).max(2000),
});

export const ReverbFxSchema = z.object({
  enabled: z.boolean(),
  mix: z.number().min(0).max(1),
  decaySec: z.number().min(0.2).max(8.0),
  preDelayMs: z.number().min(0).max(120),
  dampingHz: z.number().min(500).max(18000),
});

export const EqFxSchema = z.object({
  enabled: z.boolean(),
  lowGainDb: z.number().min(-12).max(12),
  midGainDb: z.number().min(-12).max(12),
  midFrequencyHz: z.number().min(200).max(5000),
  highGainDb: z.number().min(-12).max(12),
});

export const ChorusFxSchema = z.object({
  enabled: z.boolean(),
  mix: z.number().min(0).max(1),
  rateHz: z.number().min(0.1).max(5.0),
  depthMs: z.number().min(0.5).max(15.0),
});

export const LimiterFxSchema = z.object({
  enabled: z.boolean(),
  thresholdDb: z.number().min(-12).max(0),
  releaseMs: z.number().min(20).max(500),
});

export const DspFxChainConfigSchema = z.object({
  eq: EqFxSchema,
  chorus: ChorusFxSchema,
  reverb: ReverbFxSchema,
  limiter: LimiterFxSchema,
});

export const SoundPresetSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(80),
  category: z.enum(['piano', 'epiano', 'organ', 'strings', 'synth', 'layered']),
  description: z.string().max(240).optional(),
  velocityCurve: VelocityCurveSchema,
  layers: z.array(SoundLayerSchema).min(1).max(3),
  fx: DspFxChainConfigSchema,
});

export type VelocityCurve = z.infer<typeof VelocityCurveSchema>;
export type SoundLayerSource = z.infer<typeof SoundLayerSourceSchema>;
export type SoundLayer = z.infer<typeof SoundLayerSchema>;
export type DspFxChainConfig = z.infer<typeof DspFxChainConfigSchema>;
export type SoundPreset = z.infer<typeof SoundPresetSchema>;

export function parseSoundPreset(input: unknown): SoundPreset {
  const result = SoundPresetSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatný sound preset: ${details}`);
  }
  return result.data;
}
```

#### B. Port `AudioEngine` (`src/services/audio/ports/AudioEngine.ts`)

> **Izolace:** Tento soubor nesmí importovat DOM, Web Audio API, React ani Zustand — slouží jako stabilní port i pro případný nativní Rust `napi-rs` modul v Fázi 2+.

```typescript
import type { DspFxChainConfig, SoundPreset } from '../schemas/soundPreset.schema';

export type AudioBackendId = 'webaudio-spessasynth' | 'native-napi-rs';

export type AudioEngineState =
  | 'uninitialized'
  | 'initializing'
  | 'ready'
  | 'loading-preset'
  | 'error'
  | 'disposed';

export type PedalType = 'sustain' | 'sostenuto' | 'soft';

export interface AudioLatencyStats {
  backend: AudioBackendId;
  sampleRate: number;
  baseLatencyMs: number | null;
  outputLatencyMs: number | null;
  totalEstimatedLatencyMs: number | null;
  playbackStatsSupported: boolean;
  averageLatencyMs: number | null;
  minimumLatencyMs: number | null;
  maximumLatencyMs: number | null;
  underrunCount: number | null;
  totalDurationSec: number | null;
  exceedsNativeTriggerThreshold: boolean;
  measuredAt: string;
}

export interface SoundBankLoader {
  loadSoundBank(sourceRoot: 'resources' | 'userData', relativePath: string): Promise<ArrayBuffer>;
}

export interface AudioEngine {
  readonly backendId: AudioBackendId;
  getState(): AudioEngineState;
  initialize(): Promise<void>;
  loadPreset(preset: SoundPreset): Promise<void>;
  getActivePreset(): SoundPreset | null;
  updateFx(fx: DspFxChainConfig): void;
  setMasterVolume(volume: number): void;
  noteOn(midi: number, velocity: number, timestampMs?: number): void;
  noteOff(midi: number, timestampMs?: number): void;
  setPedal(pedal: PedalType, value: number): void;
  stopAllNotes(force?: boolean): void;
  getLatencyStats(): AudioLatencyStats;
  resetLatencyStats(): void;
  dispose(): void;
}
```

#### C. Port `MidiProvider` (`src/services/midi/ports/MidiProvider.ts`)

```typescript
import type { PedalType } from '../../audio/ports/AudioEngine';

export type MidiBackendId = 'webmidi' | 'native-midir';

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string | null;
  state: 'connected' | 'disconnected';
  backend: MidiBackendId;
}

export type MidiEvent =
  | {
      type: 'noteOn';
      channel: number;
      note: number;
      velocity: number;
      timestampMs: number;
    }
  | {
      type: 'noteOff';
      channel: number;
      note: number;
      timestampMs: number;
    }
  | {
      type: 'pedal';
      channel: number;
      pedal: PedalType;
      value: number; // 0..127 (half-pedaling)
      active: boolean; // value >= 64
      timestampMs: number;
    }
  | {
      type: 'controlChange';
      channel: number;
      controller: number;
      value: number;
      timestampMs: number;
    }
  | {
      type: 'pitchBend';
      channel: number;
      value: number; // -8192..8191
      timestampMs: number;
    };

export type MidiEventHandler = (event: MidiEvent) => void;
export type MidiDevicesChangeHandler = (devices: MidiDeviceInfo[]) => void;

export interface MidiProvider {
  readonly backendId: MidiBackendId;
  isSupported(): boolean;
  initialize(): Promise<void>;
  getInputs(): MidiDeviceInfo[];
  selectInput(deviceId: string | null): void;
  getSelectedInputId(): string | null;
  onEvent(handler: MidiEventHandler): () => void;
  onDevicesChange(handler: MidiDevicesChangeHandler): () => void;
  dispose(): void;
}
```

### 2.2 Zvolené knihovny a závislosti (ověřeno přes Context7 & npm k `2026-12-26`)

| Balíček | Verze | Licence | Zdroj ověření | Účel |
|---|---|---|---|---|
| `spessasynth_lib` | `^4.4.13` *(upgrade z `^4.3.4`)* | **Apache-2.0** | Context7 `/spessasus/spessasynth_lib` & npm (`2026-12-26`) | `WorkletSynthesizer` v `AudioWorklet`, podpora SF3 / SF2 / SFOGG / DLS, `soundBankManager.addSoundBank`, `noteOn`, `noteOff`, `controllerChange`, `programChange`, `stopAll`, `destroy` |
| `spessasynth_core` | `^4.4.16` *(nová přímá závislost)* | **Apache-2.0** | Context7 `/spessasus/spessasynth_lib` & npm (`2026-12-26`) | Oficiální TypeScript typy pro SpessaSynth API (odstraňuje potřebu `@ts-ignore` z `EX-001`) |
| `zod` | `^4.3.6` / `^4.6.x` *(nová závislost)* | **MIT** | Context7 `/colinhacks/zod` & npm (`2026-12-26`) | Fail-Fast validace `SoundPresetSchema` (`z.discriminatedUnion`, `z.infer`, `safeParse`), připraveno pro JSON Schema export v OpenRouter `strict: true` (Epic `#11`) |
| Web Audio API & Web MIDI API | nativní v Electron `42.2.0` (Chromium) | — | W3C / MDN (`2026-12-26`) | `AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })`, `ConvolverNode`, `BiquadFilterNode`, `DelayNode`, `DynamicsCompressorNode`, `AudioContext.playbackStats` (`AudioPlaybackStats`) |

> **Povinná synchronizace AudioWorkletu:** Při upgradu `spessasynth_lib` na `^4.4.13` je nutné automaticky kopírovat `node_modules/spessasynth_lib/dist/spessasynth_processor.min.js` → `public/spessasynth_processor.min.js`, aby nedošlo k nesouladu verzí mezi hlavním bundle a worklet procesorem.

### 2.3 Architektonický dopad & Komponenty

```mermaid
flowchart LR
    MIDI["MidiProvider (WebMidiProvider)"] --> RT["AudioRuntime"]
    UI["PianoKeyboard / ChordSelector"] --> RT
    RT -->|"Real-time path (bez React cyklu)"| ENGINE["AudioEngine (SpessaSynthAudioEngine)"]
    RT --> STORE["usePianoStore (UI stav)"]

    subgraph ENGINE_INTERNAL["SpessaSynthAudioEngine (Fáze 1: 100% TS)"]
        VC["Velocity Curve + Layer Router"] --> SF["WorkletSynthesizer (SF3/SF2/DLS kanály 0..2)"]
        VC --> SYN["WebAudioSynthLayer (fallback / pad)"]
        SF --> MIX["Layer Mixer"]
        SYN --> MIX
        MIX --> DSP["AudioDspChain (3-Band EQ -> Chorus -> Conv. Reverb -> Soft Limiter -1.5 dB -> Master Gain)"]
    end

    DSP --> OUT["AudioContext.destination (48 kHz)"]
    ENGINE -.-> LAT["LatencyMonitor (AudioPlaybackStats)"]
    LAT --> ASTORE["useAudioStore"]
    ASTORE --> DIAG["DiagnosticsModal"]
```

- **Nové moduly:**
  - `src/services/audio/schemas/soundPreset.schema.ts` (+ `.test.ts`)
  - `src/services/audio/velocityCurve.ts` (+ `.test.ts`)
  - `src/services/audio/ports/AudioEngine.ts`
  - `src/services/audio/dsp/impulseResponse.ts` (+ `.test.ts`)
  - `src/services/audio/dsp/AudioDspChain.ts` (+ `.test.ts`)
  - `src/services/audio/WebAudioSynthLayer.ts` (+ `.test.ts`)
  - `src/services/audio/latencyMonitor.ts` (+ `.test.ts`)
  - `src/services/audio/soundBankLoader.ts` (+ `.test.ts`)
  - `src/services/audio/SpessaSynthAudioEngine.ts` (+ `.test.ts`)
  - `src/services/audio/AudioRuntime.ts`
  - `src/services/midi/ports/MidiProvider.ts`
  - `src/services/midi/midiParser.ts` (+ `.test.ts`)
  - `src/services/midi/WebMidiProvider.ts` (+ `.test.ts`)
  - `src/config/defaultSoundPresets.ts`
- **Upravené moduly:**
  - `src/services/audio/AudioContextManager.ts` (sjednocení na `48000 Hz`, odstranění starého `-12 dB / 4:1` kompresoru — výstup přebírá `AudioDspChain`)
  - `src/stores/useAudioStore.ts`, `src/stores/usePianoStore.ts` (opravy `C4` a `C5`), `src/stores/useMIDIStore.ts`
  - `src/components/InstrumentSelector/InstrumentSelector.tsx`, `src/components/MIDIConnector/MIDIConnector.tsx`, `src/components/DiagnosticsModal/DiagnosticsModal.tsx`, `src/components/AudioInitButton/AudioInitButton.tsx`, `src/components/WelcomeDialog/WelcomeDialog.tsx`, `src/components/ChordSelector/ChordSelector.tsx`, `src/components/PianoKeyboard/PianoKeyboard.tsx`
  - `src/App.tsx`, `src/main.tsx`
  - `electron.vite.config.ts`, `package.json`, `eslint.config.mjs`, `docs/CONSTRAINTS.md`
- **Odstraněné legacy soubory:**
  - `src/services/audio/SoundFontEngine.ts` *(odstraňuje `C1`, `L3`, `M5`, `EX-001`)*
  - `src/services/audio/SimpleSampler.ts` *(odstraňuje `C2` a kořenové příčiny 1–7)*
  - `src/services/audio/SampleLoader.ts`
  - `src/services/audio/NativeSampleLoader.ts`
  - `src/services/audio/AudioEngineInstance.ts`
  - `src/services/midi/MIDIManager.ts` + `src/services/midi/MIDIManager.test.ts`
  - `src/config/instrumentPresets.ts`
  - `src/utils/sampleNameParser.ts` *(nevyužívaný legacy helper)*

**Klíčové implementační poznámky:**
- **Multi-layering v `SpessaSynthAudioEngine`:** Při více `soundfont` vrstvách sdílet **jednu** instanci `WorkletSynthesizer` — každá vrstva dostane vlastní MIDI kanál (`0..2`), vlastní `bank`/`program`, CC7 volume / CC10 pan a lokální filtrování `transpose` / `velocityRange` / `keyRange`. Vrstva typu `synth` (např. *Grand Piano + Warm Pad*) se směruje přes `WebAudioSynthLayer` do společného vstupu `AudioDspChain`.
- **Zamezení zdvojeným efektům:** V interním `WorkletSynthesizer` vypnout duplicitní reverb/chorus (nebo je explicitně řídit), pokud je aktivní externí `AudioDspChain`.
- **Typy `setMasterParameter` / `setSystemParameter`:** Při implementaci Task 1/6 ověřit přesné TypeScript signatury `WorkletSynthesizer` po instalaci `spessasynth_lib@^4.4.13` + `spessasynth_core@^4.4.16` — bez jakéhokoli `@ts-ignore`.
- **Vyhodnocení `ADR-0001` triggeru pro `napi-rs`:** `exceedsNativeTriggerThreshold = true`, pokud `averageLatencyMs > 20` (z `AudioPlaybackStats`) **nebo** (`playbackStatsSupported === false` a `totalEstimatedLatencyMs > 15`).

### 2.4 Rozhodnutí Gate G2 (schváleno `2026-12-26`)

1. [x] **Nové závislosti (`Ask first` dle `AGENTS.md`):** **Schváleno `2026-12-26`** — přidat `zod@^4.x` (MIT), `spessasynth_core@^4.4.16` (Apache-2.0) a upgradovat `spessasynth_lib` na `^4.4.13` (Apache-2.0).
2. [x] **Výchozí preset při spuštění:** **Schváleno `2026-12-26`** — přejít z `Piano (synth)` na **`Grand Piano (SF2)`** (`/soundfonts/Piano.SF2` přes SpessaSynth + jemný Concert Hall reverb).
3. [x] **Legacy `public/samples/piano-acoustic/` (~210 MP3 souborů):** **Schváleno `2026-12-26`** — smazat v Task 8 (`#19`) po odstranění `SimpleSampler.ts`.
4. [x] **Rozsah FX UI v Epic `#8`:** **Schváleno `2026-12-26`** — pouze výběr presetů v `InstrumentSelector` + telemetrie latence v `DiagnosticsModal`; plný FX mixer až v Epic `#9` (Tailwind v4).

---

## 3. Ochranné mantinely (Guardrails)

- [x] **Fail-Fast:** Všechny presety validovány přes `SoundPresetSchema` (`parseSoundPreset`), MIDI vstupy omezeny na `0..127`, žádné tiché polyfilly `||` / `?? ""` ani prázdné `catch` bloky.
- [x] **Zero `any` / Zero `@ts-ignore` + odstranění `EX-001`:** Žádné nové výjimky; po odstranění `SoundFontEngine.ts` smazat `EX-001` z [CONSTRAINTS.md](../CONSTRAINTS.md) a příslušný override z `eslint.config.mjs`.
- [x] **Bezpečnost IPC & FS:** Pouze stávající whitelistovaný `resolveResourcePath` + `readSampleFile` (a `getAppDataPath` + `readSampleFile` pro `sourceRoot: 'userData'`), přísná kontrola přípon (`.sf2/.sf3/.sfogg/.dls`) a odmítnutí `..` už v Zod schématu. Žádné API klíče v rendereru ani nové neověřené IPC kanály.
- [x] **Audio & Memory Hygiene:** Zákaz okamžitého `gain = 0` na `noteOff` (povinný release ramp ≥ `20 ms`), odpojení všech `AudioNode` v `onended` a `dispose()`, deterministické volání `WorkletSynthesizer.destroy()` a `AudioContextManager.close()` při ukončení aplikace.
- [x] **UI Layout & Přístupnost:** Nová sekce telemetrie latence v `DiagnosticsModal` dodržuje `min-w-0` u flex prvků, `min-h-0 overflow-y-auto`, sémantickou Z-Index stupnici `0–60` a kontrast ≥ `4.5:1`.
- [x] **Relativní cesty:** `0` absolutních cest v dokumentaci a konfiguraci.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [x] **Task 1 (`#12`, `XS`, 3 soubory, agent: `antigravity`):** Závislosti & worklet build — přidat `zod` a `spessasynth_core`, upgradovat `spessasynth_lib` na `^4.4.13`, přidat skript pro synchronizaci `spessasynth_processor.min.js` → `public/`, rozšířit `assetsInclude` v `electron.vite.config.ts` o `.sf3/.sfogg/.dls`.
  - *Verify:* `pnpm run typecheck && pnpm run build`
- [x] **Task 2 (`#13`, `S`, 4 soubory, agent: `kilo`, závisí na: `#12`):** `soundPreset.schema.ts` (Zod v4) + `velocityCurve.ts` (`linear | soft | hard | gamma`) + unit testy (`soundPreset.schema.test.ts`, `velocityCurve.test.ts`).
  - *Verify:* `pnpm test src/services/audio/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 3 (`#14`, `S`, 2 soubory, agent: `antigravity`, závisí na: `#13`):** Čisté porty `src/services/audio/ports/AudioEngine.ts` a `src/services/midi/ports/MidiProvider.ts` bez závislostí na WebAudio, DOM, React nebo Zustand.
  - *Verify:* `pnpm run typecheck && pnpm run lint`
- [x] **Task 4 (`#15`, `M`, 5 souborů, agent: `antigravity`, závisí na: `#13`):** `impulseResponse.ts` + `AudioDspChain.ts` (3-band EQ, stereo chorus, convolution reverb, soft limiter `-1.5 dB`) + refaktor `AudioContextManager.ts` (`48000 Hz`, bez starého kompresoru) + unit testy.
  - *Verify:* `pnpm test src/services/audio/dsp/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 5 (`#16`, `M`, 4 soubory, agent: `kilo`, závisí na: `#14`):** `WebAudioSynthLayer.ts` (plynulý damper release ≥ `20 ms`, čistý cleanup všech nodů bez `C1`) + `latencyMonitor.ts` (`AudioPlaybackStats` + fallback + vyhodnocení `ADR-0001` triggeru) + unit testy.
  - *Verify:* `pnpm test src/services/audio/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 6 (`#17`, `M`, 5 souborů, agent: `antigravity`, závisí na: `#12`, `#14`, `#15`, `#16`):** `soundBankLoader.ts` (IPC `resources`/`userData` + RAM cache + validace přípon) + `SpessaSynthAudioEngine.ts` (`WorkletSynthesizer` v4.4, multi-layering, CC64/66/67, `AudioDspChain`, `stopAllNotes`, `dispose`) + `defaultSoundPresets.ts` + unit testy.
  - *Verify:* `pnpm test src/services/audio/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 7 (`#18`, `S`, 4 soubory, agent: `kilo`, závisí na: `#14`):** `midiParser.ts` (NoteOn/NoteOff, CC64/66/67, PitchBend) + `WebMidiProvider.ts` (desktop-first hotplug + auto-reconnect) + unit testy (`midiParser.test.ts`, `WebMidiProvider.test.ts`).
  - *Verify:* `pnpm test src/services/midi/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 8 (`#19`, `M`, integrace & cleanup, agent: `antigravity`, závisí na: `#17`, `#18`):** `AudioRuntime.ts`, refaktor `useAudioStore.ts` / `usePianoStore.ts` (opravy `C4` a `C5`) / `useMIDIStore.ts`, napojení `InstrumentSelector`, `MIDIConnector`, `DiagnosticsModal` (telemetrie latence + Markdown export), `AudioInitButton`, `WelcomeDialog`, `ChordSelector`, `PianoKeyboard`, `App.tsx`, `main.tsx`; smazání legacy souborů (`SoundFontEngine.ts`, `SimpleSampler.ts`, `SampleLoader.ts`, `NativeSampleLoader.ts`, `AudioEngineInstance.ts`, `MIDIManager.ts`, `MIDIManager.test.ts`, `instrumentPresets.ts`, `sampleNameParser.ts`), `public/samples/piano-acoustic/` a odstranění výjimky **`EX-001`** z [CONSTRAINTS.md](../CONSTRAINTS.md) a `eslint.config.mjs`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- [x] **Checkpoint (Gate DoD):** Kompletní `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run build`, kontrola relativních cest v `docs/` a reálné změření latence přes `DiagnosticsModal` na Windows 11.
