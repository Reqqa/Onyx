// utils/sites.ts
// Per-site adapters for AI chat tools: how to find the prompt composer,
// read its text, and locate the send button so Onyx can re-trigger an
// approved send after interception.

export interface SiteAdapter {
  name: string;
  matches: (hostname: string) => boolean;
  getComposer: () => HTMLElement | null;
  getSendButton: () => HTMLElement | null;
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
  },
  {
    name: 'Claude',
    matches: (h) => h.includes('claude.ai'),
    getComposer: () =>
      queryFirst(['div[contenteditable="true"].ProseMirror', 'div[contenteditable="true"]']),
    getSendButton: () => queryFirst(['button[aria-label*="Send" i]', 'button[type="submit"]']),
  },
  {
    name: 'Gemini',
    matches: (h) => h.includes('gemini.google.com'),
    getComposer: () => queryFirst(['rich-textarea .ql-editor', '.ql-editor[contenteditable="true"]']),
    getSendButton: () =>
      queryFirst(['button[aria-label*="Send" i]', 'button.send-button', '.send-button-container button']),
  },
  {
    name: 'DeepSeek',
    matches: (h) => h.includes('deepseek.com'),
    getComposer: () => queryFirst(['#chat-input', 'textarea']),
    getSendButton: () => queryFirst(['div[role="button"][aria-disabled]', 'button[type="submit"]']),
  },
  {
    // Local demo pages (test harness) — any plain textarea + submit button
    name: 'Local Testing Env',
    matches: (h) => h === 'localhost' || h === '127.0.0.1',
    getComposer: () => queryFirst(['textarea', 'div[contenteditable="true"]', 'input[type="text"]']),
    getSendButton: () =>
      queryFirst(['button[type="submit"]', 'button[aria-label*="Send" i]', 'form button']),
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
