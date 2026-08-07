// utils/decisionModal.ts
// Shadow-DOM decision modal shown when Onyx intercepts a risky prompt.
// Resolves with the user's choice so the content script can proceed.

export type UserDecision = 'modify' | 'cancel' | 'rewrite' | 'approval';

export interface ModalIssue {
  type: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  text: string;
  recommendation: string;
  file?: string;
}

const RISK_EMOJI: Record<string, string> = {
  CRITICAL: '🔴',
  HIGH: '🟠',
  MEDIUM: '🟡',
  LOW: '🟢',
};

const MODAL_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@1,600;1,700&family=Space+Mono:wght@400;700&display=swap');
  :host {
    --onyx-serif: 'Playfair Display', Georgia, 'Times New Roman', serif;
    --onyx-mono: 'Space Mono', ui-monospace, 'Courier New', monospace;
    --onyx-cream: #ebe8e0;
    --onyx-dim: #8f8a7e;
    --onyx-line: rgba(235, 232, 224, 0.14);
  }
  .onyx-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.72);
    backdrop-filter: blur(3px);
    z-index: 2147483647;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: var(--onyx-mono);
  }
  .onyx-modal {
    background: #101010;
    color: #ebe8e0;
    border: 1px solid var(--onyx-line);
    border-radius: 4px;
    box-shadow: 0 30px 60px -15px rgba(0, 0, 0, 0.8);
    width: min(560px, calc(100vw - 48px));
    max-height: 80vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    animation: onyx-pop 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes onyx-pop {
    from { transform: scale(0.97) translateY(8px); opacity: 0; }
    to { transform: scale(1) translateY(0); opacity: 1; }
  }
  .onyx-modal-header {
    padding: 20px 24px 16px;
    border-bottom: 1px solid var(--onyx-line);
  }
  .onyx-modal-title {
    font-family: var(--onyx-serif);
    font-style: italic;
    font-size: 22px;
    font-weight: 700;
    letter-spacing: 0.01em;
    text-transform: none;
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--onyx-cream);
  }
  .onyx-modal-title.critical { color: #d9705f; }
  .onyx-modal-title.high { color: #cf9a5f; }
  .onyx-modal-title.medium { color: #c9a24a; }
  .onyx-modal-sub {
    margin-top: 6px;
    font-family: var(--onyx-mono);
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--onyx-dim);
  }
  .onyx-modal-body {
    padding: 18px 24px;
    overflow-y: auto;
    flex: 1;
  }
  .onyx-issue {
    border-left: 2px solid var(--onyx-dim);
    background: #171716;
    border-radius: 3px;
    padding: 12px 15px;
    margin-bottom: 10px;
  }
  .onyx-issue.critical { border-left-color: #c96a5a; background: rgba(201, 106, 90, 0.07); }
  .onyx-issue.high { border-left-color: #c1974f; background: rgba(193, 151, 79, 0.07); }
  .onyx-issue.medium { border-left-color: #c9a24a; background: rgba(201, 162, 74, 0.06); }
  .onyx-issue.low { border-left-color: #7ba889; background: rgba(123, 168, 137, 0.06); }
  .onyx-issue-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
  }
  .onyx-issue-type {
    font-family: var(--onyx-mono);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--onyx-cream);
  }
  .onyx-badge {
    font-family: var(--onyx-mono);
    font-size: 9px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .onyx-badge.critical { background: rgba(201, 106, 90, 0.16); color: #d9705f; border: 1px solid rgba(201, 106, 90, 0.4); }
  .onyx-badge.high { background: rgba(193, 151, 79, 0.16); color: #cf9a5f; border: 1px solid rgba(193, 151, 79, 0.4); }
  .onyx-badge.medium { background: rgba(201, 162, 74, 0.14); color: #c9a24a; border: 1px solid rgba(201, 162, 74, 0.34); }
  .onyx-badge.low { background: rgba(123, 168, 137, 0.14); color: #7ba889; border: 1px solid rgba(123, 168, 137, 0.34); }
  .onyx-issue-detected {
    font-size: 12px;
    color: #d9d5cb;
    word-break: break-word;
    font-family: var(--onyx-mono);
    background: rgba(0, 0, 0, 0.35);
    border: 1px solid var(--onyx-line);
    border-radius: 2px;
    padding: 5px 9px;
    margin: 7px 0;
  }
  .onyx-issue-rec {
    font-family: var(--onyx-mono);
    font-size: 12px;
    line-height: 1.45;
    color: var(--onyx-dim);
  }
  .onyx-issue-file {
    font-family: var(--onyx-mono);
    font-size: 11px;
    color: #b7b2a6;
    margin-top: 4px;
  }
  .onyx-modal-footer {
    padding: 16px 24px 20px;
    border-top: 1px solid var(--onyx-line);
  }
  .onyx-btn-row {
    display: flex;
    gap: 10px;
  }
  .onyx-btn {
    flex: 1;
    padding: 12px 8px;
    border: 1px solid transparent;
    border-radius: 3px;
    font-family: var(--onyx-mono);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    cursor: pointer;
    transition: filter 0.15s ease, transform 0.1s ease, background 0.15s;
    color: #101010;
  }
  .onyx-btn:active { transform: scale(0.98); }
  .onyx-btn-rewrite { background: var(--onyx-cream); border-color: var(--onyx-cream); }
  .onyx-btn-rewrite:hover { filter: brightness(0.92); }
  .onyx-btn-approval { background: transparent; color: var(--onyx-cream); border-color: var(--onyx-line); }
  .onyx-btn-approval:hover { border-color: var(--onyx-cream); }
  .onyx-btn-cancel { background: transparent; color: var(--onyx-dim); border-color: var(--onyx-line); }
  .onyx-btn-cancel:hover { border-color: var(--onyx-cream); color: var(--onyx-cream); }
  .onyx-footnote {
    margin-top: 12px;
    font-family: var(--onyx-mono);
    font-size: 10px;
    letter-spacing: 0.04em;
    color: var(--onyx-dim);
    text-align: center;
    line-height: 1.5;
  }
  .onyx-spinner-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding: 40px 0;
  }
  .onyx-spinner {
    width: 26px;
    height: 26px;
    border: 2px solid rgba(235, 232, 224, 0.15);
    border-top-color: var(--onyx-cream);
    border-radius: 50%;
    animation: onyx-spin 0.8s linear infinite;
  }
  @keyframes onyx-spin { to { transform: rotate(360deg); } }
  .onyx-analyzing-text {
    font-family: var(--onyx-mono);
    font-size: 12px;
    letter-spacing: 0.04em;
    color: var(--onyx-dim);
    text-align: center;
    max-width: 320px;
  }
`;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface DecisionModalController {
  /**
   * Swap the loading state for the analysis results and wait for the user.
   * `canRewrite` controls whether the one-click Rewrite action is offered
   * (hidden when there's no composer text to sanitize, e.g. file-only risk).
   */
  showResults: (riskLevel: string, issues: ModalIssue[], canRewrite?: boolean) => Promise<UserDecision>;
  /** Show a blocking approval-submitted state (no user choices). */
  showApprovalPending: (riskReason: string) => void;
  /** Update the analyzing-state status line (driven by ONYX_PROGRESS events). */
  setProgress: (text: string) => void;
  /** Remove the modal (used when the prompt turns out to be clean). */
  dismiss: () => void;
}

/** Mount the modal in its analyzing state. */
export function openDecisionModal(): DecisionModalController {
  document.getElementById('onyx-decision-host')?.remove();

  const host = document.createElement('div');
  host.id = 'onyx-decision-host';
  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = MODAL_CSS;
  shadow.appendChild(style);

  const overlay = document.createElement('div');
  overlay.className = 'onyx-overlay';
  overlay.innerHTML = `
    <div class="onyx-modal">
      <div class="onyx-modal-body">
        <div class="onyx-spinner-wrap">
          <div class="onyx-spinner"></div>
          <div class="onyx-analyzing-text">🛡️ Onyx is analyzing your prompt before it leaves the browser…</div>
        </div>
      </div>
    </div>
  `;
  shadow.appendChild(overlay);

  const dismiss = () => host.remove();

  const setProgress = (text: string) => {
    const el = shadow.querySelector('.onyx-analyzing-text');
    if (el) el.textContent = text;
  };

  const showResults = (riskLevel: string, issues: ModalIssue[], canRewrite: boolean = true): Promise<UserDecision> => {
    return new Promise((resolve) => {
      const emoji = RISK_EMOJI[riskLevel] ?? '🟡';
      const issueHtml = issues
        .map((issue, idx) => {
          const sev = issue.severity.toLowerCase();
          return `
            <div class="onyx-issue ${sev}">
              <div class="onyx-issue-head">
                <span class="onyx-issue-type">Issue #${idx + 1}: ${escapeHtml(issue.type)}</span>
                <span class="onyx-badge ${sev}">${issue.severity}</span>
              </div>
              <div class="onyx-issue-detected">${escapeHtml(issue.text)}</div>
              <div class="onyx-issue-rec">Suggestion: ${escapeHtml(issue.recommendation)}</div>
              ${issue.file ? `<div class="onyx-issue-file">📎 From attachment: ${escapeHtml(issue.file)}</div>` : ''}
            </div>
          `;
        })
        .join('');

      const modal = shadow.querySelector('.onyx-modal')!;
      modal.innerHTML = `
        <div class="onyx-modal-header">
          <div class="onyx-modal-title ${riskLevel.toLowerCase()}">
            ${emoji} ${riskLevel} ISSUES DETECTED (${issues.length} FOUND)
          </div>
          <div class="onyx-modal-sub">Onyx intercepted this prompt before it reached the AI tool.</div>
        </div>
        <div class="onyx-modal-body">${issueHtml}</div>
        <div class="onyx-modal-footer">
          <div class="onyx-btn-row">
            ${canRewrite ? `<button class="onyx-btn onyx-btn-rewrite">✨ Rewrite</button>` : ''}
            <button class="onyx-btn onyx-btn-cancel">❌ Cancel</button>
            <button class="onyx-btn onyx-btn-approval">✓ Send for Approval</button>
          </div>
          ${canRewrite ? `<div class="onyx-footnote">✨ Rewrite swaps sensitive data for placeholders (e.g. [EMAIL_1]) — you review before sending. Cancel leaves your prompt untouched so you can edit it yourself.</div>` : ''}
          <div class="onyx-footnote">ℹ️ Your decision will be logged for compliance audit</div>

        </div>
      `;

      const finish = (decision: UserDecision) => {
        dismiss();
        resolve(decision);
      };

      modal.querySelector('.onyx-btn-rewrite')?.addEventListener('click', () => finish('rewrite'));
      modal.querySelector('.onyx-btn-approval')!.addEventListener('click', () => finish('approval'));
      modal.querySelector('.onyx-btn-cancel')!.addEventListener('click', () => finish('cancel'));


      const onKeydown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          document.removeEventListener('keydown', onKeydown, true);
          finish('cancel');
        }
      };
      document.addEventListener('keydown', onKeydown, true);
    });
  };

  const showApprovalPending = (riskReason: string) => {
    const modal = shadow.querySelector('.onyx-modal')!;
    modal.innerHTML = `
      <div class="onyx-modal-header">
        <div class="onyx-modal-title high">🔒 PROMPT BLOCKED — PENDING APPROVAL</div>
        <div class="onyx-modal-sub">This prompt has been submitted for admin review.</div>
      </div>
      <div class="onyx-modal-body">
        <div class="onyx-issue high" style="border-left-color:#c1974f;background:rgba(193,151,79,0.07)">
          <div class="onyx-issue-head">
            <span class="onyx-issue-type">Why was this flagged?</span>
          </div>
          <div class="onyx-issue-rec">${escapeHtml(riskReason)}</div>
        </div>
        <div class="onyx-issue medium" style="margin-top:12px">
          <div class="onyx-issue-rec">
            ⏳ Your request is in the approval queue. You will be notified once an admin reviews it.<br><br>
            Expected response time: <strong>within 24 hours</strong>.
          </div>
        </div>
      </div>
      <div class="onyx-modal-footer">
        <div class="onyx-btn-row">
          <button class="onyx-btn onyx-btn-cancel">Close</button>
        </div>
        <div class="onyx-footnote">ℹ️ Check the extension popup for approval status updates</div>
      </div>
    `;
    modal.querySelector('.onyx-btn-cancel')!.addEventListener('click', dismiss);
  };

  return { showResults, showApprovalPending, setProgress, dismiss };
}
