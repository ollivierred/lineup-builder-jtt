/**
 * Court Captain — Desktop Google Messages Chrome Extension Bridge
 *
 * Bridges click-to-text buttons on desktop browsers directly into the user's
 * signed-in Google Messages for Web tab via a lightweight, local-only Manifest V3
 * Chrome extension. Mobile devices continue using native `sms:` links untouched.
 */

export const DESKTOP_SMS_BRIDGE_VERSION = '1.0.0';

export const BRIDGE_MSG_PING = 'COURT_CAPTAIN_SMS_BRIDGE_PING';
export const BRIDGE_MSG_PONG = 'COURT_CAPTAIN_SMS_BRIDGE_PONG';
export const BRIDGE_MSG_SEND = 'COURT_CAPTAIN_SMS_BRIDGE_SEND';
export const BRIDGE_MSG_RESULT = 'COURT_CAPTAIN_SMS_BRIDGE_RESULT';

export interface DesktopSmsPayload {
  phones: string[];
  message: string;
  recipientLabel?: string;
}

export interface DesktopSmsResult {
  ok: boolean;
  error?: string;
}

export function isDesktopBrowser(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(ua)) return false;
  // iPadOS desktop-class Safari reports Macintosh with touch points
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return false;
  return true;
}

export function normalizeBridgePhones(phones: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of phones) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const hasPlus = trimmed.startsWith('+');
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 7) continue;
    const formatted = hasPlus ? `+${digits}` : digits.length === 11 && digits.startsWith('1') ? `+${digits}` : digits;
    if (!seen.has(formatted)) {
      seen.add(formatted);
      out.push(formatted);
    }
  }
  return out;
}

export function readDetectedBridgeVersion(): string | null {
  if (typeof document === 'undefined') return null;
  const version = document.documentElement.dataset.ccSmsBridgeVersion;
  return version && version.trim() ? version.trim() : null;
}

export function pingDesktopSmsBridge(): void {
  if (typeof window === 'undefined') return;
  try {
    window.postMessage({ type: BRIDGE_MSG_PING }, window.location.origin);
  } catch {
    // Ignore restricted origin environments
  }
}

export function sendViaDesktopSmsBridge(
  payload: DesktopSmsPayload,
  timeoutMs = 4000
): Promise<DesktopSmsResult> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ ok: false, error: 'Browser environment unavailable.' });
  }

  const phones = normalizeBridgePhones(payload.phones);
  const message = String(payload.message || '');
  if (phones.length === 0) {
    return Promise.resolve({ ok: false, error: 'No valid phone number found.' });
  }

  // Quietly copy message to clipboard as a fail-safe backup in case Google Messages UI changes
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && message) {
    void navigator.clipboard.writeText(message).catch(() => {});
  }

  const requestId = `cc_sms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise<DesktopSmsResult>((resolve) => {
    let settled = false;

    const finish = (result: DesktopSmsResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('message', handleMessage);
      resolve(result);
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.type !== BRIDGE_MSG_RESULT || data.requestId !== requestId) return;
      finish({
        ok: Boolean(data.ok),
        error: typeof data.error === 'string' ? data.error : undefined
      });
    };

    const timer = window.setTimeout(() => {
      finish({
        ok: false,
        error: 'Extension did not respond. Reload this tab or check chrome://extensions.'
      });
    }, timeoutMs);

    window.addEventListener('message', handleMessage);
    try {
      window.postMessage(
        {
          type: BRIDGE_MSG_SEND,
          requestId,
          phones,
          message,
          recipientLabel: (payload.recipientLabel || '').trim()
        },
        window.location.origin
      );
    } catch {
      finish({ ok: false, error: 'Could not reach the Chrome extension.' });
    }
  });
}

// ============================================================================
// CHROME EXTENSION SOURCE FILES (MANIFEST V3)
// ============================================================================

const EXTENSION_FOLDER = 'court-captain-messages-bridge';

function buildExtensionManifestJson(): string {
  return JSON.stringify(
    {
      manifest_version: 3,
      name: 'Court Captain — Google Messages Bridge',
      version: DESKTOP_SMS_BRIDGE_VERSION,
      description:
        'Opens your signed-in Google Messages for Web tab and pre-fills parent or coach texts directly from Court Captain.',
      permissions: ['tabs', 'storage'],
      host_permissions: ['https://messages.google.com/*'],
      background: {
        service_worker: 'background.js'
      },
      content_scripts: [
        {
          matches: [
            'https://*.github.io/*',
            'https://*.run.app/*',
            'http://localhost:*/*',
            'http://127.0.0.1:*/*'
          ],
          js: ['bridge-app.js'],
          run_at: 'document_idle'
        },
        {
          matches: ['https://messages.google.com/web/*'],
          js: ['bridge-messages.js'],
          run_at: 'document_idle'
        }
      ]
    },
    null,
    2
  );
}

function buildBackgroundJs(): string {
  return `// Court Captain — Google Messages Bridge (Background Service Worker)
