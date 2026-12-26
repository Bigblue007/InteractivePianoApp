# Spec Proposal: Moderní UI (React 19 + Tailwind v4 + Zustand v5) & 60–120 FPS Klaviatura + Falling Notes (PixiJS v8)

- **ID:** `PROP-20261226-modern-ui-pixijs`
- **Autor / Iniciátor:** Antigravity (na základě GitHub Epic `#9` a `ADR-0001`)
- **Datum návrhu:** `2026-12-26`
- **Status:** `IMPLEMENTED` (Archivováno do [modern-ui-pixijs-spec.md](../specs/modern-ui-pixijs-spec.md) `2026-12-26`; Gate G2 schváleno `2026-12-26`)
- **Vazby:** GitHub Epic `#9` | [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md) | [SPEC-core-audio-engine](../specs/core-audio-engine-spec.md) | [CONSTRAINTS.md](../CONSTRAINTS.md) | [UI Layout Guard](../../.agents/skills/ui-layout-guard-protocol/SKILL.md)
- **Dotčené moduly:** `src/index.css`, `src/App.tsx`, `src/components/`, `src/services/visual/`, `src/services/input/`, `src/services/practice/`, `src/services/video/`, `src/services/audio/AudioRuntime.ts`, `src/stores/`, `electron.vite.config.ts`, `vite.config.ts`, `package.json`, `eslint.config.mjs`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext

Po úspěšném dokončení Epic `#8` ([SPEC-core-audio-engine](../specs/core-audio-engine-spec.md)) má Harmonia Desktop moderní, typově bezpečnou audio a MIDI vrstvu (SpessaSynth v4.4 SF3/SF2 + DSP řetězec + Zod v4 presety). Uživatelské rozhraní a vizualizace však zůstávají na úrovni baseline `v0.5.1`:

1. **Zastaralý UI stack a 18 ručních CSS souborů:** Aplikace běží na `React 18.2.0` + `Zustand 4.4.7` a spoléhá na 18 ručně psaných `.css` souborů s křehkými layoutovými hacky (`margin-bottom: calc(-5rem - 2cm)`, duplicitní bloky `.top-section-wrapper`, mobilní/tabletová `@media` pravidla a nepoužívaný helper `src/utils/deviceDetection.ts`).
2. **SVG klaviatura bránící 60–120 FPS:** `PianoKeyboard.tsx` vykresluje 88 SVG `<rect>` elementů uvnitř Reactu a při každé MIDI notě re-renderuje komponentu. To znemožňuje plynulé vizuální efekty a real-time zobrazení not.
3. **Chybějící klíčové solo funkce:**
   - **Vlastní originální vizuální identita (Tmavý & Světlý režim)** bez kopírování neonové estetiky PianoGlow, včetně živého editoru barevných palet.
   - **Falling Notes**, **Wait Mode** pro učení skladeb z `.mid` souborů i vestavěných akordových progresí.
   - **Volná hra (Free Play) se živými stoupajícími notami** a **nahráváním / volitelným auto-recordem do MIDI (`.mid`)**.
   - Hraní přes **QWERTY klávesnici** (s ohledem na CZ/US rozložení a sustain pedál).
   - Adaptace pro menší MIDI klaviatury (`25 / 49 / 61` kláves).
   - **Live DSP FX Mixer** (EQ, Chorus, Reverb, Soft Limiter — odloženo z Gate G2 u Epic `#8`).
   - Připravené čisté porty pro budoucí **WebCodecs (`VideoEncoder`)** video export a **WebHID (`AnalogSense`)**.

### 1.2 Klíčové požadavky (Must-Have)

- [ ] **Migrace UI stacku:** Přechod na **React `19.3.x` + Tailwind CSS `4.3.x` (`@tailwindcss/vite`, CSS-first `@theme`) + Zustand `5.1.x` + `lucide-react`**, odstranění 17 nadbytečných `.css` souborů (jediný zdroj stylů `src/index.css`) a `src/utils/deviceDetection.ts`.
- [ ] **Vlastní 2 barevné palety (Tmavý režim „Konzertní Eben“ & Světlý režim „Slonovina & Papír“) + živý editor palet:**
  - Žádná kopie estetiky PianoGlow; čistý nadčasový hudební/DAW styl.
  - 3 předpřipravené originální páry palet (`eben-slonovina` výchozí, `nordic-slate`, `safir-pergamen`).
  - Vestavěný editor palet v tabu **`Moje palety`** s přímými color pickery pro všech 10 editovatelných tokenů aktivního režimu, živým výpočtem **WCAG kontrastu (`≥ 4.5:1`)**, perzistencí přes Zod-validované `ThemePreferencesSchema` a exportem CSS `@theme`.
