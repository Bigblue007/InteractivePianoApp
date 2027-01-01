import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

type ThemeMode = 'dark' | 'light';

interface LayoutMetrics {
  viewportWidth: number;
  viewportHeight: number;
  theme: ThemeMode;
  documentScrollWidth: number;
  documentOffsetWidth: number;
  topHudOverflowX: boolean;
  sideDrawerOverflowX: boolean;
  unexpectedNestedScrollContainers: string[];
}

interface WcagViolationSummary {
  id: string;
  impact: 'minor' | 'moderate' | 'serious' | 'critical' | null;
  description: string;
  helpUrl: string;
  nodesCount: number;
  targets: string[];
}

interface WcagViewAuditResult {
  view: string;
  theme: ThemeMode;
  viewport: string;
  violations: WcagViolationSummary[];
  criticalCount: number;
  seriousCount: number;
}

interface WcagAuditReport {
  generatedAt: string;
  tags: string[];
  results: WcagViewAuditResult[];
  totalCritical: number;
  totalSerious: number;
}

const VIEWPORTS: readonly { width: number; height: number; label: string }[] = [
  { width: 1920, height: 1080, label: '1920x1080' },
  { width: 1280, height: 720, label: '1280x720' },
];

const WCAG_TAGS: readonly string[] = ['wcag2a', 'wcag2aa'];
const WCAG_REPORT_PATH = resolve(process.cwd(), 'test-results', 'wcag-audit-report.json');
const wcagResults: WcagViewAuditResult[] = [];

function attachErrorCollectors(page: Page): {
  consoleErrors: string[];
  pageErrors: string[];
} {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });

  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });

  return { consoleErrors, pageErrors };
}

async function openAppAndDismissWelcome(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('header')).toBeVisible();

  const welcomeDialog = page.getByRole('dialog', { name: /Vítejte v/ });
  if (await welcomeDialog.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: 'Spustit audio' }).click();
    await welcomeDialog.waitFor({ state: 'detached', timeout: 20_000 });
  }
}

async function waitForSettledAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((resolveFrame) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolveFrame();
        });
      });
    });
    const finiteAnimations = document.getAnimations().filter((animation) => {
      const timing = animation.effect?.getComputedTiming();
      return (
        timing !== undefined &&
        Number.isFinite(timing.iterations) &&
        Number.isFinite(timing.endTime)
      );
    });
    await Promise.all(
      finiteAnimations.map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}

async function ensureTheme(page: Page, targetTheme: ThemeMode): Promise<void> {
  const currentTheme = await page.evaluate((): ThemeMode => {
    const mode = document.documentElement.dataset.theme;
    return mode === 'light' ? 'light' : 'dark';
  });

  if (currentTheme !== targetTheme) {
    await page.getByRole('button', { name: /Světlý|Tmavý/ }).click();
    await expect
      .poll(async () =>
        page.evaluate(() => document.documentElement.dataset.theme ?? 'dark'),
      )
      .toBe(targetTheme);
    await waitForSettledAnimations(page);
  }
}

