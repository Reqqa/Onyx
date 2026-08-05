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

Open your Supabase project → **SQL Editor**, paste the contents of [`supabase_setup.sql`](./supabase_setup.sql), and run it. The script is idempotent (safe to re-run) and creates all six tables Onyx uses, enables Realtime on them, and applies permissive anon RLS policies for the demo:

| Table | Purpose |
|---|---|
| `prompt_interceptions` | Every intercepted prompt + its risk classification and decision (audit trail) |
| `privacy_breaches` | Passive PDF/file breach audit log |
| `approval_requests` | Admin approval queue for HIGH/CRITICAL prompts |
| `approval_decision_log` | Immutable record of every admin approve/reject decision |
| `approval_notifications` | Per-user notifications when a decision is made |
| `feedback_patterns` | Aggregated rejection trends + training recommendations |

> If you previously created only `prompt_interceptions` and `privacy_breaches`, re-running the script adds the new approval-workflow columns and tables in place — no data loss.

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

Onyx enforces a **zero-bypass, human-in-the-loop** model. There is no "Send Anyway" — high-risk prompts cannot be sent without an admin's approval.

1. **Intercept**: On ChatGPT / Claude / Gemini / DeepSeek, the extension captures the send action (button click or Enter) *before* the prompt leaves the browser.
2. **Analyze on-device**: The prompt text — plus any PDF attached earlier on the page — is classified locally (regex + Luhn + Shannon entropy + Gemini Nano semantic analysis). Nothing is sent to a cloud analysis service. The classifier also assigns a **risk category** (e.g. `CREDENTIAL_EXPOSURE`, `PII_EXPOSURE`) and a plain-language **risk reason**.
3. **Route by risk**:
   - **LOW** → auto-allowed, zero friction.
   - **MEDIUM** → decision modal with **Modify** / **Cancel** (no bypass).
   - **HIGH / CRITICAL** → the send is blocked and the prompt is submitted to the **admin approval queue**. The employee sees a "pending review" modal and can track status in the extension popup.
4. **Admin review**: In the dashboard's **Approval Queue** tab, an admin reviews each request, then **Approves** or **Rejects** it with required feedback (and optional internal reasoning). The decision is written to `approval_requests`, logged immutably in `approval_decision_log`, mirrored onto the interception, and queued as a notification.
5. **Notify**: The employee is notified in real time — a native browser notification from the extension and a live update in the popup (Pending / Decisions tabs). If approved, re-sending the same prompt is auto-allowed.
6. **Learn**: The **Feedback Patterns & Insights** panel aggregates rejection trends per risk category and flags users/teams who would benefit from targeted training.

### Demo script

1. Start `npm run dev` and open the dashboard at http://localhost:3001.
2. In the dev Chrome window, go to ChatGPT (or Claude).
3. Paste a CRITICAL prompt, e.g. `Here's our AWS key AKIAIOSFODNN7EXAMPLE and SSN 123-45-6789` and press Enter.
4. The Onyx modal shows **"Pending admin review"** — the prompt is blocked and queued.
5. On the dashboard, open the **Approval Queue** tab, click **Review**, and Approve or Reject with feedback.
6. Watch the decision propagate live: the extension popup updates, a browser notification fires, and the **User Approval History** + **Feedback Patterns** panels reflect the outcome.
7. Try a MEDIUM prompt (e.g. just an email + phone) to see the **Modify / Cancel** modal, and a LOW prompt to see it pass with zero friction.

### Setting the demo user identity

The audit log attributes decisions to a user ID stored in extension sync storage (default `demo-user@onyx.dev`). To change it, run this in the extension's service-worker console:

```js
chrome.storage.sync.set({ onyx_user_id: 'alice@company.com' })
```
