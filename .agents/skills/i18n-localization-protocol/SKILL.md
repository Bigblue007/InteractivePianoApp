---
name: i18n-localization-protocol
description: "Pravidla lokalizace (i18n), práce s UI texty, CLDR pluralizace a ochrany parity slovníků v Harmonia Desktop. Triggery: i18n, lokalizace, překlad, texty, jazyk, locale, pluralizace, copy."
---

# Lokalizační protokol & Práce s textem (Harmonia Desktop)

> **Cíl:** Zabránit hardcoded UI textům, driftu překladů mezi `cs` a `en` a rozbitému slovosledu či přetečení layoutu napříč jazyky.
> **Referenční dokumentace:** [docs/i18n.md](../../../docs/i18n.md), [AGENTS.md](../../../AGENTS.md), [docs/CONSTRAINTS.md](../../../docs/CONSTRAINTS.md).

---

## 1. Jazyková disciplína & Hranice textů

| Oblast | Jazyk / Zdroj | Pravidlo |
|---|---|---|
| **Kód, identifikátory, klíče JSON, technické logy (`logger`), stack traces, IPC kódy** | **Vždy anglicky** | Nikdy nelokalizuj `logger`, strojové chybové kódy ani interní typy — zachováš čitelnost diagnostiky a stabilitu testů. |
| **Viditelné UI texty, formuláře, `placeholder`, `title`/tooltipy, `aria-label`, uživatelské chyby, prázdné stavy, nativní systémové dialogy** | **Výhradně přes i18n klíče** | Zákaz hardcoded textů v komponentách a UI helperech. Aktivní jazyky: `cs` a `en` (`multi-locale`). |
| **Dokumentace (`docs/`, `README.md`, ADR)** | **Česky** | Konzistentně v celém repozitáři s výhradně relativními odkazy. |
| **Hudební notace (nezávislá na jazyku UI)** | **`useNotationStore`** | Zápis not a akordů (`C`, `Cmaj7`, `#`/`♭`, Jazz/Klasická) nikdy nevaž na `locale`. |
| **Presety, palety a hudební katalogy** | **Stabilní `id` (slug)** | V datech drž jazykově neutrální `id`; název a popis překládej až v UI vrstvě podle `id` (namespace `music`). |

---

## 2. Architektura slovníků & Fail-Fast kontrakty

- **5 doménových namespaces v `src/locales/{cs,en}/`:**
  - `common.json` — obecné akce, `ErrorBoundary`, `WelcomeDialog`, načítání, štítky.
  - `hud.json` — `TopHudBar`, `InstrumentSelector`, `MIDIConnector`, `ChordPanel`, QWERTY badge.
  - `drawer.json` — `SideDrawer`, `LibraryTab`, `ChordsTab`, `LiveMixTab`, `SongLibrary`.
  - `modals.json` — `SettingsModal`, `SampleManager`, `DiagnosticsPanel`, `NotationSelector`.
  - `music.json` — `ChordSelector` (vč. CLDR plurálů `notesCount`), `ScoreView`, `LiveScoreDock`, `MusicXmlViewer`, `PianoStage`, překlady presetů/palet/katalogu.
- **Offline-first & CSP-safe:** Slovníky jsou staticky přibalené do renderer bundlu — žádné runtime HTTP fetche.
- **Typová bezpečnost & Fail-Fast:**
  - Compile-time kontrola klíčů přes `src/locales/i18next.d.ts` (`CustomTypeOptions`).
  - `returnNull: false` — žádný tichý fallback na prázdný řetězec (`?? ""`).
  - Zod v4 validace (`src/locales/localePack.schema.ts`) proti prázdným řetězcům (`z.string().trim().min(1)`).

---

## 3. Pluralizace, interpolace & formátování

- **Nativní CLDR pluralizace (`Intl.PluralRules`):** Používej standardní přípony (`_one`, `_few`, `_other` pro `cs`; `_one`, `_other` pro `en`). **Zákaz** ručních funkcí typu `if (count === 1) ... else if (count < 5) ...`.
- **Zákaz konkatenace vět:** Nikdy neskládej větu z fragmentů (`t('a') + ' ' + n + ' ' + t('b')`). Vždy piš celou větu s pojmenovanými placeholdery (`{{count}}`, `{{title}}`).
- **Čísla a data:** Formátuj přes standardní `Intl.NumberFormat` / `Intl.DateTimeFormat` s aktivním `locale`.

---

## 4. Stav, přepínání & Electron Main hranice

- **Stav a perzistence:** `useLocaleStore` ukládá preferenci `'auto' | 'cs' | 'en'` pod klíčem `harmonia:locale-preference:v1` s čistou autodetekcí (`cs*` / `sk*` → `cs`, jinak `en`). Přepínač žije výhradně v `SettingsModal → Obecné & Jazyk` (`#locale-select`).
- **Přístupnost (`<html lang>`):** Při startu i každém přepnutí jazyka synchronizuj `document.documentElement.lang` a překládej všechny `aria-label` a `title`.
- **Electron Main proces:** Nepoužívej těžký UI `i18next` v Main procesu — systémové dialogy čtou z lehkého typovaného slovníku `src/main/i18n/mainStrings.ts` synchronizovaného přes Zod-validovaný IPC kanál `app:set-locale`.

---

## 5. Automatizovaný Parity Guard

Unit test `src/locales/localeParity.test.ts` (běží v `pnpm test` i v CI) hlídá všechny 4 invarianty:
1. Validace schématem: každý balíček projde `LocalePackSchema.parse(pack)` (0 prázdných hodnot).
2. 100 % shoda normalizovaných klíčů (po odebrání CLDR přípon) napříč všemi 5 namespaces a jazyky (`cs`, `en`).
3. Kompletnost CLDR plurálových kategorií (`cs`: `one`/`few`/`other`, `en`: `one`/`other`).
4. 100 % shoda interpolačních placeholderů (`{{var}}`) mezi všemi jazyky pro každý klíč.

> Pro E2E determinismus a kontrolu přetečení delších překladů (CS bývá o 20–35 % delší než EN) viz `.agents/skills/ui-layout-guard-protocol/SKILL.md`.

---

## 6. Každodenní checklist agenta

### A. Přidání nebo úprava UI textu
1. Vyber správný doménový namespace (nevytvářej duplicitní klíče v `common`, pokud text patří do `hud`/`drawer`/`modals`/`music`).
2. Vytvoř anglický sémantický klíč a doplň text do **`cs` i `en` najednou** (včetně `aria-label`, `title` a CLDR plurálů).
3. Ověř, že delší česká varianta nepřetéká kontejner (`min-w-0`, `truncate`, bez zalomení `<header>`).
4. Spusť `pnpm run typecheck && pnpm test -- localeParity`.

### B. Přidání dalšího jazyka
Postupuj podle checklistu v [docs/i18n.md](../../../docs/i18n.md) (složka `src/locales/<lang>/`, `SupportedLocaleSchema`, `resources`, `MAIN_STRINGS`, `localeParity.test.ts` + E2E smoke test).
