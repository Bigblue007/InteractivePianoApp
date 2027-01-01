# Spec Proposal: Nativní Low-Latency Audio & MIDI Backend (`#62`)

- **ID:** `PROP-20270101-native-low-latency-audio`
- **Autor / Iniciátor:** Uživatel / Antigravity
- **Datum návrhu:** 2027-01-01
- **Status:** `IMPLEMENTED` (`2027-01-01` — archivováno do `docs/specs/native-audio-engine-spec.md`)
- **GitHub Issue:** `#62` (aktivovaný Escape Hatch z [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md))
- **Dotčené moduly:** `native/harmonia-audio/` (nový Rust `napi-rs` crate), `src/main/audio/`, `src/main/index.ts`, `src/preload/index.ts`, `src/services/audio/`, `src/services/midi/`, `src/stores/useAudioStore.ts`, `src/components/SettingsModal/sections/AudioSection.tsx`, `src/components/DiagnosticsModal/DiagnosticsPanel.tsx`, `src/locales/{cs,en}/`, `electron.vite.config.ts`, `electron-builder.yml`, `.github/workflows/`

---

## 1. Záměr a Rozsah (Lastenheft / User Requirements)

### 1.1 Problém a Kontext
Empirické měření v `Nastavení → Diagnostika & Úložiště` na Windows 11 s fyzickým digitálním pianem (Yamaha P-225) a drátovými sluchátky prokázalo výrazné překročení triggeru z [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md) (`> 15–20 ms`) na dvou nezávislých výstupech:
- Realtek 3,5mm výstup: `Base 10.02 ms / Output 63.00 ms` (**`73.02 ms`**)
- Yamaha P-225 USB Audio (`Line (P-series)`): `Base 10.02 ms / Output 59.00 ms` (**`69.02 ms`**)

Příčinou je strop audio vrstvy Chromia/Electronu na Windows (WASAPI Shared přes Chromium IPC audio buffery; příznak `--enable-exclusive-audio` v moderním Chromiu nefunguje). Latence ~70 ms znemožňuje plynulé živé hraní přes MIDI klaviaturu na softwarové zvukové banky (`SF2`/`SF3`).

Cílem je aktivovat plánovaný **Escape Hatch (Varianta C+)** z `ADR-0001` za existujícími čistými porty [`AudioEngine`](../../src/services/audio/ports/AudioEngine.ts) a [`MidiProvider`](../../src/services/midi/ports/MidiProvider.ts) tak, aby:
1. End-to-end latence MIDI → zvuk klesla na **~3–10 ms** (WASAPI Exclusive / WASAPI Shared Low-Latency `IAudioClient3` na Windows; PipeWire / ALSA / JACK na Linuxu).
2. Hráč mohl bez přepisování UI, PixiJS scény ani notace přepínat mezi nativním backendem a fallbackem `WebAudio` (`SpessaSynthAudioEngine`).
3. Fáze 1 byla **100 % Pure Rust** (permissivní licence MIT / Apache-2.0, bez C++17 `sfizz`, bez LLVM/Clang a bez proprietárního Steinberg ASIO SDK).

### 1.2 Klíčové požadavky (Must-Have — Fáze 1)
- [ ] **Izolovaný nativní addon v `UtilityProcess`:** Rust crate v `native/harmonia-audio/` kompilovaný přes `napi-rs` (`v3`) do `.node` binárky a načítaný výhradně v Electron `UtilityProcess` (pád ovladače nesmí shodit renderer ani Main proces).
- [ ] **Low-latency audio výstup:**
  - **Windows:** Nativní `wasapi` (`v0.22.0`, MIT) podporující dva uživatelsky volitelné režimy:
    - **WASAPI Exclusive (Event-Driven + MMCSS `"Pro Audio"`)** — obejde Windows mixer (~3–6 ms i na integrovaném čipu Realtek nebo Yamaha USB Audio).
    - **WASAPI Shared Low-Latency (`IAudioClient3`)** — sdílí výstup s ostatními aplikacemi (YouTube, tutoriály) při výrazně nižší latenci než Chromium (~6–12 ms podle ovladače).
  - **Linux:** `cpal` (`v0.18.2`, Apache-2.0) přes PipeWire / ALSA / JACK s nastavitelným `BufferSize::Fixed`.
