# Harmonia Desktop — Progress Log

> **Governance změna (2026-12-26):** Projekt přešel na **AIDD v1.1**. Aktivní chyby a úkoly se nově řídí přes **GitHub Issues** (`gh` CLI / `.agents/skills/github-issues-protocol/SKILL.md`) a větší celky přes **OpenSpec** (`docs/proposals/` → `docs/specs/`). Tento soubor slouží výhradně pro rychlé checkpointy mezi sezeními.

## Aktuální stav (2026-12-26)
- [x] Read-only audit baseline v0.5.1 dokončen ([docs/audit/2026-12-26-audit-report.md](./audit/2026-12-26-audit-report.md))
- [x] Fast-forward merge `desktop/electron-migration` → `main` (webová verze zachována pod tagem `v0.3.7`)
- [x] **Pilíř 1: AIDD v1.1 Governance** připraven na větvi `chore/aidd-v1.1-governance` (čeká na commit/review)

## Další naplánované kroky
- [x] **ADR-0001:** Přijata **Varianta C+** — Čistý Electron Modern Rewrite + `AudioEngine` / `MidiProvider` port připravený na volitelný Rust `napi-rs` modul ([docs/adr/0001-desktop-runtime-and-audio-architecture.md](./adr/0001-desktop-runtime-and-audio-architecture.md))
- [x] **Bootstrap GitHub Issues pro Milník 1:** Vytvořena issues `#1`–`#6` (tooling, bezpečnost, logger, ErrorBoundary/cleanup, akordy, MIDI hotplug & lifecycle)
- [x] **Migrace na `pnpm` + ESLint 9 + Vitest + CI (`#1`):** Nastaveno `.npmrc`, `pnpm-workspace.yaml`, `eslint.config.mjs`, `vitest.config.ts` (`src/utils/notes.test.ts`), aktualizováno CI a `docs/CONSTRAINTS.md`
- [x] **Bezpečnost Electronu (`#2`):** Zapnut globální `sandbox` (`app.enableSandbox()` + `sandbox: true`), opraven Path Traversal v IPC (`pathValidator.ts` + `realpath` kontrola), validace `shell.openExternal` URL a připraven `safeStorage` `SecretStore` pro OpenRouter klíč (včetně unit testů)
- [x] **In-App Logger (`#3`):** Zaveden `src/utils/logger.ts` (ring buffer, cenzura tajemství, Markdown export, unit testy) a nahrazena produkční `console.*` volání v `src/`
- [x] **Hygiena UI & ErrorBoundary (`#4`):** Přidán globální `ErrorBoundary` do `src/main.tsx`, odstraněna legacy komponenta `MobileNotSupported` a výjimka `EX-002` z `docs/CONSTRAINTS.md`
- [x] **Music Theory sjednocení (`#5`):** `chordToMidiNotes` sloučeno do `src/services/chord/ChordDetector.ts`, odstraněn duplicitní `src/utils/chordUtils.ts` a přidány unit testy (`ChordDetector.test.ts`)
- [x] **MIDI Hotplug & Lifecycle (`#6`):** Přidán `onStateChange` hotplug a `disconnectAllInputs()` v `MIDIManager.ts`, propojeno na `useMIDIStore` v `MIDIConnector.tsx`, přidán `beforeunload` cleanup pro `AudioContextManager.close()` a unit test (`MIDIManager.test.ts`)