- [ ] **Desktop-first Strict Viewport Containment:** Striktní uzavření viewportu (`h-screen w-screen overflow-hidden flex flex-col`), `min-w-0` u flex potomků, `min-h-0 overflow-y-auto` u posuvných panelů, sémantická Z-Index stupnice `0–60` a ověření bez přetékání na `1920×1080` a `1280×720`.
- [ ] **Oddělení 60–120 FPS scény od React cyklu:** Zavedení `PianoSceneBridge` s typovanými poli (`Uint8Array(128)`, `Float64Array(128)`) a `freePlayLiveNotes` frontou pro real-time události z `AudioRuntime` bez React re-renderů na každou MIDI/QWERTY notu.
- [ ] **PixiJS v8 (`8.24.0`, WebGPU + WebGL2 fallback):** Jednotná akcelerovaná scéna kombinující:
  - Interaktivní klaviaturu (bevel styl, velocity animace, zvýraznění akordů/Wait Mode cílů, pointer glissando),
  - **Falling Notes** (pro cvičení/skladby s cullingem mimo viewport, barevným rozlišením levé/pravé ruky a strike-line efektem),
  - **Volnou hru (Free Play) se živými stoupajícími notami**, které plynule stoupají vzhůru od stisknutých kláves při hraní na MIDI/QWERTY/myši,
  - Volitelné částice (`ParticleContainer` + object pool + styly `clean | subtle | rich`),
  - Deterministický `destroy()` bez GPU memory leaků a report živých FPS + typu rendereru (`webgpu` / `webgl`) do `DiagnosticsModal`.
- [ ] **Falling Notes & Wait Mode Engine:** Čistě TS `MidiSongParser` využívající již nainstalovaný **`spessasynth_core` (`BasicMIDI.fromArrayBuffer`)** pro `.mid` / `.midi` soubory + konverze vestavěných akordových progresí ze `SongLibrary` na cvičební `NoteSequence`; `PlaybackEngine` s řízením tempa (`0.25–2.0×`), A-B smyčkou, filtrem rukou (`both | left | right`), automatickým doprovodem neprocvičované ruky přes `AudioEngine` a **Wait Mode** s tolerančním oknem a podporou octave-foldingu.
- [ ] **Free Play MIDI Recorder (`midiRecorder.ts`):** Volitelné **automatické nahrávání při aktivaci Volné hry** (`autoRecordInFreePlay`, přepínač v HUD) + manuální `Rec` / `Stop`, záznam `noteOn` / `noteOff` + `CC64` sustainu, okamžitý převod nahrávky na `NoteSequence` (pro přehrání přes Falling Notes / Wait Mode) a export do standardního **`.mid` (SMF Format 0)** souboru bez nových závislostí.
- [ ] **QWERTY Piano Input & Compact Keyboard Adapter (`25 / 49 / 61 / 88`):** Mapování přes fyzický `KeyboardEvent.code` (nezávislé na CZ QWERTZ / US QWERTY), 2 oktávy + posun oktáv + `Space` sustain (`CC64`), ignorování vstupních polí/modálů, `window.blur` cleanup proti visícím tónům; adaptace rozsahu klaviatury (vizuální ořez + strategie `highlight-edge | octave-fold`).
- [ ] **Live DSP FX Mixer:** Boční panel (`DSP & Scéna`) napojený živě na `AudioEngine.updateFx()` (3-pásmový EQ, Chorus, Reverb, Soft Limiter — naplnění rozhodnutí č. 4 z Gate G2 u Epic `#8`).
- [ ] **Future-ready porty:** Čistá rozhraní bez runtime side-effectů pro `VideoExportPort` (WebCodecs `VideoEncoder` + `OffscreenCanvas` detekce a Zod config schéma) a `AnalogInputProvider` (WebHID / `AnalogSense` port a detekce).

### 1.3 Hranice záběru (Out of Scope / Co v této fázi neděláme)