- [ ] **Lock-free MIDI → Audio cesta (`midir`):** Čtení MIDI vstupů přímo v nativním procesu a zápis do real-time SPSC fronty (`rtrb`) přímo pro audio vlákno (nulový IPC hop, žádný V8 GC). Vizuální kopie MIDI událostí odchází přes `ThreadsafeFunction` + `MessageChannelMain` do rendereru pro PixiJS v8, notaci a záznam.
- [ ] **Syntéza `SF2` i `SF3` + DSP FX + 3 pedály:**
  - Pure-Rust přehrávání `SF2` (`rustysynth`, MIT) i komprimovaných `SF3` (dekódování Ogg Vorbis samplů přes pure-Rust `lewton`, MIT/Apache-2.0, mimo audio vlákno při načítání banky).
  - Podpora multi-layeringu (až 3 vrstvy dle `SoundPresetSchema`), `velocityCurve`, `transpose`, `detuneCents`, `keyRange`, `velocityRange`, `gain`, `pan`.
  - Podpora `CC64` (Sustain), `CC66` (Sostenuto), `CC67` (Soft) a `Master Volume` (`0.0–1.5`) s plynulým vyhlazováním (bez lupanců).
  - Real-time DSP řetězec v Rustu (3pásmový EQ, Chorus, Reverb, zero-latency Soft Limiter) mapovaný na `DspFxChainConfig`.
  - Vestavěný fallback polyfonní synth v Rustu pro vrstvy `source.kind === 'synth'` (`acoustic-piano`, `fm-epiano`, `warm-pad`) s plynulým release (`>= 20 ms`).
- [ ] **Bezpečný fallback & graceful degradation:** Pokud nativní binárka není dostupná (web, Playwright `chromium-renderer`, chybějící build) nebo inicializace zařízení selže (např. obsazené Exclusive zařízení), aplikace jasně nahlásí chybu a umožní okamžitý návrat na `webaudio-spessasynth` + `webmidi`.
- [ ] **UI nastavení & diagnostika:**
  - V `Nastavení → Audio & Zvukové banky` (`AudioSection.tsx`): nahradit `PlannedFeatureCard` funkční konfigurací backendu (`WebAudio` / `Native Low-Latency`), režimu sdílení (`WASAPI Exclusive` / `WASAPI Shared Low-Latency` na Windows), výběrem výstupního audio zařízení, velikosti bufferu (`64` / `128` / `256` / `512` framů), sample ratu (`44100` / `48000` Hz) a tlačítkem „Testovací tón“.
  - V `Nastavení → Diagnostika & Úložiště` (`DiagnosticsPanel.tsx`): zobrazit reálnou telemetrii z nativního backendu (skutečný buffer v ms, režim, sample rate, počet underrunů / xruns, stav `ADR-0001` triggeru).
- [ ] **CI/CD packaging:** `.github/workflows/release.yml` sestaví a přibalí nativní `.node` binárku pro Windows (`x86_64-pc-windows-msvc`) a Linux (`x86_64-unknown-linux-gnu`) do instalátorů (`extraResources` / `asarUnpack`), takže koncový uživatel neinstaluje Rust ani MSVC.

### 1.3 Hranice záběru (Out of Scope pro Fázi 1)
- **SFZ disk-streaming (`sfizz` C++17 / CMake) a rozšíření katalogu o multi-GB SFZ knihovny** (*Salamander Grand V3 SFZ*) — ponecháno jako samostatná **Fáze 2** (`PROP-...-native-sfz-sfizz`) po ověření stability Fáze 1.
- **Steinberg ASIO SDK (`cpal --features asio`) v základním buildu** — vyžaduje proprietární Steinberg SDK (nelze redistribuovat v open-source repozitáři) a LLVM/Clang (`LIBCLANG_PATH`). Architektura ponechává čistý `AudioOutputBackend` trait v Rustu pro volitelný lokální/budoucí ASIO feature flag, ale Fáze 1 staví na bezlicenčně čistém WASAPI Exclusive + Shared Low-Latency.
- **macOS (`aarch64-apple-darwin`) build** — projekt je desktop-first pro Windows 11 a Linux (`AGENTS.md`).
- **Změny v PixiJS scéně, notaci (VexFlow/OSMD) nebo datovém modelu Knihovny (`#30`).**

---

## 2. Technické řešení & Datové kontrakty (Pflichtenheft)