const PENDING_KEY = 'ccPendingSmsDraft';
const MESSAGES_BASE = 'https://messages.google.com/web/';
const MESSAGES_NEW = 'https://messages.google.com/web/conversations/new';

async function findMessagesTab() {
  const tabs = await chrome.tabs.query({ url: ['https://messages.google.com/web/*'] });
  if (!tabs || tabs.length === 0) return null;
  return tabs.find((t) => t.active) || tabs[0];
}

async function deliverToTab(tabId, draft) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'CC_DELIVER_SMS', draft });
    return true;
  } catch {
    // Tab may still be loading; bridge-messages.js will pick up PENDING_KEY from storage on load
    return false;
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'CC_SEND_SMS') return false;

  const phones = Array.isArray(msg.phones)
    ? msg.phones.map((p) => String(p || '').trim()).filter(Boolean)
    : [];
  const message = typeof msg.message === 'string' ? msg.message : '';
  const recipientLabel = typeof msg.recipientLabel === 'string' ? msg.recipientLabel.trim() : '';

  if (phones.length === 0) {
    sendResponse({ ok: false, error: 'No phone number provided.' });
    return false;
  }

  const draft = {
    id: 'draft_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    phones,
    message,
    recipientLabel,
    createdAt: Date.now()
  };

  (async () => {
    try {
      await chrome.storage.local.set({ [PENDING_KEY]: draft });

      let tab = await findMessagesTab();
      if (tab && typeof tab.id === 'number') {
        if (typeof tab.windowId === 'number') {
          await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
        }
        await chrome.tabs.update(tab.id, { active: true });
        await deliverToTab(tab.id, draft);
      } else {
        tab = await chrome.tabs.create({ url: MESSAGES_NEW, active: true });
        if (tab && typeof tab.windowId === 'number') {
          await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
        }
      }

      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({
        ok: false,
        error: err && err.message ? err.message : 'Could not open Google Messages.'
      });
    }
  })();

  return true;
});
`;
}

function buildBridgeAppJs(): string {
  return `// Court Captain — Page Bridge Content Script
(() => {
  const VERSION = ${JSON.stringify(DESKTOP_SMS_BRIDGE_VERSION)};
  const PING = ${JSON.stringify(BRIDGE_MSG_PING)};
  const PONG = ${JSON.stringify(BRIDGE_MSG_PONG)};
  const SEND = ${JSON.stringify(BRIDGE_MSG_SEND)};
  const RESULT = ${JSON.stringify(BRIDGE_MSG_RESULT)};

  function announce() {
    try {
      document.documentElement.dataset.ccSmsBridgeVersion = VERSION;
      window.postMessage({ type: PONG, version: VERSION }, window.location.origin);
    } catch {
      // Ignore restricted contexts
    }
  }

  announce();

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === PING) {
      announce();
      return;
    }

    if (data.type === SEND) {
      const requestId = typeof data.requestId === 'string' ? data.requestId : '';
      const phones = Array.isArray(data.phones) ? data.phones : [];
      const message = typeof data.message === 'string' ? data.message : '';
      const recipientLabel = typeof data.recipientLabel === 'string' ? data.recipientLabel : '';

      try {
        chrome.runtime.sendMessage(
          { type: 'CC_SEND_SMS', phones, message, recipientLabel },
          (response) => {
            const runtimeErr = chrome.runtime.lastError;
            window.postMessage(
              {
                type: RESULT,
                requestId,
                ok: !runtimeErr && Boolean(response && response.ok),
                error: runtimeErr
                  ? runtimeErr.message
                  : response && response.error
                    ? response.error
                    : undefined
              },
              window.location.origin
            );
          }
        );
      } catch (err) {
        window.postMessage(
          {
            type: RESULT,
            requestId,
            ok: false,
            error: err && err.message ? err.message : 'Extension context invalidated — refresh page.'
          },
          window.location.origin
        );
      }
    }
  });
})();
`;
}

function buildBridgeMessagesJs(): string {
  return `// Court Captain — Google Messages for Web Composer Automation
