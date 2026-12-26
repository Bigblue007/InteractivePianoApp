# Specifikace: Core Audio Engine & MidiProvider

- **ID:** `SPEC-core-audio-engine`
- **Status:** `IMPLEMENTED`
- **Datum archivace:** `2026-12-26`
- **Zdrojový návrh:** [2026-12-26-core-audio-engine.md](../proposals/2026-12-26-core-audio-engine.md)
- **Vazby:** GitHub Epic `#8` (sub-issues `#12`–`#19`) | [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md) | [CONSTRAINTS.md](../CONSTRAINTS.md)

---

## 1. Přehled architektury

Audio a MIDI vrstva Harmonia Desktop (Fáze 1: 100 % TypeScript nad Electronem) je rozdělena do striktně izolovaných portů připravených pro případný nativní Rust `napi-rs` backend v Fázi 2+:

- **Porty bez závislosti na DOM / WebAudio / WebMIDI / React / Zustand:**
  - `src/services/audio/ports/AudioEngine.ts` (`AudioEngine`, `SoundBankLoader`, `AudioLatencyStats`, `PedalType`, `AudioEngineState`, `AudioBackendId`)
  - `src/services/midi/ports/MidiProvider.ts` (`MidiProvider`, `MidiDeviceInfo`, `MidiEvent`, `MidiBackendId`)
- **Implementace Fáze 1:**
  - `SpessaSynthAudioEngine` (`src/services/audio/SpessaSynthAudioEngine.ts`) nad `WorkletSynthesizer` (`spessasynth_lib ^4.4.13`, `spessasynth_core ^4.4.16`) v `AudioWorklet` (48 kHz, `latencyHint: 'interactive'`).
  - `AudioDspChain` (`src/services/audio/dsp/AudioDspChain.ts`) + deterministický generátor IR (`src/services/audio/dsp/impulseResponse.ts`).
  - `WebAudioSynthLayer` (`src/services/audio/WebAudioSynthLayer.ts`) pro fallback a vrstvené presety (`acoustic-piano`, `fm-epiano`, `warm-pad`) s plynulým release (`≥ 20 ms`).
  - `CachedSoundBankLoader` (`src/services/audio/soundBankLoader.ts`) s RAM cache vracející nezávislé kopie (`slice(0)` kvůli transferu `ArrayBuffer` do workletu) a validací cest přes `SoundFontRelativePathSchema`.
  - `LatencyMonitor` (`src/services/audio/latencyMonitor.ts`) čtoucí `AudioContext.playbackStats` s typově bezpečným fallbackem na `baseLatency + outputLatency`.
  - `WebMidiProvider` (`src/services/midi/WebMidiProvider.ts`) + `midiParser.ts` (`src/services/midi/midiParser.ts`).
  - `AudioRuntime` (`src/services/audio/AudioRuntime.ts`) — real-time cesta MIDI → `AudioEngine` mimo React re-render cyklus.

---

## 2. Klíčová pravidla a runtime kontrakty

- **Vzorkovací frekvence:** `AudioContextManager` sjednocuje `TARGET_SAMPLE_RATE = 48000` (`latencyHint: 'interactive'`).
- **Synchronizace AudioWorkletu:** `scripts/sync-spessasynth-worklet.mjs` kopíruje `node_modules/spessasynth_lib/dist/spessasynth_processor.min.js` → `public/spessasynth_processor.min.js` (napojeno na `sync:worklet`, `postinstall`, `dev`, `build`).
- **Podporované formáty:** `.sf2`, `.SF2`, `.sf3`, `.SF3`, `.sfogg`, `.dls`, `.DLS` (`assetsInclude` v `electron.vite.config.ts` a Zod validace cest).
- **Soundbanky a multi-layering:**
  - Až 3 `soundfont` vrstvy přes MIDI kanály `0..2` v jedné instanci `WorkletSynthesizer` + libovolné `synth` vrstvy přes `WebAudioSynthLayer`.
  - Každý kanál používá stabilní `bankId = layer-ch-${channel}` sledovaný v `loadedBankByChannel: Map<number, string>`, takže přepnutí presetu nahradí banku na kanálu na místě bez hromadění starých bank.
  - Výběr banky posílá `bankMsb = clampCcValue(channel + ((bank >> 7) & 0x7f))`.
  - Interní reverb/chorus ve `WorkletSynthesizer` je vypnutý (`CC91 = 0`, `CC93 = 0`), aby nedocházelo ke zdvojení efektů s `AudioDspChain`.
