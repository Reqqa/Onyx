import { browser } from 'wxt/browser';
import { defineBackground } from '#imports';
import { runLocalClassification, registerSemanticDetector, DetectedEntity } from '../utils/classifier';
import { supabase } from '../utils/supabase'; // Scoped background DB runner

// NOTE: parsePdfFile (message-based wrapper) and extractPdfText (direct pdf.js call)
// are both REMOVED from background.ts. pdf.js cannot run in a service worker context
// (dynamic import() is disallowed here). Parsing now happens in an offscreen document.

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

async function createSession(lm: any): Promise<any> {
  const sampling = { temperature: 0.1, topK: 1 };
  try {
    return await lm.create({
      ...sampling,
      initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
    });
  } catch (err) {
<<<<<<< HEAD
    if (err instanceof DOMException) {
      console.warn(`[Onyx Flow] -> initialPrompts create failed (${err.name}: ${err.message}). Retrying with legacy shape...`);
    } else {
      console.warn('[Onyx Flow] -> initialPrompts create failed, retrying with legacy systemPrompt shape...', err);
    }

    try {
      const session = await lm.create({ ...sampling, systemPrompt: SYSTEM_PROMPT });
      const elapsedMs = Date.now() - startTime;
      console.log(`[Onyx] createSession (fallback): Completed in ${elapsedMs}ms`);
      return session;
    } catch (fallbackErr) {
      if (fallbackErr instanceof DOMException) {
        console.error(`[Onyx Flow] -> Fallback create session failed: ${fallbackErr.name} - ${fallbackErr.message}`);
      }
      throw fallbackErr;
    }
  }
}

function getLanguageModelBinding(): any {
  return (globalThis as any).ai?.languageModel
    || (globalThis as any).ai?.assistant
    || (globalThis as any).LanguageModel;
}

async function getSession(): Promise<any> {
  if (aiSession) {
    console.log(`[Onyx] Reusing existing session`);
    return aiSession;
  }

  if (sessionInitPromise) {
    console.log(`[Onyx] Waiting for in-flight session creation...`);
    return sessionInitPromise;
  }

  sessionInitPromise = (async () => {
    console.log(`[Onyx] Creating new Gemini Nano session...`);
    const startTime = Date.now();

    const lm = getLanguageModelBinding();
    if (!lm) {
      console.warn('[Onyx] AI LanguageModel is undefined. Extension will fall back to regex-only.');
      return null;
    }

    try {
      const status = await lm.availability();
      console.log(`[Onyx] Gemini Nano availability:`, status);

      if (status === 'unavailable' || status === 'no') {
        console.warn('[Onyx] Gemini Nano is unavailable on this device. Falling back to regex-only.');
        return null;
      }

      if (status === 'downloadable') {
        console.log('[Onyx] Model status is "downloadable". Attempting execution to trigger background download sync...');
      }

      console.log(`[Onyx] Calling lm.create()...`);
      aiSession = await createSession(lm);

      const elapsedMs = Date.now() - startTime;
      console.log(`[Onyx] ✓ Session created successfully in ${elapsedMs}ms`);
      return aiSession;
    } catch (err) {
      if (err instanceof DOMException) {
        console.error(`[Onyx] Error initializing Gemini Nano session (DOMException Details):`);
        console.error(`  -> Code Name: ${err.name}`);
        console.error(`  -> Reason/Message: ${err.message}`);
      } else {
        console.error('[Onyx] Error initializing Gemini Nano session:', err);
      }
      return null;
    } finally {
      sessionInitPromise = null;
    }
  })();

  return sessionInitPromise;
}

function invalidateSession() {
  try {
    aiSession?.destroy?.();
  } catch {
    // session already dead, nothing to clean up
  }
  aiSession = null;
}

function warmSessionInBackground() {
  Promise.resolve(getSession()).catch((err: unknown) => console.warn('[Onyx] Session warm-up failed:', err));
}

=======
    console.warn('[Onyx Flow] -> initialPrompts create failed, retrying with legacy systemPrompt shape...', err);
    return await lm.create({ ...sampling, systemPrompt: SYSTEM_PROMPT });
  }
}

>>>>>>> parent of 543a180 (Bug 3 fixed)
function normalizeToArray(obj: any): any[] {
  if (!obj) return [];
  if (Array.isArray(obj)) return obj;
  if (obj.breaches && Array.isArray(obj.breaches)) return obj.breaches;
  if (obj.data && Array.isArray(obj.data)) return obj.data;
  if (obj.items && Array.isArray(obj.items)) return obj.items;
  if (typeof obj === 'object' && (obj.text || obj.type)) {
    console.log('[Onyx Flow] -> Object structure detected instead of Array. Wrapping object.');
    return [obj];
  }
  return [];
}

