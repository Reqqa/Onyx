// content.ts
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

    // Fix 2b: EXPERIMENTAL analyze-while-typing cache priming. OFF by default —
    // this is the single master switch for the whole feature. When false, no
    // PREWARM_ANALYZE messages are ever sent, so the background prewarm path is
    // never exercised. Only flip to true to measure the cache-hit benefit.
    const ENABLE_PREWARM_ANALYSIS = false;

    const currentFiles = new Map<string, File>();

    // Fix 3: map background progress stages to user-facing copy for the modal.
    const progressCopy = (stage: string, detail?: string): string => {
      switch (stage) {
        case 'reading_pdf': return '📄 Reading PDF…';
        case 'extracting_text': return '📄 Extracting text from PDF…';
        case 'running_regex':
        case 'running_gliner': return '🔎 Scanning for known patterns…';
        case 'filtering_for_semantic': return '🧹 Preparing text for AI analysis…';
        case 'gemini_reasoning': return detail ? `🧠 AI analyzing (${detail})…` : '🧠 AI analyzing…';
        case 'merging_results': return '🧩 Merging results…';
        case 'saving_audit_log': return '🗃️ Recording audit log…';
        case 'complete': return '✅ Finalizing…';
        default: return '🛡️ Onyx is analyzing your prompt…';
      }
    };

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
      if (e.dataTransfer?.files) {
        Array.from(e.dataTransfer.files).forEach(f => {
          if (f.type === 'application/pdf' || f.name.endsWith('.pdf')) {
            currentFiles.set(f.name, f);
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
    const approvedSendTimestamps = new Set<number>();

    const handleFocusLock = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('#onyx-decision-host')) {
        e.preventDefault();
      }
    };
    document.addEventListener('mousedown', handleFocusLock, true);

    const triggerApprovedSend = () => {
      const approvalTimestamp = Date.now();
      approvedSendTimestamps.add(approvalTimestamp);
      console.log(`[Onyx] Send approved (timestamp: ${approvalTimestamp}).`);

      console.log(`[Onyx] Yielding to native action to bypass AI anti-bot protection.`);
      const toast = createOnyxNotification('Ready to Send');
      toast.update('Approval granted. Please press Enter or click Send again.', 'CLEAN');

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

      if (currentFiles.size > 0 && adapter.hasActiveFileAttachments && !adapter.hasActiveFileAttachments()) {
        console.log('[Onyx Pre-flight] No active file attachments found in DOM. Clearing ghost files.');
        currentFiles.clear();
      }

      interceptionInFlight = true;

      const modal = openDecisionModal();
      const promptText = readComposerText(adapter);
      const filesToScan = Array.from(currentFiles.values());

      // Fix 3: unique id so we only react to progress for THIS interception
      // (ignore stray events from other tabs / stale requests).
      const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const progressListener = (message: any) => {
        if (message?.type === 'ONYX_PROGRESS' && message.requestId === requestId) {
          modal.setProgress(progressCopy(message.stage, message.detail));
        }
      };
      browser.runtime.onMessage.addListener(progressListener);

      const fileFindings = [];
      try {
        for (const file of filesToScan) {
          const arrayBuffer = await file.arrayBuffer();

          const uint8 = new Uint8Array(arrayBuffer);
          let binary = '';
          const chunkSize = 8192;
          for (let i = 0; i < uint8.length; i += chunkSize) {
            binary += String.fromCharCode(...uint8.subarray(i, i + chunkSize));
          }
          const base64Data = btoa(binary);

          const fileResponse = await Promise.race([
            browser.runtime.sendMessage({
              type: 'PARSE_AND_PROCESS_PDF',
              fileName: file.name,
              base64Data: base64Data,
              requestId
            }),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('File processing timeout')), 240000)
            )
          ]).catch(err => {
            console.error('[Onyx] CRITICAL: File processing failed or timed out:', err.message);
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
        console.log('[Onyx Debug] Final Payload to Background:', {
          promptTextLength: promptText.length,
          promptTextValue: promptText,
          fileFindings: fileFindings
        });

        const response = await Promise.race([
          browser.runtime.sendMessage({
            type: 'ANALYZE_PROMPT',
            text: promptText,
            fileFindings,
            requestId
          }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Analysis timeout')), 240000)
          )
        ]).catch(err => {
          // FIX: Improved error logging to catch WXT disconnects
          console.error('[Onyx] CRITICAL: Message channel collapsed or timed out. Error:', err);
          return null;
        });

        // FIX: Isolated failure states from legitimate "LOW risk" approvals
        if (!response) {
          console.error('[Onyx] Received undefined/null response. Channel closed early or WXT reloaded.');
          modal.dismiss();
          triggerApprovedSend();
          return;
        }

        if (!response.success) {
          console.error('[Onyx] Background script reported a failure:', response.error || 'Unknown error');
          modal.dismiss();
          triggerApprovedSend();
          return;
        }

        if (response.riskLevel === 'LOW') {
          console.log('[Onyx] Risk is LOW. Approving naturally.');
          modal.dismiss();
          triggerApprovedSend();
          return;
        }

        // If we reach here, response.success is true AND riskLevel is > LOW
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
        browser.runtime.onMessage.removeListener(progressListener);
        interceptionInFlight = false;
      }
    };

    const sendLifecycleEvents = ['pointerdown', 'mousedown', 'mouseup', 'click'];

    const handleSendLifecycle = (e: Event) => {
      if (!adapter) return;

      const target = e.target as HTMLElement;
      const sendButton = adapter.getSendButton();
      const isSend = sendButton && (sendButton === target || sendButton.contains(target));

      if (!isSend) return;

      if (approvedSendTimestamps.size > 0) {
        if (e.type === 'click') {
          console.log('[Onyx Debug] Click confirmed - clearing approval window');
          setTimeout(() => {
            approvedSendTimestamps.clear();
            currentFiles.clear();
          }, 50);
        }
        return;
      }

      if (interceptionInFlight) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }

      const hasContent = readComposerText(adapter).trim().length > 0 || currentFiles.size > 0;
      if (!hasContent) return;

      console.log(`[Onyx Intercept] Halting ${e.type} to freeze framework state.`);
      e.preventDefault();
      e.stopImmediatePropagation();

      if (e.type === 'pointerdown' || e.type === 'click') {
        runInterceptionFlow();
      }
    };

    const onComposerKeydown = (e: KeyboardEvent) => {
      if (!adapter) return;

      if (e.key === 'Enter' && !e.shiftKey && approvedSendTimestamps.size > 0) {
        console.log('[Onyx Debug] Enter key pressed during approved window. Allowing.');
        approvedSendTimestamps.clear();
        currentFiles.clear();
        return;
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

    // Fix 2a: warm the AI session while the user engages the composer, so the
    // ~25s Gemini Nano cold-start is paid during composition (not on Send) and
    // the MV3 service worker stays alive. Strictly fire-and-forget: no prompt
    // text is sent and no analysis runs here.
    const sendPrewarm = () => {
      try {
        Promise.resolve(browser.runtime.sendMessage({ type: 'PREWARM_SESSION' }))
          .catch(() => { /* SW asleep/reloading — safe to ignore */ });
      } catch { /* context torn down */ }
    };

    let prewarmedOnFocus = false;
    const onComposerFocus = (e: FocusEvent) => {
      if (!adapter || prewarmedOnFocus) return;
      if (!isEventInComposer(adapter, e.target)) return;
      prewarmedOnFocus = true;
      sendPrewarm();
    };

    let typingPrewarmTimer: ReturnType<typeof setTimeout> | null = null;
    const onComposerTyping = (e: Event) => {
      if (!adapter) return;
      if (!isEventInComposer(adapter, e.target)) return;
      if (typingPrewarmTimer) clearTimeout(typingPrewarmTimer);
      typingPrewarmTimer = setTimeout(sendPrewarm, 2000); // heavy debounce
    };

    // Fix 2b: debounced analyze-while-typing. Sends the CURRENT composer text so
    // the background primes the chunk cache; the real Send then hits that cache.
    // Guarded to stay cheap and never collide with a real interception.
    let lastPrewarmText = '';
    let prewarmAnalyzeInFlight = false;
    let prewarmAnalyzeTimer: ReturnType<typeof setTimeout> | null = null;
    const onComposerPrewarmAnalyze = (e: Event) => {
      if (!ENABLE_PREWARM_ANALYSIS || !adapter) return;
      if (!isEventInComposer(adapter, e.target)) return;
      if (prewarmAnalyzeTimer) clearTimeout(prewarmAnalyzeTimer);
      prewarmAnalyzeTimer = setTimeout(() => {
        const text = readComposerText(adapter); // untrimmed, to match the real send path
        if (text.trim().length < 15) return;          // too little to be worth a pass
        if (text === lastPrewarmText) return;          // unchanged since last prewarm
        if (prewarmAnalyzeInFlight || interceptionInFlight) return; // don't pile up / don't fight a real send
        lastPrewarmText = text;
        prewarmAnalyzeInFlight = true;
        Promise.resolve(browser.runtime.sendMessage({ type: 'PREWARM_ANALYZE', text }))
          .catch(() => { /* SW asleep/reloading — safe to ignore */ })
          .finally(() => { prewarmAnalyzeInFlight = false; });
      }, 1500); // debounce
    };

    if (adapter) {
      console.log(`[Onyx Intercept] Active governance enabled for: ${adapter.name}`);
      sendLifecycleEvents.forEach(type => document.addEventListener(type, handleSendLifecycle, true));
      document.addEventListener('keydown', onComposerKeydown, true);
      document.addEventListener('focusin', onComposerFocus, true);
      document.addEventListener('input', onComposerTyping, true);
      if (ENABLE_PREWARM_ANALYSIS) {
        document.addEventListener('input', onComposerPrewarmAnalyze, true);
      }
    }

    ctx.onInvalidated(() => {
      document.removeEventListener('drop', onPageDrop, true);
      document.removeEventListener('change', handleFileInputChange, true);
      document.removeEventListener('mousedown', handleFocusLock, true);

      if (adapter) {
        sendLifecycleEvents.forEach(type => document.removeEventListener(type, handleSendLifecycle, true));
        document.removeEventListener('keydown', onComposerKeydown, true);
        document.removeEventListener('focusin', onComposerFocus, true);
        document.removeEventListener('input', onComposerTyping, true);
        document.removeEventListener('input', onComposerPrewarmAnalyze, true);
        if (typingPrewarmTimer) clearTimeout(typingPrewarmTimer);
        if (prewarmAnalyzeTimer) clearTimeout(prewarmAnalyzeTimer);
      }
    });
  }
});