(() => {
  const PENDING_KEY = 'ccPendingSmsDraft';
  const DRAFT_TTL_MS = 90000;
  let activeDraftId = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function queryVisible(selectors) {
    for (const sel of selectors) {
      const list = document.querySelectorAll(sel);
      for (const el of list) {
        if (isVisible(el)) return el;
      }
    }
    return null;
  }

  function findButtonByText(patterns) {
    const candidates = document.querySelectorAll('button, a[role="button"], a[href*="/conversations/new"], [role="button"]');
    for (const el of candidates) {
      if (!isVisible(el)) continue;
      const text = ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).trim();
      for (const re of patterns) {
        if (re.test(text)) return el;
      }
    }
    return null;
  }

  async function waitFor(fn, timeoutMs = 10000, intervalMs = 180) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const res = fn();
      if (res) return res;
      await sleep(intervalMs);
    }
    return null;
  }

  function setNativeValue(el, value) {
    el.focus();
    const proto =
      el.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setEditableText(el, value) {
    el.focus();
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    if (!document.execCommand('insertText', false, value)) {
      el.textContent = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    }
  }

  function pressEnter(el) {
    const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    el.dispatchEvent(new KeyboardEvent('keydown', opts));
    el.dispatchEvent(new KeyboardEvent('keypress', opts));
    el.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  function showBanner(title, subtitle, copyText) {
    const existing = document.getElementById('cc-messages-bridge-banner');
    if (existing) existing.remove();

    const wrap = document.createElement('div');
    wrap.id = 'cc-messages-bridge-banner';
    wrap.style.cssText =
      'position:fixed;bottom:20px;left:20px;z-index:2147483647;max-width:360px;background:#0B192C;color:#FFFFFF;' +
      'border:1px solid rgba(196,230,45,0.45);border-radius:14px;padding:12px 14px;box-shadow:0 14px 32px rgba(0,0,0,0.38);' +
      'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:flex;align-items:flex-start;gap:10px;';

    const dot = document.createElement('span');
    dot.style.cssText =
      'width:9px;height:9px;border-radius:999px;background:#C4E62D;margin-top:5px;flex-shrink:0;';

    const body = document.createElement('div');
    body.style.cssText = 'flex:1;min-width:0;';

    const h = document.createElement('div');
    h.textContent = title;
    h.style.cssText = 'font-size:13px;font-weight:800;line-height:1.3;color:#FFFFFF;';

    const p = document.createElement('div');
    p.textContent = subtitle;
    p.style.cssText = 'font-size:12px;font-weight:500;line-height:1.35;color:#CBD5E1;margin-top:2px;';

    body.appendChild(h);
    body.appendChild(p);

    if (copyText) {
      const actions = document.createElement('div');
      actions.style.cssText = 'margin-top:8px;display:flex;gap:8px;';
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = 'Copy text';
      copyBtn.style.cssText =
        'background:#C4E62D;color:#0B192C;border:none;border-radius:999px;padding:4px 10px;' +
        'font-size:11px;font-weight:800;cursor:pointer;';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(copyText).then(() => {
          copyBtn.textContent = 'Copied!';
        }).catch(() => {});
      });
      actions.appendChild(copyBtn);
      body.appendChild(actions);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Dismiss');
    closeBtn.style.cssText =
      'background:transparent;border:none;color:#94A3B8;font-size:18px;line-height:1;cursor:pointer;padding:0 2px;';
    closeBtn.addEventListener('click', () => wrap.remove());

    wrap.appendChild(dot);
    wrap.appendChild(body);
    wrap.appendChild(closeBtn);
    document.body.appendChild(wrap);

    window.setTimeout(() => {
      if (wrap.isConnected) wrap.remove();
    }, 9000);
  }

  const CONTACT_INPUT_SELECTORS = [
    'input[data-e2e-contact-input]',
    'mws-contact-selector input',
    'mw-contact-selector input',
    'input[placeholder*="Type a name" i]',
    'input[placeholder*="phone number" i]',
    'input[aria-label*="Type a name" i]',
    'input[aria-label*="phone number" i]'
  ];

  const COMPOSER_SELECTORS = [
    'textarea[data-e2e-message-input-box]',
    'mws-autosize-textarea textarea',
    'mw-autosize-textarea textarea',
    'textarea[placeholder*="Text message" i]',
    'textarea[placeholder*="RCS message" i]',
    'textarea[aria-label*="Text message" i]',
    'textarea[aria-label*="RCS message" i]',
    'textarea[aria-label*="message" i]',
    '[contenteditable="true"][role="textbox"]'
  ];

  const CONTACT_SUGGESTION_SELECTORS = [
    'button[data-e2e-send-to-button]',
    'mw-contact-selector-button button',
    'mws-contact-selector-button button',
    'mw-contact-row button',
    'mws-contact-row button',
    '[data-e2e-contact-row] button',
    '[data-e2e-contact-row]',
    '[role="option"]'
  ];

  async function openNewChatScreen() {
    if (queryVisible(CONTACT_INPUT_SELECTORS)) return true;

    const startBtn =
      queryVisible([
        'a[href*="/conversations/new"]',
        '[data-e2e-start-chat-button]',
        'mws-start-chat-button a',
        'mws-start-chat-button button'
      ]) || findButtonByText([/^start chat$/i, /start chat/i]);

    if (startBtn) {
      startBtn.click();
      const input = await waitFor(() => queryVisible(CONTACT_INPUT_SELECTORS), 6000);
      if (input) return true;
    }

    if (!window.location.pathname.includes('/conversations/new')) {
      window.location.assign('https://messages.google.com/web/conversations/new');
      return false; // Page will reload and pick up draft from storage
    }

    return Boolean(await waitFor(() => queryVisible(CONTACT_INPUT_SELECTORS), 6000));
  }

  async function processDraft(draft) {
    if (!draft || !draft.id || activeDraftId === draft.id) return;
    if (Date.now() - (draft.createdAt || 0) > DRAFT_TTL_MS) {
      await chrome.storage.local.remove(PENDING_KEY).catch(() => {});
      return;
    }
    activeDraftId = draft.id;

    const label = draft.recipientLabel || draft.phones.join(', ');
    showBanner('Court Captain', 'Opening chat for ' + label + '…', draft.message);

    const readyForContact = await openNewChatScreen();
    if (!readyForContact) {
      // Navigating to /conversations/new; keep draft in storage for the next load
      activeDraftId = null;
      return;
    }

    // Clear storage now that we are actively driving the composer
    await chrome.storage.local.remove(PENDING_KEY).catch(() => {});

    const isGroup = draft.phones.length > 1;
    if (isGroup) {
      const groupBtn =
        queryVisible(['[data-e2e-start-group-chat-button]', 'button[data-e2e-create-group-button]']) ||
        findButtonByText([/create a group/i, /create group/i, /add more people/i]);
      if (groupBtn) {
        groupBtn.click();
        await sleep(300);
      }
    }

    for (const phone of draft.phones) {
      const contactInput = await waitFor(() => queryVisible(CONTACT_INPUT_SELECTORS), 5000);
      if (!contactInput) break;
      setNativeValue(contactInput, phone);
      await sleep(420);

      const suggestion = await waitFor(() => queryVisible(CONTACT_SUGGESTION_SELECTORS), 2500);
      if (suggestion) {
        suggestion.click();
      } else {
        pressEnter(contactInput);
      }
      await sleep(360);
    }

    if (isGroup) {
      const nextBtn =
        queryVisible(['button[data-e2e-next-button]', 'mws-contact-picker button.confirm-button']) ||
        findButtonByText([/^next$/i]);
      if (nextBtn) {
        nextBtn.click();
        await sleep(450);
      }
    }

    const composer = await waitFor(() => queryVisible(COMPOSER_SELECTORS), 7000);
    if (composer) {
      await sleep(180);
      if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
        setNativeValue(composer, draft.message);
      } else {
        setEditableText(composer, draft.message);
      }
      composer.focus();
      showBanner(
        'Ready for ' + label,
        'Review the recipient & message, then press Enter to send.',
        draft.message
      );
    } else {
      showBanner(
        'Select ' + label + ' to finish',
        'Your message is already copied — click the chat box and paste (Ctrl+V / Cmd+V).',
        draft.message
      );
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'CC_DELIVER_SMS' && msg.draft) {
      void processDraft(msg.draft);
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  // Pick up any draft queued while Google Messages was loading or navigating
  chrome.storage.local.get([PENDING_KEY], (res) => {
    if (res && res[PENDING_KEY]) {
      void processDraft(res[PENDING_KEY]);
    }
  });
})();
`;
}

function buildReadmeTxt(): string {
  return `Court Captain — Google Messages Desktop Bridge (v${DESKTOP_SMS_BRIDGE_VERSION})