### 2.1 Architektura procesů a tok dat

```mermaid
flowchart LR
    subgraph RENDERER["Electron Renderer (sandbox: true)"]
        RT["AudioRuntime"]
        NAE["NativeAudioEngine (AudioEngine port)"]
        NMP["NativeMidiProvider (MidiProvider port)"]
        UI["SettingsModal / DiagnosticsPanel / PixiJS / VexFlow"]
    end

    subgraph MAIN["Electron Main Process"]
        IPC["Main IPC Controller (Zod + PathValidator)"]
        CHAN["MessageChannelMain broker"]
    end

    subgraph WORKER["Electron UtilityProcess (nativeAudioWorker)"]
        NAPI["harmonia-audio.node (napi-rs v3)"]
        MIDIR["midir thread (WinMM/ALSA)"]
        RING["rtrb SPSC lock-free ring buffer"]
        AUDIO["Audio thread (MMCSS Pro Audio: wasapi / cpal)"]
        SYNTH["RustySynth + SF3 (lewton) + DSP FX"]
    end

    RT --> NAE
    RT --> NMP
    NAE <-->|"IPC kontrola (config, autorizované cesty soundfontů)"| IPC
    IPC -->|"utilityProcess.fork + validované cesty"| WORKER
    NAE <-->|"MessagePort (noteOn/Off z QWERTY & Playback, FX, Volume, Stats)"| NAPI
    NMP <-->|"MessagePort (lehké MIDI události pro UI/PixiJS/Record)"| NAPI
    MIDIR -->|"Lock-free < 0.2 ms (bez IPC / bez V8 GC)"| RING
    RING --> AUDIO
    AUDIO --> SYNTH
    MIDIR -.->|"ThreadsafeFunction (vizuální kopie)"| NAPI
    NMP --> UI
```

**Klíčové architektonické rozhodnutí pro latenci:**
- Při hře z fyzické MIDI klaviatury jde MIDI zpráva **přímo v Rustu** `midir callback → rtrb lock-free ring buffer → WASAPI/CPAL audio callback` **bez dotyku V8, Electron IPC nebo Renderer procesu**.
- Do rendereru posílá `midir` pouze lehkou kopii události (`ThreadsafeFunction → MessagePort`) pro rozsvícení kláves v PixiJS, detekci akordů, VexFlow notaci a MIDI nahrávání.
- Při hře z PC klávesnice (QWERTY), kliknutí myší nebo přehrávání cvičné skladby (`PlaybackEngine`) posílá `NativeAudioEngine` příkazy `noteOn`/`noteOff`/`setPedal` přímo přes přímý **`MessagePort`** do `UtilityProcess` (obchází Main proces).

### 2.2 Datové struktury & Schémata (Zod v4 / TypeScript)

Nový sdílený kontrakt `src/services/audio/schemas/nativeAudio.schema.ts`:

```typescript
import { z } from 'zod';

export const AudioBackendPreferenceSchema = z.enum([
  'webaudio-spessasynth',
  'native-napi-rs',
]);

export const NativeShareModeSchema = z.enum([
  'exclusive',
  'shared-low-latency',
]);

export const NativeBufferFramesSchema = z.union([
  z.literal(64),
  z.literal(128),
  z.literal(256),
  z.literal(512),
  z.literal(1024),
]);

export const NativeSampleRateSchema = z.union([
  z.literal(44100),
  z.literal(48000),
]);

export const NativeAudioConfigSchema = z.object({
  backend: AudioBackendPreferenceSchema.default('native-napi-rs'),
  deviceId: z.string().min(1).max(256).nullable().default(null),
  shareMode: NativeShareModeSchema.default('exclusive'),
  bufferFrames: NativeBufferFramesSchema.default(128),
  sampleRate: NativeSampleRateSchema.default(48000),
});

export const NativeAudioDeviceInfoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  isDefault: z.boolean(),
  supportedSampleRates: z.array(z.number().int().positive()),
  minPeriodFrames: z.number().int().positive().nullable(),
  defaultPeriodFrames: z.number().int().positive().nullable(),
  supportsExclusive: z.boolean(),
});

export const NativeTelemetrySnapshotSchema = z.object({
  running: z.boolean(),
  driverName: z.string(),
  shareMode: NativeShareModeSchema,
  sampleRate: z.number().int().positive(),
  bufferFrames: z.number().int().positive(),
  estimatedLatencyMs: z.number().nonnegative(),
  underrunCount: z.number().int().nonnegative(),
  activeVoices: z.number().int().nonnegative(),
  cpuLoadPercent: z.number().min(0).max(100),
  measuredAt: z.string(),
});

export type AudioBackendPreference = z.infer<typeof AudioBackendPreferenceSchema>;
export type NativeShareMode = z.infer<typeof NativeShareModeSchema>;
export type NativeBufferFrames = z.infer<typeof NativeBufferFramesSchema>;
export type NativeSampleRate = z.infer<typeof NativeSampleRateSchema>;
export type NativeAudioConfig = z.infer<typeof NativeAudioConfigSchema>;
export type NativeAudioDeviceInfo = z.infer<typeof NativeAudioDeviceInfoSchema>;
export type NativeTelemetrySnapshot = z.infer<typeof NativeTelemetrySnapshotSchema>;
```

