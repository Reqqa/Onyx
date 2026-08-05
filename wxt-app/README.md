# Onyx Extension (`wxt-app`)

Onyx is a real-time, **on-device** Data Loss Prevention (DLP) browser extension for enterprise generative AI. It sits inside the browser tab and intercepts prompts and file uploads *before* they leave the machine — detecting PII, credentials, financial data, and source code with a three-tier local engine, then enforcing a **zero-bypass, human-in-the-loop** governance flow. No raw content is ever sent to a cloud scanning service.

Built with the [WXT](https://wxt.dev) framework, React 19, TypeScript, and Manifest V3.

## Problem Statement

Employees adopt generative AI tools (ChatGPT, Gemini, Claude, DeepSeek) faster than organisations can govern them, often pasting sensitive data into them with no oversight. Outright bans don't work — they push usage further out of sight. Onyx closes the "shadow AI" governance gap by putting detection and control at the exact moment and place a leak happens: inside the browser, independent of which AI tool is in use.

## How It Works

Onyx enforces a strict **no-bypass** model — there is no "Send Anyway".

1. **Intercept** ([`entrypoints/content.ts`](entrypoints/content.ts)) — captures the send action (Send button or Enter) on supported AI hostnames before the network request fires. PDF attachments are captured via `drop`/`change` listeners.
2. **Classify on-device** ([`utils/classifier.ts`](utils/classifier.ts) + [`entrypoints/background.ts`](entrypoints/background.ts)) — a three-tier engine:
   - **Deterministic layer** — regex for 9 national-ID formats, emails, phones, addresses; Luhn-validated credit cards; API-key/JWT/PEM/secret patterns.
   - **Entropy layer** — Shannon entropy (threshold 4.5, min length 20) to catch unstructured secrets no named rule recognises.
   - **Semantic layer** — Chrome's on-device Gemini Nano (Prompt API) reasons over whatever the first two layers left uncovered.
   PDFs are parsed locally in a Manifest V3 **offscreen document** (`pdf.js` can't run in a service worker).
3. **Categorise** — each result gets a `riskCategory` (`CREDENTIAL_EXPOSURE`, `PII_EXPOSURE`, `DATA_SENSITIVITY`, `POLICY_VIOLATION`, …) and a plain-language `riskReason` for admin review.
4. **Route by risk** ([`utils/decisionModal.ts`](utils/decisionModal.ts)):
   - **LOW** → auto-allowed, zero friction.
   - **MEDIUM** → decision modal with **Modify** / **Cancel**.
   - **HIGH / CRITICAL** → send is **blocked** and the prompt is submitted to the admin approval queue; the employee sees a "pending review" modal.
5. **Track & get notified** ([`entrypoints/popup/App.tsx`](entrypoints/popup/App.tsx)) — the popup shows the user's Pending requests and admin Decisions in real time via a Supabase subscription. The background script fires a native browser notification when a decision lands.

## Key Files

| File | Responsibility |
|---|---|
| [`entrypoints/content.ts`](entrypoints/content.ts) | Send interception, file capture, decision modal orchestration |
| [`entrypoints/background.ts`](entrypoints/background.ts) | Classification pipeline, Gemini Nano session, Supabase writes, approval-request creation, decision notifications |
| [`entrypoints/popup/App.tsx`](entrypoints/popup/App.tsx) | Employee approval status (Pending / Decisions) |
| [`utils/classifier.ts`](utils/classifier.ts) | Three-tier detection engine, risk scoring, category derivation |
| [`utils/decisionModal.ts`](utils/decisionModal.ts) | Shadow-DOM modal (Modify / Cancel + pending-approval state) |
| [`utils/supabase.ts`](utils/supabase.ts) | Approval queue read + realtime subscription helpers |
| [`utils/feedbackEngine.ts`](utils/feedbackEngine.ts) | Rejection-pattern aggregation + targeted training suggestions |
| [`utils/offscreen.ts`](utils/offscreen.ts) / [`utils/pdfengine.ts`](utils/pdfengine.ts) | Local PDF parsing via offscreen document |

## Getting Started

From the monorepo root (`npm install` there covers this package):

```bash
npm run dev        # WXT dev server + Chrome with the extension loaded
```

### Environment variables (`wxt-app/.env`)

```
WXT_SUPABASE_URL=https://your-project.supabase.co
WXT_SUPABASE_ANON_KEY=your-anon-key
```

See the root [`HOWTORUN.md`](../HOWTORUN.md) for full setup, database provisioning, and the demo script.

### Setting the demo user identity

Decisions are attributed to a user ID in extension sync storage (default `demo-user@onyx.dev`). Change it from the service-worker console:

```js
chrome.storage.sync.set({ onyx_user_id: 'alice@company.com' })
```

## NIST AI RMF Fit

| Function | Where it shows up |
|---|---|
| **Govern** | Immutable audit trail + admin approval queue (accountability for every AI decision) |
| **Map** | Content-script interception establishes system boundaries across AI platforms |
| **Measure** | On-device three-tier detection quantifies and scores contextual risk offline |
| **Manage** | Human-in-the-loop: block → admin review → approve/reject with feedback |