==============================================================

Send parent and coach texts straight from Court Captain on your desktop
using your own phone number through Google Messages for Web.

INSTALL IN CHROME (takes ~30 seconds)
-------------------------------------
1. Unzip this folder somewhere you won't delete it (for example, Documents).
2. Open Chrome and go to:  chrome://extensions
3. Turn ON "Developer mode" (top-right toggle).
4. Click "Load unpacked" (top-left) and select the unzipped
   "${EXTENSION_FOLDER}" folder.
5. Make sure you are signed in to https://messages.google.com/web
   and refresh your Court Captain tab.

HOW IT WORKS
------------
- Clicking "Text" next to any parent or coach in Court Captain on desktop
  automatically switches to Google Messages, opens their chat, and fills
  in your personalized message.
- For safety, it never clicks Send automatically — just glance at the
  recipient and press Enter.
- Runs 100% locally in your browser with zero external servers.
`;
}

export function getDesktopSmsExtensionFiles(): Array<{ path: string; content: string }> {
  return [
    { path: `${EXTENSION_FOLDER}/manifest.json`, content: buildExtensionManifestJson() },
    { path: `${EXTENSION_FOLDER}/background.js`, content: buildBackgroundJs() },
    { path: `${EXTENSION_FOLDER}/bridge-app.js`, content: buildBridgeAppJs() },
    { path: `${EXTENSION_FOLDER}/bridge-messages.js`, content: buildBridgeMessagesJs() },
    { path: `${EXTENSION_FOLDER}/README.txt`, content: buildReadmeTxt() }
  ];
}

// ============================================================================
// MINIMAL ZERO-DEPENDENCY ZIP BUILDER (STORE METHOD + IEEE CRC-32)
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function buildZipBytes(files: Array<{ path: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);

    // Local File Header (30 bytes + filename + data)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (store)
    lv.setUint16(10, 0x0000, true); // Mod time (00:00:00)
    lv.setUint16(12, 0x5d90, true); // Mod date (2026-12-16)
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Compression method: 0 (store)
    cv.setUint16(12, 0x0000, true);
    cv.setUint16(14, 0x5d90, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory signature
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    output.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    output.set(part, pos);
    pos += part.length;
  }
  output.set(eocd, pos);
  return output;
}

export function downloadDesktopSmsExtensionZip(): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const bytes = buildZipBytes(getDesktopSmsExtensionFiles());
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${EXTENSION_FOLDER}-v${DESKTOP_SMS_BRIDGE_VERSION}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
