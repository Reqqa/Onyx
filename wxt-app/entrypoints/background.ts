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

// Cached BASE session — holds only the system prompt, never user chunks.
// Per-chunk work runs on clone()s so the cache stays pristine (sessions are
// stateful: every prompt() appends to the session's conversation history).
// Module-level cache dies with the MV3 service worker; getSession() recreates lazily.
let aiSession: any = null;

// Handles both Prompt API shapes: current Chrome uses initialPrompts,
// origin-trial-era Chrome used systemPrompt.
//
// NOTE on sampling params: temperature/topK are left as-is (0.1 / 1) rather
// than "optimized" to temperature: 0.0. With topK: 1 the session already does
// greedy decoding — it always takes the single highest-logit token — and
// softmax temperature scaling preserves rank order, so it cannot change which
// token is chosen at topK: 1. There is no output or latency difference between
// temperature 0.1 and 0.0 here; it would be a no-op dressed up as a tuning
// knob, so we didn't add it.
async function createSession(lm: any): Promise<any> {
  const sampling = { temperature: 0.1, topK: 1 };
  try {
    return await lm.create({
      ...sampling,
      initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
    });
  } catch (err) {
    console.warn('[Onyx Flow] -> initialPrompts create failed, retrying with legacy systemPrompt shape...', err);
    return await lm.create({ ...sampling, systemPrompt: SYSTEM_PROMPT });
  }
}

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
    aiSession = await createSession(lm);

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
 * Sentence-aware text chunking with a one-sentence overlap.
 * Splits on sentence boundaries (. ! ?) to avoid fragmenting addresses and
 * multi-word entities; the previous sentence is carried into the next chunk so
 * an entity that straddles a chunk boundary is still seen whole by one chunk.
 * Chunks are only fed to the model — entity offsets are derived from the
 * original text afterwards, so overlap/trimming here can't corrupt positions.
 */
