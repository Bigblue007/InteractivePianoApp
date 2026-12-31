# Specifikace: Lokalizační systém aplikace (`i18next` + `cs`/`en` JSON balíčky)

- **ID:** `SPEC-i18n-localization`
- **Status:** `IMPLEMENTED` (`2026-12-31`, Issue `#54`)
- **Původní návrh:** [2026-12-31-i18n-localization.md](../proposals/2026-12-31-i18n-localization.md)
- **Vývojářský návod:** [docs/i18n.md](../i18n.md)

## Shrnutí řešení

1. **Offline jádro `i18next` (`27.2.17`) + `react-i18next` (`18.0.5`):**
   - Staticky zabalené JSON překlady `src/locales/{cs,en}/{common,hud,drawer,modals,music}.json` bez síťových volání a bez změn CSP.
   - Striktní typová kontrola klíčů přes `CustomTypeOptions` (`src/locales/i18next.d.ts`) a synchronní inicializace (`react.useSuspense: false`).
   - Nativní CLDR pluralizace přes `Intl.PluralRules` (nahradila ruční `getNotesText()` v `ChordSelector.tsx`).
2. **Validace a stav:**
   - Čisté Zod v4 schéma `src/locales/localePack.schema.ts` sdílené mezi rendererem, preloadem i Electron Main.
   - `useLocaleStore` (`harmonia:locale-preference:v1`): autodetekce `cs*`/`sk*` → `cs`, ostatní → `en`, okamžité přepnutí bez reloadu, synchronizace `<html lang="...">` a integrace do `resetAllApplicationSettings()`.
3. **UI přepínač a Electron Main:**
   - Přepínač jazyka (`#locale-select`, `DropdownSelect`) umístěn výhradně v `SettingsModal → Obecné & Jazyk`.
   - Electron Main používá lehký slovník `src/main/i18n/mainStrings.ts` a Zod-validovaný IPC kanál `app:set-locale` (Varianta B) pro nativní dialogy (`dialog.showOpenDialog` v `samples:import-local` i budoucí dialogy v `#30`/`#32`).
4. **Verifikace:**
   - Vitest: `src/locales/localeParity.test.ts` (Zod validace, 100% shoda klíčů, CLDR plurálových kategorií i interpolačních placeholderů), `src/stores/useLocaleStore.test.ts`, `src/main/i18n/mainStrings.test.ts`.
   - Playwright E2E + WCAG 2.1 AA: deterministické `locale: 'cs-CZ'` v `playwright.config.ts`, test přepnutí `cs → en` s perzistencí i Dark/Light WCAG auditem a test prvního spuštění s `en-US` → `en`.
