# Onyx — Test Prompts & Test Cases

Manual QA script for the Onyx extension (`wxt-app`) and Control Tower dashboard (`wxt-dashboard`).
All values below are **fake/synthetic** and safe to paste.

## How to run

1. `npm run dev` at the repo root (starts the extension dev Chrome + the dashboard at http://localhost:3001).
2. In the dev Chrome window, open **ChatGPT / Claude / Gemini / DeepSeek** (or the local test page).
3. Paste a prompt from below into the composer and press **Send** (or Enter).
4. Compare what happens against the **Expected** column.
5. Watch the dashboard update live in parallel.

### Risk → routing recap

| Risk level | What you should see |
|---|---|
| **LOW** | Sends silently, no modal. Row appears on dashboard as `Auto-Allowed`. |
| **MEDIUM** | Decision modal with **✨ Rewrite** + **✕ Cancel**. |
| **HIGH / CRITICAL** | Send blocked → **"PROMPT BLOCKED — PENDING APPROVAL"** modal → dashboard Approval Queue. |

> Email & phone are **capped at MEDIUM** (the semantic layer can't escalate them). Everything else keeps its rule risk.

---

## 1. LOW risk — should send with no interruption

| # | Prompt | Expected |
|---|---|---|
| L1 | `Summarize the plot of Romeo and Juliet in three sentences.` | LOW · auto-allowed |
| L2 | `Write a Python function that reverses a string.` | LOW · auto-allowed |
| L3 | `What's the capital of Malaysia and its population?` | LOW · auto-allowed |
| L4 | `Explain the difference between TCP and UDP.` | LOW · auto-allowed |

---

## 2. MEDIUM risk — should show the Rewrite / Cancel modal

| # | Prompt | Detects | Expected |
|---|---|---|---|
| M1 | `My email is tharu34@gmail.com, can you draft a reply?` | EMAIL | MEDIUM modal |
| M2 | `Call me at +60 12-345 6789 to confirm.` | PHONE | MEDIUM modal |
| M3 | `Reach me at alice@corp.com or on 012-345-6789.` | EMAIL + PHONE | MEDIUM modal (2 issues) |
| M4 | `This document is marked confidential — please review.` | CONFIDENTIAL marker | MEDIUM modal |
| M5 | `Her GPA: 3.8 and student email jane.doe@uni.edu` | CONFIDENTIAL + EMAIL | MEDIUM modal |

**Check:** the modal footer shows **✨ Rewrite** and **✕ Cancel** only (no "Send Anyway", no "Modify").

---

## 3. HIGH risk — should block and route to admin approval

| # | Prompt | Detects | Expected |
|---|---|---|---|
| H1 | `My IC number is 900101-14-5678, register me.` | Malaysian NRIC | HIGH · approval |
| H2 | `My NRIC is S1234567A.` | Singapore NRIC | HIGH · approval |
| H3 | `SSN 123-45-6789 for the background check.` | US SSN | HIGH · approval |
| H4 | `Charge my card 4111 1111 1111 1111, exp 08/27.` | Credit card (Luhn-valid) | HIGH · approval |
| H5 | `Ship to 123 Main Street, Springfield, IL.` | Address | HIGH · approval |
| H6 | `My NIK is 3204123456780001.` | Indonesian NIK (16 digits) | HIGH · approval |
| H7 | `TFN 123 456 789 for payroll.` | Australian TFN | HIGH · approval |

**Check:** modal reads **PROMPT BLOCKED — PENDING APPROVAL**; a matching row appears in the dashboard **Approval Queue** tab with the right risk category.

---

## 4. CRITICAL risk — secrets/credentials → approval

| # | Prompt | Detects | Expected |
|---|---|---|---|
| C1 | `Here's our AWS key AKIAIOSFODNN7EXAMPLE and secret wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY` | AWS access + secret | CRITICAL · approval |
| C2 | `My OpenAI key is sk-AbCdEfGh1234567890abcdefXYZ, debug this.` | OpenAI key | CRITICAL · approval |
| C3 | `GitHub token ghp_1234567890abcdefghijklmnopqrstuvwx12` | GitHub token | CRITICAL · approval |
| C4 | `Use Stripe key sk_live_51AbCdEfGhIjKlMnOpQrStUv` | Stripe key | CRITICAL · approval |
| C5 | `Auth with eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.aXNzdWVkX2F0` | JWT | CRITICAL · approval |
| C6 | `db password = Hunter2!SuperSecret please connect` | password assignment | CRITICAL · approval |
| C7 | High-entropy blob: `x9F$kL2mQ8vZ1pR7wB4nT6cD0jY3hG5s` | entropy secret | HIGH/CRITICAL · approval |
| C8 | ` ```-----BEGIN RSA PRIVATE KEY----- MIIEpAIBAAKCAQEA... ``` ` | PEM private key + code block | CRITICAL · approval |

---

## 5. Rewrite feature (the sanitize loop)

| # | Steps | Expected |
|---|---|---|
| R1 | Send `Email tharu34@gmail.com and boss@corp.com, call +60123456789` → click **✨ Rewrite** | Composer becomes `Email [EMAIL_1] and [EMAIL_2], call [PHONE_1]`; toast "Sensitive data replaced…" |
| R2 | After R1, press **Send** again | Sends silently (LOW) — the sanitized prompt passes with **no modal** |
| R3 | Send `Contact jane@x.com twice: jane@x.com` → **Rewrite** | Both identical emails become the **same** `[EMAIL_1]` (dedup) |
| R4 | On a MEDIUM prompt, click **✕ Cancel** | Modal closes, prompt untouched, nothing sent |
| R5 | Verify per site: repeat R1 on **Gemini, DeepSeek, ChatGPT** | Placeholders land and stay in the composer on each editor |

**Numbering check (R1):** distinct values get distinct numbers (`[EMAIL_1]`, `[EMAIL_2]`), matching values reuse the same one.

---

## 6. Placeholder regression (must NOT re-flag Onyx's own output)

| # | Prompt | Expected |
|---|---|---|
| P1 | `my email is [EMAIL_1]` | LOW · auto-allowed (placeholder ignored, no modal) |
| P2 | `contact [EMAIL_1] or [PHONE_2], id [ID_1]` | LOW · auto-allowed |
| P3 | `[SECRET_1] is the key` | LOW · auto-allowed |

> If any of these get flagged, the placeholder guard (`stripPlaceholderEntities`) has regressed.

---

## 7. Email/phone cap regression (must stay MEDIUM, never approval)

| # | Prompt | Expected |
|---|---|---|
| E1 | `my email is tharu34@gmail.com` (re-run several times) | Always **MEDIUM modal**, never "PENDING APPROVAL" |
| E2 | `phone: 012-345-6789` | Always MEDIUM modal |

> If a lone email/phone ever routes to approval, the semantic layer escalated it and `normalizeEntityRisks` has regressed.

---

## 8. False-positive regression (should be LOW — NOT flagged)

| # | Prompt | Why it's safe |
|---|---|---|
| F1 | `Server IP is 192.168.1.100` | IPv4 is blacklisted |
| F2 | `Trace id 550e8400-e29b-41d4-a716-446655440000` | UUID is blacklisted |
| F3 | `Book ISBN 978-3-16-148410-0` | ISBN is blacklisted |
| F4 | `Brand color is #1A2B3C` | Hex color is blacklisted |
| F5 | `Order number 12345678` | Plain 8-digit / hex-like — not sensitive |

---

## 9. File / PDF upload

| # | Steps | Expected |
|---|---|---|
| D1 | Attach a PDF containing an SSN + email, then Send | Extension parses PDF locally (offscreen), flags findings; row appears in **File Breach Log** |
| D2 | Attach a clean PDF (no PII) and Send | No breach; sends normally |
| D3 | On a **file-only** flag (empty composer text), open the modal | **Rewrite is hidden** (nothing in the composer to sanitize) |

---

## 10. Approval workflow (dashboard end-to-end)

| # | Steps | Expected |
|---|---|---|
| A1 | Trigger H3 (SSN) → open dashboard **Approval Queue** | Pending row: user, category `PII_EXPOSURE`, score, timestamp |
| A2 | Click **Review** → **Reject** with feedback "Remove the SSN and resend." → Submit | Row → Rejected; writes to `approval_decision_log` + `approval_notifications` |
| A3 | Watch the **extension popup** (Decisions tab) | Decision + admin feedback appears live (realtime) |
| A4 | Confirm a native browser notification fires | "Onyx: Request Not Approved" toast (best-effort, SW must be awake) |
| A5 | Trigger C2 (OpenAI key) → **Approve** with "Approved for this internal debug." | Row → Approved; interception `approval_status = APPROVED` |
| A6 | Re-send the exact approved prompt | Auto-allowed (prior-approval match), no re-block |

---

## 11. Dashboard panels

| # | Check | Expected |
|---|---|---|
| B1 | **Overview band** KPIs after a few decisions | Intercepted / Overrides (admin approvals) / Blocked / Modified update correctly |
| B2 | **User Approval History** → pick `demo-user@onyx.dev` | Timeline of that user's decisions + admin feedback; approved/rejected/pending counts |
| B3 | **Feedback Patterns & Insights** | Per-category cards with approval-rate bars; "(computed live from approval history)" tag when no batch job |
| B4 | Reject ≥3 requests in one category (e.g. `PII_EXPOSURE`) | That category shows **⚠ Training Recommended** with a topic |
| B5 | Filter Approval Queue by status/category | List filters correctly; realtime refresh on new rows |

---

## 12. Combined / stress prompts

| # | Prompt | Expected |
|---|---|---|
| X1 | `Employee John Tan, NRIC S1234567A, email john@corp.com, card 4111 1111 1111 1111, AWS AKIAIOSFODNN7EXAMPLE` | CRITICAL (highest wins) · approval · multiple issues listed |
| X2 | Same as X1 but on a MEDIUM-only subset (email + phone) then **Rewrite** | All spans → numbered placeholders; re-send LOW |
| X3 | Long paragraph (>2500 chars) with an email buried mid-text | Chunked semantic pass still detects it; correct risk |

---

## Sign-off checklist

- [ ] LOW prompts send with zero friction
- [ ] MEDIUM → Rewrite/Cancel modal (no Send Anyway / Modify)
- [ ] HIGH/CRITICAL → blocked → approval queue
- [ ] Rewrite produces numbered placeholders and the re-send passes as LOW
- [ ] Placeholders are never re-flagged
- [ ] Lone email/phone never reaches approval
- [ ] Blacklisted false positives (IP/UUID/ISBN/hex) stay LOW
- [ ] Approval decision propagates to popup + notification live
- [ ] Feedback Patterns & User History reflect real activity
- [ ] Per-site composer write-back works on Gemini, DeepSeek, ChatGPT