function chunkTextBySentence(
  text: string,
  maxChunkChars: number = 3500,
  maxOverlapChars: number = 300,
): string[] {
  const sentenceRegex = /[^.!?]+[.!?]+(\s|$)/g;
  const sentences = text.match(sentenceRegex) || [text];

  const chunks: string[] = [];
  let currentChunk = '';
  let previousSentence = '';

  for (const sentence of sentences) {
    if (currentChunk && (currentChunk + sentence).length > maxChunkChars) {
      chunks.push(currentChunk.trim());
      const overlap = previousSentence.length <= maxOverlapChars ? previousSentence : '';
      currentChunk = overlap + sentence;
    } else {
      currentChunk += sentence;
    }
    previousSentence = sentence;
  }

  if (currentChunk.trim()) {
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

// Per-chunk hard deadline so one hung on-device prompt can't stall a whole batch wave
const CHUNK_TIMEOUT_MS = 30_000;
// Safety cap for pathological model output (e.g. a single common word as an entity)
const MAX_OCCURRENCES_PER_ENTITY = 50;

function findAllOccurrences(haystack: string, needle: string): number[] {
  const positions: number[] = [];
  let idx = haystack.indexOf(needle);
  while (idx !== -1 && positions.length < MAX_OCCURRENCES_PER_ENTITY) {
    positions.push(idx);
    idx = haystack.indexOf(needle, idx + 1);
  }
  return positions;
}

// Gemini Nano semantic detector: chunk → extract per chunk on session clones →
// aggregate unique entity texts → locate every occurrence in the ORIGINAL text.
async function geminiSemanticDetector(text: string): Promise<DetectedEntity[]> {
  console.log('[Onyx Flow] -> geminiSemanticDetector() triggered with total text length:', text.length);

  const baseSession = await getSession();
  if (!baseSession) {
    console.warn('[Onyx Flow] -> No session available. Skipping semantic detector.');
    return [];
  }

  const chunks = chunkTextBySentence(text, 3500);

  const BATCH_SIZE = 3;
  console.log(`[Onyx Flow] -> Text split into ${chunks.length} processing chunks (sentence-aware). Executing in parallel batches of ${BATCH_SIZE}...`);

  let failedChunks = 0;

  const resultsArray = await processInBatches(chunks, BATCH_SIZE, async (chunk, c) => {
    console.log(`[Onyx Flow] -> [Batch Wave] Starting chunk ${c + 1}/${chunks.length} (Size: ${chunk.length} chars)`);

    // Sessions are stateful: every prompt() is appended to the session's
    // conversation history. Run each chunk on a clone so parallel chunks can't
    // pollute each other's context and the cached base session stays clean.
    // Chrome's docs confirm clone() is the intended way to fork a session
    // without re-paying the cost of re-parsing the system prompt — this already
    // gives us the "avoid recomputing the system prompt per chunk" benefit;
    // there's no separate/public cache-warmup control to layer on top of it.
    let session: any = null;
    try {
      session = typeof baseSession.clone === 'function' ? await baseSession.clone() : baseSession;

      // prompt() instead of promptStreaming(): we only consume the final JSON,
      // and Chrome versions disagree on whether stream chunks are deltas or
      // accumulated text (delta-yielding versions broke the old accumulator).
      const raw: string = await session.prompt(chunk, {
        responseConstraint: responseSchema,
        // The schema is included in the model's context on every prompt() call
        // by default, which costs real context-window/processing overhead per
        // chunk. omitResponseConstraintInput skips re-sending the schema text
        // while keeping constrained decoding active (the JSON still comes back
        // schema-valid) — the SYSTEM_PROMPT already spells out the exact output
        // shape in plain language, which is what Chrome's docs recommend
        // providing when this flag is set. This keeps the 100%-valid-JSON
        // guarantee that dropping responseConstraint entirely would give up.
        omitResponseConstraintInput: true,
        signal: AbortSignal.timeout(CHUNK_TIMEOUT_MS),
      });

      const parsed = safeParseJSONArray(raw);
      console.log(`[Onyx Flow] -> Parsed object successfully for chunk ${c + 1}. Elements count:`, parsed.length);
      return parsed;
    } catch (err) {
      failedChunks++;
      console.error(`[Onyx Background] Gemini Nano semantic error on chunk ${c + 1}/${chunks.length}:`, err);
      // A dead base session (e.g. worker resumed after device sleep) fails every
      // clone/prompt — drop the cache so the next run recreates it.
      if (err instanceof DOMException && err.name === 'InvalidStateError') {
        aiSession = null;
      }
      return []; // Recover gracefully so the remaining chunk promises don't drop out
    } finally {
      if (session && session !== baseSession) {
        session.destroy?.();
      }
    }
  });

  if (failedChunks > 0) {
    console.warn(`[Onyx Flow] -> ${failedChunks}/${chunks.length} chunks failed — semantic coverage is incomplete; regex-layer findings are unaffected.`);
  }

  // Aggregate to unique entity texts (highest risk wins on conflict). Overlap
  // chunks and repeated values collapse here.
  const byText = new Map<string, any>();
  for (const entity of resultsArray.flat()) {
    const entityText = typeof entity?.text === 'string' ? entity.text.trim() : '';
    if (entityText.length < 2) continue;
    const prev = byText.get(entityText);
    if (!prev || (SEVERITY_ORDER[entity.risk] ?? 0) > (SEVERITY_ORDER[prev.risk] ?? 0)) {
      byText.set(entityText, entity);
    }
  }

  // Locate every occurrence in the original text so start/end are exact for
  // redaction — chunk offsets are never trusted (chunks are trimmed/overlapped).
  // Texts not found verbatim are dropped: the extraction contract requires
  // verbatim spans, so a miss means the model paraphrased or hallucinated.
  const mapped: DetectedEntity[] = [];
  for (const [entityText, entity] of byText) {
    const positions = findAllOccurrences(text, entityText);
    if (positions.length === 0) {
      console.warn(`[Onyx Flow] -> Dropping non-verbatim entity "${entityText.slice(0, 60)}" (not found in source text).`);
      continue;
    }
    for (const start of positions) {
      mapped.push({
        text: entityText,
        word: entityText,
        type: entity.type || 'CONFIDENTIAL',
        subtype: entity.subtype || 'semantic_fallback',
        confidence: 0.9,
        start,
        end: start + entityText.length,
        source: 'semantic' as const,
        risk: entity.risk || 'MEDIUM',
      });
    }
  }

  console.log(`[Onyx Flow] -> geminiSemanticDetector finished. Unique entities: ${byText.size}, mapped occurrences: ${mapped.length}.`);
  return mapped;
}

// ============================================================
// PROMPT INTERCEPTION SUPPORT
// ============================================================

const RECOMMENDATIONS: Record<string, string> = {
  EMAIL: 'Replace with an [EMAIL] placeholder before sending.',
  PHONE: 'Replace with a [PHONE] placeholder before sending.',
  IDENTIFIER: 'Remove the national ID; use [PERSON_ID] instead.',
  FINANCIAL: 'Mask financial figures with [METRIC_VALUE] placeholders.',
  SECRET: 'Never share credentials with AI tools. Remove and rotate this secret.',
  SOURCE_CODE: 'Remove the code block; describe the logic in plain words instead.',
  LOCATION: 'Remove the address or generalize it to city level.',
  PERSON: 'Refer to the person by role instead of real name.',
  ORGANIZATION: 'Use [COMPANY] placeholders for organization names.',
  CONFIDENTIAL: 'Remove internal or confidential details before sending.',
  LEGAL: 'Remove legal document references before sending.',
};

const SEVERITY_ORDER: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

interface InterceptIssue {
  type: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  text: string;
  recommendation: string;
  file?: string;
}

function entityToIssue(entity: any, file?: string): InterceptIssue {
  const type = entity.type || 'CONFIDENTIAL';
  const label = entity.subtype && entity.subtype !== 'semantic_fallback'
    ? `${type} · ${String(entity.subtype).replace(/_/g, ' ')}`
    : type;
  return {
    type: label,
    severity: (entity.risk as InterceptIssue['severity']) || 'MEDIUM',
    text: entity.word || entity.text || '(pattern match)',
    recommendation: RECOMMENDATIONS[type] || 'Review and remove sensitive content before sending.',
    ...(file ? { file } : {}),
  };
}

function overallRisk(issues: InterceptIssue[]): string {
  let highest = 'LOW';
  for (const issue of issues) {
    if ((SEVERITY_ORDER[issue.severity] ?? 0) > (SEVERITY_ORDER[highest] ?? 0)) {
      highest = issue.severity;
    }
  }
  return highest;
}

async function getConfiguredUserId(): Promise<string> {
  try {
    const stored = await browser.storage.sync.get('onyx_user_id');
    const userId = (stored as Record<string, unknown>)?.onyx_user_id;
    return typeof userId === 'string' && userId ? userId : 'demo-user@onyx.dev';
  } catch {
    return 'demo-user@onyx.dev';
  }
}

async function handleAnalyzePrompt(message: any, sender: any, sendResponse: (r: any) => void) {
  try {
    const text: string = message.text || '';
    const fileFindings: Array<{ fileName: string; breaches: any[] }> = message.fileFindings || [];

    // 1. On-device classification of the prompt text (regex + Gemini Nano)
    const result = text.trim()
      ? await runLocalClassification(text, 'STANDARD')
      : { entities: [] as any[] };

    const issues: InterceptIssue[] = (result.entities || []).map((e: any) => entityToIssue(e));

    // 2. Merge findings from previously attached PDFs
    for (const finding of fileFindings) {
      for (const breach of finding.breaches || []) {
        issues.push(entityToIssue(breach, finding.fileName));
      }
    }

    // Sort most severe first, as the modal renders top-down
    issues.sort((a, b) => (SEVERITY_ORDER[b.severity] ?? 0) - (SEVERITY_ORDER[a.severity] ?? 0));

    const riskLevel = overallRisk(issues);
    const tabUrl = sender.tab?.url || sender.url;
    const sourceTool = getCleanDestination(undefined, tabUrl);
    const userId = await getConfiguredUserId();

    // 3. Persist the interception record BEFORE the user decides (immutable audit trail)
    let recordId: string | null = null;
    try {
      const { data, error } = await supabase
        .from('prompt_interceptions')
        .insert([{
          user_id: userId,
          source_tool: sourceTool,
          prompt_excerpt: text.slice(0, 500),
          prompt_length: text.length,
          file_names: fileFindings.map((f) => f.fileName),
          detected_issues: issues,
          total_issues: issues.length,
          risk_classification: riskLevel,
          user_action: riskLevel === 'LOW' ? 'auto_allowed' : null,
          is_blocked: false,
          ...(riskLevel === 'LOW' ? { decision_at: new Date().toISOString() } : {}),
        }])
        .select('id')
        .single();

      if (error) {
        console.error('[Onyx DB Error] Interception log failed:', error.message);
      } else {
        recordId = data?.id ?? null;
      }
    } catch (dbErr) {
      console.error('[Onyx DB Exception] Interception write failed:', dbErr);
    }

    sendResponse({ success: true, riskLevel, issues, recordId });
  } catch (err) {
    console.error('[Onyx Background] ANALYZE_PROMPT error:', err);
    sendResponse({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}

async function handleLogDecision(message: any, sendResponse: (r: any) => void) {
  try {
    const { recordId, action } = message;
    const { error } = await supabase
      .from('prompt_interceptions')
      .update({
        user_action: action,
        is_blocked: action === 'cancel',
        decision_at: new Date().toISOString(),
      })
      .eq('id', recordId);

    if (error) {
      console.error('[Onyx DB Error] Decision log failed:', error.message);
      sendResponse({ success: false, error: error.message });
    } else {
      console.log(`[Onyx DB] Decision "${action}" logged for record ${recordId}.`);
      sendResponse({ success: true });
    }
  } catch (err) {
    console.error('[Onyx Background] LOG_DECISION error:', err);
    sendResponse({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}

export default defineBackground(() => {
  console.log('[Onyx] Service worker registered.');

  console.log('[Onyx Flow] -> Registering geminiSemanticDetector as the semantic fallback...');
  registerSemanticDetector(geminiSemanticDetector);

  console.log('[Onyx Flow] -> Adding runtime onMessage listener...');
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log(`[Onyx Flow] -> Message received via runtime listener. Action Type: "${message?.type}"`);

    if (message.type === 'ANALYZE_PROMPT') {
      handleAnalyzePrompt(message, sender, sendResponse);
      return true; // async response
    }

    if (message.type === 'LOG_DECISION') {
      handleLogDecision(message, sendResponse);
      return true; // async response
    }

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
