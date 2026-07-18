import { browser } from 'wxt/browser';
import * as pdfjsLib from 'pdfjs-dist';
// Notice the "?url" at the end here! This tells Vite to bundle this properly.
import PdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?url';

// Set the worker source safely
pdfjsLib.GlobalWorkerOptions.workerSrc = PdfWorker;

console.log('[Onyx Offscreen] Script loaded, registering listener...');

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'OFFSCREEN_PARSE_PDF') {
    console.log('[Onyx Offscreen] Received OFFSCREEN_PARSE_PDF message');

    (async () => {
      try {
        const binaryString = atob(message.base64);
        const uint8Array = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          uint8Array[i] = binaryString.charCodeAt(i);
        }

        const loadingTask = pdfjsLib.getDocument({ data: uint8Array });
        const pdfDocument = await loadingTask.promise;

        let fullText = '';
        for (let pageNum = 1; pageNum <= pdfDocument.numPages; pageNum++) {
          const page = await pdfDocument.getPage(pageNum);
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map((item: any) => item.str).join(' ');
          fullText += pageText + '\n\n';
        }

        console.log('[Onyx Offscreen] Success! Extracted text length:', fullText.length);
        sendResponse({ success: true, text: fullText.trim() });

      } catch (error) {
        console.error('[Onyx Offscreen] PDF Parsing failed:', error);
        sendResponse({ success: false, error: error instanceof Error ? error.message : String(error) });
      }
    })();
    return true; // Keep channel open
  }
});