function safeParseJSONArray(raw: string): any[] {
  let clean = (raw || '').trim();
  clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  if (clean === ']' || clean === '[]' || !clean) {
    console.log('[Onyx Flow] -> Detected empty state or lone bracket. Safely returning empty array.');
    return [];
  }

  let fixed = clean.endsWith(']') && !clean.startsWith('[') ? '[' + clean : clean;
  fixed = fixed.replace(/,\s*([\]}])/g, '$1');

  try {
    const parsedObj = JSON.parse(fixed);
    return normalizeToArray(parsedObj);
  } catch (err) {
    console.warn('[Onyx Flow] -> Standard JSON.parse failed. Attempting structural recovery...');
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

async function getSession() {
  if (aiSession) {
    return aiSession;
  }

  const lm = (globalThis as any).ai?.languageModel
    || (globalThis as any).ai?.assistant
    || (globalThis as any).LanguageModel;

  if (!lm) {
    console.warn('[Onyx] AI LanguageModel is undefined. Extension will fall back to regex-only.');
    return null;
  }

  try {
    const status = await lm.availability();
    if (status === 'unavailable' || status === 'no') {
      console.warn('[Onyx] Gemini Nano is unavailable on this device. Falling back to regex-only.');
      return null;
    }

    aiSession = await createSession(lm);
    return aiSession;
  } catch (err) {
    console.error('[Onyx] Error initializing Gemini Nano session:', err);
    return null;
  }
}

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

    const domain = hostname.replace('www.', '');
    return domain.charAt(0).toUpperCase() + domain.slice(1);
  } catch {
    return 'Unknown AI Platform';
  }
}

const CHUNK_TIMEOUT_MS = 60_000;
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

// ============================================================
// FALLBACK RISK DETECTOR (Keyword-Based)
// ============================================================

function detectBasicRisks(text: string): string[] {
  const risks: Set<string> = new Set();

  if (/\b\d{3}-\d{2}-\d{4}\b/.test(text)) risks.add('SSN');
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text)) risks.add('Email');
  if (/\b(\d{3}[-.]?\d{3}[-.]?\d{4}|(\d{1,2}[-.]?)?\d{3}[-.]?\d{3}[-.]?\d{4})\b/.test(text)) risks.add('PhoneNumber');
  if (/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/.test(text)) risks.add('CreditCard');
  if (/(?:api[_-]?key|token|secret|password|auth|apikey|api_key)\s*[:=]\s*['""]?[\w\-_\.]{20,}['""]?/i.test(text)) risks.add('ApiKey');
  if (/(mongodb|mysql|postgresql|redis|oracle|sqlserver)[+:\/]|connection[_-]?string|db[_-]?url/i.test(text)) risks.add('DatabaseConnection');
  if (/-----BEGIN PRIVATE KEY-----/i.test(text)) risks.add('PrivateKey');
  if (/(AKIA|GOOG)[0-9A-Z]{16}/.test(text)) risks.add('CloudCredentials');
  if (/confidential|proprietary|internal only|restricted|do not distribute|classified/i.test(text)) risks.add('ConfidentialMarker');

  return Array.from(risks);
}

// ============================================================
// TIMEOUT WRAPPER FOR GEMINI
// ============================================================

async function callGeminiWithTimeout(
  text: string,
  timeoutMs: number = 5000
): Promise<any> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const result = await Promise.race([
      (globalThis as any).ai?.languageModel?.prototype?.prompt?.(text, {
        signal: controller.signal
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs + 100)
      )
    ]);

    clearTimeout(timeoutId);
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('timeout') || msg.includes('AbortError')) {
      console.warn(`[Onyx] Gemini timeout (${timeoutMs}ms), using fallback`);
      return null;
    }
    throw err;
  }
}

function aggregateRiskLevels(levels: (string | undefined)[]): 'LOW' | 'MEDIUM' | 'HIGH' {
  const riskMap = { HIGH: 3, MEDIUM: 2, LOW: 1, UNKNOWN: 0 };
  const maxRisk = Math.max(...levels.map(level => riskMap[level as keyof typeof riskMap] || 0));
  if (maxRisk >= 3) return 'HIGH';
  if (maxRisk >= 2) return 'MEDIUM';
  return 'LOW';
}