async function collectLayoutMetrics(
  page: Page,
  theme: ThemeMode,
): Promise<LayoutMetrics> {
  return page.evaluate((activeTheme: ThemeMode): LayoutMetrics => {
    const docEl = document.documentElement;
    const header = document.querySelector('header');
    const aside = document.querySelector('aside');

    const isOverflowScroll = (value: string): boolean =>
      value === 'auto' || value === 'scroll';

    const describesElement = (el: Element): string => {
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute('role');
      const aria = el.getAttribute('aria-label');
      const id = el.id ? `#${el.id}` : '';
      return `${tag}${id}${role ? `[role=${role}]` : ''}${aria ? `[aria-label="${aria}"]` : ''}`;
    };

    const unexpectedNestedScrollContainers: string[] = [];
    const candidates = Array.from(document.querySelectorAll('*'));

    for (const el of candidates) {
      if (el === docEl || el === document.body) {
        continue;
      }
      if (el.tagName === 'PRE' || el.getAttribute('role') === 'tablist') {
        continue;
      }
      const style = window.getComputedStyle(el);
      const scrollsY =
        isOverflowScroll(style.overflowY) && el.scrollHeight > el.clientHeight + 2;
      const scrollsX =
        isOverflowScroll(style.overflowX) && el.scrollWidth > el.clientWidth + 2;
      if (!scrollsY && !scrollsX) {
        continue;
      }

      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        const parentStyle = window.getComputedStyle(parent);
        const parentScrollsY =
          isOverflowScroll(parentStyle.overflowY) &&
          parent.scrollHeight > parent.clientHeight + 2;
        const parentScrollsX =
          isOverflowScroll(parentStyle.overflowX) &&
          parent.scrollWidth > parent.clientWidth + 2;
        if (parentScrollsY || parentScrollsX) {
          unexpectedNestedScrollContainers.push(
            `${describesElement(el)} inside ${describesElement(parent)}`,
          );
          break;
        }
        parent = parent.parentElement;
      }
    }

    return {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      theme: activeTheme,
      documentScrollWidth: docEl.scrollWidth,
      documentOffsetWidth: docEl.offsetWidth,
      topHudOverflowX: header ? header.scrollWidth > header.clientWidth + 1 : false,
      sideDrawerOverflowX: aside ? aside.scrollWidth > aside.clientWidth + 1 : false,
      unexpectedNestedScrollContainers,
    };
  }, theme);
}

async function assertCleanLayout(page: Page, theme: ThemeMode): Promise<void> {
  const metrics = await collectLayoutMetrics(page, theme);
  expect(
    metrics.documentScrollWidth,
    `Document horizontal overflow at ${String(metrics.viewportWidth)}x${String(metrics.viewportHeight)} (${theme})`,
  ).toBeLessThanOrEqual(metrics.documentOffsetWidth);
  expect(
    metrics.topHudOverflowX,
    `TopHudBar horizontal overflow at ${String(metrics.viewportWidth)}x${String(metrics.viewportHeight)} (${theme})`,
  ).toBe(false);
  expect(
    metrics.sideDrawerOverflowX,
    `SideDrawer horizontal overflow at ${String(metrics.viewportWidth)}x${String(metrics.viewportHeight)} (${theme})`,
  ).toBe(false);
  expect(
    metrics.unexpectedNestedScrollContainers,
    `Unexpected nested scroll containers: ${metrics.unexpectedNestedScrollContainers.join(', ')}`,
  ).toEqual([]);
}

async function runWcagAudit(
  page: Page,
  view: string,
  theme: ThemeMode,
  viewport: string,
): Promise<void> {
  await waitForSettledAnimations(page);
  const results = await new AxeBuilder({ page })
    .withTags([...WCAG_TAGS])
    .analyze();

  const violations: WcagViolationSummary[] = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact ?? null,
    description: v.description,
    helpUrl: v.helpUrl,
    nodesCount: v.nodes.length,
    targets: v.nodes.map((node) => node.target.join(' > ')),
  }));

  const criticalViolations = violations.filter((v) => v.impact === 'critical');
  const seriousViolations = violations.filter((v) => v.impact === 'serious');

  wcagResults.push({
    view,
    theme,
    viewport,
    violations,
    criticalCount: criticalViolations.length,
    seriousCount: seriousViolations.length,
  });

  await writeWcagReport();

  const blocking = [...criticalViolations, ...seriousViolations].map(
    (v) =>
      `${v.id} (${v.impact ?? 'unknown'}, ${String(v.nodesCount)} nodes: ${v.targets.join(', ')}): ${v.description}`,
  );
  expect(
    blocking,
    `WCAG 2.1 AA blocking violations in ${view} [${theme} @ ${viewport}]:\n${blocking.join('\n')}`,
  ).toEqual([]);
}

async function writeWcagReport(): Promise<void> {
  const report: WcagAuditReport = {
    generatedAt: new Date().toISOString(),
    tags: [...WCAG_TAGS],
    results: wcagResults,
    totalCritical: wcagResults.reduce((acc, item) => acc + item.criticalCount, 0),
    totalSerious: wcagResults.reduce((acc, item) => acc + item.seriousCount, 0),
  };
  await mkdir(resolve(process.cwd(), 'test-results'), { recursive: true });
  await writeFile(WCAG_REPORT_PATH, JSON.stringify(report, null, 2), 'utf-8');
}