**Rozšíření `window.electronAPI` (Preload / Main IPC):**
- `audioNative.isAvailable(): Promise<{ available: boolean; reason: string | null }>`
- `audioNative.listOutputDevices(): Promise<NativeAudioDeviceInfo[]>`
- `audioNative.start(config: NativeAudioConfig): Promise<NativeTelemetrySnapshot>`
- `audioNative.stop(): Promise<void>`
- `audioNative.loadPreset(preset: SoundPreset): Promise<void>` *(Main proces ověří každou cestu `sourceRoot` + `relativePath` proti `getAllowedSampleRoots()` + `realpath()` a předá workeru jen ověřené cesty!)*
- `audioNative.playTestTone(): Promise<void>`
- `audioNative.getTelemetry(): Promise<NativeTelemetrySnapshot>`
- `audioNative.connectRealtimePort(): Promise<void>` *(naváže `MessageChannelMain` a předá `MessagePort` do rendereru pro nízkolatenční `noteOn`/`noteOff`/`pedal`/`fx`/`masterVolume` a příchozí MIDI události z `midir`)*

### 2.3 Zvolené knihovny a závislosti (ověřeno přes Context7 & crates.io `2027-01-01`)

| Knihovna | Verze | Licence | Zdroj ověření | Účel & Důvod volby |
|---|---|---|---|---|
| `napi` / `napi-derive` / `napi-build` + `@napi-rs/cli` | `3.x` | **MIT** | Context7 (`/napi-rs/napi-rs`, `/websites/napi_rs`) | Moderní Node-API v3 bindingy pro Rust → Electron bez `node-gyp` a bez Pythonu; `ThreadsafeFunction`, `napi4` + `dyn-symbols` |
| `wasapi` (`HEnquist/wasapi-rs`) | `0.22.0` | **MIT** | crates.io / docs.rs | Pure-Rust Windows WASAPI s plnou podporou **Exclusive Mode (`ShareMode::Exclusive`)**, Event-Driven callbacků, MMCSS `"Pro Audio"` a **Shared Low-Latency (`IAudioClient3`)**. Nutné, protože `cpal` v0.18 na Windows stále podporuje jen Shared mode (`RustAudio/cpal#459`, `#1220`). |
| `cpal` | `0.18.2` | **Apache-2.0** | Context7 (`/rustaudio/cpal`) | Cross-platform audio výstup pro **Linux** (ALSA / PipeWire / JACK) s `BufferSize::Fixed` a explicitním `stream.play()` (od v0.18). |
| `midir` | `0.11.2` | **MIT** | crates.io / docs.rs | Pure-Rust nativní MIDI vstup (Windows WinMM, Linux ALSA) s hotplug detekcí a real-time callbackem. |
| `rustysynth` | `1.3.8` | **MIT** | Context7 (`/sinshu/rustysynth`) + crates.io | Rychlý zero-dependency pure-Rust SoundFont 2 syntezátor vhodný pro real-time audio vlákno. *(Pozn.: `oxisynth` vyřazen kvůli licenci `LGPL-2.1`.)* |
| `lewton` | `0.10.2` | **MIT / Apache-2.0** | crates.io | Pure-Rust Ogg Vorbis dekodér pro převod komprimovaných `SF3` samplů na PCM při načítání banky (bez C/C++ závislostí a v permissivní licenci). |
| `rtrb` | `0.4.1` | **MIT / Apache-2.0** | crates.io | Lock-free wait-free SPSC ring buffer mezi MIDI/IPC vlákny a real-time audio vláknem (nulové alokace a mutexy v audio callbacku). |
| Electron `utilityProcess` & `MessageChannelMain` | Electron `42.2.0` | **MIT** | Context7 (`/electron/electron`) | Oficiální izolovaný Node proces pro nativní addony a přímý `MessagePort` do rendereru bez průchodu Main procesem. |

