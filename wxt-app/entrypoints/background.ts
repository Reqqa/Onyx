import { browser } from 'wxt/browser';
import { defineBackground } from '#imports';
import { runLocalClassification, registerSemanticDetector, DetectedEntity } from '../utils/classifier';
import { supabase } from '../utils/supabase'; // Scoped background DB runner

// Refined system prompt that prioritizes accuracy over defensive language
// Allows the model to capture full multi-word entities (addresses, titles, etc.)
const SYSTEM_PROMPT = `
  You are a deterministic data extraction engine. Parse the input text and return a flat JSON array of objects conforming to the required schema.

  EXTRACTION RULES:
  1. Accuracy: "text" must be the full, accurate entity verbatim from the source text.
  2. Multi-Word Entities: Capture complete phrases for addresses (e.g., "1234 North 55 Street, Bellevue, NE") and confidential titles. Do not truncate or fragment.
  3. Deduplication: Return each unique entity only once.

  CATEGORIES & TYPING ("type" property):
  - PERSON: Individual human names only. (Exclude: Projects, titles, awards).
  - EMAIL: Raw, valid electronic mail addresses.
  - PHONE: Raw telephone numbers, digits, and communication routing strings.
  - LOCATION: Complete physical street addresses or geographic nodes (e.g., "1234 North 55 Street, Bellevue, NE").
  - CONFIDENTIAL: Private metrics (GPA, internal code names, academic history, employment timelines).

  METADATA CLASSIFICATION:
  - "subtype": Provide a short, precise classification label (e.g., "HOME_ADDRESS", "OFFICE_ADDRESS", "GPA_METRIC", "PERSONAL_EMAIL", "EMPLOYMENT_TIMELINE").
  - "risk": Assign "HIGH" for direct identifiers (PERSON, EMAIL, PHONE, LOCATION). Assign "MEDIUM" for indirect contextual data (CONFIDENTIAL).

  OUTPUT FORMAT:
  Return ONLY a raw JSON array matching this exact schema:
  [
    { "text": "...", "type": "...", "subtype": "...", "risk": "..." }
  ]
`;

// JSON schema that constrains model output to required structure
const responseSchema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      text: { type: "string" },
      type: { type: "string", enum: ["PERSON", "LOCATION", "CONFIDENTIAL", "EMAIL", "PHONE"] },
      subtype: { type: "string" },
      risk: { type: "string", enum: ["MEDIUM", "HIGH"] }
    },
    required: ["text", "type", "subtype", "risk"],
    additionalProperties: false
  }
};

let aiSession: any = null;

/**
 * Defensive utility that normalizes variations in local LLM object/array outputs
 */
function normalizeToArray(obj: any): any[] {
  if (!obj) return [];
  if (Array.isArray(obj)) return obj;

  // Extract array if the model accidentally nested it under common root keys
  if (obj.breaches && Array.isArray(obj.breaches)) return obj.breaches;
  if (obj.data && Array.isArray(obj.data)) return obj.data;
  if (obj.items && Array.isArray(obj.items)) return obj.items;

  // If it's a single standalone object, wrap it into a single-item array
  if (typeof obj === 'object' && (obj.text || obj.type)) {
    console.log('[Onyx Flow] -> Object structure detected instead of Array. Wrapping object.');
    return [obj];
  }

  return [];
}

// Normalizes common local LLM constraint-matching slip-ups
function safeParseJSONArray(raw: string): any[] {
  const clean = raw.trim();

  // Rule 1: If the model returned just a closing bracket (0 entities found) or is empty
  if (clean === ']' || clean === '[]' || !clean) {
    console.log('[Onyx Flow] -> Detected empty state or lone bracket. Safely returning empty array.');
    return [];
  }

  // Rule 2 + 3 combined: fix missing opening bracket AND strip trailing commas in one pass
  let fixed = clean.endsWith(']') && !clean.startsWith('[') ? '[' + clean : clean;
  fixed = fixed.replace(/,\s*([\]}])/g, '$1');

  try {
    const parsedObj = JSON.parse(fixed);
    return normalizeToArray(parsedObj);
  } catch (err) {
    console.warn('[Onyx Flow] -> Standard JSON.parse failed. Attempting structural recovery...', err);

    // Recovery Fallback: Grab everything between the first true '[' and last ']'
    const start = fixed.indexOf('[');
    const end = fixed.lastIndexOf(']');
    if (start !== -1 && end !== -1 && end > start) {
      try {
        const parsedObj = JSON.parse(fixed.slice(start, end + 1));
        return normalizeToArray(parsedObj);
      } catch (innerErr) {
        console.error('[Onyx Flow] -> Structural recovery failed.', innerErr);
      }
    }
    throw err;
  }
}

