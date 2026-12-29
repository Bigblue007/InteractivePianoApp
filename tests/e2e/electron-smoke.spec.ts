import { _electron as electron, expect, test } from '@playwright/test';

interface ElectronBridgeCheck {
  hasElectronApi: boolean;
  isElectron: boolean;
  hasGetAppDataPath: boolean;
  hasSecretsIsAvailable: boolean;
  hasRequireGlobal: boolean;
  hasProcessGlobal: boolean;
  appDataPath: string;
  secretsAvailable: boolean;
}

test('Electron main/preload IPC smoke and sandbox isolation', async () => {
  const electronApp = await electron.launch({
    args: ['out/main/index.js'],
  });

  try {
    const window = await electronApp.firstWindow();
    const pageErrors: string[] = [];
    window.on('pageerror', (error) => {
      pageErrors.push(error.message);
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

      const secrets = hasElectronApi ? api['secrets'] : undefined;
      const isAvailableFn = isRecord(secrets) ? secrets['isAvailable'] : undefined;
      const hasSecretsIsAvailable = typeof isAvailableFn === 'function';

      const appDataRaw = hasGetAppDataPath ? await getAppDataPathFn() : '';
      const secretsRaw = hasSecretsIsAvailable ? await isAvailableFn() : false;

      return {
        hasElectronApi,
        isElectron,
        hasGetAppDataPath,
        hasSecretsIsAvailable,
        hasRequireGlobal: 'require' in window,
        hasProcessGlobal: 'process' in globalThis,
        appDataPath: typeof appDataRaw === 'string' ? appDataRaw : '',
        secretsAvailable: typeof secretsRaw === 'boolean' ? secretsRaw : false,
      };
    });

    expect(check.hasElectronApi).toBe(true);
    expect(check.isElectron).toBe(true);
    expect(check.hasGetAppDataPath).toBe(true);
    expect(check.hasSecretsIsAvailable).toBe(true);
    expect(check.hasRequireGlobal).toBe(false);
    expect(check.hasProcessGlobal).toBe(false);
    expect(check.appDataPath.length).toBeGreaterThan(0);
    expect(typeof check.secretsAvailable).toBe('boolean');
    expect(pageErrors, `Electron page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  } finally {
    await electronApp.close();
  }
});
