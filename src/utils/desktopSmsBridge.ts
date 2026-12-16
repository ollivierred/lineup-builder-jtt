/**
 * Court Captain — Desktop Google Messages Chrome Extension Bridge
 *
 * Bridges click-to-text buttons on desktop browsers directly into the user's
 * signed-in Google Messages for Web tab via a lightweight, local-only Manifest V3
 * Chrome extension. Mobile devices continue using native `sms:` links untouched.
 */

export const DESKTOP_SMS_BRIDGE_VERSION = '1.1.0';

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

export function toPhoneMatchDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export function buildGroupThreadKey(phones: string[]): string {
  const keys = Array.from(
    new Set(
      phones
        .map((p) => toPhoneMatchDigits(p))
        .filter((d) => d.length >= 7)
    )
  ).sort();
  return keys.join('|');
}

export interface GroupMatchTarget {
  phone: string;
  resolvedName?: string;
}

function normalizeNameToken(raw: string): string {
  return String(raw || '')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitConversationParticipants(title: string): string[] {
  const cleaned = String(title || '')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(/\s*(?:,|&|\band\b)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function participantMatchesTarget(token: string, target: GroupMatchTarget): boolean {
  const targetDigits = toPhoneMatchDigits(target.phone);
  const tokenDigits = toPhoneMatchDigits(token);
  if (targetDigits.length >= 7 && tokenDigits.length >= 7 && tokenDigits === targetDigits) {
    return true;
  }

  const resolvedNorm = normalizeNameToken(target.resolvedName || '');
  const tokenNorm = normalizeNameToken(token);
  if (!resolvedNorm || !tokenNorm) return false;

  if (tokenNorm === resolvedNorm) return true;

  const resolvedWords = resolvedNorm.split(' ').filter(Boolean);
  const tokenWords = tokenNorm.split(' ').filter(Boolean);
  if (resolvedWords.length === 0 || tokenWords.length === 0) return false;

  // Google Messages shortens group titles to first names (e.g. "Dave, Sarah")
  if (tokenWords.length === 1 && tokenWords[0].length >= 2 && tokenWords[0] === resolvedWords[0]) {
    return true;
  }

  // Handle "Dave M" or "Dave Mick (Dad)" matching "Dave Mick"
  if (
    resolvedWords.length >= 2 &&
    tokenWords.length >= 2 &&
    tokenWords[0] === resolvedWords[0] &&
    (resolvedWords[1].startsWith(tokenWords[1]) || tokenWords[1].startsWith(resolvedWords[1]))
  ) {
    return true;
  }

  return false;
}

export function matchesExistingGroupTitle(title: string, targets: GroupMatchTarget[]): boolean {
  if (!targets || targets.length < 2) return false;
  let tokens = splitConversationParticipants(title);
  if (tokens.length === targets.length + 1) {
    tokens = tokens.filter((t) => normalizeNameToken(t) !== 'you');
  }
  if (tokens.length !== targets.length) return false;

  const used = new Array<boolean>(tokens.length).fill(false);
  const assign = (targetIdx: number): boolean => {
    if (targetIdx >= targets.length) return true;
    for (let i = 0; i < tokens.length; i++) {
      if (used[i]) continue;
      if (participantMatchesTarget(tokens[i], targets[targetIdx])) {
        used[i] = true;
        if (assign(targetIdx + 1)) return true;
        used[i] = false;
      }
    }
    return false;
  };
  return assign(0);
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
const GROUP_MAP_KEY = 'ccGroupThreadMap';
const MESSAGES_NEW = 'https://messages.google.com/web/conversations/new';

function buildGroupKey(phones) {
  const digits = Array.from(
    new Set(
      (phones || [])
        .map((p) => {
          const d = String(p || '').replace(/\\D/g, '');
          return d.length >= 10 ? d.slice(-10) : d;
        })
        .filter((d) => d.length >= 7)
    )
  ).sort();
  return digits.join('|');
}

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
        let initialUrl = MESSAGES_NEW;
        if (phones.length > 1) {
          const groupKey = buildGroupKey(phones);
          const stored = await chrome.storage.local.get([GROUP_MAP_KEY]).catch(() => ({}));
          const map = stored && stored[GROUP_MAP_KEY] && typeof stored[GROUP_MAP_KEY] === 'object'
            ? stored[GROUP_MAP_KEY]
            : {};
          if (groupKey && typeof map[groupKey] === 'string' && map[groupKey].includes('/web/conversations/')) {
            initialUrl = map[groupKey];
          }
        }
        tab = await chrome.tabs.create({ url: initialUrl, active: true });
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
  return `// Court Captain — Google Messages for Web Composer Automation (v${DESKTOP_SMS_BRIDGE_VERSION})
(() => {
  const PENDING_KEY = 'ccPendingSmsDraft';
  const GROUP_MAP_KEY = 'ccGroupThreadMap';
  const DRAFT_TTL_MS = 90000;
  let activeDraftId = null;
  let urlWatchTimer = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function toPhoneMatchDigits(raw) {
    const digits = String(raw || '').replace(/\\D/g, '');
    if (digits.length >= 10) return digits.slice(-10);
    return digits;
  }

  function buildGroupThreadKey(phones) {
    const keys = Array.from(
      new Set(
        (phones || [])
          .map((p) => toPhoneMatchDigits(p))
          .filter((d) => d.length >= 7)
      )
    ).sort();
    return keys.join('|');
  }

  function normalizeNameToken(raw) {
    return String(raw || '')
      .replace(/[\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\\s]/g, ' ')
      .replace(/\\s+/g, ' ')
      .trim();
  }

  function splitConversationParticipants(title) {
    const cleaned = String(title || '')
      .replace(/[\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]/g, '')
      .trim();
    if (!cleaned) return [];
    return cleaned
      .split(/\\s*(?:,|&|\\band\\b)\\s*/i)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  function participantMatchesTarget(token, target) {
    const targetDigits = toPhoneMatchDigits(target.phone);
    const tokenDigits = toPhoneMatchDigits(token);
    if (targetDigits.length >= 7 && tokenDigits.length >= 7 && tokenDigits === targetDigits) {
      return true;
    }

    const resolvedNorm = normalizeNameToken(target.resolvedName || '');
    const tokenNorm = normalizeNameToken(token);
    if (!resolvedNorm || !tokenNorm) return false;
    if (tokenNorm === resolvedNorm) return true;

    const resolvedWords = resolvedNorm.split(' ').filter(Boolean);
    const tokenWords = tokenNorm.split(' ').filter(Boolean);
    if (resolvedWords.length === 0 || tokenWords.length === 0) return false;

    if (tokenWords.length === 1 && tokenWords[0].length >= 2 && tokenWords[0] === resolvedWords[0]) {
      return true;
    }

    if (
      resolvedWords.length >= 2 &&
      tokenWords.length >= 2 &&
      tokenWords[0] === resolvedWords[0] &&
      (resolvedWords[1].startsWith(tokenWords[1]) || tokenWords[1].startsWith(resolvedWords[1]))
    ) {
      return true;
    }

    return false;
  }

  function matchesExistingGroupTitle(title, targets) {
    if (!targets || targets.length < 2) return false;
    let tokens = splitConversationParticipants(title);
    if (tokens.length === targets.length + 1) {
      tokens = tokens.filter((t) => normalizeNameToken(t) !== 'you');
    }
    if (tokens.length !== targets.length) return false;

    const used = new Array(tokens.length).fill(false);
    function assign(idx) {
      if (idx >= targets.length) return true;
      for (let i = 0; i < tokens.length; i++) {
        if (used[i]) continue;
        if (participantMatchesTarget(tokens[i], targets[idx])) {
          used[i] = true;
          if (assign(idx + 1)) return true;
          used[i] = false;
        }
      }
      return false;
    }
    return assign(0);
  }

  function isConcreteConversationUrl(urlStr) {
    try {
      const u = new URL(urlStr, window.location.origin);
      const m = u.pathname.match(/^\\/web\\/conversations\\/([^/?#]+)/);
      if (!m) return false;
      const id = m[1];
      return Boolean(id && id !== 'new' && id !== 'archived');
    } catch {
      return false;
    }
  }

  function getConversationIdFromUrl(urlStr) {
    try {
      const u = new URL(urlStr, window.location.origin);
      const m = u.pathname.match(/^\\/web\\/conversations\\/([^/?#]+)/);
      if (!m || m[1] === 'new' || m[1] === 'archived') return null;
      return m[1];
    } catch {
      return null;
    }
  }

  async function readGroupThreadMap() {
    try {
      const res = await chrome.storage.local.get([GROUP_MAP_KEY]);
      const map = res && res[GROUP_MAP_KEY];
      return map && typeof map === 'object' ? { ...map } : {};
    } catch {
      return {};
    }
  }

  async function saveGroupThreadUrl(groupKey, urlStr) {
    if (!groupKey || !isConcreteConversationUrl(urlStr)) return;
    try {
      const map = await readGroupThreadMap();
      const cleanUrl = urlStr.split('?')[0].split('#')[0];
      if (map[groupKey] === cleanUrl) return;
      map[groupKey] = cleanUrl;
      await chrome.storage.local.set({ [GROUP_MAP_KEY]: map });
    } catch {
      // Ignore storage errors
    }
  }

  async function clearGroupThreadUrl(groupKey) {
    if (!groupKey) return;
    try {
      const map = await readGroupThreadMap();
      if (groupKey in map) {
        delete map[groupKey];
        await chrome.storage.local.set({ [GROUP_MAP_KEY]: map });
      }
    } catch {
      // Ignore storage errors
    }
  }

  function watchAndRememberGroupThread(groupKey) {
    if (!groupKey) return;
    if (urlWatchTimer) {
      window.clearInterval(urlWatchTimer);
      urlWatchTimer = null;
    }
    const startHref = window.location.href;
    const deadline = Date.now() + 45000;
    urlWatchTimer = window.setInterval(() => {
      if (Date.now() > deadline) {
        window.clearInterval(urlWatchTimer);
        urlWatchTimer = null;
        return;
      }
      if (isConcreteConversationUrl(window.location.href)) {
        // Save immediately if Google Messages transitioned from /new (or another chat) into the target thread
        if (window.location.href !== startHref || !startHref.includes('/conversations/new')) {
          void saveGroupThreadUrl(groupKey, window.location.href);
          if (window.location.href !== startHref) {
            window.clearInterval(urlWatchTimer);
            urlWatchTimer = null;
          }
        }
      }
    }, 500);
  }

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

  function showBanner(title, subtitle, copyText, extraAction) {
    const existing = document.getElementById('cc-messages-bridge-banner');
    if (existing) existing.remove();

    const wrap = document.createElement('div');
    wrap.id = 'cc-messages-bridge-banner';
    wrap.style.cssText =
      'position:fixed;bottom:20px;left:20px;z-index:2147483647;max-width:390px;background:#0B192C;color:#FFFFFF;' +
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

    if (copyText || extraAction) {
      const actions = document.createElement('div');
      actions.style.cssText = 'margin-top:8px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;';

      if (copyText) {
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
      }

      if (extraAction && typeof extraAction.onClick === 'function') {
        const altBtn = document.createElement('button');
        altBtn.type = 'button';
        altBtn.textContent = extraAction.label;
        altBtn.style.cssText =
          'background:rgba(255,255,255,0.1);color:#E2E8F0;border:1px solid rgba(255,255,255,0.18);' +
          'border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;';
        altBtn.addEventListener('click', () => {
          extraAction.onClick(altBtn);
        });
        actions.appendChild(altBtn);
      }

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
    }, 12000);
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

  function getSidebarConversationLinks() {
    const links = Array.from(document.querySelectorAll('a[href*="/web/conversations/"]'));
    return links.filter((el) => {
      if (!isVisible(el)) return false;
      const href = el.getAttribute('href') || '';
      return isConcreteConversationUrl(href);
    });
  }

  function extractConversationTitle(linkEl) {
    const titleEl = linkEl.querySelector(
      '[data-e2e-conversation-name], mws-conversation-name, mw-conversation-name, h2, h3, .name'
    );
    if (titleEl && titleEl.textContent && titleEl.textContent.trim()) {
      return titleEl.textContent.trim();
    }
    const text = (linkEl.innerText || linkEl.textContent || '').trim();
    const firstLine = text
      .split('\\n')
      .map((s) => s.trim())
      .find(Boolean);
    return firstLine || (linkEl.getAttribute('aria-label') || '').trim();
  }

  function findSidebarScrollContainer() {
    const firstLink = getSidebarConversationLinks()[0];
    let el = firstLink ? firstLink.parentElement : null;
    while (el && el !== document.body) {
      const style = window.getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 40) {
        return el;
      }
      el = el.parentElement;
    }
    return null;
  }

  async function findExistingGroupLinkInSidebar(targets) {
    const scanVisible = () => {
      const links = getSidebarConversationLinks();
      for (const link of links) {
        const title = extractConversationTitle(link);
        if (title && matchesExistingGroupTitle(title, targets)) {
          return link;
        }
      }
      return null;
    };

    const immediate = scanVisible();
    if (immediate) return immediate;

    // Scroll down a few pages through recent conversations to find older group threads
    const scroller = findSidebarScrollContainer();
    if (!scroller) return null;
    const originalTop = scroller.scrollTop;
    let found = null;
    for (let step = 0; step < 4; step++) {
      const nextTop = scroller.scrollTop + Math.max(scroller.clientHeight * 0.85, 420);
      if (nextTop >= scroller.scrollHeight) break;
      scroller.scrollTop = nextTop;
      await sleep(160);
      found = scanVisible();
      if (found) break;
    }
    if (!found) {
      scroller.scrollTop = originalTop;
    }
    return found;
  }

  function extractResolvedContactNameFromSuggestions(phone) {
    const targetDigits = toPhoneMatchDigits(phone);
    const rows = document.querySelectorAll(
      'mw-contact-row, mws-contact-row, [data-e2e-contact-row], [role="option"], mw-contact-selector-button, mws-contact-selector-button'
    );
    for (const row of rows) {
      if (!isVisible(row)) continue;
      const lines = (row.innerText || row.textContent || '')
        .split('\\n')
        .map((s) => s.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;

      // Ignore "Send to (xxx) xxx-xxxx" fallback row that has no saved contact name
      const firstLine = lines[0];
      if (/^send to\\b/i.test(firstLine) || /^create a group\\b/i.test(firstLine)) continue;

      const rowDigits = toPhoneMatchDigits(lines.join(' '));
      const lineDigits = toPhoneMatchDigits(firstLine);
      // Must not be just a raw phone number
      if (lineDigits.length >= 7 && firstLine.replace(/[\\d\\s()+-]/g, '').length === 0) continue;
      if (targetDigits && rowDigits && !lines.join(' ').replace(/\\D/g, '').includes(targetDigits)) {
        // Still allow if there's only 1 contact row rendered for this phone query
        if (rows.length > 2) continue;
      }
      return firstLine;
    }
    return '';
  }

  async function resolveContactNamesOnNewChat(phones) {
    const targets = [];
    for (const phone of phones) {
      const contactInput = await waitFor(() => queryVisible(CONTACT_INPUT_SELECTORS), 4500);
      if (!contactInput) {
        targets.push({ phone, resolvedName: '' });
        continue;
      }
      setNativeValue(contactInput, phone);
      await sleep(420);
      const resolvedName = extractResolvedContactNameFromSuggestions(phone);
      targets.push({ phone, resolvedName });
      setNativeValue(contactInput, '');
      await sleep(120);
    }
    return targets;
  }

  async function fillComposerMessage(message) {
    const composer = await waitFor(() => queryVisible(COMPOSER_SELECTORS), 7000);
    if (!composer) return false;
    await sleep(180);
    if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
      setNativeValue(composer, message);
    } else {
      setEditableText(composer, message);
    }
    composer.focus();
    return true;
  }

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

  async function openExistingGroupAndFill(linkOrUrl, draft, groupKey, sourceLabel) {
    const label = draft.recipientLabel || draft.phones.join(', ');
    if (typeof linkOrUrl === 'string') {
      const targetId = getConversationIdFromUrl(linkOrUrl);
      const currentId = getConversationIdFromUrl(window.location.href);
      if (targetId && currentId !== targetId) {
        const sidebarLink = targetId
          ? getSidebarConversationLinks().find((a) => (a.getAttribute('href') || '').includes(targetId))
          : null;
        if (sidebarLink) {
          sidebarLink.click();
          await sleep(400);
        } else {
          // Persist draft so the target conversation page picks it up immediately on load
          await chrome.storage.local.set({
            [PENDING_KEY]: { ...draft, navigatedToSavedUrl: linkOrUrl }
          }).catch(() => {});
          window.location.assign(linkOrUrl);
          return 'navigating';
        }
      }
    } else if (linkOrUrl && typeof linkOrUrl.click === 'function') {
      linkOrUrl.click();
      await sleep(400);
    }

    const filled = await fillComposerMessage(draft.message);
    if (!filled) return 'failed';

    await saveGroupThreadUrl(groupKey, window.location.href);
    showBanner(
      'Existing group chat ready for ' + label,
      sourceLabel + ' · Review and press Enter to send.',
      draft.message,
      {
        label: 'Wrong chat? Start new',
        onClick: () => {
          void clearGroupThreadUrl(groupKey).then(() => {
            activeDraftId = null;
            void processDraft({
              ...draft,
              id: 'retry_' + Date.now(),
              forceNewGroup: true,
              createdAt: Date.now()
            });
          });
        }
      }
    );
    return 'filled';
  }

  async function processDraft(draft) {
    if (!draft || !draft.id || activeDraftId === draft.id) return;
    if (Date.now() - (draft.createdAt || 0) > DRAFT_TTL_MS) {
      await chrome.storage.local.remove(PENDING_KEY).catch(() => {});
      return;
    }
    activeDraftId = draft.id;

    const label = draft.recipientLabel || draft.phones.join(', ');
    const isGroup = draft.phones.length > 1;
    const groupKey = isGroup ? buildGroupThreadKey(draft.phones) : '';

    showBanner(
      'Court Captain',
      isGroup && !draft.forceNewGroup
        ? 'Checking for existing group chat for ' + label + '…'
        : 'Opening chat for ' + label + '…',
      draft.message
    );

    // ------------------------------------------------------------------
    // GROUP CHAT: CHECK FOR EXISTING THREAD BEFORE CREATING A NEW ONE
    // ------------------------------------------------------------------
    if (isGroup && !draft.forceNewGroup) {
      // 1) Try remembered thread URL from chrome.storage.local
      const threadMap = await readGroupThreadMap();
      const savedUrl = groupKey ? threadMap[groupKey] : null;
      if (savedUrl && isConcreteConversationUrl(savedUrl)) {
        const res = await openExistingGroupAndFill(
          savedUrl,
          draft,
          groupKey,
          'Reused existing group thread'
        );
        if (res === 'navigating') {
          activeDraftId = null;
          return;
        }
        if (res === 'filled') {
          await chrome.storage.local.remove(PENDING_KEY).catch(() => {});
          return;
        }
        // Saved thread no longer valid; prune and keep searching
        await clearGroupThreadUrl(groupKey);
      }

      // 2) Scan sidebar immediately by raw phone digits (handles unsaved numbers)
      const phoneOnlyTargets = draft.phones.map((phone) => ({ phone, resolvedName: '' }));
      const directSidebarMatch = await findExistingGroupLinkInSidebar(phoneOnlyTargets);
      if (directSidebarMatch) {
        const res = await openExistingGroupAndFill(
          directSidebarMatch,
          draft,
          groupKey,
          'Matched existing group thread'
        );
        if (res === 'filled') {
          await chrome.storage.local.remove(PENDING_KEY).catch(() => {});
          return;
        }
      }
    }

    // Open Start Chat screen (needed either for contact-name lookup or creating the chat)
    const readyForContact = await openNewChatScreen();
    if (!readyForContact) {
      activeDraftId = null;
      return;
    }

    // Clear storage now that we are actively driving the composer
    await chrome.storage.local.remove(PENDING_KEY).catch(() => {});

    // 3) For groups, resolve saved contact names via Start Chat suggestions and re-scan sidebar
    if (isGroup && !draft.forceNewGroup) {
      const resolvedTargets = await resolveContactNamesOnNewChat(draft.phones);
      const hasAnyName = resolvedTargets.some((t) => Boolean(t.resolvedName));
      if (hasAnyName) {
        const namedSidebarMatch = await findExistingGroupLinkInSidebar(resolvedTargets);
        if (namedSidebarMatch) {
          const res = await openExistingGroupAndFill(
            namedSidebarMatch,
            draft,
            groupKey,
            'Matched existing group thread'
          );
          if (res === 'filled') {
            return;
          }
        }
      }
    }

    // 4) Standard compose flow (1-on-1 or no existing group thread found)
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

    const filled = await fillComposerMessage(draft.message);
    if (isGroup) {
      watchAndRememberGroupThread(groupKey);
    }

    if (filled) {
      showBanner(
        'Ready for ' + label,
        isGroup
          ? 'Review recipients & message, then press Enter to send.'
          : 'Review the recipient & message, then press Enter to send.',
        draft.message,
        isGroup
          ? {
              label: 'Remember this chat',
              onClick: (btn) => {
                if (isConcreteConversationUrl(window.location.href)) {
                  void saveGroupThreadUrl(groupKey, window.location.href).then(() => {
                    btn.textContent = 'Saved!';
                  });
                } else {
                  btn.textContent = 'Open existing chat first';
                }
              }
            }
          : null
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

INSTALL OR UPDATE IN CHROME (takes ~30 seconds)
-----------------------------------------------
1. Unzip this folder somewhere you won't delete it (for example, Documents).
   If updating an older version, replace the old "${EXTENSION_FOLDER}" folder.
2. Open Chrome and go to:  chrome://extensions
3. Turn ON "Developer mode" (top-right toggle).
4. First install: click "Load unpacked" (top-left) and select the unzipped
   "${EXTENSION_FOLDER}" folder.
   Updating: click the circular Reload icon on the extension card.
5. Make sure you are signed in to https://messages.google.com/web
   and refresh your Court Captain tab.

HOW IT WORKS
------------
- Clicking "Text" next to any parent or coach in Court Captain on desktop
  automatically switches to Google Messages, opens their chat, and fills
  in your personalized message.
- For multi-parent group texts, the extension checks for an existing group
  thread matching those contacts (by saved thread, phone number, or Google
  Contact names) and reuses it instead of starting a duplicate group chat.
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
