# Harmonia Desktop — Živé specifikace (`docs/specs/`)

Tento adresář obsahuje trvalé, schválené a implementované specifikace jednotlivých modulů aplikace podle **OpenSpec** protokolu ([spec-driven-protocol](../../.agents/skills/spec-driven-protocol/SKILL.md)).

## Životní cyklus
1. Nová funkce/modul začíná jako návrh v `docs/proposals/YYYY-MM-DD-<nazev>.md` (příkaz `spec_propose`).
2. Po schválení uživatelem (Gate G2) se implementuje podle tasklistu (`spec_apply`).
3. Po dokončení a verifikaci se finální pravda začlení sem do `docs/specs/<modul>-spec.md` (`spec_archive`).

## Index specifikací
- [Core Audio Engine & MidiProvider](./core-audio-engine-spec.md) — `IMPLEMENTED` (`2026-12-26`, Epic `#8`)
- [Moderní UI & 60–120 FPS PixiJS v8 Scéna](./modern-ui-pixijs-spec.md) — `IMPLEMENTED` (`2026-12-26`, Epic `#9`)
- [Reálný SF3 Sample Downloader & Notace (VexFlow 5 / OSMD 3)](./sample-manager-notation-spec.md) — `IMPLEMENTED` (`2026-12-27`, Epic `#10`)
- [Playwright E2E, vizuální layout & WCAG 2.1 AA Test Suite](./e2e-layout-wcag-spec.md) — `IMPLEMENTED` (`2026-12-29`, Issue `#45`)
- [3 pracovní režimy, globální notace a kontextový boční panel](./ui-workspace-modes-spec.md) — `IMPLEMENTED` (`2026-12-31`, Issue `#55`)
- [Lokalizační systém aplikace (`i18next` + `cs`/`en`)](./i18n-localization-spec.md) — `IMPLEMENTED` (`2026-12-31`, Issue `#54`)
- [Nativní Low-Latency Audio & MIDI Backend (`napi-rs` + `wasapi`/`cpal` + `midir`)](./native-audio-engine-spec.md) — `IMPLEMENTED` (`2027-01-01`, Issue `#62`)
- [Zvukové banky (128+ GM / Multi-Preset SF2/SF3) & Instrument Browser](./instrument-browser-and-soundbanks-spec.md) — `IMPLEMENTED` (`2027-01-01`, Issue `#68`)
