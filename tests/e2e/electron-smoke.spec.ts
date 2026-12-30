import { _electron as electron, expect, test } from '@playwright/test';

interface ElectronBridgeCheck {
  hasElectronApi: boolean;
  isElectron: boolean;
  hasGetAppDataPath: boolean;
  hasSecretsIsAvailable: boolean;
  hasListSampleFiles: boolean;
  hasGetResourcesPath: boolean;
  hasRequireGlobal: boolean;
  hasProcessGlobal: boolean;
  appDataPath: string;
  secretsAvailable: boolean;
  secretReadError: string;
}

test('Electron main/preload IPC smoke and sandbox isolation', async () => {
  const electronApp = await electron.launch({
    args: ['out/main/index.js'],
  });

  try {
    const window = await electronApp.firstWindow();
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    window.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    window.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });

    await window.waitForLoadState('domcontentloaded');
    await expect(window.locator('header')).toBeVisible({ timeout: 20_000 });

    const check = await window.evaluate(async (): Promise<ElectronBridgeCheck> => {
      const api = 'electronAPI' in window ? window.electronAPI : undefined;
      const isRecord = (value: unknown): value is Record<string, unknown> =>
        typeof value === 'object' && value !== null;

      const hasElectronApi = isRecord(api);
      const isElectron = hasElectronApi && api['isElectron'] === true;

      const getAppDataPathFn = hasElectronApi ? api['getAppDataPath'] : undefined;
      const hasGetAppDataPath = typeof getAppDataPathFn === 'function';

      const readSampleFileFn = hasElectronApi ? api['readSampleFile'] : undefined;

      const secrets = hasElectronApi ? api['secrets'] : undefined;
      const isAvailableFn = isRecord(secrets) ? secrets['isAvailable'] : undefined;
      const hasSecretsIsAvailable = typeof isAvailableFn === 'function';

      const appDataRaw = hasGetAppDataPath ? await getAppDataPathFn() : '';
      const secretsRaw = hasSecretsIsAvailable ? await isAvailableFn() : false;
      const appDataPath = typeof appDataRaw === 'string' ? appDataRaw : '';

      let secretReadError = '';
      if (typeof readSampleFileFn === 'function' && appDataPath.length > 0) {
        try {
          await readSampleFileFn(`${appDataPath}/secrets/openrouter-api-key.bin`);
        } catch (error) {
          secretReadError = error instanceof Error ? error.message : String(error);
        }
      }

      return {
        hasElectronApi,
        isElectron,
        hasGetAppDataPath,
        hasSecretsIsAvailable,
        hasListSampleFiles: hasElectronApi && 'listSampleFiles' in api && api['listSampleFiles'] !== undefined,
        hasGetResourcesPath: hasElectronApi && 'getResourcesPath' in api && api['getResourcesPath'] !== undefined,
        hasRequireGlobal: 'require' in window,
        hasProcessGlobal: 'process' in globalThis,
        appDataPath,
        secretsAvailable: typeof secretsRaw === 'boolean' ? secretsRaw : false,
        secretReadError,
      };
    });

    expect(check.hasElectronApi).toBe(true);
    expect(check.isElectron).toBe(true);
    expect(check.hasGetAppDataPath).toBe(true);
    expect(check.hasSecretsIsAvailable).toBe(true);
    expect(check.hasListSampleFiles).toBe(false);
    expect(check.hasGetResourcesPath).toBe(false);
    expect(check.hasRequireGlobal).toBe(false);
    expect(check.hasProcessGlobal).toBe(false);
    expect(check.appDataPath.length).toBeGreaterThan(0);
    expect(typeof check.secretsAvailable).toBe('boolean');
    expect(check.secretReadError).toMatch(/Access denied/i);
    expect(pageErrors, `Electron page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Electron console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  } finally {
    await electronApp.close();
  }
});
