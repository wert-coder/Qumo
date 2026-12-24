// Page capture helpers. The two functions passed to chrome.scripting.executeScript
// must stay self-contained: they are serialized and run inside the page.

import { CHUNK_CHARS, splitIntoChunks } from './chunks.js';
import { normalizeStructuredQuestions } from './questions.js';

export const MAX_PAGE_CHARS = CHUNK_CHARS;
export const MAX_RAW_PAGE_CHARS = 60000;

export function buildGoogleDocsExportUrl(urlString) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') return null;
  const match = url.pathname.match(/^(\/document(?:\/u\/\d+)?\/d\/[^/]+)(?:\/|$)/);
  if (!match) return null;
  return `${url.origin}${match[1]}/export?format=txt`;
}

export function normalizePageText(text) {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildPageContext(raw, chunkChars = MAX_PAGE_CHARS) {
  const kind = raw?.kind === 'selection' ? 'selection' : 'page';
  const rawText = String(raw?.text ?? '');
  const normalized = normalizePageText(rawText);
  const reportedTotal = Number.isFinite(raw?.totalChars) ? raw.totalChars : rawText.length;
  const totalChars = Math.max(reportedTotal, rawText.length);
  if (!normalized) {
    return { kind, text: '', totalChars: 0, truncated: false, chunkCount: 0, questions: [] };
  }
  const rawClipped = totalChars > rawText.length;
  return {
    kind,
    text: normalized,
    totalChars: Math.max(totalChars, normalized.length),
    truncated: rawClipped,
    chunkCount: splitIntoChunks(normalized, chunkChars).length,
    questions: kind === 'page' ? normalizeStructuredQuestions(raw?.questions) : [],
  };
}

export function classifyGoogleDocsResult(result) {
  if (!result) {
    return { ok: false, message: 'Google Docs export returned nothing.' };
  }
  if (result.error) {
    return {
      ok: false,
      message: 'Could not export this Google Doc; check access and try again.',
    };
  }
  const finalUrl = String(result.finalUrl || '');
  const contentType = String(result.contentType || '').toLowerCase();
  const text = String(result.text || '');
  const status = Number(result.status || 0);
  let signIn = false;
  try {
    const parsed = new URL(finalUrl);
    const host = parsed.hostname.toLowerCase();
    signIn =
      /(^|\.)accounts\.google\.com$/.test(host) ||
      /^\/(?:ServiceLogin|servicelogin|signin)(?:\/|$)/i.test(parsed.pathname);
  } catch {
    signIn = false;
  }
  const looksLikeSignIn = signIn;
  const looksLikeHtml =
    contentType.includes('text/html') ||
    (result.ok === true && /^\s*(?:<!doctype html|<html[\s>])/i.test(text));
  if (looksLikeSignIn || status === 401 || status === 403) {
    return {
      ok: false,
      message: 'Google Docs sign-in required; open the doc signed in and try again.',
    };
  }
  if (!result.ok) {
    return {
      ok: false,
      message: `Google Docs export failed (HTTP ${status || 'error'}).`,
    };
  }
  if (looksLikeHtml) {
    return {
      ok: false,
      message: 'Google Docs returned a sign-in or error page instead of document text.',
    };
  }
  return { ok: true, result };
}

export function readSelectionFromTab(maxRaw) {
  let selected = '';
  try {
    selected = window.getSelection ? String(window.getSelection()).trim() : '';
  } catch {
    selected = '';
  }
  if (!selected) return { kind: 'selection', text: '', totalChars: 0 };
  return {
    kind: 'selection',
    text: selected.slice(0, maxRaw),
    totalChars: selected.length,
  };
}

export function extractPageFromTab(maxRaw) {
  // This function is serialized by chrome.scripting.executeScript, so keep the
  // selection helper inline; outer module bindings do not exist in the page.
  let selected = '';
  try {
    selected = window.getSelection ? String(window.getSelection()).trim() : '';
  } catch {
    selected = '';
  }
  if (selected) {
    return {
      kind: 'selection',
      text: selected.slice(0, maxRaw),
      totalChars: selected.length,
    };
  }
  const body = document.body ? document.body.innerText : '';
  const text = String(body || '');

  // Collect structured question groups (Google Forms radio/checkbox groups and
  // similar ARIA widgets) because their page text has no "1." numbering.
  const questions = [];
  try {
    if (typeof document.querySelectorAll === 'function') {
      const seen = new Set();
      const groups = [
        ...document.querySelectorAll('[role="radiogroup"]'),
        ...document.querySelectorAll('[role="group"]'),
      ];
      for (const group of groups) {
        if (questions.length >= 40) break;
        if (group.getAttribute('role') === 'group') {
          if (group.querySelector('[role="radiogroup"], [role="group"]')) continue;
          if (!group.querySelector('[role="checkbox"]')) continue;
        }
        const optionNodes = group.querySelectorAll('[role="radio"], [role="checkbox"]');
        if (!optionNodes.length) continue;

        let prompt = '';
        const labelledby = group.getAttribute('aria-labelledby') || '';
        for (const id of labelledby.split(/\s+/)) {
          if (!id) continue;
          const node = document.getElementById ? document.getElementById(id) : null;
          if (node && node.getAttribute('role') === 'heading') {
            prompt = String(node.innerText || node.textContent || '').trim();
            if (prompt) break;
          }
        }
        if (!prompt) {
          prompt = String(group.getAttribute('aria-label') || '').trim();
        }
        if (!prompt) {
          const container = group.closest
            ? group.closest('[role="listitem"], fieldset, li')
            : null;
          const heading =
            container &&
            container.querySelector('[role="heading"], legend, h1, h2, h3, h4');
          if (heading) {
            prompt = String(heading.innerText || heading.textContent || '').trim();
          }
        }
        prompt = prompt.replace(/\s+/g, ' ').trim();
        if (prompt.length < 2) continue;

        const options = [];
        const seenOptions = new Set();
        for (const node of optionNodes) {
          if (options.length >= 6) break;
          let label = String(
            node.getAttribute('aria-label') || node.getAttribute('data-value') || '',
          ).trim();
          if (!label) {
            const wrapping = node.closest ? node.closest('label') : null;
            if (wrapping) {
              label = String(wrapping.innerText || wrapping.textContent || '').trim();
            }
          }
          if (!label) {
            label = String(node.innerText || node.textContent || '').trim();
          }
          label = label.replace(/\s+/g, ' ').trim();
          if (!label || label.length > 500) continue;
          const key = label.toLowerCase();
          if (seenOptions.has(key)) continue;
          seenOptions.add(key);
          options.push(label);
        }
        if (options.length < 2) continue;
        const promptKey = prompt.toLowerCase();
        if (seen.has(promptKey)) continue;
        seen.add(promptKey);
        questions.push({
          kind: 'mcq',
          text: prompt.slice(0, 500),
          options,
        });
      }
    }
  } catch {}

  return {
    kind: 'page',
    text: text.slice(0, maxRaw),
    totalChars: text.length,
    questions,
  };
}

export async function fetchGoogleDocFromTab(exportUrl, maxRaw) {
  try {
    const response = await fetch(exportUrl, {
      credentials: 'include',
      cache: 'no-store',
    });
    const text = await response.text();
    return {
      ok: response.ok,
      status: response.status,
      finalUrl: response.url || exportUrl,
      contentType: response.headers.get('content-type') || '',
      text: text.slice(0, maxRaw),
      totalChars: text.length,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error && error.message ? error.message : String(error),
      finalUrl: exportUrl,
      contentType: '',
      text: '',
      totalChars: 0,
    };
  }
}

// Capture the active tab from either the popup or the background service
// worker. The caller passes chrome.scripting so this module stays testable.
export async function captureTabPage(tab, scripting) {
  if (!tab?.id) throw new Error('No active tab.');
  const exportUrl = tab.url ? buildGoogleDocsExportUrl(tab.url) : null;
  if (exportUrl) {
    // Honour a text selection in the doc before falling back to exporting the
    // whole document.
    const [selectionProbe] = await scripting.executeScript({
      target: { tabId: tab.id },
      func: readSelectionFromTab,
      args: [MAX_RAW_PAGE_CHARS],
    });
    const selection = selectionProbe?.result;
    if (selection && String(selection.text ?? '').trim()) {
      const built = buildPageContext(selection);
      if (built.text) {
        return { status: 'captured', ...built, label: 'selection' };
      }
    }
    const [injection] = await scripting.executeScript({
      target: { tabId: tab.id },
      func: fetchGoogleDocFromTab,
      args: [exportUrl, MAX_RAW_PAGE_CHARS],
    });
    const classified = classifyGoogleDocsResult(injection?.result);
    if (!classified.ok) {
      return { status: 'error', message: classified.message };
    }
    const built = buildPageContext({
      kind: 'page',
      text: classified.result.text,
      totalChars: classified.result.totalChars,
    });
    return built.text
      ? { status: 'captured', ...built, label: 'Google Doc' }
      : { status: 'empty', label: 'Google Doc' };
  }

  const [injection] = await scripting.executeScript({
    target: { tabId: tab.id },
    func: extractPageFromTab,
    args: [MAX_RAW_PAGE_CHARS],
  });
  const built = buildPageContext(
    injection?.result ?? { kind: 'page', text: '', totalChars: 0 },
  );
  const label = built.kind === 'selection' ? 'selection' : 'page';
  return built.text
    ? { status: 'captured', ...built, label }
    : { status: 'empty', label };
}