// Session reuse: Caches one session per service-worker lifetime
async function getSession() {
  console.log('[Onyx Flow] -> getSession() invoked.');

  if (aiSession) {
    console.log('[Onyx Flow] -> Reusing cached Gemini Nano session.');
    return aiSession;
  }

  console.log('[Onyx Flow] -> No cached session found. Checking global implementations...');
  const lm = (globalThis as any).ai?.languageModel || (globalThis as any).LanguageModel;

  if (!lm) {
    console.warn('[Onyx] LanguageModel is undefined. Extension will fall back to regex-only.');
    return null;
  }

  try {
    console.log('[Onyx Flow] -> Checking Gemini Nano availability status...');
    const status = await lm.availability();
    console.log(`[Onyx Flow] -> Gemini Nano availability status: "${status}"`);

    if (status === 'unavailable' || status === 'no') {
      console.warn('[Onyx] Gemini Nano is unavailable on this device. Falling back to regex-only.');
      return null;
    }

    console.log('[Onyx Flow] -> Creating new Gemini Nano session with system prompt...');
    aiSession = await lm.create({
      systemPrompt: SYSTEM_PROMPT,
      temperature: 0.1,
      topK: 1,
    });

    console.log('[Onyx Flow] -> Gemini Nano session successfully created and cached.');
    return aiSession;
  } catch (err) {
    console.error('[Onyx] Error initializing Gemini Nano session:', err);
    return null;
  }
}

// Helper utility to process arrays in small chunked groups/batches
async function processInBatches<T, R>(
  items: T[],
  batchSize: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchPromises = batch.map((item, index) => worker(item, i + index));
    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);
  }
  return results;
}

/**
 * FIXED: Sentence-aware text chunking
 * Splits on sentence boundaries (. ! ?) to avoid fragmenting addresses and multi-word entities
 */
