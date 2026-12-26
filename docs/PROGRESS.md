# Harmonia Desktop — Progress Log

> **Governance změna (2026-12-26):** Projekt přešel na **AIDD v1.1**. Aktivní chyby a úkoly se nově řídí přes **GitHub Issues** (`gh` CLI / `.agents/skills/github-issues-protocol/SKILL.md`) a větší celky přes **OpenSpec** (`docs/proposals/` → `docs/specs/`). Tento soubor slouží výhradně pro rychlé checkpointy mezi sezeními.

## Aktuální stav (2026-12-26)
- [x] Read-only audit baseline v0.5.1 dokončen ([docs/audit/2026-12-26-audit-report.md](./audit/2026-12-26-audit-report.md))
- [x] Fast-forward merge `desktop/electron-migration` → `main` (webová verze zachována pod tagem `v0.3.7`)
- [x] **Pilíř 1: AIDD v1.1 Governance** připraven na větvi `chore/aidd-v1.1-governance` (čeká na commit/review)

## Další naplánované kroky
- [ ] **ADR-0001:** Rozhodnutí o cílové desktop-first & audio architektuře (Varianta B: Tauri 2 + Rust Audio/MIDI vs. Varianta C: Čistý Electron Modern Rewrite)
- [ ] Migrace na `pnpm` + aktivace ESLint 9 / Biome, Vitest a In-App diagnostického loggeru v novém základu
- [ ] Bootstrap GitHub Issues z [docs/audit/2026-12-26-qa-issues-backlog.md](./audit/2026-12-26-qa-issues-backlog.md) dle zvolené varianty
