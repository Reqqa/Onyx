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
    console.log('Onyx Interceptor: Active (Real-Time Send Interception + Passive Audit)');

    const currentFiles = new Map<string, File>();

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

          let icon = '🔄', title = 'Onyx Audit';
          if (type === 'PROCESSING') { icon = '⏳'; title = 'Onyx Monitoring'; }
          else if (type === 'WARNING') { icon = '⚠️'; title = 'Data Leak Logged'; }
          else if (type === 'CLEAN') { icon = '✅'; title = 'Security Passed'; }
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
      console.log('[Onyx Debug] Drop event intercepted!');
      if (e.dataTransfer?.files) {
        console.log('[Onyx Debug] Files found:', e.dataTransfer.files.length);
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

    // ✅ IMPROVED: Use a Set to track approved sends by timestamp
    // This prevents the bypass from being consumed before the actual send
    const approvedSendTimestamps = new Set<number>();

    // --- FIX 1: Focus Lock Layer ---
    const handleFocusLock = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('#onyx-decision-host')) {
        e.preventDefault();
      }
    };
    document.addEventListener('mousedown', handleFocusLock, true);

    // --- FIX 2: Human-in-the-Loop Release Architecture ---
    const triggerApprovedSend = () => {
      const approvalTimestamp = Date.now();
      approvedSendTimestamps.add(approvalTimestamp);
      console.log(`[Onyx] Send approved (timestamp: ${approvalTimestamp}). User has 8 seconds to click send.`);

      const composer = adapter?.getComposer() as HTMLElement;
      if (composer) {
        composer.focus();
        composer.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      }

      // 8-Second Safety decay window
      setTimeout(() => {
        if (approvedSendTimestamps.has(approvalTimestamp)) {
          console.log(`[Onyx] Approval window expired for timestamp ${approvalTimestamp}. Re-arming governance.`);
          approvedSendTimestamps.delete(approvalTimestamp);
        }
      }, 8000);
    };

    const logDecision = async (recordId: string | null, action: UserDecision) => {
      if (!recordId) return;
      try { await browser.runtime.sendMessage({ type: 'LOG_DECISION', recordId, action }); }
      catch (err) { console.error('[Onyx Intercept] Failed to log decision:', err); }
    };

    let interceptionInFlight = false;

    const runInterceptionFlow = async () => {
      if (!adapter || interceptionInFlight) return;
      interceptionInFlight = true;

      const modal = openDecisionModal();
      const promptText = readComposerText(adapter);
      const filesToScan = Array.from(currentFiles.values());

      const fileFindings = [];
      try {
        for (const file of filesToScan) {
          const arrayBuffer = await file.arrayBuffer();

          const fileResponse = await Promise.race([
            browser.runtime.sendMessage({
              type: 'PARSE_AND_PROCESS_PDF',
              fileName: file.name,
              fileData: Array.from(new Uint8Array(arrayBuffer))
            }),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('File processing timeout')), 45000)
            )
          ]).catch(err => {
            console.warn('[Onyx] File processing timeout:', err.message);
            return null;
          });

          if (!fileResponse?.success) {
            console.warn('[Onyx] Skipping file due to processing error');
            continue;
          }

          fileFindings.push({
            fileName: file.name,
            breaches: fileResponse.payload.breaches,
            total_breaches: fileResponse.payload.total_breaches
          });
        }

        const response = await Promise.race([
          browser.runtime.sendMessage({
            type: 'ANALYZE_PROMPT',
            text: promptText,
            fileFindings
          }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Analysis timeout')), 30000)
          )
        ]).catch(err => {
          console.warn('[Onyx] Analysis timeout, allowing send:', err.message);
          return null;
        });

        if (!response) {
          console.log('[Onyx] No response from background, allowing send');
          modal.dismiss();
          triggerApprovedSend();
          return;
        }

        if (!response.success || response.riskLevel === 'LOW') {
          modal.dismiss();
          triggerApprovedSend();
          return;
        }

        const decision = await modal.showResults(response.riskLevel, response.issues);
        await logDecision(response.recordId, decision);

        if (decision === 'send_anyway') {
          console.log('[Onyx] User approved send, triggering approved send flow');
          triggerApprovedSend();
        } else {
          console.log('[Onyx] User cancelled send');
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

    // --- FIX 3: Unified Early Lifecycle Frame Interceptor ---
    const sendLifecycleEvents = ['pointerdown', 'mousedown', 'click'];

    const handleSendLifecycle = (e: Event) => {
      if (!adapter) return;

      const target = e.target as HTMLElement;
      const sendButton = adapter.getSendButton();
      const isSend = sendButton && (sendButton === target || sendButton.contains(target));

      if (!isSend) return;

      // ✅ IMPROVED: Check if this send event is within an approved window
      if (approvedSendTimestamps.size > 0) {
        console.log(`[Onyx Debug] Send event detected during approved window. Allowing. Event type: ${e.type}`);

        // Clear all approved sends on actual click (let it go through)
        if (e.type === 'click') {
          console.log('[Onyx Debug] Click confirmed - clearing approval window');
          approvedSendTimestamps.clear();
        }

        return; // DON'T BLOCK - let event propagate
      }

      // If no approval and analysis is in flight, block it
      if (interceptionInFlight) {
        console.log(`[Onyx] Blocking ${e.type} - analysis in flight`);
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }

      const hasContent = readComposerText(adapter).trim().length > 0 || currentFiles.size > 0;
      if (!hasContent) return;

      console.log(`[Onyx Intercept] Halting ${e.type} to freeze framework state.`);
      e.preventDefault();
      e.stopImmediatePropagation();

      if (e.type === 'pointerdown') {
        runInterceptionFlow();
      }
    };

    const onComposerKeydown = (e: KeyboardEvent) => {
      if (!adapter) return;

      // ✅ IMPROVED: Check if this key event is within an approved window
      if (e.key === 'Enter' && !e.shiftKey && approvedSendTimestamps.size > 0) {
        console.log('[Onyx Debug] Enter key pressed during approved window. Allowing.');

        // Clear approval on actual press
        approvedSendTimestamps.clear();
        return; // DON'T BLOCK
      }

      if (interceptionInFlight) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        return;
      }

      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      if (!isEventInComposer(adapter, e.target)) return;

      const hasContent = readComposerText(adapter).trim().length > 0 || currentFiles.size > 0;
      if (!hasContent) return;

      console.log('[Onyx Intercept] Halting Enter key down event.');
      e.preventDefault();
      e.stopImmediatePropagation();
      runInterceptionFlow();
    };

    if (adapter) {
      console.log(`[Onyx Intercept] Active governance enabled for: ${adapter.name}`);
      sendLifecycleEvents.forEach(type => document.addEventListener(type, handleSendLifecycle, true));
      document.addEventListener('keydown', onComposerKeydown, true);
    }

    // --- Clean Environment Unregistration Layer ---
    ctx.onInvalidated(() => {
      document.removeEventListener('drop', onPageDrop, true);
      document.removeEventListener('change', handleFileInputChange, true);
      document.removeEventListener('mousedown', handleFocusLock, true);

      if (adapter) {
        sendLifecycleEvents.forEach(type => document.removeEventListener(type, handleSendLifecycle, true));
        document.removeEventListener('keydown', onComposerKeydown, true);
      }
      document.getElementById('onyx-decision-host')?.remove();
      document.getElementById('onyx-toast-container')?.remove();
    });
  },
});
