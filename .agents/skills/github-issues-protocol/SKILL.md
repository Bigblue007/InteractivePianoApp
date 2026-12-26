---
name: github-issues-protocol
description: "Standardizovaný protokol pro správu chyb, úkolů a připomínek přes GitHub CLI (gh) a GitHub MCP. Triggery: issue, issues, gh, github, bug tracker, backlog, úkoly."
---

# GitHub Issues Protocol (Harmonia Desktop)

> **Cíl:** Nahradit roztříštěné markdown TODO seznamy jedním čistým, dohledatelným backlogem v GitHub Issues (`Bigblue007/InteractivePianoApp`) s podporou routování mezi Antigravity a Kilo Code.

---

## 1. Zásady práce s Issues

1. **Jediný zdroj úkolů:**
   - Každá netriviální chyba, refaktoring nebo menší funkce má vlastní GitHub Issue (`#N`).
   - Velké funkce (> 3 soubory, nový modul) začínají přes `spec-driven-protocol` (`docs/proposals/`) a po schválení se rozpadnou na atomická Issues.
   - Commity vždy odkazují na issue: `fix(#12): ...` nebo `feat(#15): ...`.
2. **Práce přes `gh` CLI (nebo GitHub MCP v Antigravity):**
   - Výpis otevřených issues (vždy s `--limit`, zákaz tokenových přepadů!):
     ```bash
     gh issue list --state open --limit 15
     ```
   - Filtrování pro Kilo Code:
     ```bash
     gh issue list --state open --label "agent:kilo" --limit 10
     ```
   - Detail jednoho issue:
     ```bash
     gh issue view <id>
     ```
   - Založení issue (s jasnými acceptance criteria a ověřovacím příkazem):
     ```bash
     gh issue create --title "fix(midi): automatický hotplug MIDI zařízení" --label "bug,midi,agent:kilo" --body "..."
     ```
   - Uzavření po commitu:
     ```bash
     gh issue close <id> --comment "Vyřešeno v commitu <hash>."
     ```

---

## 2. Taxonomie štítků (Labels) pro Harmonia Desktop

- **Typ:** `bug`, `feat`, `refactor`, `security`, `docs`, `chore`, `aidd`
- **Doména:** `audio`, `midi`, `ui`, `notation`, `ai-openrouter`
- **Priorita:** `priority:critical`, `priority:high`, `priority:medium`, `priority:low`
- **Agent routing:**
  - `agent:antigravity` → Architektura, ADR, OpenSpec, bezpečnost, komplexní audio/MIDI/grafika, Rust backend.
  - `agent:kilo` → Atomické 1–3 souborové TS úkoly, chirurgické bugfixy, unit testy s jasným zadáním.

---

## 3. Povinná struktura Issue pro delegaci do Kilo Code

Každé issue označené `agent:kilo` musí obsahovat:
1. **Kontext & cíl** (2–3 věty)
2. **Dotčené soubory** (přesné relativní cesty, max 3–5 souborů)
3. **Acceptance Criteria** (ověřitelný checklist)
4. **Verification command** (přesný příkaz z `docs/CONSTRAINTS.md`, který musí vrátit exit code `0`)