- Reálný SF3 Sample Downloader (SHA-256 verifikace) a refaktor `SampleManager.tsx` (`EX-003`) + `SampleLibraryManager.ts` (`EX-004`) — řeší Epic `#10`. *(V Epic `#9` se `SampleManager` pouze zabalí do nového Tailwind modálu bez změny jeho vnitřní logiky.)*
- Přepis notace na VexFlow 5 / OSMD 3 — řeší Epic `#10`. *(`ScoreView` zůstane plně funkční v bočním panelu.)*
- AI Piano Coach & Sound Designer přes OpenRouter — řeší Epic `#11`.
- Plný WebCodecs MP4/WebM muxer a diskový export videa + produkční WebHID `AnalogSense` driver — v Epic `#9` vzniknou pouze čisté porty a capability detection.
- Automatický zápis `.mid` na disk na pozadí přes nevalidované IPC cesty (export probíhá bezpečně přes browser download / `Blob` v rendereru nebo uživatelský dialog; uložení do `userData` lze doplnit v budoucím rozšíření knihovny nahrávek).
- Multiplayer / online lobbies, 3D mazlíčci/dekorace a webový deploy (Vercel).

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Vizuální design tokeny (Dark & Light — „Konzertní Eben & Slonovina“)

Jediný zdroj globálních stylů a tokenů v `src/index.css` (nahrazuje všech 17 ostatních `.css` souborů a odstraňuje potřebu `tailwind.config.js` / `postcss.config.js`):

```css
@import "tailwindcss";

@theme {
  --color-h-bg: var(--h-bg);
  --color-h-surface: var(--h-surface);
  --color-h-elevated: var(--h-elevated);
  --color-h-border: var(--h-border);
  --color-h-text: var(--h-text);
  --color-h-muted: var(--h-muted);
  --color-h-brand: var(--h-brand);
  --color-h-rh: var(--h-rh);
  --color-h-lh: var(--h-lh);
  --color-h-wait: var(--h-wait);
  --color-h-success: var(--h-success);
  --color-h-danger: var(--h-danger);

  --font-sans: "Inter", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
}

/* Tmavý režim — „Konzertní Eben“ (výchozí) */
:root,
[data-theme="dark"] {
  --h-bg: #111317;
  --h-surface: #181b22;
  --h-elevated: #212530;
  --h-border: #2d3342;
  --h-text: #f2f0eb;
  --h-muted: #9ca3b5;
  --h-brand: #d49b4b;
  --h-rh: #4f8ef7;
  --h-lh: #2ea88a;
  --h-wait: #e5a93b;
  --h-success: #34c78a;
  --h-danger: #e85d63;
}

/* Světlý režim — „Slonovina & Papír“ */
[data-theme="light"] {
  --h-bg: #eae6de;
  --h-surface: #f7f4ee;
  --h-elevated: #ffffff;
  --h-border: #dcd6c8;
  --h-text: #1c1e24;
  --h-muted: #5c6270;
  --h-brand: #b06d1a;
  --h-rh: #2463c4;
  --h-lh: #1a7f68;
  --h-wait: #c97a16;
  --h-success: #1b8756;
  --h-danger: #c93842;
}
```

- **Kontrast:**
  - *Dark („Konzertní Eben“):* `#f2f0eb` na `#181b22` (`> 13:1`), `#9ca3b5` na `#181b22` (`> 6:1`).
  - *Light („Slonovina & Papír“):* `#1c1e24` na `#f7f4ee` (`> 14:1`), `#5c6270` na `#f7f4ee` (`~5.7:1`).
- **Další předpřipravené originální páry (v `visualConfig.schema.ts`):**
  - `nordic-slate`: *Nordic Slate & Mist* (břidlice + ledovec | mlhová šedá + petrol)
  - `safir-pergamen`: *Hluboký Safír & Pergamen* (námořnická + měď | krémový papír + vínová)
- V tabu **`Moje palety`** lze živě upravit všech 10 editovatelných tokenů pro oba režimy pomocí color pickerů a exportovat hotový CSS `@theme` blok.

### 2.2 Datové struktury & Schémata (Zod v4 / TypeScript)

#### A. Vizuální konfigurace & palety (`src/services/visual/schemas/visualConfig.schema.ts`)