> **Ověření systémových požadavků pro lokální kompilaci (Windows 11):**
> - Pro Fázi 1 (Pure Rust) stačí **Rust toolchain (`rustup` — `x86_64-pc-windows-msvc`)** a **Visual Studio Build Tools (pouze 2 komponenty: MSVC C++ x64/x86 build tools + Windows 11 SDK)** pro MSVC linker `link.exe` a Windows systémové `.lib` knihovny.
> - **Nejsou potřeba:** CMake, Ninja, LLVM/Clang, Steinberg ASIO SDK ani `node-gyp`.
> - Na Linuxu (CI `ubuntu-latest`): `libasound2-dev` (ALSA hlavičky pro `cpal` a `midir`), případně `libpipewire-0.3-dev`.

### 2.4 Architektonický dopad & Komponenty
- **Native Rust Crate:** `native/harmonia-audio/`
  - `Cargo.toml`, `build.rs`, `package.json`
  - `src/lib.rs` (N-API v3 exporty + `ThreadsafeFunction` bridge)
  - `src/sf3_loader.rs` (RIFF/SF3 parser + `lewton` dekodér → `rustysynth::SoundFont`)
  - `src/engine.rs` (multi-layer směrovač, velocity curve, CC64/66/67, vestavěný synth fallback, DSP FX: EQ/Chorus/Reverb/Limiter + smoothed master gain)
  - `src/audio_backend/` (`mod.rs` trait + `windows_wasapi.rs` + `linux_cpal.rs`)
  - `src/midi_input.rs` (`midir` hotplug + přímý zápis do `rtrb` + kopie pro UI)
- **Main & Preload:**
  - `src/main/audio/NativeAudioService.ts` (životní cyklus `utilityProcess`, restart/crash guard, `realpath` validace cest k soundfontům, `MessageChannelMain` broker)
  - `src/main/audio/nativeAudioWorker.ts` (entrypoint pro `utilityProcess.fork`, načítá `.node` binárku a validuje příchozí zprávy)
  - `src/main/index.ts` + `src/preload/index.ts` (nové Zod-validované `audioNative:*` IPC kanály)
- **Renderer Services & Store:**
  - `src/services/audio/schemas/nativeAudio.schema.ts`
  - `src/services/audio/NativeAudioEngine.ts` (implementace portu `AudioEngine`)
  - `src/services/midi/NativeMidiProvider.ts` (implementace portu `MidiProvider`)
  - `src/services/audio/AudioRuntime.ts` (dynamické přepínání backendu `webaudio-spessasynth` ↔ `native-napi-rs` bez nutnosti restartu aplikace, koordinace `NativeMidiProvider` + `NativeAudioEngine` proti zdvojení not!)
  - `src/stores/useAudioStore.ts` (perzistence `NativeAudioConfig` v `localStorage`, dostupnost nativního backendu, seznam zařízení)
- **UI & i18n:**
  - `src/components/SettingsModal/sections/AudioSection.tsx` (nahrazení `PlannedFeatureCard` skutečnými ovládacími prvky přes ARIA `DropdownSelect` + tlačítko testovacího tónu)
  - `src/components/DiagnosticsModal/DiagnosticsPanel.tsx` (zobrazení režimu, velikosti bufferu, underrunů a CPU zátěže)
  - `src/locales/cs/modals.json` & `src/locales/en/modals.json` (+ `localeParity.test.ts`)
- **Build & Packaging:**
  - `electron.vite.config.ts` (přidání `nativeAudioWorker` vstupu do `main` buildu)
  - `electron-builder.yml` (přibalení `.node` binárky mimo ASAR přes `asarUnpack` / `extraResources`)
  - `.github/workflows/ci.yml` (zachování rychlého TS/Playwright CI + oddělený Rust `cargo test` & `cargo clippy` job)
  - `.github/workflows/release.yml` (kompilace `.node` na `windows-latest` a `ubuntu-latest` před `electron-builder`)

