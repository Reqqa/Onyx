// utils/decisionModal.ts
// Shadow-DOM decision modal shown when Onyx intercepts a risky prompt.
// Resolves with the user's choice so the content script can proceed.

export type UserDecision = 'send_anyway' | 'modify' | 'cancel';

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
  .onyx-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(2px);
    z-index: 2147483647;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  }
  .onyx-modal {
    background: #11141a;
    color: #f3f4f6;
    border: 1px solid #262b36;
    border-radius: 12px;
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.7);
    width: min(560px, calc(100vw - 48px));
    max-height: 80vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    animation: onyx-pop 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  }
  @keyframes onyx-pop {
    from { transform: scale(0.96) translateY(8px); opacity: 0; }
    to { transform: scale(1) translateY(0); opacity: 1; }
  }
  .onyx-modal-header {
    padding: 18px 22px 14px;
    border-bottom: 1px solid #1f242e;
  }
  .onyx-modal-title {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.4px;
    text-transform: uppercase;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .onyx-modal-title.critical { color: #f87171; }
  .onyx-modal-title.high { color: #fb923c; }
  .onyx-modal-title.medium { color: #facc15; }
  .onyx-modal-sub {
    margin-top: 4px;
    font-size: 12px;
    color: #9ca3af;
  }
  .onyx-modal-body {
    padding: 16px 22px;
    overflow-y: auto;
    flex: 1;
  }
  .onyx-issue {
    border-left: 4px solid #6b7280;
    background: #171b23;
    border-radius: 6px;
    padding: 10px 14px;
    margin-bottom: 10px;
  }
  .onyx-issue.critical { border-left-color: #ef4444; background: rgba(239, 68, 68, 0.08); }
  .onyx-issue.high { border-left-color: #f97316; background: rgba(249, 115, 22, 0.08); }
  .onyx-issue.medium { border-left-color: #eab308; background: rgba(234, 179, 8, 0.07); }
  .onyx-issue.low { border-left-color: #10b981; background: rgba(16, 185, 129, 0.07); }
  .onyx-issue-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
  }
  .onyx-issue-type {
    font-size: 13px;
    font-weight: 600;
    color: #e5e7eb;
  }
  .onyx-badge {
    font-size: 10px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    letter-spacing: 0.5px;
  }
  .onyx-badge.critical { background: rgba(239, 68, 68, 0.18); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.4); }
  .onyx-badge.high { background: rgba(249, 115, 22, 0.18); color: #fdba74; border: 1px solid rgba(249, 115, 22, 0.4); }
  .onyx-badge.medium { background: rgba(234, 179, 8, 0.15); color: #fde047; border: 1px solid rgba(234, 179, 8, 0.35); }
  .onyx-badge.low { background: rgba(16, 185, 129, 0.15); color: #6ee7b7; border: 1px solid rgba(16, 185, 129, 0.35); }
  .onyx-issue-detected {
    font-size: 12px;
    color: #cbd5e1;
    word-break: break-word;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    background: rgba(0, 0, 0, 0.25);
    border-radius: 4px;
    padding: 4px 8px;
    margin: 6px 0;
  }
  .onyx-issue-rec {
    font-size: 12px;
    color: #93c5fd;
  }
  .onyx-issue-file {
    font-size: 11px;
    color: #a5b4fc;
    margin-top: 4px;
  }
  .onyx-modal-footer {
    padding: 14px 22px 18px;
    border-top: 1px solid #1f242e;
  }
  .onyx-btn-row {
    display: flex;
    gap: 10px;
  }
  .onyx-btn {
    flex: 1;
    padding: 11px 8px;
    border: none;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    transition: filter 0.15s ease, transform 0.1s ease;
    color: #fff;
  }
  .onyx-btn:hover { filter: brightness(1.15); }
  .onyx-btn:active { transform: scale(0.98); }
  .onyx-btn-send { background: #b91c1c; }
  .onyx-btn-modify { background: #b45309; }
  .onyx-btn-cancel { background: #374151; }
  .onyx-footnote {
    margin-top: 10px;
    font-size: 11px;
    color: #6b7280;
    text-align: center;
  }
  .onyx-spinner-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    padding: 36px 0;
  }
  .onyx-spinner {
    width: 28px;
    height: 28px;
    border: 3px solid #1f2937;
    border-top-color: #3b82f6;
    border-radius: 50%;
    animation: onyx-spin 0.8s linear infinite;
  }
  @keyframes onyx-spin { to { transform: rotate(360deg); } }
  .onyx-analyzing-text {
    font-size: 13px;
    color: #9ca3af;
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
  /** Swap the loading state for the analysis results and wait for the user. */
  showResults: (riskLevel: string, issues: ModalIssue[]) => Promise<UserDecision>;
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

  const showResults = (riskLevel: string, issues: ModalIssue[]): Promise<UserDecision> => {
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
            <button class="onyx-btn onyx-btn-send"> Send Anyway</button>
            <button class="onyx-btn onyx-btn-modify"> Modify</button>
            <button class="onyx-btn onyx-btn-cancel">❌ Cancel</button>
          </div>
          <div class="onyx-footnote">ℹ️ Your decision will be logged for compliance audit</div>
        </div>
      `;

      const finish = (decision: UserDecision) => {
        dismiss();
        resolve(decision);
      };

      modal.querySelector('.onyx-btn-send')!.addEventListener('click', () => finish('send_anyway'));
      modal.querySelector('.onyx-btn-modify')!.addEventListener('click', () => finish('modify'));
      modal.querySelector('.onyx-btn-cancel')!.addEventListener('click', () => finish('cancel'));

      const onKeydown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          document.removeEventListener('keydown', onKeydown, true);
          finish('modify');
        }
      };
      document.addEventListener('keydown', onKeydown, true);
    });
  };

  return { showResults, setProgress, dismiss };
}