```typescript
import { z } from 'zod';

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Barva musí být ve formátu #RRGGBB');

export const ThemeModeSchema = z.enum(['dark', 'light']);

export const ThemePaletteSchema = z.object({
  bg: HexColorSchema,
  surface: HexColorSchema,
  elevated: HexColorSchema,
  border: HexColorSchema,
  text: HexColorSchema,
  muted: HexColorSchema,
  brand: HexColorSchema,
  rh: HexColorSchema,
  lh: HexColorSchema,
  wait: HexColorSchema,
  success: HexColorSchema,
  danger: HexColorSchema,
});

export const ThemePreferencesSchema = z.object({
  mode: ThemeModeSchema,
  activePresetId: z.string().min(1).max(64),
  palettes: z.object({
    dark: ThemePaletteSchema,
    light: ThemePaletteSchema,
  }),
});

export const KeyboardRangePresetSchema = z.union([
  z.literal(88),
  z.literal(61),
  z.literal(49),
  z.literal(25),
]);

export const OutOfRangeStrategySchema = z.enum(['highlight-edge', 'octave-fold']);

export const VisualFxStyleSchema = z.enum(['clean', 'subtle', 'rich']);

export const VisualConfigSchema = z.object({
  showNoteLabels: z.boolean(),
  showQwertyHints: z.boolean(),
  fxStyle: VisualFxStyleSchema,
  fallingNotesSpeedPxPerSec: z.number().min(80).max(480),
  keyboardRange: KeyboardRangePresetSchema,
  octaveOffset: z.number().int().min(-3).max(3),
  outOfRangeStrategy: OutOfRangeStrategySchema,
});

export type ThemeMode = z.infer<typeof ThemeModeSchema>;
export type ThemePalette = z.infer<typeof ThemePaletteSchema>;
export type ThemePreferences = z.infer<typeof ThemePreferencesSchema>;
export type KeyboardRangePreset = z.infer<typeof KeyboardRangePresetSchema>;
export type OutOfRangeStrategy = z.infer<typeof OutOfRangeStrategySchema>;
export type VisualFxStyle = z.infer<typeof VisualFxStyleSchema>;
export type VisualConfig = z.infer<typeof VisualConfigSchema>;
```

#### B. Cvičební sekvence not (`src/services/practice/schemas/noteSequence.schema.ts`)

```typescript
import { z } from 'zod';

export const PracticeHandSchema = z.enum(['left', 'right']);
export const PracticeHandFilterSchema = z.enum(['both', 'left', 'right']);

export const SequenceNoteSchema = z.object({
  id: z.string().min(1),
  midi: z.number().int().min(0).max(127),
  startSec: z.number().min(0),
  durationSec: z.number().positive(),
  velocity: z.number().int().min(1).max(127),
  hand: PracticeHandSchema,
  channel: z.number().int().min(0).max(15),
});

export const NoteSequenceSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  title: z.string().min(1).max(160),
  source: z.enum(['midi-file', 'chord-progression', 'free-play-recording', 'builtin']),
  bpm: z.number().min(20).max(300),
  durationSec: z.number().min(0),
  minMidi: z.number().int().min(0).max(127),
  maxMidi: z.number().int().min(0).max(127),
  notes: z.array(SequenceNoteSchema),
});

export type PracticeHand = z.infer<typeof PracticeHandSchema>;
export type PracticeHandFilter = z.infer<typeof PracticeHandFilterSchema>;
export type SequenceNote = z.infer<typeof SequenceNoteSchema>;
export type NoteSequence = z.infer<typeof NoteSequenceSchema>;
```

#### C. Free Play MIDI Recorder (`src/services/practice/midiRecorder.ts`)

```typescript
import type { NoteSequence } from './schemas/noteSequence.schema';

export type MidiRecordedEvent =
  | { type: 'noteOn'; midi: number; velocity: number; timeSec: number }
  | { type: 'noteOff'; midi: number; timeSec: number }
  | { type: 'sustain'; value: number; timeSec: number };

export interface MidiSessionRecorder {
  start(nowMs?: number): void;
  stop(nowMs?: number): void;
  clear(): void;
  isRecording(): boolean;
  getDurationSec(nowMs?: number): number;
  getEventCount(): number;
  recordNoteOn(midi: number, velocity: number, nowMs?: number): void;
  recordNoteOff(midi: number, nowMs?: number): void;
  recordSustain(value: number, nowMs?: number): void;
  toNoteSequence(title?: string, bpm?: number): NoteSequence;
  exportStandardMidiFile(bpm?: number): Uint8Array; // SMF Format 0 (.mid)
}
```

#### D. Zero-React-Render Bridge (`src/services/visual/pianoSceneBridge.ts`)

