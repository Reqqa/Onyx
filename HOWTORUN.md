# Onyx Workspace

Onyx is a dual-environment AI governance platform consisting of a browser extension (`wxt-app`) and a Next.js administrative dashboard (`wxt-dashboard`).

## Prerequisites

- **Node.js**: v18.0.0 or higher.
- **npm**: v9.0.0 or higher.
- A **Supabase** project (free tier is fine).

## Getting Started

### 1. Installation

This is an npm workspaces monorepo — a single install at the root covers all three packages:

```bash
npm install
```

### 2. Database setup (one-time)

Open your Supabase project → **SQL Editor**, paste the contents of [`supabase_setup.sql`](./supabase_setup.sql), and run it. This creates the `prompt_interceptions` table (decision audit trail) with permissive anon policies and realtime enabled. The `privacy_breaches` table from the original setup is still used for the passive PDF audit log.

### 3. Environment variables

- `wxt-app/.env`
  ```
  WXT_SUPABASE_URL=https://your-project.supabase.co
  WXT_SUPABASE_ANON_KEY=your-anon-key
  ```
- `wxt-dashboard/.env.local`
  ```
  NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
  NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
  ```

### 4. Run everything

```bash
npm run dev
```

This starts both apps concurrently:
- **Extension** (WXT dev server + Chrome with the extension loaded) — http://localhost:3000
- **Dashboard** (Next.js Control Tower) — http://localhost:3001

## How the Real-Time Interception Works

1. **Intercept**: On ChatGPT / Claude / Gemini / DeepSeek, the extension captures the send action (button click or Enter) *before* the prompt leaves the browser.
2. **Analyze on-device**: The prompt text — plus any PDF attached earlier on the page — is classified locally (regex rules + Gemini Nano semantic analysis). Nothing is sent to a cloud analysis service.
3. **Decide**: If risk is MEDIUM or above, a modal lists every issue with severity and a fix suggestion. The user chooses **Send Anyway**, **Modify**, or **Cancel**. LOW-risk prompts are auto-allowed with zero friction.
4. **Audit**: Every interception is logged to Supabase *before* the user decides, and the decision is appended afterward — an immutable trail. The dashboard shows live compliance stats (overrides, blocks, modifications, compliance rate).

### Demo script

1. Start `npm run dev` and open the dashboard at http://localhost:3001.
2. In the dev Chrome window, go to ChatGPT (or Claude).
3. Paste a risky prompt, e.g. `Summarize this: my email is alice@corp.com, SSN 123-45-6789, password=Hunter2!` and press Enter.
4. The Onyx modal appears listing the detected issues. Pick a decision.
5. Watch the interception + decision appear live on the dashboard, and the compliance stats update.

### Setting the demo user identity

The audit log attributes decisions to a user ID stored in extension sync storage (default `demo-user@onyx.dev`). To change it, run this in the extension's service-worker console:

```js
chrome.storage.sync.set({ onyx_user_id: 'alice@company.com' })
```
