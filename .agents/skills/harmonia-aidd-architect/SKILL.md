---
name: harmonia-aidd-architect
description: "Projektový Master Architect skill pro Harmonia Desktop. Definuje doménovou architekturu (desktop-first Win/Linux, solo piano, audio/MIDI/SFZ/SF3, 60-120 FPS vizualizace, notace, bezpečná OpenRouter AI integrace) a dělení práce mezi Antigravity (Gemini) a Kilo Code (OpenRouter). Triggery: architektura, modul, audio engine, midi, openrouter, preset, návrh systému, adr."
---

# Harmonia Desktop — Master Architect Skill

> **Účel:** Doménová kotva nad ústavou [AGENTS.md](../../../AGENTS.md) a [docs/CONSTRAINTS.md](../../../docs/CONSTRAINTS.md). Aktivuj při každém architektonickém rozhodnutí, návrhu nového modulu nebo psaní `docs/adr/` a `docs/proposals/`.

---

## 1. Produktové hranice (Scope)

- **Platforma:** **Desktop-first (Windows 11 / Linux)**. Webová parita (Vercel/Netlify) není cílem.
- **Režim:** **Solo hráč** (cvičení, hraní, záznam, vizualizace, AI lektor). Multiplayer / online lobbies jsou mimo rozsah.
- **Licence:** Výhradně volně licencované knihovny a audio assety (MIT / Apache-2.0 / BSD / CC0 / CC-BY). Licence každé nové knihovny i sample banky musí být ověřena a zapsána.

---

## 2. Doménové architektonické principy

### A. Audio Engine & Definice zvuků
- Jednotné rozhraní `AudioEngine` oddělené od UI a Zustand storu — žádné míchání 3 enginů v jedné 700řádkové třídě.
- **Kvalita piana bez artefaktů:**
  - Žádné okamžité `gain = 0` na `noteOff` (vždy plynulý damper release bez clicks/pops).
  - Žádné ořezané 2,5s MP3 samply bez loopu/doznívání.
  - Preferované standardy (2026): **SFZ (`sfizz`)** pro realistická akustická piana s disk-streamingem, **SF2/SF3/DLS (`spessasynth_lib` v4.4+ / `rustysynth`)** pro další nástroje, **DSP (`AudioWorklet` / `fundsp`)** pro syntézu a FX (konvoluční reverb, EQ, chorus, soft limiter).
- **Sound Preset kontrakt:** Deklarativní JSON definice validovaná přes Zod (vrstvy nástrojů, FX řetězec, velocity křivka).
- **Real-Time Rust Audio Guardrails (`native/harmonia-audio/`):**
  - V audio callback vlákně (`render_block`, WASAPI/CPAL loop) jsou **zakázány** heap alokace, blokující mutexy, souborové I/O i volání JS.
  - Komunikace mezi `midir` / JS a audio vláknem probíhá výhradně přes lock-free SPSC fronty (`rtrb`) a atomiky; výměna presetů a `drop()` starého presetu probíhá mimo audio vlákno.
  - V produkčním Rust kódu nepoužívej `.unwrap()` ani `todo!()` / `unimplemented!()` — chyby vracej jako `Result` / `napi::Error`.
  - Používej výhradně permissivně licencované crates (MIT / Apache-2.0 / BSD; žádné GPL/LGPL jako `oxisynth`).

### B. MIDI & Vstupy
- Podpora USB/BT MIDI s automatickým hotplugem, CC64 (sustain), CC66 (sostenuto), CC67 (soft).
- Podpora QWERTY klávesnice (s mapováním a oktávami), volitelně WebHID pro analogové klávesnice a adaptace skladeb na menší klaviatury (25/49/61 kláves).
- Oddělení real-time audio/MIDI eventů od React re-render cyklu.

### C. Grafika (60–120 FPS) & Notace
- Vysokofrekvenční klaviatura, falling notes, glow/particle efekty patří do akcelerované Canvas/WebGPU/WebGL vrstvy (např. PixiJS v8), **nikoli** do React SVG re-renderů na každou MIDI zprávu.
- Hudební notace (VexFlow 5 / OSMD 3) musí zobrazovat standardní klavírní dvoj-osnovu (houslový klíč nahoře, basový klíč dole) s dirty-checkem a `requestAnimationFrame` throttlingem.

### D. AI přes OpenRouter (Security First)
- API klíče se **nikdy** neukládají v rendereru, v `localStorage`, v repu ani v logu. Používej OS keychain (`safeStorage` v Electronu / `keyring` v Tauri) a volej OpenRouter výhradně přes IPC z hlavního/backend procesu.
- Používej `response_format: { type: 'json_schema', strict: true }` + Zod validaci (Fail-Fast) + podporu lokálního fallbacku (Ollama/LM Studio).

---

## 3. Spolupráce dvou AI prostředí

| Úkol | Primární nástroj | Artefakt / Výstup |
|---|---|---|
| ADR, OpenSpec (`spec_propose`), bezpečnost, audio/MIDI/grafická architektura, review | **Antigravity IDE (Gemini)** | `docs/adr/`, `docs/proposals/`, detailní GitHub Issues |
| Atomické issues (1–3 soubory), bugfixy, unit testy, typové opravy | **VS Code / Kilo Code (OpenRouter)** | Izolované změny ověřené přes `typecheck`, `lint`, `test`, `build` |

---

## 4. Povinné ověřování (Context7 & Evidence)

- Před návrhem nebo použitím API knihovny (Electron, Tauri, SpessaSynth, PixiJS, VexFlow, OSMD, Zustand, Tailwind, Zod, OpenRouter SDK) ověř aktuální dokumentaci přes **Context7 MCP**.
- Každé ADR v `docs/adr/` musí obsahovat verzi knihovny, licenci a datum ověření.