```typescript
import type { NoteSequence } from '../practice/schemas/noteSequence.schema';

export interface StageRenderStats {
  rendererType: 'webgpu' | 'webgl' | 'unknown';
  fps: number;
  frameTimeMs: number;
  activeParticles: number;
}

export interface FreePlayLiveNote {
  midi: number;
  velocity: number;
  startMs: number;
  endMs: number | null; // null = klávesa je stále držena
}

export type NoteStrikeListener = (midi: number, velocity: number, timestampMs: number) => void;

export interface PianoSceneBridge {
  readonly noteVelocities: Uint8Array;      // délka 128, 0 = uvolněno, 1..127 = aktivní
  readonly noteOnTimestamps: Float64Array;  // délka 128, performance.now()
  readonly freePlayLiveNotes: FreePlayLiveNote[]; // stoupající noty ve Volné hře
  readonly pedals: {
    sustain: number;   // 0..127 (CC64)
    sostenuto: number; // 0..127 (CC66)
    soft: number;      // 0..127 (CC67)
  };
  highlightedNotes: ReadonlySet<number>;
  waitTargetNotes: ReadonlySet<number>;
  activeSequence: NoteSequence | null;
  playbackTimeSec: number;
  onNoteStrike(listener: NoteStrikeListener): () => void;
  getRenderStats(): StageRenderStats;
  setRenderStats(stats: StageRenderStats): void;
}
```

#### E. QWERTY & Range Adapter (`src/services/input/qwertyMapper.ts` & `keyboardRangeAdapter.ts`)

```typescript
import { z } from 'zod';
import type { KeyboardRangePreset } from '../visual/schemas/visualConfig.schema';

export const QwertyMappingConfigSchema = z.object({
  enabled: z.boolean(),
  baseOctave: z.number().int().min(1).max(6),
  defaultVelocity: z.number().int().min(1).max(127),
  shiftVelocityBoost: z.number().int().min(0).max(40),
});

export type QwertyMappingConfig = z.infer<typeof QwertyMappingConfigSchema>;

export interface KeyboardRangeSpec {
  preset: KeyboardRangePreset;
  startMidi: number;
  endMidi: number;
  whiteKeyCount: number;
}
```

#### F. Future-ready porty (`VideoExportPort.ts` & `AnalogInputProvider.ts`)

> **Izolace:** Čistá rozhraní bez závislostí na Reactu, Zustandu či WebAudio, připravená pro navazující issues.

- `src/services/video/ports/VideoExportPort.ts`: `VideoExportConfigSchema` (`resolution`, `fps`, `codec`, `bitrateBps`), `VideoExportCapabilities`, `VideoExportPort` (`detectCapabilities()`, `startExport()`, `cancelExport()`).
- `src/services/input/ports/AnalogInputProvider.ts`: `AnalogKeySample` (`code`, `depth: 0..1`, `timestampMs`), `AnalogInputProvider` (`backendId: 'webhid-analogsense'`, `isSupported()`, `requestDevice()`, `onSample()`, `dispose()`).

### 2.3 Zvolené knihovny a závislosti (ověřeno přes npm registry a oficiální dokumentaci k `2026-12-26`)

| Balíček | Verze | Licence | Zdroj ověření | Účel |
|---|---|---|---|---|
| `react` / `react-dom` | `^19.3.1` *(upgrade z `^18.2.0`)* | **MIT** | `react.dev` & npm (`2026-12-26`) | React 19 runtime, moderní `ref` jako prop, kompatibilita s ekosystémem |
| `@types/react` / `@types/react-dom` | `^19.3.4` / `^19.3.0` | **MIT** | npm (`2026-12-26`) | Striktní TypeScript typy pro React 19 |
| `zustand` | `^5.1.1` *(upgrade z `^4.4.7`)* | **MIT** | `pmnd.rs` & npm (`2026-12-26`) | React 19 `useSyncExternalStore` integrace, `useShallow` z `zustand/react/shallow` |
| `@vitejs/plugin-react` | `^5.2.0` *(upgrade z `^4.2.1`)* | **MIT** | npm peerDeps (`2026-12-26`) | **Pozor:** Záměrně `^5.2.0` (podporuje `vite ^6.0.0` v `electron-vite 5.0.0`), nikoli `^6.x`, které vyžaduje `vite ^8.0.0` |
| `tailwindcss` + `@tailwindcss/vite` | `^4.3.5` *(nová závislost)* | **MIT** | `tailwindcss.com` & npm (`2026-12-26`) | CSS-first `@theme` bez `tailwind.config.js` / `postcss.config.js` (peerDep `vite ^6`) |
| `pixi.js` | `^8.24.0` *(nová závislost)* | **MIT** | `pixijs.com` & npm (`2026-12-26`) | Async `Application.init({ preference: 'webgpu' })`, `Graphics` + `GraphicsContext`, `ParticleContainer` + `Particle`, deterministický `destroy()` |
| `lucide-react` | `^1.96.0` *(nová závislost)* | **ISC** | npm (`2026-12-26`) | Konzistentní vektorové ikony pro desktop HUD (peerDep `react ^19.0.0`) |
| `spessasynth_core` | `^4.4.16` *(již v projektu)* | **Apache-2.0** | `github.com/spessasus/spessasynth_lib` (`2026-12-26`) | Znovu využito pro `BasicMIDI.fromArrayBuffer` parser `.mid` souborů (bez nové závislosti) |
| `zod` | `^4.6.7` *(již v projektu)* | **MIT** | npm (`2026-12-26`) | Fail-Fast validace všech nových schémat |

