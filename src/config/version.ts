// Verze aplikace - načtena z package.json při buildu přes Vite define
declare const __APP_VERSION__: string;

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.3.0';
export const APP_NAME = 'Harmonia Desktop';
export const APP_VERSION_LABEL = `v${APP_VERSION}`;

