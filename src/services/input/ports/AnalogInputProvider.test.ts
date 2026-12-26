import { describe, expect, it } from 'vitest';
import {
  createBrowserAnalogInputEnvironment,
  detectAnalogInputCapabilities,
  type AnalogInputEnvironment,
} from './AnalogInputProvider';

describe('AnalogInputProvider — detekce WebHID', () => {
  it('reports unavailable when WebHID is missing', () => {
    const environment: AnalogInputEnvironment = { hasWebHid: () => false };
    expect(detectAnalogInputCapabilities(environment)).toEqual({
      webHidSupported: false,
      available: false,
    });
  });

  it('reports available when WebHID with requestDevice exists', () => {
    const environment: AnalogInputEnvironment = { hasWebHid: () => true };
    expect(detectAnalogInputCapabilities(environment)).toEqual({
      webHidSupported: true,
      available: true,
    });
  });

  it('falls back safely in the Node test environment', () => {
    const capabilities = detectAnalogInputCapabilities();
    expect(typeof capabilities.webHidSupported).toBe('boolean');
    expect(capabilities.available).toBe(capabilities.webHidSupported);
    expect(() => createBrowserAnalogInputEnvironment().hasWebHid()).not.toThrow();
  });
});