test.describe('Harmonia UI Layout, Functional Smoke & WCAG 2.1 AA', () => {
  test.afterAll(async () => {
    await writeWcagReport();
  });

  const drawerTabs: readonly { name: string; id: string }[] = [
    { name: 'Knihovna', id: 'library' },
    { name: 'Akordy', id: 'chords' },
    { name: 'Live Mix', id: 'live-mix' },
  ];

  for (const viewport of VIEWPORTS) {
    for (const theme of ['dark', 'light'] as const) {
      test(`Layout & WCAG audit at ${viewport.label} (${theme})`, async ({ page }) => {
        const { consoleErrors, pageErrors } = attachErrorCollectors(page);
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await openAppAndDismissWelcome(page);
        await ensureTheme(page, theme);

        await assertCleanLayout(page, theme);
        await runWcagAudit(page, 'free-play', theme, viewport.label);

        const drawer = page.locator('aside');
        for (const drawerTab of drawerTabs) {
          await test.step(`SideDrawer tab: ${drawerTab.name}`, async () => {
            const tab = drawer.getByRole('tab', { name: drawerTab.name });
            await tab.click();
            await expect(tab).toHaveAttribute('aria-selected', 'true');
            await assertCleanLayout(page, theme);
            await runWcagAudit(page, `drawer-${drawerTab.id}`, theme, viewport.label);
          });
        }

        expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
        expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      });
    }
  }

  for (const theme of ['dark', 'light'] as const) {
    test(`Stage modes, OSMD 3 demo score, cursor stepping & modals smoke (${theme})`, async ({
      page,
    }) => {
      const { consoleErrors, pageErrors } = attachErrorCollectors(page);
      await page.setViewportSize({ width: 1280, height: 720 });
      await openAppAndDismissWelcome(page);
      await ensureTheme(page, theme);

      const modeTablist = page.getByRole('tablist', { name: 'Režim scény' });
      await expect(modeTablist.getByRole('tab')).toHaveCount(3);

      const modeTabs: readonly { name: string; viewId: string }[] = [
        { name: 'Volná hra', viewId: 'mode-free' },
        { name: 'Skladba / Cvičení', viewId: 'mode-practice' },
        { name: 'Noty', viewId: 'mode-score' },
      ];

      for (const modeTab of modeTabs) {
        await test.step(`Mode tab: ${modeTab.name}`, async () => {
          const tab = modeTablist.getByRole('tab', { name: modeTab.name });
          await tab.click();
          await expect(tab).toHaveAttribute('aria-selected', 'true');
          await assertCleanLayout(page, theme);
          await runWcagAudit(page, modeTab.viewId, theme, '1280x720');
        });
      }

      // Verify contextual keyboard ownership banner in Noty mode
      const ownerBanner = page.getByTestId('keyboard-owner-banner');
      await expect(ownerBanner).toBeVisible();
      await expect(ownerBanner).toHaveAttribute('data-keyboard-owner', 'score-cursor');

      // Load built-in CC0 MusicXML demo score in OSMD 3
      const scoreSection = page.locator('section[aria-label="Prohlížeč not MusicXML"]');
      await expect(scoreSection).toBeVisible();
      await page.getByRole('button', { name: 'Ukázka (C dur)' }).click();
      await expect(scoreSection.locator('svg').first()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('Takt 1').first()).toBeVisible();
      await assertCleanLayout(page, theme);
      await runWcagAudit(page, 'score-loaded', theme, '1280x720');

      // Cursor stepping: Další -> Další -> Předchozí -> Reset kurzoru
      const nextBtn = page.getByRole('button', { name: 'Další' });
      const prevBtn = page.getByRole('button', { name: 'Předchozí' });
      const resetBtn = page.getByRole('button', { name: 'Reset kurzoru' });

      await expect(prevBtn).toBeDisabled();
      await nextBtn.click();
      await nextBtn.click();
      await expect(prevBtn).toBeEnabled();
      await prevBtn.click();
      await resetBtn.click();
      await expect(prevBtn).toBeDisabled();

      // Switch Noty -> Volná hra -> test LiveScoreDock (Osnova) -> Noty and verify score restoration
      await modeTablist.getByRole('tab', { name: 'Volná hra' }).click();
      await expect(modeTablist.getByRole('tab', { name: 'Volná hra' })).toHaveAttribute(
        'aria-selected',
        'true',
      );

      await test.step('LiveScoreDock (Osnova) in Volná hra + WCAG', async () => {
        const scoreToggle = page.getByTestId('free-play-score-toggle');
        await expect(scoreToggle).toHaveAttribute('aria-pressed', 'false');
        await scoreToggle.click();
        await expect(scoreToggle).toHaveAttribute('aria-pressed', 'true');

        const liveScoreDock = page.getByTestId('live-score-dock');
        await expect(liveScoreDock).toBeVisible();
        await expect(liveScoreDock.locator('svg').first()).toBeVisible({ timeout: 20_000 });
        await assertCleanLayout(page, theme);
        await runWcagAudit(page, 'free-play-live-score', theme, '1280x720');

        await liveScoreDock.getByRole('button', { name: 'Skrýt živou notovou osnovu' }).click();
        await expect(liveScoreDock).toBeHidden();
        await expect(scoreToggle).toHaveAttribute('aria-pressed', 'false');
      });

      await modeTablist.getByRole('tab', { name: 'Noty' }).click();
      await expect(scoreSection.locator('svg').first()).toBeVisible({ timeout: 20_000 });

      // Switch back to Volná hra so qwerty-status-badge is rendered for Focus Guard & deep-link checks
      await modeTablist.getByRole('tab', { name: 'Volná hra' }).click();
      await expect(page.getByTestId('qwerty-status-badge')).toHaveAttribute(
        'data-qwerty-state',
        'active',
      );

      // SettingsModal smoke, all 7 sections + WCAG + DAW Focus Guard (#60)
      await page.getByTestId('open-settings-button').click();
      const settingsDialog = page.getByRole('dialog', { name: 'Nastavení aplikace' });
      await expect(settingsDialog).toBeVisible();
      await expect(page.getByTestId('qwerty-status-badge')).toHaveAttribute(
        'data-qwerty-state',
        'paused',
      );

      const settingsSections: readonly string[] = [
        'general',
        'appearance',
        'notation',
        'audio',
        'midi-input',
        'ai-connections',
        'diagnostics',
      ];
      for (const sectionId of settingsSections) {
        await test.step(`SettingsModal section: ${sectionId}`, async () => {
          await settingsDialog.locator(`[data-settings-section="${sectionId}"]`).click();
          if (sectionId === 'appearance') {
            const editorToggle = settingsDialog.getByRole('button', {
              name: /Pokročilý editor palet/,
            });
            await editorToggle.click();
            await expect(editorToggle).toHaveAttribute('aria-expanded', 'true');
          }
          await assertCleanLayout(page, theme);
          await runWcagAudit(page, `settings-${sectionId}`, theme, '1280x720');
        });
      }

      await page.keyboard.press('Escape');
      await expect(settingsDialog).toBeHidden();
      await expect(page.getByTestId('qwerty-status-badge')).toHaveAttribute(
        'data-qwerty-state',
        'active',
      );

      // Deep-link from InstrumentSelector footerAction -> audio section
      await page.locator('#instrument-select').click();
      await page.getByRole('button', { name: 'Spravovat zvukové banky…' }).click();
      await expect(settingsDialog).toBeVisible();
      await expect(settingsDialog.locator('[data-settings-section="audio"]')).toHaveAttribute(
        'aria-current',
        'page',
      );
      await page.keyboard.press('Escape');
      await expect(settingsDialog).toBeHidden();

      // Deep-link from QWERTY badge -> midi-input section
      await page.getByTestId('qwerty-status-badge').click();
      await expect(settingsDialog).toBeVisible();
      await expect(
        settingsDialog.locator('[data-settings-section="midi-input"]'),
      ).toHaveAttribute('aria-current', 'page');
      await page.getByRole('button', { name: 'Zavřít nastavení' }).click();
      await expect(settingsDialog).toBeHidden();

      expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
      expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    });
  }

  test('DAW Focus Guard keeps QWERTY active after InstrumentSelector, HUD buttons and SearchBar (#47)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openAppAndDismissWelcome(page);

    const badge = page.getByTestId('qwerty-status-badge');
    const stage = page.locator('[data-piano-stage="true"]');
    const instrumentTrigger = page.locator('#instrument-select');

    await expect(badge).toHaveAttribute('data-qwerty-state', 'active');

    // 1. Open InstrumentSelector Quick Popover and close via Escape without changing preset
    const initialLabel = (await instrumentTrigger.textContent())?.trim();
    await instrumentTrigger.click();
    const openPopover = page.getByTestId('instrument-quick-popover');
    await expect(openPopover).toBeVisible();
    await expect(badge).toBeVisible();
    await expect(badge).toHaveAttribute('data-qwerty-state', 'paused');

    const badgeBox = await badge.boundingBox();
    const popoverBox = await openPopover.boundingBox();
    expect(badgeBox).not.toBeNull();
    expect(popoverBox).not.toBeNull();
    if (badgeBox && popoverBox) {
      const overlaps =
        badgeBox.x < popoverBox.x + popoverBox.width &&
        badgeBox.x + badgeBox.width > popoverBox.x &&
        badgeBox.y < popoverBox.y + popoverBox.height &&
        badgeBox.y + badgeBox.height > popoverBox.y;
      expect(overlaps, 'QWERTY status badge must not be covered by InstrumentSelector popover').toBe(
        false,
      );
    }

    await page.keyboard.press('Escape');
    await expect(openPopover).toBeHidden();
    await expect(badge).toHaveAttribute('data-qwerty-state', 'active');
    await expect(stage).toBeFocused();

    // Playing QWERTY + Space must not change preset
    await page.keyboard.press('KeyZ');
    await page.keyboard.press('Space');
    expect((await instrumentTrigger.textContent())?.trim()).toBe(initialLabel);

    // 2. Open Quick Popover -> launch Instrument Browser Modal -> select another preset -> Escape returns focus
    await instrumentTrigger.click();
    await expect(openPopover).toBeVisible();
    await page.getByTestId('open-instrument-browser-button').click();
    const browserModal = page.getByTestId('instrument-browser-modal');
    await expect(browserModal).toBeVisible();
    await expect(badge).toHaveAttribute('data-qwerty-state', 'paused');
    await browserModal.getByTestId('instrument-row-fm-epiano-synth').click();
    await page.keyboard.press('Escape');
    await expect(browserModal).toBeHidden();
    await expect(badge).toHaveAttribute('data-qwerty-state', 'active');
    await expect(instrumentTrigger).toContainText('FM E.Piano (Synth)');

    // 3. Click a SideDrawer checkbox in Live Mix -> focus returns to stage
    await page.getByRole('tab', { name: 'Live Mix' }).click();
    const limiterCheckbox = page.getByRole('checkbox', { name: /Soft Limiter/ });
    const wasChecked = await limiterCheckbox.isChecked();
    await limiterCheckbox.click();
    await expect(stage).toBeFocused();
    await page.keyboard.press('Space');
    expect(await limiterCheckbox.isChecked()).toBe(!wasChecked);

    // 4. Focusing SearchBar pauses QWERTY; Escape returns focus to stage
    await page.getByRole('tab', { name: 'Knihovna' }).click();
    const searchInput = page.locator('aside input[type="text"], aside input[type="search"]').first();
    if (await searchInput.count()) {
      await searchInput.click();
      await expect(badge).toHaveAttribute('data-qwerty-state', 'paused');
      await page.keyboard.press('Escape');
      await expect(badge).toHaveAttribute('data-qwerty-state', 'active');
      await expect(stage).toBeFocused();
    }

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Workspace modes, global NotationSelector, LiveScoreDock & contextual SideDrawer (#55)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openAppAndDismissWelcome(page);

    const modeTablist = page.getByRole('tablist', { name: 'Režim scény' });
    const drawer = page.locator('aside');
    const stage = page.locator('[data-piano-stage="true"]');

    // 1. Contextual SideDrawer starts on Akordy in Volná hra and switches to Knihovna in Skladba / Cvičení
    await expect(drawer.getByRole('tab', { name: 'Akordy' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(drawer.locator('#notation-select')).toHaveCount(0);

    await modeTablist.getByRole('tab', { name: 'Skladba / Cvičení' }).click();
    await expect(drawer.getByRole('tab', { name: 'Knihovna' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Wait Mode is explicit (not forced on by switching mode)
    const waitToggle = page.getByTestId('wait-mode-toggle');
    await expect(waitToggle).toHaveAttribute('aria-pressed', 'false');
    await waitToggle.click();
    await expect(waitToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(stage).toBeFocused();

    // 2. Global tool tab (Live Mix) stays sticky across workspace mode changes
    await drawer.getByRole('tab', { name: 'Live Mix' }).click();
    await expect(drawer.getByRole('tab', { name: 'Live Mix' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await modeTablist.getByRole('tab', { name: 'Volná hra' }).click();
    await expect(drawer.getByRole('tab', { name: 'Live Mix' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // 3. Open SettingsModal -> Notace & Teorie, verify Escape closes dropdown before modal
    await page.getByTestId('open-settings-button').click();
    const settingsDialog = page.getByRole('dialog', { name: 'Nastavení aplikace' });
    await expect(settingsDialog).toBeVisible();
    await settingsDialog.locator('[data-settings-section="notation"]').click();
    await expect(settingsDialog.locator('#notation-select')).toBeVisible();
    await expect(settingsDialog.locator('#accidental-select')).toContainText('Chytré');

    // Switch accidental preference to flats inside modal and verify Escape hierarchy
    await settingsDialog.locator('#accidental-select').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('[role="listbox"]')).toBeHidden();
    await expect(settingsDialog).toBeVisible();

    await settingsDialog.locator('#accidental-select').click();
    await page.getByRole('option', { name: 'Béčka (♭)' }).click();
    await expect(settingsDialog.locator('#accidental-select')).toContainText('Béčka');
    await page.getByRole('button', { name: 'Zavřít nastavení' }).click();
    await expect(settingsDialog).toBeHidden();

    await drawer.getByRole('tab', { name: 'Akordy' }).click();
    await page.locator('#root-select').click();
    await expect(page.getByRole('option', { name: 'Db', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');

    // Restore accidental preference to auto via Ctrl+, shortcut
    await page.keyboard.press('Control+,');
    await expect(settingsDialog).toBeVisible();
    await settingsDialog.locator('[data-settings-section="notation"]').click();
    await settingsDialog.locator('#accidental-select').click();
    await page.getByRole('option', { name: 'Chytré (C#, Eb, F#, Ab, Bb)' }).click();
    await expect(settingsDialog.locator('#accidental-select')).toContainText('Chytré');
    await page.keyboard.press('Escape');
    await expect(settingsDialog).toBeHidden();

    // 4. HUD 1-click notation pill syncs with global NotationSelector and returns focus to stage
    const hudNotationPill = page.getByTestId('hud-notation-toggle');
    await expect(hudNotationPill).toHaveText('Jazz');
    await hudNotationPill.click();
    await expect(hudNotationPill).toHaveText('Klas.');
    await expect(stage).toBeFocused();

    await page.getByTestId('open-settings-button').click();
    await settingsDialog.locator('[data-settings-section="notation"]').click();
    await expect(settingsDialog.locator('#notation-select')).toContainText('Klasická');
    await page.keyboard.press('Escape');
    await expect(settingsDialog).toBeHidden();

    // 5. LiveScoreDock remains visible independently of SideDrawer tab or visibility
    await page.getByTestId('free-play-score-toggle').click();
    const liveScoreDock = page.getByTestId('live-score-dock');
    await expect(liveScoreDock).toBeVisible();
    await expect(stage).toBeFocused();

    // Close SideDrawer -> LiveScoreDock stays visible in Volná hra
    await page.getByRole('button', { name: 'Panel' }).click();
    await expect(drawer).toBeHidden();
    await expect(liveScoreDock).toBeVisible();
    await assertCleanLayout(page, 'dark');

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Selected chord highlight persists across QWERTY play, tab switch and drawer toggle (#57)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openAppAndDismissWelcome(page);

    const drawer = page.locator('aside');
    await expect(drawer.getByRole('tab', { name: 'Akordy' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Select chord D m7, 1st inversion
    await page.locator('#root-select').click();
    await page.getByRole('option', { name: 'D', exact: true }).click();
    await page.locator('#type-select').click();
    await page.getByRole('option', { name: 'm7', exact: true }).click();
    const firstInversionRadio = drawer.getByRole('radio', { name: '1.' });
    await firstInversionRadio.click();
    await expect(firstInversionRadio).toHaveAttribute('aria-checked', 'true');

    const keyboardBtn = drawer.getByRole('button', { name: /Klaviatura/ });
    await expect(keyboardBtn).toHaveAttribute('aria-pressed', 'true');

    // Play QWERTY keys -> chord selection and highlight toggle remain active
    await page.keyboard.press('KeyZ');
    await page.keyboard.press('KeyC');
    await page.keyboard.press('KeyB');
    await expect(keyboardBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#root-select')).toContainText('D');
    await expect(page.locator('#type-select')).toContainText('m7');
    await expect(firstInversionRadio).toHaveAttribute('aria-checked', 'true');

    // Switch to Knihovna tab and back to Akordy -> last selected chord is restored
    await drawer.getByRole('tab', { name: 'Knihovna' }).click();
    await expect(drawer.getByRole('tab', { name: 'Knihovna' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await drawer.getByRole('tab', { name: 'Akordy' }).click();
    await expect(keyboardBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#root-select')).toContainText('D');
    await expect(page.locator('#type-select')).toContainText('m7');
    await expect(firstInversionRadio).toHaveAttribute('aria-checked', 'true');

    // Hide and reopen SideDrawer -> last selected chord is restored
    const panelBtn = page.getByRole('button', { name: 'Panel' });
    await panelBtn.click();
    await expect(drawer).toBeHidden();
    await panelBtn.click();
    await expect(drawer).toBeVisible();
    await expect(keyboardBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#root-select')).toContainText('D');
    await expect(page.locator('#type-select')).toContainText('m7');
    await expect(firstInversionRadio).toHaveAttribute('aria-checked', 'true');

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Locale switcher (cs -> en), persistence, layout & WCAG 2.1 AA (#54)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openAppAndDismissWelcome(page);

    await expect(page.locator('html')).toHaveAttribute('lang', 'cs');

    // Open SettingsModal -> switch language to English
    await page.getByTestId('open-settings-button').click();
    const settingsDialog = page.getByRole('dialog', { name: 'Nastavení aplikace' });
    await expect(settingsDialog).toBeVisible();

    await settingsDialog.locator('#locale-select').click();
    await page.getByRole('option', { name: 'English' }).click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const enSettingsDialog = page.getByRole('dialog', { name: 'Application Settings' });
    await expect(enSettingsDialog).toBeVisible();

    // Check layout & WCAG in English SettingsModal (General & Appearance)
    await assertCleanLayout(page, 'dark');
    await runWcagAudit(page, 'en-settings-general', 'dark', '1280x720');
    await enSettingsDialog.locator('[data-settings-section="appearance"]').click();
    await assertCleanLayout(page, 'dark');
    await runWcagAudit(page, 'en-settings-appearance', 'dark', '1280x720');

    // Close modal and verify HUD & SideDrawer English labels + CLDR plural in ChordSelector
    await page.keyboard.press('Escape');
    await expect(enSettingsDialog).toBeHidden();

    const modeTablist = page.getByRole('tablist', { name: 'Stage mode' });
    await expect(modeTablist.getByRole('tab', { name: 'Free Play' })).toBeVisible();
    await expect(modeTablist.getByRole('tab', { name: 'Song / Practice' })).toBeVisible();
    await expect(modeTablist.getByRole('tab', { name: 'Score' })).toBeVisible();

    const drawer = page.locator('aside');
    await expect(drawer.getByRole('tab', { name: 'Library' })).toBeVisible();
    await expect(drawer.getByRole('tab', { name: 'Chords' })).toBeVisible();
    await expect(drawer.getByRole('tab', { name: 'Live Mix' })).toBeVisible();
    await expect(drawer.getByText(/\(\d+ notes\)/)).toBeVisible();

    // Dark & Light WCAG check on main English view
    await assertCleanLayout(page, 'dark');
    await runWcagAudit(page, 'en-free-play', 'dark', '1280x720');

    await page.getByRole('button', { name: 'Light' }).click();
    await expect
      .poll(async () => page.evaluate(() => document.documentElement.dataset.theme ?? 'dark'))
      .toBe('light');
    await assertCleanLayout(page, 'light');
    await runWcagAudit(page, 'en-free-play', 'light', '1280x720');

    // Persistence across reload
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const welcomeEn = page.getByRole('dialog', { name: /Welcome to/ });
    if (await welcomeEn.isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Start audio' }).click();
      await welcomeEn.waitFor({ state: 'detached', timeout: 20_000 });
    }
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('tablist', { name: 'Stage mode' })).toBeVisible();

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('First-launch OS locale auto-detection (en-US -> en) (#54)', async ({ browser }) => {
    const context = await browser.newContext({
      locale: 'en-US',
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);

    try {
      await page.goto('/');
      await page.waitForLoadState('domcontentloaded');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('dialog', { name: 'Welcome to Harmonia Desktop' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Start audio' })).toBeVisible();

      expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
      expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('Instrument Browser Modal (Ctrl+K), Quick Favorites Popover & WCAG 2.1 AA Dark/Light (#68)', async ({
    page,
  }) => {
    const { consoleErrors, pageErrors } = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openAppAndDismissWelcome(page);

    // 1. Open Quick Favorites Popover & check Dark WCAG
    await page.locator('#instrument-select').click();
    const popover = page.getByTestId('instrument-quick-popover');
    await expect(popover).toBeVisible();
    await assertCleanLayout(page, 'dark');
    await runWcagAudit(page, 'instrument-quick-popover', 'dark', '1280x720');
    await page.keyboard.press('Escape');
    await expect(popover).toBeHidden();

    // 2. Open Instrument Browser via Ctrl+K, search, toggle category, check Dark WCAG
    await page.keyboard.press('Control+k');
    const modal = page.getByTestId('instrument-browser-modal');
    await expect(modal).toBeVisible();
    await assertCleanLayout(page, 'dark');
    await runWcagAudit(page, 'instrument-browser-modal', 'dark', '1280x720');

    const searchInput = page.getByTestId('instrument-browser-search');
    await searchInput.fill('FM');
    await expect(modal.getByTestId('instrument-row-fm-epiano-synth')).toBeVisible();
    await searchInput.fill('');

    await modal.getByTestId('instrument-category-layered').click();
    await expect(modal.getByTestId('instrument-row-synth-piano-warm-pad')).toBeVisible();
    await modal.getByTestId('instrument-category-all').click();

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    // 3. Switch to Light theme and verify Quick Popover + Instrument Browser Modal WCAG
    await page.getByRole('button', { name: 'Světlý' }).click();
    await expect
      .poll(async () => page.evaluate(() => document.documentElement.dataset.theme ?? 'dark'))
      .toBe('light');

    await page.locator('#instrument-select').click();
    await expect(popover).toBeVisible();
    await assertCleanLayout(page, 'light');
    await runWcagAudit(page, 'instrument-quick-popover', 'light', '1280x720');
    await page.getByTestId('open-instrument-browser-button').click();
    await expect(modal).toBeVisible();
    await assertCleanLayout(page, 'light');
    await runWcagAudit(page, 'instrument-browser-modal', 'light', '1280x720');

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
