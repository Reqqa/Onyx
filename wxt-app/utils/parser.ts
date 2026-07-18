// utils/parser.ts
export async function parsePdfFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const base64Data = result.split(',')[1];
      chrome.runtime.sendMessage(
        { type: 'PARSE_PDF', base64: base64Data, fileName: file.name },
        (response) => {
          if (chrome.runtime.lastError) {
            return reject(new Error(chrome.runtime.lastError.message || 'Extension messaging error'));
          }
          if (response && response.success) {
            resolve(response.text);
          } else {
            reject(new Error(response?.error || 'Failed to parse PDF'));
          }
        }
      );
    };
    reader.onerror = () => reject(new Error('Failed to read file as data URL'));
    reader.readAsDataURL(file);
  });
}
