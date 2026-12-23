// Helpers for Qumo's keyboard commands. Kept pure so the open-popup command can
// be unit tested without a browser.

export const OPEN_POPUP_COMMAND = 'open-popup';
export const TOGGLE_COMPACT_COMMAND = 'toggle-compact';
export const OPEN_POPUP_SHORTCUT = 'Alt+Shift+P';

/**
 * Run the open-popup command: leave icon-only compact mode when active, then
 * ask the browser to open the toolbar popup. The popup can only show on a
 * normal page; if the browser cannot open it (for example an older Chromium
 * without `chrome.action.openPopup`), the compact mode is still switched off
 * so the next toolbar click opens the popup.
 */
export async function openPopupFromCommand({
  isCompact,
  disableCompact,
  openPopup,
  onError = () => {},
}) {
  const errors = [];
  let leftCompact = false;
  if (isCompact) {
    try {
      await disableCompact();
      leftCompact = true;
    } catch (error) {
      errors.push(error);
      onError(error);
    }
  }
  try {
    await openPopup();
    return { opened: true, leftCompact, errors };
  } catch (error) {
    errors.push(error);
    onError(error);
    return { opened: false, leftCompact, errors };
  }
}
