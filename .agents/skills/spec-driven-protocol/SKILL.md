---
name: spec-driven-protocol
description: "Spec-Driven Development (OpenSpec standard) pro řízení návrhu velkých funkcí, nových modulů a architektonických změn. Triggery: spec, openspec, propose, spec_propose, spec_apply, spec_archive, návrh, specifikace, lastenheft."
---

# Spec-Driven Development Protocol (OpenSpec Standard)

> **Základní filozofie:** Specifikace je jediný zdroj pravdy a modrotisk; kód je odvozený (downstream) artefakt. Tento protokol chrání Harmonia Desktop před neřízeným vibe-codingem a zajišťuje, že i levnější modely v Kilo Code mají k dispozici přesné Zod/TypeScript kontrakty.

---

## 1. Kdy je OpenSpec povinný

- Změna zasahující **> 3 soubory** nebo více než jeden modul / veřejné IPC rozhraní.
- Nový doménový modul (Audio Engine, Falling Notes, OpenRouter AI Coach, Sample Downloader, MIDI Recorder).
- Přidání nové závislosti, migrace datového schématu nebo změna CI pipeline.

*(Pro jednosouborovou opravu chyby použij `bug-fixing-protocol` + GitHub Issue.)*

---

## 2. Adresářová struktura

```text
docs/
├── specs/                   # Živé specifikace aktuálního stavu systému
│   └── README.md
└── proposals/               # Aktivní RFC návrhy čekající na schválení / realizaci
    ├── proposal.template.md
    ├── YYYY-MM-DD-<nazev>.md
    └── archive/             # Dokončené (IMPLEMENTED) návrhy
```

---

## 3. Životní cyklus (`spec_propose` → `spec_apply` → `spec_archive`)

### Krok 1: `spec_propose [nazev-funkce]`
1. Agent **nezačne psát kód**. Vytvoří `docs/proposals/YYYY-MM-DD-[nazev].md` podle `docs/proposals/proposal.template.md`:
   - **Lastenheft:** problém, Must-Have požadavky, explicitní Out of Scope.
   - **Pflichtenheft:** přesná Zod/TS schémata, knihovny ověřené přes Context7 (verze + licence), dopad na vrstvy.
   - **Dopad na AIDD & Quality Gates:** vyhodnocení, zda změna vyžaduje rozšíření `docs/CONSTRAINTS.md`, `scripts/check-constraints-floor.mjs`, `.agents/skills/` nebo `AGENTS.md` (u čistě lokálních TS změn stačí explicitně uvést „Bez dopadu“).
   - **Guardrails:** Fail-Fast, bezpečnost IPC/klíčů, UI layout, i18n & Texty (zákaz hardcoded UI textů, parita `cs`/`en`), AIDD parita.
   - **Vertical Slices Tasklist:** očíslované tasky se sizingem (`XS/S/M`), označením vhodného agenta (`antigravity` / `kilo`), acceptance criteria a verify příkazem.
2. **STOP & WAIT (Gate G2):** Předlož návrh uživateli a čekej na výslovné schválení.

### Krok 2: `spec_apply [nazev-funkce]`
- Teprve po schválení realizuj tasklist krok za krokem (checkpoint po každých 2–3 tascích: testy + build).
- Při potřebě paralelizace lze jednotlivé tasky z tasklistu založit jako atomická GitHub Issues (`agent:kilo` / `agent:antigravity`).

### Krok 3: `spec_archive [nazev-funkce]`
- Po dokončení a zelené DoD verifikaci přesuň výslednou trvalou pravdu do `docs/specs/[modul]-spec.md` a zapiš odkaz do indexu `docs/specs/README.md`.
- Promítni schválené AIDD změny (pokud existují) do `AGENTS.md`, `docs/CONSTRAINTS.md`, `docs/ARCHITECTURE.md` a `.agents/skills/`.
- Označ návrh jako `IMPLEMENTED` a přesuň jej do `docs/proposals/archive/`.
