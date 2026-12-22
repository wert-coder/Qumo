// Page capture helpers. The two functions passed to chrome.scripting.executeScript
// must stay self-contained: they are serialized and run inside the page.

export const MAX_PAGE_CHARS = 8000;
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

export function buildPageContext(raw, maxChars = MAX_PAGE_CHARS) {
  const kind = raw?.kind === 'selection' ? 'selection' : 'page';
  const rawText = String(raw?.text ?? '');
  const normalized = normalizePageText(rawText);
  const reportedTotal = Number.isFinite(raw?.totalChars) ? raw.totalChars : rawText.length;
  const totalChars = Math.max(reportedTotal, rawText.length);
  if (!normalized) {
    return { kind, text: '', totalChars: 0, truncated: false };
  }
  const textClipped = normalized.length > maxChars;
  const rawClipped = totalChars > rawText.length;
  const clipped = textClipped ? normalized.slice(0, maxChars).trimEnd() : normalized;
  return {
    kind,
    text: clipped,
    totalChars: Math.max(totalChars, clipped.length),
    truncated: textClipped || rawClipped,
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
  const looksLikeSignIn = /accounts\.google\.com|\/servicelogin|signin/i.test(finalUrl);
  const looksLikeHtml =
    contentType.includes('text/html') || /^\s*(?:<!doctype html|<html)/i.test(text);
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

export function extractPageFromTab(maxRaw) {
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
  return {
    kind: 'page',
    text: text.slice(0, maxRaw),
    totalChars: text.length,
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