> **Poznámka k TypeScript & ESLint:** Stávající `typescript ^5.2.2` ponecháme v Task 1 výchozí; na novější řadu jej povýšíme pouze tehdy, pokud si to `@types/react@19` nebo `pixi.js@8` vyžádá při `pnpm run typecheck`.

### 2.4 Architektonický dopad & Oddělení real-time cesty od Reactu

```mermaid
flowchart LR
    MIDI["WebMidiProvider"] --> RT["AudioRuntime"]
    QWERTY["QwertyMapper (KeyboardEvent.code)"] --> RT
    PTR["PianoStage Pointer Events"] --> RT
    PLAY["PlaybackEngine + Wait Mode"] --> RT

    RT -->|"Real-time path (0 React re-renderů)"| ENGINE["AudioEngine (SpessaSynth / DSP)"]
    RT -->|"Auto-Rec / Rec"| REC["MidiSessionRecorder (.mid SMF / NoteSequence)"]
    RT -->|"Real-time path (Uint8Array / freePlayLiveNotes)"| BRIDGE["PianoSceneBridge"]
    BRIDGE --> PIXI["PixiJS v8 Ticker (WebGPU / WebGL2)"]
    PIXI --> KBD["KeyboardLayer"]
    PIXI --> FALL["FallingNotesLayer (Falling + Free Play Rising)"]
    PIXI --> PART["ParticleEffectsLayer (ParticleContainer)"]

    RT -->|"Throttled HUD stav"| STORES["Zustand v5 Stores (Audio / Piano / MIDI / Visual / Practice)"]
    STORES --> UI["React 19 + Tailwind v4 Shell"]
    UI --> HUD["TopHudBar + Rec/Auto-Rec/Export (z-20)"]
    UI --> DRAWER["SideDrawer: Knihovna / Akordy / DSP & Scéna / Moje palety (z-30)"]
    UI --> DIAG["DiagnosticsModal: Audio Latency + FPS + Renderer (z-50)"]
```

**Poznámky k migraci React 19 + Zustand v5 (ověřeno skenem repozitáře `2026-12-26`):**
- Jediný výskyt globálního `JSX.Element[]` je v `src/components/PianoKeyboard/PianoKeyboard.tsx` (v Task 1 dočasně opraven na `ReactElement[]`, v Task 9 plně nahrazen PixiJS v8 `PianoStage.tsx`).
- Všechny stávající `useRef<...>(null/undefined)` v codebase již mají počáteční argument.
- Všechny stávající Zustand selektory jsou atomické. U všech nových multi-field selektorů je povinné použití `useShallow` z `zustand/react/shallow`.
- Override `eslint-plugin-react-hooks` / `react-refresh` pro `AudioInitButton.tsx` bude vyčištěn při migraci komponent v Task 9.

### 2.5 Rozhodnutí Gate G2 (schváleno `2026-12-26`)

