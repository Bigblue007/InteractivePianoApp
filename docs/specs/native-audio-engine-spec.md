# Native Low-Latency Audio & MIDI Backend (`#62`)

- **Status:** `IMPLEMENTED` (`2027-01-01`, Issue `#62`, aktivovaný Escape Hatch z [ADR-0001](../adr/0001-desktop-runtime-and-audio-architecture.md))
- **Archivovaný návrh:** [2027-01-01-native-low-latency-audio.md](../proposals/archive/2027-01-01-native-low-latency-audio.md)
- **Zdrojové moduly:** `native/harmonia-audio/`, `src/main/audio/`, `src/services/audio/NativeAudioEngine.ts`, `src/services/midi/NativeMidiProvider.ts`, `src/services/audio/schemas/nativeAudio.schema.ts`, `src/components/SettingsModal/sections/AudioSection.tsx`, `src/components/DiagnosticsModal/DiagnosticsPanel.tsx`

---

## 1. Architektura & Tok dat

Nativní audio/MIDI modul běží jako zkompilovaný pure-Rust N-API v3 addon (`native/harmonia-audio/`) izolovaný uvnitř Electron **`UtilityProcess`** (`src/main/audio/nativeAudioWorker.ts`), mimo renderer (`sandbox: true`) i mimo hlavní UI vlákno.

- **Fyzická MIDI klaviatura (sub-ms cesta):** `midir` callback → lock-free SPSC ring buffer (`rtrb`) → real-time audio vlákno (WASAPI Exclusive s MMCSS `"Pro Audio"` / Linux CPAL). Žádný Electron IPC hop ani V8 GC.
- **Vizuální & záznamová cesta:** `midir` posílá neblokující kopii události přes N-API `ThreadsafeFunction` → přímý `MessagePort` (`MessageChannelMain`) do `NativeMidiProvider` s příznakem `alreadyRoutedToAudio: true` (ochrana proti zdvojení not v `AudioRuntime`).
- **QWERTY / kliknutí / PlaybackEngine:** `NativeAudioEngine` posílá příkazy přes přímý `MessagePort` přímo do `UtilityProcess` bez průchodu Main procesem.
- **Bezpečnost cest k SoundFontům:** `NativeAudioService` v Electron Main procesu vždy validuje `SoundPresetSchema` a každou cestu vrstvy (`resources` / `userData`) přes `resolveSafeRelativePath` + `assertRealPathWithinRoots` (`realpath`) + `assertAllowedSoundFontExtension` dříve, než ji předá workeru.
- **Graceful Fallback:** Výchozí backend je `native-napi-rs` (`WASAPI Exclusive`, `128` framů @ `48 kHz`); v prohlížeči, Playwright `chromium-renderer` nebo při chybě inicializace aplikace automaticky přejde na `webaudio-spessasynth` + `webmidi`.

---

## 2. Syntéza, SF2/SF3 kompenzace & Normalizace hlasitosti

- **SF2 + SF3 (`sf3_loader.rs`):** `rustysynth 1.3.8` (MIT) + pure-Rust Ogg Vorbis dekodér `lewton 0.10.2` (MIT/Apache-2.0) pro převod komprimovaných `.sf3` samplů na PCM mimo audio vlákno.
- **Kompenzace `imod`/`pmod` filtrů (`compensate_ignored_filter_modulators`):** Protože `rustysynth` nevyhodnocuje SF2 modulátory (`imod`/`pmod`), loader při načítání promítá kladné otevírání low-pass filtru (`initialFilterFc` / `modEnvToFilterFc`) a neutralizuje negovaný `initialFilterQ` — zajišťuje jasný, nezastřený zvuk u `Piano.SF2` i `MuseScore_General.sf3`.
- **Jednotná RMS normalizace presetů (`engine.rs`):** Při přípravě presetu mimo audio vlákno (`PreparedPreset::build`) se změří stereo RMS standardního C-dur trojzvuku (`C4–E4–G4`, `vel=84`, `350 ms`) napříč všemi vrstvami i `velocityCurve` a automaticky se dorovná na cíl **`-20 dBFS`** (`clamp 0.30..3.50`). Tím jsou vyrovnány rozdíly mezi SF2, orchestrálním SF3 (`MuseScore_General.sf3`), Synth i Layered presety bez přebuzování v bit-perfect WASAPI Exclusive.
- **Real-time DSP (`dsp.rs`):** Zero-allocation 3pásmový biquad EQ, stereo Chorus, stereo Freeverb, plynulý Master Volume a soft-knee `tanh` limiter nad `-1.0 dBFS`.
- **3 pedály:** Plná podpora `CC64` (Sustain), `CC66` (Sostenuto s vlastním latchováním) a `CC67` (Soft / Una Corda).

---

## 3. Ověřené výsledky měření (Windows 11, `2027-01-01`)

- **Hardware:** `Sluchátka (Realtek USB2.0 Audio)` + `Yamaha P-225` (`P-Series-1` MIDI)
- **Latence před (`WebAudio` / Chromium WASAPI Shared):** `73.02 ms` (Realtek) / `69.02 ms` (Yamaha USB Audio)
- **Latence po (`Native Low-Latency` / WASAPI Exclusive):**
  - `Sluchátka (Realtek USB2.0 Audio)`: **`3.0 ms`** (`144` framů @ `48 000 Hz`, `0` underrunů)
  - `Line (P-Series)` (Yamaha P-225 USB Audio): **`10.0 ms`** (`441` framů @ `44 100 Hz`, `I24Packed` 3 B/sample, automatická detekce 10 ms HW kadence ovladače, `0` underrunů — rychlejší než Yamaha USB ASIO `12.74 ms` i Chromium `69.02 ms`)
- **Latence `WASAPI Shared`:** `22.0 ms` (`1056` framů @ `48 000 Hz`, určeno pro současný poslech jiných aplikací)
- **Hlasitost presetů po RMS normalizaci (`examples/audit_presets.rs`, `vel=100`):**
  - `Grand Piano (SF2)`: `-23.7 dB RMS` (`4-note akord -18.9 dB / peak -3.2 dB`, `0.0 %` limiter)
  - `Concert Grand (SF3)`: `-23.1 dB RMS` (`4-note akord -17.5 dB / peak -4.1 dB`, `0.0 %` limiter)
  - `Electric Piano (SF3)`: `-24.8 dB RMS` (`4-note akord -17.6 dB / peak -8.0 dB`, `0.0 %` limiter)

---

## 4. Build, CI/CD & Quality Gates

- Lokální build & kontrola: `pnpm run check:native` (`cargo fmt --check`, `cargo clippy --lib -- -D warnings`, `cargo test --lib`) a `pnpm run build:native` (`scripts/build-native-audio.mjs` s automatickou detekcí MSVC `vcvarsall.bat`).
- Floor Guard (`scripts/check-constraints-floor.mjs`) kontroluje `native/harmonia-audio/src/*.rs` na `todo!()`, `unimplemented!()`, `#[allow(clippy::...)]` a `TODO`.
- CI (`.github/workflows/ci.yml`) obsahuje job `native-rust` na `ubuntu-latest`; release workflow (`.github/workflows/release.yml`) sestavuje `.node` binárky pro `windows-latest` a `ubuntu-latest` a balí je přes `electron-builder.yml` (`extraResources → native/`).