### 2.5 Dopad na AIDD & Quality Gates
- **CONSTRAINTS & Floor Guard:**
  - Rozšířit `scripts/check-constraints-floor.mjs` o skenování `native/harmonia-audio/src` (`.rs` soubory: zákaz `todo!()`, `unimplemented!()`, `TODO` komentářů a tichého vypínání lintů).
  - Doplnit do `docs/CONSTRAINTS.md` (*Enforced with numbers*) Rust quality gates: `cargo fmt --check`, `cargo clippy -- -D warnings` a `cargo test`.
- **Skills & `AGENTS.md`:**
  - Doplnit krátkou sekci *Real-Time Rust Audio Guardrails* do `.agents/skills/harmonia-aidd-architect/SKILL.md` (zero-alloc audio callback, žádné mutexy ani `.unwrap()` v produkčním kódu, `rtrb` komunikace, povinné ověřování Rust crates).
  - Aktualizovat Baseline Stack v `AGENTS.md` a potvrdit Dual-Agent Routing (`native/harmonia-audio/` + `UtilityProcess` = Antigravity; TS/UI/i18n vrstva nad portem = i Kilo Code).
- **Architektura & Repo hygiena:**
  - Doplnit `native/harmonia-audio/target/` a lokální build artefakty do `.gitignore`.
  - Při `spec_archive` aktualizovat `docs/ARCHITECTURE.md` a zapsat specifikaci do `docs/specs/native-audio-engine-spec.md` + `docs/specs/README.md`.

### 2.6 Evidovaná rozhodnutí (Gate G2 — schváleno `2027-01-01`)
- [x] **Q1 — Výchozí režim na Windows:** **`WASAPI Exclusive` (`128` framů @ `48000 Hz`)** s okamžitým přepínačem na **`WASAPI Shared Low-Latency`** v Nastavení.
- [x] **Q2 — Výchozí backend při spuštění:** **Automaticky `native-napi-rs`** (když je nativní `.node` binárka dostupná), s automatickým bezpečným fallbackem na `webaudio-spessasynth` v prohlížeči, Playwright E2E nebo při chybě inicializace. *(Možnost úplného odstranění WebAudio se případně vyhodnotí až po reálném ověření stability.)*
- [x] **Q3 — Rozdělení Fáze 1 vs. Fáze 2:** Fáze 1 dodá čistě Pure Rust SF2/SF3 + WASAPI/CPAL + `midir` + UI + CI; `sfizz` SFZ disk-streaming bude oddělen jako samostatné "nice to have" issue.

---

## 3. Ochranné mantinely (Guardrails)

- [x] **Fail-Fast:** Veškeré IPC zprávy a konfigurace validovány Zod v4 schématy (`NativeAudioConfigSchema`, `SoundPresetSchema`); v Rustu žádné `.unwrap()` v produkčním kódu (všechny chyby vráceny jako strukturované `napi::Error`).
- [x] **Real-Time Audio Safety (Zero-Alloc Audio Thread):** V audio callbacku zakázány alokace na haldě, mutexy, souborové I/O i volání JS. Veškeré dekódování SF3 a přepínání presetů běží na pozadí a do audio vlákna se předává atomicky / přes `rtrb`.
- [x] **Bezpečnost IPC & FS:** `UtilityProcess` nikdy nepřijímá libovolnou cestu z rendereru — Main proces vždy nejprve ověří `sourceRoot` (`resources` / `userData`) + `relativePath` přes `assertRealPathWithinRoots` + `assertAllowedSoundFontExtension` a předá jen autorizovanou cestu. Renderer zůstává plně `sandbox: true`.
- [x] **Prevence zdvojení MIDI not:** Když běží `NativeMidiProvider` + `NativeAudioEngine` současně, MIDI nota spuštěná z `midir` přehrává zvuk přímo v Rustu; `AudioRuntime` v tomto režimu nevysílá zpětné `engine.noteOn()` pro události původem z `native-midir` (posílá je jen do PixiJS / notace / záznamu).
- [x] **UI Layout:** V `AudioSection.tsx` a `DiagnosticsPanel.tsx` dodrženy `min-w-0`, `DropdownSelect` portál `z-60`, klávesová dostupnost a WCAG 2.1 AA kontrast v Dark i Light režimu.
- [x] **i18n & Texty:** Kód, i18n klíče, Rust logy a IPC kanály anglicky; veškeré nové uživatelské popisky, chyby a stavy v `src/locales/cs/` i `src/locales/en/` + 100 % průchod `localeParity.test.ts`.
- [x] **CONSTRAINTS.md Floor:** Žádné oslabování Floor Guardu, žádné absolutní cesty v dokumentaci ani konfiguraci, `pnpm run test:e2e` zůstává plně funkční i bez zkompilované `.node` binárky.

