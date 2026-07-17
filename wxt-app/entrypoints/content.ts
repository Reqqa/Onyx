import { parsePdfFile } from '../utils/parser';
import { browser } from 'wxt/browser';
import {
  getActiveSiteAdapter,
  readComposerText,
  isEventInComposer,
  isSendButtonClick,
} from '../utils/sites';
import { openDecisionModal, ModalIssue, UserDecision } from '../utils/decisionModal';

export default defineContentScript({
  matches: ['<all_urls>'],

  async main(ctx) {
    console.log('Onyx Interceptor: Active 🛡️ (Real-Time Send Interception + Passive Audit)');

    // Findings from PDFs attached on this page, keyed by file name.
    // Merged into the send-time analysis so the modal warns about attachments too.
    const pendingAttachments = new Map<string, { total_breaches: number; breaches: any[] }>();

    // Helper for visual cadence between fast async actions
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

    // Dynamic Premium Shadow DOM Toast Controller
    function createOnyxNotification(fileName: string) {
      // Prevent duplicate toasts if one is already active
      const existingHost = document.getElementById('onyx-toast-container');
      if (existingHost) existingHost.remove();

      // 1. Create the host element container
      const host = document.createElement('div');
      host.id = 'onyx-toast-container';
      document.body.appendChild(host);

      // 2. Attach isolated Shadow Root
      const shadow = host.attachShadow({ mode: 'open' });

      // 3. Define styling scoped exclusively inside the Shadow DOM
      const style = document.createElement('style');
      style.textContent = `
        .onyx-toast {
          position: fixed;
          top: 24px;
          right: -400px;
          width: 360px;
          background: #11141a;
          border-left: 4px solid #3b82f6;
          border-radius: 8px;
          box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.4);
          color: #f3f4f6;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          padding: 16px;
          z-index: 2147483647;
          transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
          box-sizing: border-box;
          opacity: 0;
        }
        .onyx-toast.visible {
          right: 24px;
          opacity: 1;
        }
        .onyx-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 8px;
        }
        .onyx-title-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .onyx-icon {
          font-size: 18px;
        }
        .onyx-title {
          font-weight: 600;
          font-size: 14px;
          letter-spacing: 0.5px;
          text-transform: uppercase;
        }
        .onyx-close {
          background: transparent;
          border: none;
          color: #9ca3af;
          cursor: pointer;
          font-size: 16px;
          padding: 0;
          line-height: 1;
        }
        .onyx-close:hover { color: #f3f4f6; }
        .onyx-body {
          font-size: 13px;
          color: #9ca3af;
          line-height: 1.4;
        }
        .onyx-filename {
          color: #e5e7eb;
          font-weight: 500;
          word-break: break-all;
          margin-bottom: 6px;
        }
        .onyx-status-text {
          font-style: italic;
          color: #60a5fa;
        }
        .onyx-badge-list {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 10px;
        }
        .onyx-badge {
          background: rgba(239, 68, 68, 0.15);
          border: 1px solid rgba(239, 68, 68, 0.3);
          color: #fca5a5;
          font-size: 11px;
          font-weight: 600;
          padding: 2px 8px;
          border-radius: 4px;
        }
        /* Contextual Themes */
        .onyx-toast.PROCESSING { border-left-color: #3b82f6; }
        .onyx-toast.PROCESSING .onyx-title { color: #60a5fa; }
        .onyx-toast.WARNING { border-left-color: #ef4444; }
        .onyx-toast.WARNING .onyx-title { color: #f87171; }
        .onyx-toast.CLEAN { border-left-color: #10b981; }
        .onyx-toast.CLEAN .onyx-title { color: #34d399; }
        .onyx-toast.ERROR { border-left-color: #f59e0b; }
        .onyx-toast.ERROR .onyx-title { color: #fbbf24; }
      `;

      const toast = document.createElement('div');
      toast.className = 'onyx-toast PROCESSING';

      shadow.appendChild(style);
      shadow.appendChild(toast);

      requestAnimationFrame(() => {
        toast.classList.add('visible');
      });

      let dismissTimer: any = null;

      const dismissToast = () => {
        toast.classList.remove('visible');
        toast.addEventListener('transitionend', () => {
          host.remove();
        }, { once: true });
      };

      // Return control operations to dynamically alter the notification state
      return {
        update: (
          statusText: string,
          type: 'PROCESSING' | 'CLEAN' | 'WARNING' | 'ERROR',
          metrics?: { total_breaches: number; breaches: any[] }
        ) => {
          if (dismissTimer) clearTimeout(dismissTimer);

          toast.className = `onyx-toast ${type} visible`;

          let icon = '🛡️';
          let title = 'Onyx Audit';

          if (type === 'PROCESSING') {
            icon = '⚡';
            title = 'Onyx Monitoring';
          } else if (type === 'WARNING') {
            icon = '⚠️';
            title = 'Data Leak Logged';
          } else if (type === 'CLEAN') {
            icon = '✅';
            title = 'Security Passed';
          } else if (type === 'ERROR') {
            icon = '❌';
            title = 'Audit Exception';
          }

          let contentHtml = `<div class="onyx-filename">${fileName}</div>`;

          if (type === 'WARNING' && metrics) {
            const distinctTypes = Array.from(new Set(metrics.breaches.map(b => b.type)));
            const badgeElements = distinctTypes.map(t => `<span class="onyx-badge">${t}</span>`).join('');

            contentHtml += `
              <div style="font-weight: 600; color: #f87171; margin-bottom: 4px;">${statusText}</div>
              <div>Passive audit verified ${metrics.total_breaches} risk nodes. Transmitted to dashboard.</div>
              <div class="onyx-badge-list">${badgeElements}</div>
            `;
          } else if (type === 'PROCESSING') {
            contentHtml += `<div class="onyx-status-text">${statusText}</div>`;
          } else {
            contentHtml += `<div>${statusText}</div>`;
          }

          toast.innerHTML = `
            <div class="onyx-header">
              <div class="onyx-title-wrap">
                <span class="onyx-icon">${icon}</span>
                <span class="onyx-title">${title}</span>
              </div>
              <button class="onyx-close">&times;</button>
            </div>
            <div class="onyx-body">
              ${contentHtml}
            </div>
          `;

          const closeBtn = shadow.querySelector('.onyx-close');
          closeBtn?.addEventListener('click', dismissToast);

          if (type === 'CLEAN' || type === 'ERROR') {
            dismissTimer = setTimeout(dismissToast, 4000);
          }
        },
        dismiss: dismissToast
      };
    }

    // Centralised passive processor for files
    async function handleCapturedFiles(files: FileList | File[]) {
      for (const file of Array.from(files)) {
        if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
          console.log(`[Onyx Passive Audit] PDF Detected: ${file.name}`);

          // 1. Immediately inject and present the notification interface
          const notification = createOnyxNotification(file.name);
          notification.update('Analyzing local document structure...', 'PROCESSING');

          try {
            const rawText = await parsePdfFile(file);

            if (!rawText.trim()) {
              console.log('[Onyx] No readable text detected.');
              notification.update('Could not verify local document architecture.', 'ERROR');
              continue;
            }

            // 2. Transition State: "sending to ai worker"
            notification.update('sending to ai worker', 'PROCESSING');
            await sleep(650); // Visual breathing room to see states chain fluidly

            if (!browser.runtime?.id) {
              throw new Error('Extension context invalidated.');
            }

            // Transmit content payload to background service worker
            const response = await browser.runtime.sendMessage({
              type: 'PROCESS_PAYLOAD',
              text: rawText,
              fileName: file.name
            });

            // 3. Transition State: "streamlining data"
            notification.update('streamlining data', 'PROCESSING');
            await sleep(650);

            if (!response || !response.success || !response.payload) {
              console.error('[Onyx] Failed to audit data in background worker.', response?.error);
              notification.update(response?.error || 'Telemetry dispatch failed.', 'ERROR');
              return;
            }

            const dashboardPayload = response.payload;

            // Remember these findings so the send-time modal can warn about the attachment
            pendingAttachments.set(file.name, {
              total_breaches: dashboardPayload.total_breaches,
              breaches: dashboardPayload.breaches || [],
            });

            console.log('\n======================================================');
            console.log('🚨 Passive Telemetry Committed to Dashboard 🚨');
            console.log(JSON.stringify(dashboardPayload, null, 2));
            console.log('======================================================\n');

            // 4. Final State Evaluation: "PRIVACY BREACH LOGGED" vs Clean
            if (dashboardPayload.total_breaches > 0) {
              notification.update('PRIVACY BREACH LOGGED', 'WARNING', dashboardPayload);
            } else {
              notification.update('Document verified clean. No items flagged.', 'CLEAN');
            }

          } catch (err: any) {
            const isInvalidated = err.message?.includes('context invalidated') || !browser.runtime?.id;

            if (isInvalidated) {
              console.warn('[Onyx LifeCycle] Runtime channel severed due to reload.');
              notification.update('Extension updated. Please refresh to restore passive guarding.', 'ERROR');
              return;
            }

            console.error('[Onyx] Error during background passive trace:', err);
            notification.update('Telemetry submission execution failure.', 'ERROR');
          }
        }
      }
    }

    // ---------------------------------------------------------
    // EVENT LISTENERS (Passive Observation Mode)
    // ---------------------------------------------------------

    const onPageDrop = (e: DragEvent) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const hasPdf = Array.from(e.dataTransfer.files).some(
          f => f.type === 'application/pdf' || f.name.endsWith('.pdf')
        );

        if (hasPdf) {
          console.log('[Onyx Passive Trace] PDF Drop Observed.');
          // ALLOW native action to cascade (No preventDefault, No stopPropagation)
          handleCapturedFiles(e.dataTransfer.files);
        }
      }
    };

    const handleFileInputChange = (e: Event) => {
      const target = e.target as HTMLInputElement;

      if (target && target.type === 'file' && target.files && target.files.length > 0) {
        const hasPdf = Array.from(target.files).some(
          f => f.type === 'application/pdf' || f.name.endsWith('.pdf')
        );

        if (hasPdf) {
          console.log('[Onyx Passive Trace] File Input Mutation Observed.');
          // ALLOW native input management (No value clearing, No interception overrides)
          handleCapturedFiles(target.files);
        }
      }
    };

    // Attach passive listeners to the capturing phase
    document.addEventListener('drop', onPageDrop, true);
    document.addEventListener('change', handleFileInputChange, true);

    // ---------------------------------------------------------
    // REAL-TIME SEND INTERCEPTION (Active Governance Mode)
    // ---------------------------------------------------------
    // Blocks the send action on supported AI tools, analyzes the prompt
    // (plus any attached PDFs) on-device, and asks the user to decide
    // when risk is MEDIUM or above. Every decision is logged to Supabase.

    const adapter = getActiveSiteAdapter();
    let bypassNextSend = false; // set when Onyx itself re-triggers an approved send
    let interceptionInFlight = false;

    /** Re-trigger the original send after approval, without re-intercepting. */
    const triggerApprovedSend = () => {
      bypassNextSend = true;
      const button = adapter?.getSendButton();
      if (button) {
        button.click();
      } else {
        console.warn('[Onyx Intercept] Send button not found; user must press send again.');
        bypassNextSend = false;
      }
      // Safety: never leave the bypass latch stuck open
      setTimeout(() => { bypassNextSend = false; }, 1500);
    };

    const logDecision = async (recordId: string | null, action: UserDecision) => {
      if (!recordId) return;
      try {
        await browser.runtime.sendMessage({ type: 'LOG_DECISION', recordId, action });
      } catch (err) {
        console.error('[Onyx Intercept] Failed to log decision:', err);
      }
    };

    const runInterceptionFlow = async () => {
      if (!adapter) return;
      interceptionInFlight = true;

      const promptText = readComposerText(adapter);
      const fileFindings = Array.from(pendingAttachments.entries()).map(([fileName, data]) => ({
        fileName,
        breaches: data.breaches,
      }));

      const modal = openDecisionModal();

      try {
        const response = await browser.runtime.sendMessage({
          type: 'ANALYZE_PROMPT',
          text: promptText,
          fileFindings,
        });

        if (!response?.success) {
          console.error('[Onyx Intercept] Analysis failed; failing open.', response?.error);
          modal.dismiss();
          triggerApprovedSend();
          return;
        }

        const issues: ModalIssue[] = response.issues || [];
        const riskLevel: string = response.riskLevel || 'LOW';

        if (riskLevel === 'LOW' || issues.length === 0) {
          // Frictionless path: clean prompt sails through automatically
          console.log('[Onyx Intercept] Prompt clean (LOW risk). Auto-allowing send.');
          modal.dismiss();
          triggerApprovedSend();
          return;
        }

        const decision = await modal.showResults(riskLevel, issues);
        console.log(`[Onyx Intercept] User decision: ${decision}`);
        await logDecision(response.recordId, decision);

        if (decision === 'send_anyway') {
          pendingAttachments.clear();
          triggerApprovedSend();
        } else if (decision === 'modify') {
          adapter.getComposer()?.focus();
        } else {
          pendingAttachments.clear();
        }
      } catch (err) {
        console.error('[Onyx Intercept] Flow error; failing open to avoid data loss:', err);
        modal.dismiss();
        triggerApprovedSend();
      } finally {
        interceptionInFlight = false;
      }
    };

    const shouldIntercept = (): boolean => {
      if (!adapter || interceptionInFlight) return false;
      const promptText = readComposerText(adapter).trim();
      return promptText.length > 0 || pendingAttachments.size > 0;
    };

    const onSendClick = (e: MouseEvent) => {
      if (!adapter) return;
      if (bypassNextSend) {
        bypassNextSend = false;
        return;
      }
      if (!isSendButtonClick(adapter, e.target)) return;
      if (!shouldIntercept()) return;

      e.preventDefault();
      e.stopImmediatePropagation();
      console.log('[Onyx Intercept] Send button click intercepted.');
      runInterceptionFlow();
    };

    const onComposerKeydown = (e: KeyboardEvent) => {
      if (!adapter) return;
      if (bypassNextSend) return; // approved sends go via button click, keep Enter free
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      if (!isEventInComposer(adapter, e.target)) return;
      if (!shouldIntercept()) return;

      e.preventDefault();
      e.stopImmediatePropagation();
      console.log('[Onyx Intercept] Enter-to-send intercepted.');
      runInterceptionFlow();
    };

    if (adapter) {
      console.log(`[Onyx Intercept] Active governance enabled for: ${adapter.name}`);
      document.addEventListener('click', onSendClick, true);
      document.addEventListener('keydown', onComposerKeydown, true);
    }

    // ---------------------------------------------------------
    // LIFE-CYCLE LIFELINE (WXT Context Cleanup Engine)
    // ---------------------------------------------------------
    ctx.onInvalidated(() => {
      console.log('[Onyx LifeCycle] Cleaning active tracking links.');
      document.removeEventListener('drop', onPageDrop, true);
      document.removeEventListener('change', handleFileInputChange, true);
      if (adapter) {
        document.removeEventListener('click', onSendClick, true);
        document.removeEventListener('keydown', onComposerKeydown, true);
      }
      document.getElementById('onyx-decision-host')?.remove();
    });
  },
});