async function geminiSemanticDetector(text: string): Promise<DetectedEntity[]> {
  const baseSession = await getSession();
  if (!baseSession) {
    return [];
  }

  const chunks = chunkTextBySentence(text, 3500);
  const BATCH_SIZE = 1;
  const TIMEOUT_PER_CHUNK = 5000; // ⚙️ TIMEOUT FOR EACH CHUNK
  let failedChunks = 0;

  const resultsArray = await processInBatches(chunks, BATCH_SIZE, async (chunk, c) => {
    let session: any = null;
    try {
      if (typeof baseSession.clone === 'function') {
        session = await baseSession.clone();
      } else {
        const lm = (globalThis as any).ai?.languageModel || (globalThis as any).ai?.assistant || (globalThis as any).LanguageModel;
        session = await createSession(lm);
      }

      // ✅ FIX 1: Add timeout wrapper
      const raw: string = await Promise.race([
        session.prompt(chunk, {
          responseConstraint: responseSchema,
          omitResponseConstraintInput: true,
          signal: AbortSignal.timeout(CHUNK_TIMEOUT_MS),
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error(`Chunk timeout after ${TIMEOUT_PER_CHUNK}ms`)), TIMEOUT_PER_CHUNK)
        )
      ]);

      const parsed = safeParseJSONArray(raw);
      return parsed;
    } catch (err) {
      failedChunks++;
      const errMsg = err instanceof Error ? err.message : String(err);
      const isTimeout = errMsg.includes('timeout') || errMsg.includes('AbortError');

      if (isTimeout) {
        console.warn(`[Onyx Background] Gemini timeout on chunk ${c + 1}/${chunks.length}, using fallback`);
        // ✅ FIX 2: Use fallback on timeout
        const risks = detectBasicRisks(chunk);
        if (risks.length > 0) {
          console.log(`[Onyx Background] Fallback detected risks: ${risks.join(', ')}`);
          return risks.map(risk => ({
            text: risk,
            type: 'CONFIDENTIAL',
            subtype: 'fallback_detection',
            risk: 'MEDIUM'
          }));
        }
        return [];
      }

<<<<<<< HEAD
      if (err instanceof DOMException) {
        console.error(`[Onyx] Gemini Nano DOMException on chunk ${c + 1}/${chunks.length}: ${err.name} - ${err.message}`);
        if (err.name === 'InvalidStateError') {
          invalidateSession();
        }
      } else {
        console.error(`[Onyx] Gemini Nano generic error on chunk ${c + 1}/${chunks.length}:`, err);
=======
      console.error(`[Onyx Background] Gemini Nano semantic error on chunk ${c + 1}/${chunks.length}:`, err);

      if (err instanceof DOMException && err.name === 'InvalidStateError') {
        aiSession = null;
>>>>>>> parent of 543a180 (Bug 3 fixed)
      }
      return [];
    } finally {
      if (session && session !== baseSession) {
        session.destroy?.();
      }
    }
  });

  if (failedChunks > 0) {
    console.warn(`[Onyx Flow] -> ${failedChunks}/${chunks.length} chunks failed — using fallback detector.`);
  }

  const byText = new Map<string, any>();
  for (const entity of resultsArray.flat()) {
    const entityText = typeof entity?.text === 'string' ? entity.text.trim() : '';
    if (entityText.length < 2) continue;
    const prev = byText.get(entityText);
    if (!prev || (SEVERITY_ORDER[entity.risk] ?? 0) > (SEVERITY_ORDER[prev.risk] ?? 0)) {
      byText.set(entityText, entity);
    }
  }

  const mapped: DetectedEntity[] = [];
  for (const [entityText, entity] of byText) {
    const positions = findAllOccurrences(text, entityText);
    if (positions.length === 0) continue;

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

    const result = text.trim()
      ? await runLocalClassification(text, 'STANDARD')
      : { entities: [] as any[] };

    const issues: InterceptIssue[] = (result.entities || []).map((e: any) => entityToIssue(e));

    for (const finding of fileFindings) {
      for (const breach of finding.breaches || []) {
        issues.push(entityToIssue(breach, finding.fileName));
      }
    }

    issues.sort((a, b) => (SEVERITY_ORDER[b.severity] ?? 0) - (SEVERITY_ORDER[a.severity] ?? 0));

    const riskLevel = overallRisk(issues);
    const tabUrl = sender.tab?.url || sender.url;
    const sourceTool = getCleanDestination(undefined, tabUrl);
    const userId = await getConfiguredUserId();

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

// ============================================================
// OFFSCREEN DOCUMENT MANAGEMENT (for PDF parsing via pdf.js)
// ============================================================
// pdf.js cannot run inside the service worker: it falls back to a "fake worker"
// implementation that uses dynamic import(), which MV3 service workers disallow.
// An offscreen document has a real DOM + Worker support, so parsing happens there.

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreenDocument() {
  const existing = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (existing.length > 0) return;

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }

  creatingOffscreen = chrome.offscreen.createDocument({
    url: chrome.runtime.getURL('offscreen.html'),
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: 'Parse PDF files using pdf.js, which requires a real Worker/DOM context.',
  });
  await creatingOffscreen;
  creatingOffscreen = null;
}

export default defineBackground(() => {
  console.log('[Onyx] Service worker registered.');

  registerSemanticDetector(geminiSemanticDetector);

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {

    if (message.type === 'ANALYZE_PROMPT') {
      handleAnalyzePrompt(message, sender, sendResponse);
      return true; // async response
    }

    if (message.type === 'LOG_DECISION') {
      handleLogDecision(message, sendResponse);
      return true; // async response
    }

    if (message.type === 'PARSE_AND_PROCESS_PDF') {
      (async () => {
        try {
          const uint8 = new Uint8Array(message.fileData);
          let binary = '';
          const chunkSize = 8192;
          for (let i = 0; i < uint8.length; i += chunkSize) {
            binary += String.fromCharCode(...uint8.subarray(i, i + chunkSize));
          }
          const base64Data = btoa(binary);

          // ✅ FIX 3: Add timeout for offscreen document creation
          await Promise.race([
            ensureOffscreenDocument(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Offscreen creation timeout')), 15000))
          ]);

          // 2. WAIT 500ms for the module script to finish loading its listener (The Race Condition Fix)
          await new Promise(resolve => setTimeout(resolve, 500));

          // ✅ FIX 4: Add timeout for offscreen PDF parsing
          const parseResponse = await Promise.race([
            chrome.runtime.sendMessage({
              type: 'OFFSCREEN_PARSE_PDF',
              base64: base64Data,
              fileName: message.fileName,
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('PDF parsing timeout')), 30000))
          ]);

          if (!parseResponse?.success || !parseResponse.text) {
            throw new Error(parseResponse?.error || 'Offscreen document failed to parse PDF.');
          }

          // 3. Classify the extracted text
          const result = await runLocalClassification(parseResponse.text, 'STANDARD');
          const entities = result.entities || [];
          const tabUrl = sender.tab?.url || sender.url;
          const cleanDestination = getCleanDestination(undefined, tabUrl);

          // 4. Build and log the dashboard payload
          const dashboardPayload = {
            timestamp: new Date().toISOString(),
            file_name: message.fileName || 'unnamed_document.pdf',
            status: entities.length > 0 ? 'BREACH_DETECTED' : 'CLEAN',
            total_breaches: entities.length,
            risk_score: entities.length > 5 ? 'HIGH' : entities.length > 0 ? 'MEDIUM' : 'LOW',
            destination: cleanDestination,
            breaches: entities.map((entity: any) => ({
              type: entity.type || 'UNKNOWN',
              word: entity.word ? entity.word.replace(/^##/, '') : (entity.text || ''),
              risk: entity.risk || 'MEDIUM',
              confidence: entity.confidence || 0.9
            }))
          };

          try {
            const { error } = await supabase.from('privacy_breaches').insert([dashboardPayload]);
            if (error) console.error('[Onyx DB Error] Global log save failed:', error.message);
          } catch (dbErr) {
            console.error('[Onyx DB Exception] Network write execution blocked/failed:', dbErr);
          }

          // 5. Return final payload to the content script notification UI
          sendResponse({ success: true, payload: dashboardPayload });

        } catch (err) {
          console.error('[Onyx Background] PARSE_AND_PROCESS_PDF error:', err);

          // ✅ FIX 5: Graceful fallback on timeout
          const errorMsg = err instanceof Error ? err.message : String(err);
          if (errorMsg.includes('timeout')) {
            console.warn('[Onyx] PDF processing timeout, returning clean status to allow send');
            sendResponse({
              success: true,
              payload: {
                timestamp: new Date().toISOString(),
                file_name: message.fileName || 'unnamed_document.pdf',
                status: 'TIMEOUT',
                total_breaches: 0,
                risk_score: 'LOW',
                destination: 'Unknown',
                breaches: []
              }
            });
          } else {
            sendResponse({ success: false, error: errorMsg });
          }
        }
      })();
      return true; // Keep message channel open for async response
    }
  }); // <-- Closes browser.runtime.onMessage.addListener
}); // <-- Closes defineBackground
