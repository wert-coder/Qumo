// Browser detection for Chromium-based browsers. Qumo runs wherever Chromium
// MV3 extensions with offscreen documents and WebGPU are available (Brave,
// Chrome, Edge, Chromium, Vivaldi, Opera). Kept pure so the mapping from
// user agent / brand hints to browser names and settings URLs is unit tested.

const BROWSERS = Object.freeze({
  brave: Object.freeze({
    id: 'brave',
    name: 'Brave',
    extensionsUrl: 'brave://extensions',
    shortcutsUrl: 'brave://extensions/shortcuts',
  }),
  edge: Object.freeze({
    id: 'edge',
    name: 'Microsoft Edge',
    extensionsUrl: 'edge://extensions',
    shortcutsUrl: 'edge://extensions/shortcuts',
  }),
  opera: Object.freeze({
    id: 'opera',
    name: 'Opera',
    extensionsUrl: 'opera://extensions',
    shortcutsUrl: 'opera://extensions/shortcuts',
  }),
  vivaldi: Object.freeze({
    id: 'vivaldi',
    name: 'Vivaldi',
    extensionsUrl: 'vivaldi://extensions',
    shortcutsUrl: 'vivaldi://extensions/shortcuts',
  }),
  chrome: Object.freeze({
    id: 'chrome',
    name: 'Chrome',
    extensionsUrl: 'chrome://extensions',
    shortcutsUrl: 'chrome://extensions/shortcuts',
  }),
  chromium: Object.freeze({
    id: 'chromium',
    name: 'Chromium',
    extensionsUrl: 'chrome://extensions',
    shortcutsUrl: 'chrome://extensions/shortcuts',
  }),
  other: Object.freeze({
    id: 'other',
    name: 'this browser',
    extensionsUrl: 'chrome://extensions',
    shortcutsUrl: 'chrome://extensions/shortcuts',
  }),
});

export const SUPPORTED_BROWSER_IDS = Object.freeze([
  'brave',
  'chrome',
  'edge',
  'chromium',
  'vivaldi',
  'opera',
]);

const BRAND_PATTERNS = [
  ['brave', /brave/i],
  ['edge', /microsoft edge/i],
  ['opera', /opera|\bopr\b/i],
  ['vivaldi', /vivaldi/i],
  ['chrome', /google chrome/i],
  ['chromium', /chromium/i],
];

// Distinctive UA tokens are checked before client-hint brands because
// Chromium-based browsers (Vivaldi, Opera, etc.) often include a generic
// "Chromium" brand, which would otherwise hide their own UA token.
const UA_DISTINCTIVE_PATTERNS = [
  ['edge', /\bEdg(?:A|iOS)?\//],
  ['opera', /\bOPR\//],
  ['vivaldi', /\bVivaldi\//],
  ['brave', /\bBrave\//],
  ['chromium', /\bChromium\//],
];
const UA_CHROME_PATTERN = /\b(?:Headless)?Chrome\//;

export function detectBrowser({ userAgent = '', brands = [], isBrave = false } = {}) {
  if (isBrave) return BROWSERS.brave;
  const ua = String(userAgent || '');
  for (const [id, pattern] of UA_DISTINCTIVE_PATTERNS) {
    if (pattern.test(ua)) return BROWSERS[id];
  }
  for (const brand of brands) {
    const label = typeof brand === 'string' ? brand : brand?.brand;
    if (typeof label !== 'string') continue;
    for (const [id, pattern] of BRAND_PATTERNS) {
      if (pattern.test(label)) return BROWSERS[id];
    }
  }
  if (UA_CHROME_PATTERN.test(ua)) return BROWSERS.chrome;
  return BROWSERS.other;
}

export function currentBrowser() {
  if (typeof navigator === 'undefined') return BROWSERS.other;
  return detectBrowser({
    userAgent: navigator.userAgent,
    brands: navigator.userAgentData?.brands ?? [],
    isBrave: Boolean(navigator.brave),
  });
}