1. [x] **Nové a aktualizované závislosti (`Ask first` dle `AGENTS.md`):** **Schváleno `2026-12-26`** — upgrade `react` / `react-dom` (`^19.3.1`), `@types/react` (`^19.3.4`), `@types/react-dom` (`^19.3.0`), `zustand` (`^5.1.1`), `@vitejs/plugin-react` (`^5.2.0`) a přidání `tailwindcss` (`^4.3.5`), `@tailwindcss/vite` (`^4.3.5`), `pixi.js` (`^8.24.0`), `lucide-react` (`^1.96.0`).
2. [x] **Vlastní 2 barevné palety (Dark & Light) + živý editor palet:** **Schváleno `2026-12-26`** — bez kopírování vizuálu PianoGlow; výchozí pár „Konzertní Eben“ (Dark) & „Slonovina & Papír“ (Light) + 2 další originální páry + vestavěný editor `Moje palety` s WCAG indikátorem a CSS exportem.
3. [x] **Rozsah WebCodecs & WebHID v Epic `#9`:** **Schváleno `2026-12-26`** — čisté porty + capability detection (`VideoExportPort`, `AnalogInputProvider`), samotný MP4/WebM export a WebHID driver půjdou jako navazující issues.
4. [x] **Live DSP FX Mixer v bočním panelu:** **Schváleno `2026-12-26`** — živé ovládání EQ / Chorus / Reverb / Soft Limiter napojené na `AudioEngine.updateFx()`.
5. [x] **Volná hra (Free Play) se živými stoupajícími notami + MIDI Recorder:** **Schváleno `2026-12-26`** — stoupající noty přímo ze stisknutých kláves ve Volné hře + `MidiSessionRecorder` s volitelným auto-recordem a exportem do `.mid` (SMF Format 0).

---

## 3. Ochranné mantinely (Guardrails)

- [ ] **Fail-Fast:** Všechny vstupy (`VisualConfig`, `ThemePreferences`, `NoteSequence`, `QwertyMappingConfig`, `VideoExportConfig`) jsou validovány přes Zod v4 bez tichých polyfillů `||` / `?? ""`.
- [ ] **Zero `any` / Zero `@ts-ignore` / Zero `eslint-disable`:** Žádné nové výjimky mimo existující legacy výjimku `EX-003` (`SampleManager.tsx`).
- [ ] **Bezpečnost IPC & FS:** Načítání `.mid` souborů probíhá čistě v rendereru přes `<input type="file" accept=".mid,.midi">` (`File.arrayBuffer()`, Fail-Fast limit `10 MB`); export `.mid` přes `Blob` + download odkaz — žádné nevalidované cesty přes Electron IPC.
- [ ] **UI Layout Guard (`ui-layout-guard-protocol`):** Striktní `h-screen w-screen overflow-hidden`, `min-w-0` u flex potomků, `min-h-0 overflow-y-auto` u posuvných panelů, sémantická Z-Index stupnice `0–60` (zákaz `z-[9999]`), klávesová dostupnost a kontrast ≥ `4.5:1`.
- [ ] **GPU, Audio & Input Hygiene:** Deterministický `app.destroy(true, { children: true, texture: true, textureSource: true })` při unmountu `PianoStage`, `window.blur` uvolnění aktivních QWERTY not bez visících tónů, zákaz React re-renderů na real-time `noteOn`/`noteOff` události.
- [ ] **Relativní cesty:** `0` absolutních cest v dokumentaci a konfiguraci.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [x] **Task 1 (`#20`, `XS`, agent: `antigravity`):** Upgrade `react`/`react-dom`/`@types/react*` (`19.3.x`), `zustand` (`5.1.1`), `@vitejs/plugin-react` (`5.2.0`) a instalace `tailwindcss` (`4.3.5`), `@tailwindcss/vite` (`4.3.5`), `pixi.js` (`8.24.0`), `lucide-react` (`1.96.0`); napojení `@tailwindcss/vite` v `electron.vite.config.ts` a `vite.config.ts`, definice Dark/Light `@theme` tokenů v `src/index.css`.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- [ ] **Task 2 (`#21`, `S`, agent: `kilo`, závisí na: `#20`):** `src/services/visual/schemas/visualConfig.schema.ts` (vč. `ThemePaletteSchema`, `ThemePreferencesSchema`, 3 výchozích párů palet a WCAG kontrast helperu) + `src/services/visual/keyboardGeometry.ts` + unit testy.
  - *Verify:* `pnpm test src/services/visual/ && pnpm run typecheck && pnpm run lint`
