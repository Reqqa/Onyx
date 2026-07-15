// utils/parser.ts
import * as pdfjsLib from 'pdfjs-dist';

// This tells Vite to treat the PDF worker as a separate bundled file
// and gives us a local URL for the worker.
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';

// Configure PDF.js to use our local bundled worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function parsePdfFile(file: File): Promise<string> {
  try {
    // 1. Convert File to ArrayBuffer
    const arrayBuffer = await file.arrayBuffer();

    // 2. Load the document using the local library
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    const pdf = await loadingTask.promise;

    let fullText = '';

    // 3. Extract text page-by-page
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: any) => {
          // Check if item is a valid TextItem containing a string
          return 'str' in item ? item.str : '';
        })
        .join(' ');

      fullText += `--- Page ${pageNum} ---\n${pageText}\n\n`;
    }

    return fullText;
  } catch (error) {
    console.error('Failed to parse PDF:', error);
    throw error;
  }
}
