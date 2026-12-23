import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPPORTED_BROWSER_IDS,
  detectBrowser,
} from '../src/browser.js';

const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const HEADLESS_CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36';
const BRAVE_HEADLESS_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/159.0.0.0 Safari/537.36';
const EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0';
const OPERA_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 OPR/124.0.0.0';
const VIVALDI_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Vivaldi/7.5';

test('detectBrowser identifies Brave via navigator.brave even with a Chrome UA', () => {
  const brave = detectBrowser({
    userAgent: BRAVE_HEADLESS_UA,
    brands: [{ brand: 'Brave', version: '159' }, { brand: 'Chromium', version: '159' }],
    isBrave: true,
  });
  assert.equal(brave.id, 'brave');
  assert.equal(brave.name, 'Brave');
  assert.equal(brave.extensionsUrl, 'brave://extensions');
  assert.equal(brave.shortcutsUrl, 'brave://extensions/shortcuts');
});

test('detectBrowser identifies Chrome, including headless Chrome', () => {
  for (const ua of [CHROME_UA, HEADLESS_CHROME_UA]) {
    const chrome = detectBrowser({ userAgent: ua });
    assert.equal(chrome.id, 'chrome');
    assert.equal(chrome.name, 'Chrome');
    assert.equal(chrome.extensionsUrl, 'chrome://extensions');
    assert.equal(chrome.shortcutsUrl, 'chrome://extensions/shortcuts');
  }
  const withBrands = detectBrowser({
    userAgent: CHROME_UA,
    brands: [
      { brand: 'Google Chrome', version: '159' },
      { brand: 'Chromium', version: '159' },
    ],
  });
  assert.equal(withBrands.id, 'chrome');
});

test('detectBrowser identifies Edge, Opera, Vivaldi, and Chromium', () => {
  assert.equal(detectBrowser({ userAgent: EDGE_UA }).id, 'edge');
  assert.equal(detectBrowser({ userAgent: EDGE_UA }).extensionsUrl, 'edge://extensions');
  assert.equal(detectBrowser({ userAgent: OPERA_UA }).id, 'opera');
  assert.equal(detectBrowser({ userAgent: VIVALDI_UA }).id, 'vivaldi');
  assert.equal(
    detectBrowser({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chromium/140.0 Safari/537.36' }).id,
    'chromium',
  );
  assert.equal(
    detectBrowser({
      userAgent: CHROME_UA,
      brands: [{ brand: 'Chromium', version: '140' }],
    }).id,
    'chromium',
  );
  assert.equal(
    detectBrowser({
      userAgent: CHROME_UA,
      brands: [{ brand: 'Microsoft Edge', version: '140' }],
    }).id,
    'edge',
  );
});

test('detectBrowser prefers distinctive UA tokens over a generic Chromium brand', () => {
  const chromiumBrand = [{ brand: 'Chromium', version: '140' }];
  assert.equal(detectBrowser({ userAgent: VIVALDI_UA, brands: chromiumBrand }).id, 'vivaldi');
  assert.equal(detectBrowser({ userAgent: OPERA_UA, brands: chromiumBrand }).id, 'opera');
  assert.equal(detectBrowser({ userAgent: EDGE_UA, brands: chromiumBrand }).id, 'edge');
  assert.equal(detectBrowser({ userAgent: BRAVE_HEADLESS_UA, brands: chromiumBrand, isBrave: true }).id, 'brave');
  assert.equal(detectBrowser({ userAgent: CHROME_UA, brands: chromiumBrand }).id, 'chromium');
  assert.equal(
    detectBrowser({
      userAgent: CHROME_UA,
      brands: [{ brand: 'Google Chrome', version: '140' }, { brand: 'Chromium', version: '140' }],
    }).id,
    'chrome',
  );
});

test('detectBrowser falls back to a generic browser for unknown or non-Chromium UAs', () => {
  const other = detectBrowser({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15',
  });
  assert.equal(other.id, 'other');
  assert.equal(other.name, 'this browser');
  assert.equal(other.shortcutsUrl, 'chrome://extensions/shortcuts');
  assert.equal(detectBrowser().id, 'other');
  assert.deepEqual([...SUPPORTED_BROWSER_IDS].sort(), [
    'brave',
    'chrome',
    'chromium',
    'edge',
    'opera',
    'vivaldi',
  ]);
});