- **DSP řetězec & ladění chorusu:**
  - Řetězec: `input → 3-Band EQ → Stereo Chorus → Convolution Reverb (pre-delay + damping) → Soft Limiter (-1.5 dB) → Master Gain → output`.
  - Živé změny přes `setTargetAtTime` (`15 ms` časová konstanta), IR buffer se přegeneruje pouze při změně `decaySec` nebo `dampingHz`.
  - Aby Dopplerův posun výšky tónu ($2\pi \cdot f_{\text{LFO}} \cdot \text{depthSec}$) nerozlaďoval držené tóny, drží všechny vestavěné presety modulaci chorusu pod `< 0.01` (`< ±17 centů`):
    - `ORGAN_FX`: `mix: 0.18`, `rateHz: 0.8`, `depthMs: 0.8`
    - `EPIANO_FX`: `mix: 0.22`, `rateHz: 0.65`, `depthMs: 1.2`
    - `LAYERED_HALL_FX`: `mix: 0.12`, `rateHz: 0.5`, `depthMs: 1.0`
- **Ošetření pedálů a bezpečnosti:**
  - Podporovány pedály `CC64` (sustain), `CC66` (sostenuto), `CC67` (soft) včetně half-pedaling hodnot `0..127`.
  - `usePianoStore.clearAll()` volá `setPedal('sustain', 0)` + `stopAllNotes(true)` (oprava `C4`).
  - `usePianoStore.noteOn()` ověřuje stav enginu a nerozsvítí klávesu při chybě (oprava `C5`).
- **Vyhodnocení `ADR-0001` triggeru pro `napi-rs`:**
  - `exceedsNativeTriggerThreshold = true`, pokud `averageLatencyMs > 20` (z `AudioPlaybackStats`) nebo (`playbackStatsSupported === false` a `totalEstimatedLatencyMs > 15`).
  - Telemetrie je zobrazena v `DiagnosticsModal` včetně Refresh/Reset akcí a Markdown exportu.

---

## 3. Vestavěné presety (`src/config/defaultSoundPresets.ts`)

Všechny presety jsou validovány přes `parseSoundPreset` (`SoundPresetSchema`, Zod v4):

| ID | Název | Kategorie | Zdroj |
|---|---|---|---|
| `grand-piano-sf2` *(výchozí)* | Grand Piano (SF2) | `piano` | `soundfonts/Piano.SF2` |
| `grand-piano-warm-pad` | Grand Piano + Warm Pad (Layered) | `layered` | `soundfonts/Piano.SF2` + `synth: warm-pad` |
| `sc88-epiano-sf2` | SC88 E.Piano | `epiano` | `soundfonts/SC88 E.Piano.SF2` |
| `organ-b3-sf2` | Organ B3 | `organ` | `soundfonts/Organ_B3.SF2` |
| `roland-rock-organ-sf2` | Roland Rock Organ | `organ` | `soundfonts/Roland Rock Organ.SF2` |
| `acoustic-piano-synth` | Acoustic Piano (Synth) | `piano` | `synth: acoustic-piano` |
| `fm-epiano-synth` | FM E.Piano (Synth) | `epiano` | `synth: fm-epiano` |

---

## 4. Odstraněný technický dluh

- Smazány legacy moduly: `SoundFontEngine.ts`, `SimpleSampler.ts`, `SampleLoader.ts`, `NativeSampleLoader.ts`, `AudioEngineInstance.ts`, `src/services/audio/types.ts`, `MIDIManager.ts`, `MIDIManager.test.ts`, `src/services/midi/types.ts`, `instrumentPresets.ts`, `sampleNameParser.ts` a adresář `public/samples/piano-acoustic/`.
- Odstraněna výjimka **`EX-001`** z [CONSTRAINTS.md](../CONSTRAINTS.md) a příslušný override z `eslint.config.mjs`.

---

## 5. Ověření & Závislosti

- **Závislosti:** `spessasynth_lib ^4.4.13` (Apache-2.0), `spessasynth_core ^4.4.16` (Apache-2.0), `zod ^4.6.7` (MIT).
- **Verifikace:** `pnpm run typecheck`, `pnpm run lint`, `pnpm test` (`47` audio unit testů) a `pnpm run build` končí s exit code `0`.
- **Poslechový test na Windows 11:** Potvrzeno uživatelem (`2026-12-26`), včetně opravy varhan.
