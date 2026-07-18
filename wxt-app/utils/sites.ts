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
  {
    name: 'Google AI Studio',
    matches: (h) => h.includes('aistudio.google.com') || h.includes('vertexai'),
    // Covers chat input components, freeform editor sheets, and direct text areas
    getComposer: () =>
      queryFirst([
        'ms-input-textarea div[contenteditable="true"]',
        '.prompt-editor div[contenteditable="true"]',
        'div[contenteditable="true"].textarea-input',
        'textarea.prompt-input-box'
      ]),
    // Resolves core submit buttons via aria text labels, tooltips, or frame parent layout containers
    getSendButton: () =>
      queryFirst([
        'button[aria-label*="Run" i]',
        'button[mattooltip*="Run" i]',
        'button[title*="Run" i]',
        'button.run-button',
        '.run-actions button'
      ]),
    // Captures standard structural file attachments and custom Angular element containers
    hasActiveFileAttachments: () =>
      !!queryFirst([
        'ms-file-chip',
        '.file-chip-container',
        'button[aria-label*="Remove file" i]',
        'button[class*="delete-file"]'
      ]),
  },
  {
      name: 'Google Search AI Mode',
      // Matches the primary google.com search interface
      matches: (h) => h.includes('google.com'),
      // Targets the "Ask anything" conversational input container box
      getComposer: () =>
        queryFirst([
          'textarea[placeholder*="Ask anything" i]',
          'textarea[aria-label*="Ask" i]',
          'div[contenteditable="true"][aria-label*="Ask" i]',
          'textarea'
        ]),
      // Locates the submission/search button adjacent to the text entry area
      getSendButton: () =>
        queryFirst([
          'button[aria-label*="Search" i]',
          'button[aria-label*="Send" i]',
          'div[role="button"][aria-label*="Search" i]',
          '#ai-search-modal-submit',
          'button[type="submit"]'
        ]),
      // Detects embedded document preview chips (like your uploaded Company_Profile.pdf)
      hasActiveFileAttachments: () =>
        !!queryFirst([
          '[class*="file"]',
          '[class*="attachment"]',
          'button[aria-label*="Remove" i]',
          'button[aria-label*="Delete" i]'
        ]),
    },
];

export function getActiveSiteAdapter(): SiteAdapter | null {
  // 🛑 GUARD: Skip processing immediately inside embedded authorization, telemetry, or metric iframes.
  if (window !== window.top) {
    return null;
  }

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
