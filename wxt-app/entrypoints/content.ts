// REMOVE this line at the top:
// import { parsePdfFile } from '../utils/parser';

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
    console.log('Onyx Interceptor: Active  (Real-Time Send Interception + Passive Audit)');

    const currentFiles = new Map<string, File>();
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

    function createOnyxNotification(fileName: string) {
      const existingHost = document.getElementById('onyx-toast-container');
      if (existingHost) existingHost.remove();

      const host = document.createElement('div');
      host.id = 'onyx-toast-container';
      document.body.appendChild(host);

      const shadow = host.attachShadow({ mode: 'open' });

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
        .onyx-toast.visible { right: 24px; opacity: 1; }
        .onyx-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
        .onyx-title-wrap { display: flex; align-items: center; gap: 8px; }
        .onyx-icon { font-size: 18px; }
        .onyx-title { font-weight: 600; font-size: 14px; letter-spacing: 0.5px; text-transform: uppercase; }
        .onyx-close { background: transparent; border: none; color: #9ca3af; cursor: pointer; font-size: 16px; padding: 0; line-height: 1; }
        .onyx-close:hover { color: #f3f4f6; }
        .onyx-body { font-size: 13px; color: #9ca3af; line-height: 1.4; }
        .onyx-filename { color: #e5e7eb; font-weight: 500; word-break: break-all; margin-bottom: 6px; }
        .onyx-status-text { font-style: italic; color: #60a5fa; }
        .onyx-badge-list { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
        .onyx-badge { background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #fca5a5; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 4px; }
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
      requestAnimationFrame(() => { toast.classList.add('visible'); });

      let dismissTimer: any = null;
      const dismissToast = () => {
        toast.classList.remove('visible');
        toast.addEventListener('transitionend', () => { host.remove(); }, { once: true });
      };

      return {
        update: (
          statusText: string,
          type: 'PROCESSING' | 'CLEAN' | 'WARNING' | 'ERROR',
          metrics?: { total_breaches: number; breaches: any[] }
        ) => {
          if (dismissTimer) clearTimeout(dismissTimer);
          toast.className = `onyx-toast ${type} visible`;

          let icon = '0', title = 'Onyx Audit';
          if (type === 'PROCESSING') { icon = ''; title = 'Onyx Monitoring'; }
          else if (type === 'WARNING') { icon = ''; title = 'Data Leak Logged'; }
          else if (type === 'CLEAN') { icon = ''; title = 'Security Passed'; }
          else if (type === 'ERROR') { icon = '❌'; title = 'Audit Exception'; }

          let contentHtml = `<div class="onyx-filename">${fileName}</div>`;
          if (type === 'WARNING' && metrics) {
            const distinctTypes = Array.from(new Set(metrics.breaches.map(b => b.type)));
            const badgeElements = distinctTypes.map(t => `<span class="onyx-badge">${t}</span>`).join('');
            contentHtml += `
              <div style="font-weight: 600; color: #f87171; margin-bottom: 4px;">${statusText}</div>
              <div>Passive audit verified ${metrics.total_breaches} risk nodes. Transmitted to dashboard.</div>
              <div class="onyx-badge-list">${badgeElements}</div>`;
          } else if (type === 'PROCESSING') {
            contentHtml += `<div class="onyx-status-text">${statusText}</div>`;
          } else {
            contentHtml += `<div>${statusText}</div>`;
          }

          toast.innerHTML = `
            <div class="onyx-header">
              <div class="onyx-title-wrap"><span class="onyx-icon">${icon}</span><span class="onyx-title">${title}</span></div>
              <button class="onyx-close">&times;</button>
            </div>
            <div class="onyx-body">${contentHtml}</div>`;

          shadow.querySelector('.onyx-close')?.addEventListener('click', dismissToast);
          if (type === 'CLEAN' || type === 'ERROR') dismissTimer = setTimeout(dismissToast, 4000);
        },
        dismiss: dismissToast
      };
    }


    const onPageDrop = (e: DragEvent) => {
      console.log('[Onyx Debug] Drop event intercepted!'); // <-- Add this
      if (e.dataTransfer?.files) {
        console.log('[Onyx Debug] Files found:', e.dataTransfer.files.length); // <-- Add this
        Array.from(e.dataTransfer.files).forEach(f => {
          console.log('[Onyx Debug] File detected:', f.name, f.type);
          if (f.type === 'application/pdf' || f.name.endsWith('.pdf')) {
            currentFiles.set(f.name, f);
            console.log('[Onyx Debug] PDF added to map!');
          }
        });
      }
    };


    const handleFileInputChange = (e: Event) => {
      const target = e.target as HTMLInputElement;
      if (target?.files) {
        Array.from(target.files).forEach(f => {
          if (f.type === 'application/pdf' || f.name.endsWith('.pdf')) {
            currentFiles.set(f.name, f);
          }
        });
      }
    };

    document.addEventListener('drop', onPageDrop, true);
    document.addEventListener('change', handleFileInputChange, true);

    const adapter = getActiveSiteAdapter();
    let bypassNextSend = false;
    let interceptionInFlight = false;

    const triggerApprovedSend = async () => {
          bypassNextSend = true;
          const composer = adapter?.getComposer() as HTMLElement;
          const button = adapter?.getSendButton() as HTMLElement;

          if (composer) {
            // 1. Shift focus back to the chat box so Gemini knows we're active
            composer.focus();

            // 2. Fire a dummy input event to force the framework to update its internal state
            composer.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));

            // 3. Wait a tiny fraction of a second for Gemini's state to sync
            await new Promise(resolve => setTimeout(resolve, 50));
          }

          if (button) {
            console.log('[Onyx Debug] Dispatching PointerEvent click sequence');
            // Use PointerEvent instead of MouseEvent (Wiz framework prefers this)
            button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
            button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
            button.click();
          } else if (composer) {
            console.warn('[Onyx Intercept] Send button not found. Attempting Enter key fallback.');
            composer.dispatchEvent(new KeyboardEvent('keydown', {
              key: 'Enter',
              code: 'Enter',
              keyCode: 13,
              bubbles: true,
              cancelable: true
            }));
          }

          // Reset bypass after a delay
          setTimeout(() => { bypassNextSend = false; }, 1500);
        };


    const logDecision = async (recordId: string | null, action: UserDecision) => {
      if (!recordId) return;
      try { await browser.runtime.sendMessage({ type: 'LOG_DECISION', recordId, action }); }
      catch (err) { console.error('[Onyx Intercept] Failed to log decision:', err); }
    };

    const runInterceptionFlow = async () => {
        if (!adapter || interceptionInFlight) return;
        interceptionInFlight = true;

        // 1. Open the modal immediately to show the "Analyzing..." UI
        const modal = openDecisionModal();
        // Assuming your openDecisionModal() has a method to show a loading state,
        // otherwise you can just leave it open as-is during the loop.

        // 2. Gather text and files
        const promptText = readComposerText(adapter);
        const filesToScan = Array.from(currentFiles.values());

        // 3. Parse and Scan files
        const fileFindings = [];
        try {
          for (const file of filesToScan) {
            const arrayBuffer = await file.arrayBuffer();
            const response = await browser.runtime.sendMessage({
              type: 'PARSE_AND_PROCESS_PDF',
              fileName: file.name,
              fileData: Array.from(new Uint8Array(arrayBuffer))
            });

            if (response?.success) {
              fileFindings.push({
                fileName: file.name,
                breaches: response.payload.breaches,
                total_breaches: response.payload.total_breaches
              });
            }
          }

          // 4. Analyze Prompt
          const response = await browser.runtime.sendMessage({
            type: 'ANALYZE_PROMPT',
            text: promptText,
            fileFindings
          });

          if (!response?.success || response.riskLevel === 'LOW') {
            modal.dismiss();
            triggerApprovedSend();
            return;
          }

          // 5. Show Results (using the modal defined at the top)
          const decision = await modal.showResults(response.riskLevel, response.issues);
          await logDecision(response.recordId, decision);

          if (decision === 'send_anyway') {
            triggerApprovedSend();
          } else {
            adapter.getComposer()?.focus();
          }
        } catch (err) {
          console.error('[Onyx] Flow error:', err);
          modal.dismiss();
          triggerApprovedSend();
        } finally {
          interceptionInFlight = false;
        }
      };

    const shouldIntercept = () => {
      if (!adapter || interceptionInFlight) return false;
      return readComposerText(adapter).trim().length > 0 || currentFiles.size > 0;
    };

    const onSendClick = (e: MouseEvent) => {
      console.log('[Onyx Debug] Click detected on document. Target:', e.target);

      if (!adapter) {
        console.log('[Onyx Debug] Adapter not found.');
        return;
      }

      if (bypassNextSend) {
        console.log('[Onyx Debug] Bypass active, skipping.');
        bypassNextSend = false;
        return;
      }

      const isSend = isSendButtonClick(adapter, e.target);
      console.log('[Onyx Debug] Is Send Button Click:', isSend);
      if (!isSend) return;

      const should = shouldIntercept();
      console.log('[Onyx Debug] Should Intercept:', should);
      if (!should) return;

      console.log('[Onyx Debug] Intercepting Send...');
      e.preventDefault();
      e.stopImmediatePropagation();
      runInterceptionFlow();
    };

    const onComposerKeydown = (e: KeyboardEvent) => {
      if (!adapter || bypassNextSend) return;
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      if (!isEventInComposer(adapter, e.target)) return;
      if (!shouldIntercept()) return;
      e.preventDefault(); e.stopImmediatePropagation();
      runInterceptionFlow();
    };

    if (adapter) {
      console.log(`[Onyx Intercept] Active governance enabled for: ${adapter.name}`);
      document.addEventListener('click', onSendClick, true);
      document.addEventListener('keydown', onComposerKeydown, true);
    }

    ctx.onInvalidated(() => {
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
