// utils/sites.ts
// Per-site adapters for AI chat tools: how to find the prompt composer,
// read its text, locate the send button, and detect active file attachments.

export interface SiteAdapter {
  name: string;
  matches: (hostname: string) => boolean;
  getComposer: () => HTMLElement | null;
  getSendButton: () => HTMLElement | null;
  hasActiveFileAttachments: () => boolean;
}

function queryFirst(selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el) return el;
  }
  return null;
}

const ADAPTERS: SiteAdapter[] = [
  {
    name: 'ChatGPT',
    matches: (h) => h.includes('chatgpt.com') || h.includes('chat.openai.com'),
    getComposer: () =>
      queryFirst(['#prompt-textarea', 'div[contenteditable="true"].ProseMirror', 'textarea[data-testid]']),
    getSendButton: () =>
      queryFirst([
        'button[data-testid="send-button"]',
        'button[data-testid="composer-send-button"]',
        'button[aria-label*="Send" i]',
      ]),
    hasActiveFileAttachments: () =>
      !!queryFirst([
        // Modern Pill Containers
        'div[data-testid="file-attachment"]',
        '[class*="file-attachment"]',
        '[data-testid*="attachment"]',
        // Fallback Buttons
        'button[aria-label*="Remove file" i]',
        'button[aria-label*="Remove image" i]',
        'button[aria-label*="Remove document" i]',
        'button[aria-label*="Remove attachment" i]',
        'button[aria-label*="Remove" i]'
      ]),
  },
  {
    name: 'Claude',
    matches: (h) => h.includes('claude.ai'),
    getComposer: () =>
      queryFirst(['div[contenteditable="true"].ProseMirror', 'div[contenteditable="true"]']),
    getSendButton: () => queryFirst(['button[aria-label*="Send" i]', 'button[type="submit"]']),
    hasActiveFileAttachments: () =>
      !!queryFirst([
        // Modern Pill Containers & Structural elements
        'div[class*="attachment"]',
        '.attachment-card',
        // Buttons
        'button[aria-label*="Remove" i]',
        'button[aria-label*="Delete" i]'
      ]),
  },
  {
    name: 'Gemini',
    matches: (h) => h.includes('gemini.google.com'),
    getComposer: () => queryFirst(['rich-textarea .ql-editor', '.ql-editor[contenteditable="true"]']),
    getSendButton: () =>
      queryFirst(['button[aria-label*="Send" i]', 'button.send-button', '.send-button-container button']),
    hasActiveFileAttachments: () =>
      !!queryFirst([
        // Chips and Wrappers
        'mat-chip',
        'gmat-chip',
        'div[class*="attachment"]',
        'div[class*="file-preview"]',
        // Buttons
        'button[aria-label*="Remove file" i]',
        'button[aria-label*="Remove image" i]',
        'button[data-test-id="remove-file-button"]',
        'button[aria-label*="Remove" i]'
      ]),
  },
  {
    // Google Search "AI Mode" (www.google.com). This hostname is ALSO ordinary
    // Google Search, so every selector here is AI-Mode-specific: a normal search
    // page has no `placeholder="Ask anything"` textarea and no `aria-label="Send"`
    // button, so getComposer/getSendButton return null there and Onyx never
    // intercepts a regular search. Keyed off semantic attributes, NOT Google's
    // obfuscated class names (ITIRGe/uMMzHc…), which change frequently.
    name: 'Google AI Mode',
    matches: (h) => h.startsWith('www.google.'),
    getComposer: () =>
      queryFirst(['textarea[placeholder="Ask anything" i]', 'textarea[aria-label*="Ask" i]']),
    getSendButton: () =>
      queryFirst(['button[aria-label="Send" i]', 'button[aria-label*="Send" i]']),
    // AI Mode's attachment chip uses obfuscated, unstable class names, no
    // semantic attributes, and its filename text also appears in chat history —
    // so it can't be reliably detected. The file bytes ARE still captured
    // (Google's file input fires a transient `change` before it's removed from
    // the DOM). Returning true disables the pre-flight "ghost file" clear here,
    // so a genuinely-attached file gets SCANNED instead of silently dropped
    // (the safe direction for a DLP tool). Tradeoff: a file attached then removed
    // before a text-only send may be scanned once — a safe, rare false positive.
    hasActiveFileAttachments: () => true,
  },
  {
    name: 'DeepSeek',
    matches: (h) => h.includes('deepseek.com'),
    getComposer: () => queryFirst(['#chat-input', 'textarea']),
    getSendButton: () => queryFirst(['div[role="button"][aria-disabled]', 'button[type="submit"]']),
    hasActiveFileAttachments: () =>
      !!queryFirst([
        // UI Containers
        'div[class*="file-item"]',
        'div[class*="upload-item"]',
        '.file-item-delete',
        '.ds-icon--close',
        // Buttons
        'button[aria-label*="Remove" i]'
      ]),
  },
  {
    // Local demo pages (test harness) — any plain textarea + submit button
    name: 'Local Testing Env',
    matches: (h) => h === 'localhost' || h === '127.0.0.1',
    getComposer: () => queryFirst(['textarea', 'div[contenteditable="true"]', 'input[type="text"]']),
    getSendButton: () =>
      queryFirst(['button[type="submit"]', 'button[aria-label*="Send" i]', 'form button']),
    hasActiveFileAttachments: () =>
      !!queryFirst(['.attachment', '[class*="attachment"]', 'button[aria-label*="Remove" i]']),
  },
];

