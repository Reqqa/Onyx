import { parsePdfFile } from '../utils/parser';
import { browser } from 'wxt/browser';

export default defineContentScript({
  matches: ['<all_urls>'],

  async main(ctx) {
    console.log('Onyx Interceptor: Active 🛡️ (Text Injection Mode)');

    // Helper to determine if an element can accept text
    function isTextField(el: any): boolean {
      if (!el) return false;
      if (el.tagName === 'TEXTAREA') return true;
      if (el.tagName === 'INPUT' && (el.type === 'text' || el.type === 'search')) return true;
      if (el.isContentEditable) return true;
      return false;
    }

    // Centralised processor for intercepted files
    async function handleCapturedFiles(files: FileList | File[], targetElement?: HTMLElement) {
      for (const file of Array.from(files)) {
        if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
          console.log(`[Onyx] PDF Drop Intercepted: ${file.name}`);

          try {
            // 1. Parse the PDF to raw plain text
            const rawText = await parsePdfFile(file);

            if (!rawText.trim()) {
              console.log('[Onyx] No readable text detected.');
              alert(`Onyx: No readable text detected in ${file.name}.`);
              continue;
            }

            console.log('[Onyx] Sending text to background Service Worker for local AI analysis...');

            // 2. Messaging matching background.ts keys
            const response = await browser.runtime.sendMessage({
              type: 'PROCESS_PAYLOAD',
              text: rawText,
            });

            if (!response || !response.success || !response.entities) {
              console.error('[Onyx] Failed to get response from background classification.', response?.error);
              return;
            }

            const entities = response.entities;
            console.log(`[Onyx] AI analysis complete. Found ${entities.length} sensitive entities.`);

            const detectedLabels = entities.map((entity: any) => {
              let word = entity.word || '';
              word = word.replace(/^##/, ''); // Clean up BERT wordpieces
              const type = entity.type || 'UNKNOWN';
              return `[🔒 ${type}] -> ${word}`;
            });

            const uniqueDetected = Array.from(new Set(detectedLabels));
            console.log('--- TARGETED PRIVATE DATA DETECTED ---');
            console.dir(uniqueDetected);

            // 3. Apply the masking logic using the offsets/words
            const maskedText = applyMasking(rawText, entities);
            console.log(`Onyx Secured! Found ${entities.length} items.\nDetected:\n${uniqueDetected.slice(0, 50).join('\n')}`);

            // 🌟 4. THE MAGIC: INJECT TEXT DIRECTLY INTO THE TEXTBOX
            let pasteTarget = targetElement;

            // If the user didn't drop it directly on a textbox, try to find the active one
            if (!isTextField(pasteTarget)) {
              pasteTarget = document.activeElement as HTMLElement;
            }
            // If still no textbox, just grab the first main one on the page
            if (!isTextField(pasteTarget)) {
              pasteTarget = document.querySelector('textarea, [contenteditable="true"]') as HTMLElement;
            }

            if (isTextField(pasteTarget)) {
              console.log('[Onyx] Pasting redacted text into textbox...');

              if (pasteTarget.isContentEditable) {
                // For Rich Text Editors (ChatGPT, Notion, Discord, etc.)
                pasteTarget.focus();
                // Use execCommand to simulate the user actually typing/pasting it
                document.execCommand('insertText', false, maskedText);
              } else {
                // For standard <textarea> or <input type="text">
                const inputEl = pasteTarget as HTMLInputElement | HTMLTextAreaElement;
                inputEl.value = maskedText;
              }

              // WAKE UP REACT/VUE frontend frameworks so they recognize the text changed
              pasteTarget.dispatchEvent(new Event('input', { bubbles: true }));
              pasteTarget.dispatchEvent(new Event('change', { bubbles: true }));

              console.log('[Onyx] Text successfully pasted!');
            } else {
              // FALLBACK: No textbox found at all -> Copy to clipboard
              console.warn('[Onyx] Could not find a textbox. Copying to clipboard instead.');
              await navigator.clipboard.writeText(maskedText);
              alert('Onyx: Redacted text copied to clipboard! (No textbox found to paste into)');
            }

          } catch (err) {
            console.error('[Onyx] Error handling file:', err);
            alert(`Failed to process: ${file.name}`);
          }
        }
      }
    }

    function applyMasking(text: string, entities: any[]): string {
      let maskedText = text;
      const sortedEntities = [...entities].sort((a, b) => {
        const scoreA = a.type === 'CONTACT' ? 2 : 1;
        const scoreB = b.type === 'CONTACT' ? 2 : 1;
        return scoreB - scoreA;
      });

      for (const entity of sortedEntities) {
        let cleanWord = entity.word;
        if (!cleanWord) continue;
        cleanWord = cleanWord.replace(/^##/, '').trim();

        if (entity.type !== 'CONTACT' && cleanWord.length < 3) continue;

        const escapedWord = cleanWord.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

        try {
          let regex: RegExp;
          if (entity.type === 'CONTACT') {
            regex = new RegExp(escapedWord, 'gi');
          } else {
            regex = new RegExp(`\\b${escapedWord}\\b`, 'gi');
          }
          maskedText = maskedText.replace(regex, (match) => "█".repeat(match.length));
        } catch (e) {
          console.error(`[Onyx Redactor] Error masking word "${cleanWord}":`, e);
        }
      }
      return maskedText;
    }

    // ---------------------------------------------------------
    // EVENT LISTENERS (Optimized for Text Injection)
    // ---------------------------------------------------------

    // Catch drops anywhere on the page
    document.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        // Only intercept if it's a PDF (ignore dropping images, etc.)
        const hasPdf = Array.from(e.dataTransfer.files).some(
          f => f.type === 'application/pdf' || f.name.endsWith('.pdf')
        );

        if (hasPdf) {
          console.log('[Onyx Debug] PDF Drop intercepted for Text Injection!');
          e.preventDefault();
          e.stopImmediatePropagation();

          // Pass the element they dropped it on, so we know where to paste
          handleCapturedFiles(e.dataTransfer.files, e.target as HTMLElement);
        }
      }
    }, true);

    document.addEventListener('dragover', (e) => {
      // If dragging a file, we must prevent default to allow the drop to happen
      if (e.dataTransfer && e.dataTransfer.types.includes('Files')) {
        e.preventDefault();
      }
    }, true);

    // Also intercept standard file input clicks (if they click an upload button instead of dropping)
    const handleFileInputChange = (e: Event) => {
      const target = e.target as HTMLInputElement;

      if (target && target.type === 'file' && target.files && target.files.length > 0) {
        const hasPdf = Array.from(target.files).some(
          f => f.type === 'application/pdf' || f.name.endsWith('.pdf')
        );

        if (hasPdf) {
          console.log('[Onyx Debug] File Input intercepted for Text Injection!');
          e.preventDefault();
          e.stopImmediatePropagation();

          // We pass undefined for targetElement, so it will try to find the active textbox or copy to clipboard
          handleCapturedFiles(target.files, undefined);

          // Clear the file input so it doesn't upload the raw PDF
          target.value = '';
        }
      }
    };

    document.addEventListener('change', handleFileInputChange, true);
  },
});