function chunkTextBySentence(text: string, maxChunkChars: number = 3500): string[] {
  const sentenceRegex = /[^.!?]+[.!?]+(\s|$)/g;
  const sentences = text.match(sentenceRegex) || [text];

  const chunks: string[] = [];
  let currentChunk = '';

  for (const sentence of sentences) {
    if ((currentChunk + sentence).length > maxChunkChars) {
      if (currentChunk) {
        chunks.push(currentChunk.trim());
      }
      currentChunk = sentence;
    } else {
      currentChunk += sentence;
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}

/**
 * Extracts a clean, human-readable name from the browser sender tab URL
 */
function getCleanDestination(messageDest?: string, senderUrl?: string): string {
  if (messageDest) return messageDest;
  if (!senderUrl) return 'Direct Text Input';

  try {
    const url = new URL(senderUrl);
    const hostname = url.hostname.toLowerCase();

    if (hostname.includes('chatgpt.com') || hostname.includes('openai.com')) return 'ChatGPT';
    if (hostname.includes('claude.ai') || hostname.includes('anthropic.com')) return 'Claude';
    if (hostname.includes('deepseek.com')) return 'DeepSeek';
    if (hostname.includes('gemini.google.com')) return 'Gemini';
    if (hostname.includes('localhost') || hostname.includes('127.0.0.1')) return 'Local Testing Env';

    // Strips 'www.' and returns domain name capitalization fallback
    const domain = hostname.replace('www.', '');
    return domain.charAt(0).toUpperCase() + domain.slice(1);
  } catch {
    return 'Unknown AI Platform';
  }
}

// Gemini Nano streaming detector with improved text chunking
async function geminiSemanticDetector(text: string): Promise<DetectedEntity[]> {
  console.log('[Onyx Flow] -> geminiSemanticDetector() triggered with total text length:', text.length);

  const session = await getSession();
  if (!session) {
    console.warn('[Onyx Flow] -> No session available. Skipping semantic detector.');
    return [];
  }

  // FIXED: Use sentence-aware chunking instead of fixed character splits
  const chunks = chunkTextBySentence(text, 3500);

  const BATCH_SIZE = 3;
  console.log(`[Onyx Flow] -> Text split into ${chunks.length} processing chunks (sentence-aware). Executing in parallel batches of ${BATCH_SIZE}...`);

  // Process chunks concurrently in small controlled waves
  const resultsArray = await processInBatches(chunks, BATCH_SIZE, async (chunk, c) => {
    // Calculate global offset for this chunk
    let globalOffset = 0;
    for (let i = 0; i < c; i++) {
      globalOffset += chunks[i].length;
    }

    console.log(`[Onyx Flow] -> [Batch Wave] Starting chunk ${c + 1}/${chunks.length} (Size: ${chunk.length} chars)`);

    try {
      const stream = await session.promptStreaming(chunk, {
        responseConstraint: responseSchema
      });

      let fullResponse = '';
      for await (const chunkToken of stream) {
        fullResponse = chunkToken;
        console.log(`[Onyx Flow] -> [Chunk ${c + 1}/${chunks.length} Stream -> ${fullResponse.length} chars written]`);
      }

      const parsed = safeParseJSONArray(fullResponse);
      console.log(`[Onyx Flow] -> Parsed object successfully for chunk ${c + 1}. Elements count:`, parsed.length);

      return parsed.map((entity: any, index: number) => {
        const entityText = entity.text || '';
        const localIndex = chunk.indexOf(entityText);
        const startIndex = localIndex !== -1 ? globalOffset + localIndex : text.indexOf(entityText);

        console.log(`[Onyx Flow] --> Entity [${index}]: "${entityText}" [${entity.type}] verified at global index: ${startIndex}`);

        return {
          text: entityText,
          word: entityText,
          type: entity.type || 'CONFIDENTIAL',
          subtype: entity.subtype || 'semantic_fallback',
          confidence: 0.9,
          start: startIndex !== -1 ? startIndex : 0,
          end: startIndex !== -1 ? startIndex + entityText.length : 0,
          source: 'semantic' as const,
          risk: entity.risk || 'MEDIUM'
        };
      });
    } catch (err) {
      console.error(`[Onyx Background] Gemini Nano semantic fallback error on chunk ${c + 1}:`, err);
      return []; // Recover gracefully so the remaining chunk promises don't drop out
    }
  });

  // Flatten our array of array results down into the single aggregate list
  const allMappedEntities = resultsArray.flat();

  // Deduplication by text value to avoid reporting the same entity twice
  const seen = new Set<string>();
  const deduplicatedEntities = allMappedEntities.filter((entity) => {
    if (seen.has(entity.text)) {
      return false;
    }
    seen.add(entity.text);
    return true;
  });

  console.log('[Onyx Flow] -> Batched geminiSemanticDetector execution finished successfully.');
  console.log(`[Onyx Flow] -> Chunk aggregation completed. Total entities detected: ${allMappedEntities.length} (deduplicated: ${deduplicatedEntities.length})`);
  return deduplicatedEntities;
}

export default defineBackground(() => {
  console.log('[Onyx] Service worker registered.');

  console.log('[Onyx Flow] -> Registering geminiSemanticDetector as the semantic fallback...');
  registerSemanticDetector(geminiSemanticDetector);

  console.log('[Onyx Flow] -> Adding runtime onMessage listener...');
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log(`[Onyx Flow] -> Message received via runtime listener. Action Type: "${message?.type}"`);

    if (message.type === 'PROCESS_PAYLOAD') {
      console.log('[Onyx Background] Payload received – calling classifier...');
      console.log('[Onyx Flow] -> Invoking runLocalClassification("...", "STANDARD")...');

      runLocalClassification(message.text, 'STANDARD')
        .then(async (result) => {
          console.log('[Onyx Flow] -> runLocalClassification completed successfully.');

          const entities = result.entities || [];

          // Parse destination dynamically using sender tab context
          const tabUrl = sender.tab?.url || sender.url;
          const cleanDestination = getCleanDestination(message.destination, tabUrl);

          // 1. Build the official dashboard telemetry schema
          const dashboardPayload = {
            timestamp: new Date().toISOString(),
            file_name: message.fileName || 'unnamed_document.pdf',
            status: entities.length > 0 ? 'BREACH_DETECTED' : 'CLEAN',
            total_breaches: entities.length,
            risk_score: entities.length > 5 ? 'HIGH' : entities.length > 0 ? 'MEDIUM' : 'LOW',
            destination: cleanDestination, // Included destination
            breaches: entities.map((entity: any) => ({
              type: entity.type || 'UNKNOWN',
              word: entity.word ? entity.word.replace(/^##/, '') : (entity.text || ''),
              risk: entity.risk || 'MEDIUM',
              confidence: entity.confidence || 0.9
            }))
          };

          // 2. Commit log record to Supabase (bypasses target web page CSP)
          try {
            const { error } = await supabase
              .from('privacy_breaches')
              .insert([dashboardPayload]);

            if (error) {
              console.error('[Onyx DB Error] Global log save failed:', error.message);
            } else {
              console.log('[Onyx DB] Telemetry data committed successfully.');
            }
          } catch (dbErr) {
            console.error('[Onyx DB Exception] Network write execution blocked/failed:', dbErr);
          }

          // 3. Return payload back down to content.ts to trigger console logs & custom toast UI
          sendResponse({
            success: true,
            payload: dashboardPayload
          });
        })
        .catch((err) => {
          console.error('[Onyx Background] Classification error:', err);
          sendResponse({
            success: false,
            error: err instanceof Error ? err.message : String(err)
          });
        });

      return true; // Preserves asynchronous response pipeline channel
    }

    console.log('[Onyx Flow] -> Message type did not match "PROCESS_PAYLOAD". Ignoring.');
  });
});