---

## 4. Kontrolní seznam implementace (Tasklist — Vertical Slices)

- [x] **Task 1 (`S`, 2–3 soubory, agent: Antigravity):** Sdílené TS/Zod kontrakty (`nativeAudio.schema.ts`) + unit testy validace a rozšíření `AudioLatencyStats` o `bufferFrames`, `shareMode`, `driverName` (`verify: pnpm run typecheck && pnpm test`).
- [x] **Task 2 (`M`, Rust crate, agent: Antigravity):** Scaffold `native/harmonia-audio/` (`napi-rs` v3) + pure-Rust `sf3_loader.rs` (`lewton` + `rustysynth`) + `engine.rs` (multi-layer, velocity curve, CC64/66/67, DSP FX, synth fallback) + `cargo test` na reálném `.sf2` i `.sf3` souboru (`verify: cargo test && cargo clippy -- -D warnings`).
- [x] **Task 3 (`M`, Rust crate, agent: Antigravity):** Real-time audio výstup (`windows_wasapi.rs` Exclusive + Shared Low-Latency `IAudioClient3` s MMCSS `"Pro Audio"`, `linux_cpal.rs`) + `midi_input.rs` (`midir` + `rtrb` lock-free fronta + `ThreadsafeFunction`) + N-API exporty (`verify: cargo test && cargo clippy -- -D warnings && napi build`).
- [x] **Task 4 (`M`, 4–5 souborů, agent: Antigravity):** Electron `UtilityProcess` (`nativeAudioWorker.ts`, `NativeAudioService.ts`), `MessageChannelMain` broker, autorizované IPC v `src/main/index.ts` a `src/preload/index.ts` + unit testy `NativeAudioService` (`verify: pnpm run typecheck && pnpm test`).
- [x] **Task 5 (`M`, 3–4 soubory, agent: Antigravity):** Renderer adaptéry `NativeAudioEngine.ts`, `NativeMidiProvider.ts` + integrace do `AudioRuntime.ts` (přepínání backendu, ochrana proti zdvojení MIDI not, fallback při chybě) + `useAudioStore.ts` + unit testy (`verify: pnpm run typecheck && pnpm test`).
- [x] **Task 6 (`S`, 3–4 soubory, agent: Kilo / Antigravity):** UI v `AudioSection.tsx` (nahrazení `PlannedFeatureCard` skutečným výběrem backendu, režimu, zařízení, bufferu, sample ratu a testovacím tónem), rozšíření `DiagnosticsPanel.tsx` + kompletní překlady `cs`/`en` (`verify: pnpm test -- localeParity && pnpm run lint && pnpm run build`).
- [x] **Task 7 (`S`, 3–4 soubory, agent: Antigravity):** Packaging & CI/CD (`electron.vite.config.ts`, `electron-builder.yml`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.gitignore`) + manuální měření latence na Windows 11 s Yamaha P-225 (`verify: pnpm run constraints:check && pnpm run typecheck && pnpm run lint && pnpm test && pnpm run build && pnpm run test:e2e`).
- [x] **Task 8 (`XS`, 4 soubory, agent: Antigravity):** AIDD upgrade pro Rust vrstvu (`scripts/check-constraints-floor.mjs`, `docs/CONSTRAINTS.md`, `.agents/skills/harmonia-aidd-architect/SKILL.md`, `AGENTS.md` Baseline Stack) (`verify: pnpm run constraints:check && cargo fmt --check && cargo clippy -- -D warnings`).
- [x] **Checkpoint (DoD & `spec_archive`):** Všechny kontroly z `docs/CONSTRAINTS.md` (TS + Rust) zelené, zaznamenaná naměřená latence (`73.02 ms → 3.0 ms` WASAPI Exclusive), aktualizace `docs/ARCHITECTURE.md`, `docs/specs/` a `docs/CHANGELOG.md` (`[Unreleased]`).