- [ ] **Task 3 (`#22`, `S`, agent: `kilo`, závisí na: `#21`):** `src/services/input/qwertyMapper.ts` (`KeyboardEvent.code`, 2 oktávy, posun oktáv, `Space` sustain, ignorování inputů/modálů, `blur` cleanup) + `src/services/input/keyboardRangeAdapter.ts` (`25/49/61/88` + `highlight-edge | octave-fold`) + unit testy.
  - *Verify:* `pnpm test src/services/input/ && pnpm run typecheck && pnpm run lint`
- [ ] **Task 4 (`#23`, `M`, agent: `kilo`, závisí na: `#21`):** `src/services/practice/schemas/noteSequence.schema.ts` + `src/services/practice/midiSongParser.ts` (`spessasynth_core` `BasicMIDI.fromArrayBuffer` + konverze akordových progresí) + `src/services/practice/playbackEngine.ts` (clock, tempo `0.25–2.0×`, A-B loop, hand filter, **Wait Mode**) + unit testy.
  - *Verify:* `pnpm test src/services/practice/ && pnpm run typecheck && pnpm run lint`
- [ ] **Task 5 (`#24`, `S`, agent: `kilo`, závisí na: `#23`):** `src/services/practice/midiRecorder.ts` — Free Play MIDI Session Recorder (auto-record ve Volné hře, záznam `noteOn`/`noteOff` + `CC64` sustainu, převod na `NoteSequence` + čistý TS Standard MIDI File `.mid` Format 0 encoder) + unit testy.
  - *Verify:* `pnpm test src/services/practice/ && pnpm run typecheck && pnpm run lint`
- [ ] **Task 6 (`#25`, `S`, agent: `kilo`, závisí na: `#20`):** Future-ready porty `src/services/video/ports/VideoExportPort.ts` (WebCodecs capability detection + Zod config schéma) a `src/services/input/ports/AnalogInputProvider.ts` (WebHID port + detekce) + unit testy.
  - *Verify:* `pnpm test src/services/video/ src/services/input/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 7 (`#26`, `M`, agent: `antigravity`, závisí na: `#21`, `#22`, `#23`, `#24`):** `src/services/visual/pianoSceneBridge.ts` (vč. `freePlayLiveNotes`), `src/stores/useVisualStore.ts` (vč. perzistence Dark/Light palet), `src/stores/usePracticeStore.ts` (vč. Free Play Auto-Record stavu) a napojení QWERTY + `PlaybackEngine` + `MidiSessionRecorder` + Wait Mode + pedálů do `src/services/audio/AudioRuntime.ts` + unit testy.
  - *Verify:* `pnpm test src/services/ src/stores/ && pnpm run typecheck && pnpm run lint`
- [x] **Task 8 (`#27`, `M`, agent: `antigravity`, závisí na: `#21`, `#26`):** PixiJS v8 Engine (`PianoStageApp.ts`, `KeyboardLayer.ts`, `FallingNotesLayer.ts` pro **Falling Notes i Free Play Rising Notes**, `ParticleEffectsLayer.ts`) + React wrapper `src/components/PianoStage/PianoStage.tsx` (WebGPU + WebGL2 fallback, FPS telemetrie, `destroy()` cleanup).
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- [x] **Task 9 (`#28`, `M`, UI shell & cleanup, agent: `antigravity`, závisí na: `#20`, `#26`, `#27`):** Moderní Desktop Shell dle schváleného prototypu (`App.tsx`, `TopHudBar.tsx` vč. `Rec`/Auto-Rec/export `.mid`, `SideDrawer` se 4 taby: Knihovna + `.mid` import, Akordy & dvoj-osnova, DSP & Scéna s Live DSP FX Mixerem, **`Moje palety`** s color pickery + WCAG + CSS exportem), Tailwind v4 migrace všech komponent včetně `DiagnosticsModal` (FPS + WebGPU/WebGL renderer), odstranění legacy `PianoKeyboard.tsx`, `src/utils/deviceDetection.ts` a všech 17 nepotřebných `.css` souborů.
  - *Verify:* `pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build`
- [x] **Checkpoint (Gate DoD & Vizuální audit):** Kompletní `pnpm run typecheck`, `pnpm run lint`, `pnpm test`, `pnpm run build`, kontrola `0` absolutních cest v `docs/` a vizuální audit `ui-layout-guard-protocol` v rozlišeních `1920×1080` a `1280×720` (včetně Dark/Light režimů, `≥ 60 FPS`, WebGPU/WebGL v `DiagnosticsModal` a Free Play Rising Notes + `.mid` exportu).