export function getActiveSiteAdapter(): SiteAdapter | null {
  const hostname = window.location.hostname.toLowerCase();
  console.log(`[Onyx Sites] Checking hostname: "${hostname}"`);
  const match = ADAPTERS.find((a) => a.matches(hostname));
  console.log(`[Onyx Sites] Adapter found: ${match?.name ?? 'NONE'}`);
  return match ?? null;
}

/** Read the current prompt text from the composer, whatever element kind it is. */
export function readComposerText(adapter: SiteAdapter): string {
  const composer = adapter.getComposer();
  if (!composer) return '';
  if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
    return composer.value;
  }
  return composer.innerText || composer.textContent || '';
}

/** Whitespace-insensitive comparison so framework normalization (Quill wrapping
 *  text in <p>, collapsing spaces, trailing newlines) doesn't fail verification. */
function textMatches(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  return norm(a) === norm(b);
}

function readEditableText(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return el.value;
  return el.innerText || el.textContent || '';
}

/** Put the caret across the entire editor so the next insert replaces everything. */
function selectAllIn(el: HTMLElement) {
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * Replace the entire composer contents with `text`. Returns true only when the
 * new text is actually present afterward (verified) — Quill/ProseMirror can
 * silently revert programmatic edits, and callers rely on an honest result to
 * fall back to a "edit manually" prompt.
 *
 * Handles plain textarea/input (DeepSeek) and framework contenteditable editors
 * (Quill on Gemini, ProseMirror on ChatGPT/Claude).
 */
export function writeComposerText(adapter: SiteAdapter, text: string): boolean {
  const composer = adapter.getComposer();
  if (!composer) return false;

  try {
    // ── Plain textarea / input (DeepSeek, local test page) ──
    if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
      const proto =
        composer instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      // Bypass React's value wrapper so the controlled component re-renders.
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      composer.focus();
      if (nativeSetter) nativeSetter.call(composer, text);
      else composer.value = text;
      composer.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      return textMatches(composer.value, text);
    }

    // ── contenteditable (Quill on Gemini, ProseMirror on ChatGPT/Claude) ──
    composer.focus();

    // Strategy 1: select-all → delete → insertText. execCommand fires the
    // beforeinput/input events Quill & ProseMirror observe, so their internal
    // model stays authoritative (a raw textContent write gets reverted).
    selectAllIn(composer);
    document.execCommand('delete', false);
    document.execCommand('insertText', false, text);
    if (textMatches(readEditableText(composer), text)) return true;

    // Strategy 2 (Quill-friendly fallback): rebuild the DOM as <p> lines the way
    // Quill expects, then fire a paste-shaped input event so the MutationObserver
    // reconciles it into the model.
    selectAllIn(composer);
    const lines = text.split('\n');
    composer.innerHTML = lines
      .map((line) => `<p>${line ? escapeForHtml(line) : '<br>'}</p>`)
      .join('');
    composer.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }),
    );
    if (textMatches(readEditableText(composer), text)) return true;

    // Strategy 3: last-resort plain text node + input event.
    composer.textContent = text;
    composer.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    return textMatches(readEditableText(composer), text);
  } catch (err) {
    console.error('[Onyx Sites] writeComposerText failed:', err);
    return false;
  }
}

/** Minimal HTML escaping for the Quill rebuild fallback. */
function escapeForHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** True when the event target sits inside the site's prompt composer. */
export function isEventInComposer(adapter: SiteAdapter, target: EventTarget | null): boolean {
  if (!(target instanceof Node)) return false;
  const composer = adapter.getComposer();
  return !!composer && (composer === target || composer.contains(target));
}

/** True when the click landed on (or inside) the site's send button. */
export function isSendButtonClick(adapter: SiteAdapter, target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const button = adapter.getSendButton();
  return !!button && (button === target || button.contains(target));
}
