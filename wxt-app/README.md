# Onyx
A lightweight proxy/browser extension that sits between employees and any AI tool. It intercepts prompts in real-time, uses a small local LLM to detect sensitive data (PII, source code, financials), and redacts/masks it on the fly instead of blocking , then un-masks the AI's response. Employee still gets their answer; company data never leaves.

## Problem Statement

Employees are adopting generative AI tools (ChatGPT, Gemini, Jasper, etc.) faster than organisations can govern them. Nearly half of employees use AI tools their employer hasn't approved, often pasting sensitive data into them with no oversight. Banning these tools doesn't work — it just pushes usage further out of sight. Breaches involving AI tools now cost more than conventional breaches, largely because companies have zero visibility into what data entered which AI tool, and approval processes are too slow (months) to keep up with employee demand (instant).

There is no system today that lets employees keep using AI freely **and** lets employers see, control, and audit that usage — without spying on individuals or blocking productivity.

## Objective

Build an MVP that closes the "shadow AI" governance gap by:
1. Masking sensitive data in real time before it reaches any AI tool (no behavior change required from employees)
2. Detecting and visualising unapproved ("shadow") AI usage across departments, without inspecting individual prompts
3. Cutting AI tool approval time from months to minutes using automated policy analysis
4. Mapping directly to the NIST AI Risk Management Framework (Govern, Map, Measure, Manage) — the backbone increasingly required under regulations like the EU AI Act

---

## The Idea: "AI Control Tower"

One product, two faces:

- **Employee face — the invisible firewall:** runs locally, masks sensitive data in prompts (`John Tan, S1234567A` → `[NAME_1], [ID_1]`), forwards the masked prompt, un-masks the AI's reply. Employee workflow doesn't change.
- **Employer face — the control tower dashboard:** shadow AI radar (aggregate patterns, not individual prompts), instant tool approval engine, and a full audit log for internal/external compliance.

**Signature demo:** "Beat the Firewall" — judges get a sandbox account and try to smuggle fake sensitive data past the system live, with a real-time attacks-blocked scoreboard.

---

## Components

### 1. Frontend

**Employee side**
- Browser extension / lightweight desktop overlay
- Visual indicator when text is being masked (builds trust — nothing hidden)
- One-click "wrongly masked" override (2-second unmask + logs the correction for retraining)

**Employer side (Dashboard)**
- Shadow AI Radar view — usage heatmap by department, not by individual
- Tool Approval Portal — paste a tool's URL, get a risk score + conditions in minutes
- Audit Log viewer — searchable record for compliance/regulator review
- "Attacks Blocked" scoreboard (demo mode for judges)

### 2. Backend

- Local/on-prem gateway or proxy that intercepts outgoing prompts before they reach any external AI API
- Masking engine service (calls the NER model, applies regex rules for structured IDs like NRIC/credit cards)
- Un-masking service (restores real values into the AI's response before showing the employee)
- Audit logging service — stores masked-item counts, timestamps, tool used, department (never raw sensitive data)
- Approval workflow API — stores tool risk scores, approval status, usage conditions
- Simulated network traffic module (for radar demo, since real network sniffing is out of hackathon scope)

### 3. AI Component

- **Masking/detection:** small local NER model (e.g., Microsoft Presidio or similar open-source) + regex for structured data — CPU-only, no GPU required, free to run, works on any laptop
- **Tool approval scoring:** LLM call (used sparingly — only when a *new* tool is submitted for approval) reads the tool's public privacy policy/ToS and scores it against a checklist (data retention, training on user data, storage location)
- **Radar pattern detection:** rule-based/lightweight ML on simulated traffic metadata to flag unusual AI-tool usage patterns per department

**Why this split matters:** the LLM is only used rarely (policy reading), so cost stays near zero — the expensive, privacy-sensitive part (masking) never touches an LLM or leaves the device.

---

## NIST AI RMF Fit

| Function | Meaning | Where it shows up in this product |
|---|---|---|
| **Govern** | Policies & accountability | Approval engine + audit log — clear ownership of every AI decision |
| **Map** | Understand context & risk | Shadow AI radar + data classification |
| **Measure** | Track effectiveness | Dashboard metrics: masking accuracy, false-positive rate, attacks blocked |
| **Manage** | Mitigate risk in real time | The firewall itself — masking + override loop |

---

## Roadmap

### Hackathon build (short-term)
1. **Setup:** repo, sandbox environment, fake company dataset (names, NRICs, amounts) for testing
2. **Core masking engine:** integrate NER model + regex, test detection accuracy, build override mechanism
3. **Gateway/interception layer:** route a prompt through mask → send to real LLM API → un-mask response
4. **Employer dashboard:** radar (simulated data), approval portal (LLM-scored), audit log view
5. **Demo mode:** "Beat the Firewall" scoreboard + scripted attack attempts for rehearsal
6. **Q&A prep:** rehearse the 5 hard questions (bypass risk, trust/local processing, false positives, "so what" vs. existing DLP tools, live-failure recovery line)

### Post-hackathon / production path
- Expand detection beyond structured PII to contextual/semantic leaks (e.g., strategy documents, source code)
- Enterprise SSO + role-based access for the dashboard
- Real network-level deployment option for company-wide enforcement (not just per-device)
- Formal compliance reporting exports (EU AI Act / audit-ready formats)
- Continuous learning loop from override corrections to improve detection accuracy over time

---

## Q&A Armor (quick reference)

- **Bypass risk:** "Defense in depth, not a perfect wall — network-level deployment + radar detection + a frictionless approved path so most people don't bother bypassing."
- **Trust/local processing:** "Detection runs on-device — we never see the secrets we protect. Only masked text and anonymous counts leave."
- **False positives:** "No detector is 100%. That's why there's a 2-second override, logged for audit and used to retrain the model."
- **"So what" vs. existing DLP tools:** "They protect documents at rest. We protect the prompt in flight, and we close the loop from detection to instant approval to enforcement in one system."
- **Live demo failure:** "Great catch — that's exactly why everything still lands in the audit log for review. Adding your pattern takes one rule — want to see?"
