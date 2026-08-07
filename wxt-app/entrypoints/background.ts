import { browser } from 'wxt/browser';
import { defineBackground } from '#imports';
import { runLocalClassification, DetectedEntity, deriveCategoryFromEntities, rewriteWithPlaceholders, stripPlaceholderEntities, normalizeEntityRisks } from '../utils/classifier';
import { supabase } from '../utils/supabase'; // Scoped background DB runner

// NOTE: parsePdfFile (message-based wrapper) and extractPdfText (direct pdf.js call)
// are both REMOVED from background.ts. pdf.js cannot run in a service worker context
// (dynamic import() is disallowed here). Parsing now happens in an offscreen document.

// ============================================================
// OPTIMIZATION #6: System prompt compressed further (< half the
// original token count). Same entity types, same risk levels,
// same JSON tuple output. No behavior change.
// ============================================================
const SYSTEM_PROMPT = `Extract ONLY truly sensitive, confidential, or private entities. JSON array only, no prose.
Rules:
- DO NOT flag generic job titles, public concepts, common tech terms, or roles (e.g. "AI ENGINEER", "Software Developer", "Python").
- DO NOT flag general knowledge or educational questions.
- DO extract real names, specific company names, internal project codenames, API keys, and private data.
Types: PERSON,EMAIL,PHONE,LOCATION,IDENTIFIER,FINANCIAL,SECRET,SOURCE_CODE,LEGAL,ORGANIZATION,CONFIDENTIAL
Risk: CRITICAL=secrets/creds, HIGH=IDs/financial/location/person, MEDIUM=email/phone/confidential, LOW=other
Output: [["text","TYPE","RISK"],...]`;

// ============================================================
// OPTIMIZATION #9 (unchanged schema — required for structured output)
// ============================================================
const responseSchema = {
  type: 'array',
  items: {
    type: 'array',
    prefixItems: [
      { type: 'string' }, // text
      { type: 'string' }, // type (any string; we validate/coerce afterward)
      { type: 'string' }, // risk (any string; we validate/coerce afterward)
    ],
    minItems: 3,
    maxItems: 3,
  },
};

type GeminiTuple = [string, string, string];

interface RawSemanticEntity {
  text: string;
  type: DetectedEntity['type'];
  subtype: string;
  risk: DetectedEntity['risk'];
}

const VALID_ENTITY_TYPES = new Set([
  'PERSON',
  'ORGANIZATION',
  'LOCATION',
  'EMAIL',
  'PHONE',
  'IDENTIFIER',
  'FINANCIAL',
  'SECRET',
  'SOURCE_CODE',
  'LEGAL',
  'CONFIDENTIAL',
]);
const VALID_RISK_LEVELS = new Set(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

function coerceEntityType(value: string): DetectedEntity['type'] {
  const upper = (value || '').toUpperCase();
  return (VALID_ENTITY_TYPES.has(upper) ? upper : 'CONFIDENTIAL') as DetectedEntity['type'];
}

function coerceRiskLevel(value: string): DetectedEntity['risk'] {
  const upper = (value || '').toUpperCase();
  return (VALID_RISK_LEVELS.has(upper) ? upper : 'MEDIUM') as DetectedEntity['risk'];
}

function expandTuple(t: GeminiTuple): RawSemanticEntity {
  return { text: t[0], type: coerceEntityType(t[1]), subtype: 'semantic', risk: coerceRiskLevel(t[2]) };
}

// ============================================================
// OPTIMIZATION #1: Persistent singleton Gemini session
// (unchanged — OPTIMIZATION #14 requires we never recreate it
// except on InvalidStateError)
// ============================================================
let aiSession: any = null;
let sessionInitPromise: Promise<any> | null = null;

async function createSession(lm: any): Promise<any> {
  console.log(`[Onyx] createSession: Calling lm.create()...`);
  const startTime = Date.now();

  const sampling = { temperature: 0.1, topK: 1 };
  try {
    const session = await lm.create({
      ...sampling,
      initialPrompts: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: 'what is an AI ENGINEER and what does it do on a day to day basis' },
        { role: 'model', content: '[]' },
        { role: 'user', content: 'Contact John at Acme Corp regarding internal project Apex' },
        { role: 'model', content: '[["John","PERSON","HIGH"],["Acme Corp","ORGANIZATION","MEDIUM"],["project Apex","CONFIDENTIAL","MEDIUM"]]' }
      ],
    });

    const elapsedMs = Date.now() - startTime;
    console.log(`[Onyx] createSession: Completed in ${elapsedMs}ms`);
    return session;
  } catch (err) {
    console.warn('[Onyx Flow] -> initialPrompts create failed, retrying with legacy systemPrompt shape...', err);
    const session = await lm.create({ ...sampling, systemPrompt: SYSTEM_PROMPT });

    const elapsedMs = Date.now() - startTime;
    console.log(`[Onyx] createSession (fallback): Completed in ${elapsedMs}ms`);
    return session;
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

      console.log(`[Onyx] Calling lm.create()...`);
      aiSession = await createSession(lm);

      const elapsedMs = Date.now() - startTime;
      console.log(`[Onyx] ✓ Session created successfully in ${elapsedMs}ms`);
      return aiSession;
    } catch (err) {
      console.error('[Onyx] Error initializing Gemini Nano session:', err);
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

function parseSemanticResponse(raw: string): RawSemanticEntity[] {
  const parsed = safeParseJSONArray(raw);
  const out: RawSemanticEntity[] = new Array(parsed.length);
  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i];
    out[i] = Array.isArray(item)
      ? expandTuple(item as GeminiTuple)
      : {
          text: item?.text ?? '',
          type: coerceEntityType(item?.type ?? ''),
          subtype: item?.subtype ?? 'semantic',
          risk: coerceRiskLevel(item?.risk ?? ''),
        };
  }
  return out;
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

// ============================================================
// OPTIMIZATION #1 (of the refactor prompt): smaller chunk size —
// Gemini Nano is substantially faster on smaller contexts.
// ============================================================
const DEFAULT_MAX_CHUNK_CHARS = 2500;
const DEFAULT_OVERLAP_CHARS = 300;

// ============================================================
// OPTIMIZATION #2: fixed-length chunking instead of sentence-regex
// chunking. Deterministic, preserves overlap and ordering, and is
// cache-compatible (same chunk boundaries -> same hash on rerun of
// identical input).
// ============================================================
function chunkText(
  text: string,
  size: number = DEFAULT_MAX_CHUNK_CHARS,
  overlap: number = DEFAULT_OVERLAP_CHARS,
): string[] {
  if (text.length <= size) return text ? [text] : [];

  const chunks: string[] = [];
  const step = size - overlap;
  for (let start = 0; start < text.length; start += step) {
    const end = Math.min(start + size, text.length);
    chunks.push(text.slice(start, end));
    if (end === text.length) break;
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

const CHUNK_TIMEOUT_MS = 90_000;
const MAX_OCCURRENCES_PER_ENTITY = 50;

// ============================================================
// OPTIMIZATION #9: Indexed position mapping, now with a per-instance
// memoization cache so a given entity text is only ever searched once
// per document, even if looked up more than once.
// ============================================================
class DocumentIndex {
  private readonly lowerText: string;
  private readonly occurrenceCache = new Map<string, number[]>();

  constructor(private readonly text: string) {
    this.lowerText = text.toLowerCase();
  }

  findOccurrences(needle: string): number[] {
    const cached = this.occurrenceCache.get(needle);
    if (cached) return cached;

    const positions: number[] = [];
    let idx = this.text.indexOf(needle);
    while (idx !== -1 && positions.length < MAX_OCCURRENCES_PER_ENTITY) {
      positions.push(idx);
      idx = this.text.indexOf(needle, idx + 1);
    }

    if (positions.length === 0) {
      const lowerNeedle = needle.toLowerCase();
      idx = this.lowerText.indexOf(lowerNeedle);
      while (idx !== -1 && positions.length < MAX_OCCURRENCES_PER_ENTITY) {
        positions.push(idx);
        idx = this.lowerText.indexOf(lowerNeedle, idx + 1);
      }
    }

    this.occurrenceCache.set(needle, positions);
    return positions;
  }
}

// ============================================================
// OPTIMIZATION #5 / #13: Chunk-level result cache, keyed by content
// hash. Hash is computed exactly once per chunk and checked before
// any further preprocessing work happens.
// ============================================================
const chunkResultCache = new Map<string, RawSemanticEntity[]>();
const CHUNK_CACHE_MAX_ENTRIES = 500;

async function sha256(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function rememberChunkResult(hash: string, entities: RawSemanticEntity[]) {
  if (chunkResultCache.size >= CHUNK_CACHE_MAX_ENTRIES) {
    const oldestKey = chunkResultCache.keys().next().value;
    if (oldestKey !== undefined) chunkResultCache.delete(oldestKey);
  }
  chunkResultCache.set(hash, entities);
}

// ============================================================
// FALLBACK RISK DETECTOR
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

function aggregateRiskLevels(levels: (string | undefined)[]): 'LOW' | 'MEDIUM' | 'HIGH' {
  const riskMap = { HIGH: 3, MEDIUM: 2, LOW: 1, UNKNOWN: 0 };
  const maxRisk = Math.max(...levels.map((level) => riskMap[level as keyof typeof riskMap] || 0));
  if (maxRisk >= 3) return 'HIGH';
  if (maxRisk >= 2) return 'MEDIUM';
  return 'LOW';
}

// ============================================================
// OPTIMIZATION #11 (original): Progress feedback
// ============================================================
type ProgressStage =
  | 'reading_pdf'
  | 'extracting_text'
  | 'running_regex'
  | 'running_gliner'
  | 'filtering_for_semantic'
  | 'gemini_reasoning'
  | 'merging_results'
  | 'saving_audit_log'
  | 'complete';

// browser.runtime.sendMessage from the service worker does NOT reach content
// scripts; progress must be delivered to the originating tab explicitly.
function reportProgress(tabId: number | undefined, requestId: string, stage: ProgressStage, detail?: string) {
  if (tabId === undefined) return; // no tab to deliver to (e.g. internal warm-up)
  try {
    Promise.resolve(
      browser.tabs.sendMessage(tabId, {
        type: 'ONYX_PROGRESS',
        requestId,
        stage,
        detail,
        timestamp: Date.now(),
      })
    ).catch((_err: unknown) => {
      // Content script gone (tab closed / navigated) — safe to ignore.
    });
  } catch {
    // sendMessage can throw synchronously if the context is torn down.
  }
}

// ============================================================
// OPTIMIZATION #3: Gemini only receives regions not already covered by
// regex/GLiNER spans. buildSemanticInput logic is UNCHANGED (same masking
// algorithm, same [REDACTED] behavior, same output for identical input) —
// only the surrounding pipeline changes to feed it dramatically less text
// upstream (see geminiSemanticDetector's early-exit below).
// ============================================================
function buildSemanticInput(text: string, alreadyDetected: DetectedEntity[]): string {
  if (alreadyDetected.length === 0) return text;

  const spans = [...alreadyDetected]
    .filter((e) => typeof e.start === 'number' && typeof e.end === 'number')
    .sort((a, b) => a.start - b.start);

  let result = '';
  let cursor = 0;
  for (const span of spans) {
    if (span.start < cursor) continue; // overlapping span, already covered
    result += text.slice(cursor, span.start);
    result += '[REDACTED]';
    cursor = span.end;
  }
  result += text.slice(cursor);
  return result;
}

// ============================================================
// OPTIMIZATION #4: after masking, if nothing meaningful remains
// (empty / whitespace-only / only [REDACTED] tokens), skip Gemini
// entirely rather than sending a no-op prompt.
// ============================================================
const ONLY_REDACTED_AND_WHITESPACE_RE = /^(\s|\[REDACTED\])*$/;

function hasNoRemainingContent(semanticInput: string): boolean {
  if (!semanticInput || semanticInput.trim().length === 0) return true;
  return ONLY_REDACTED_AND_WHITESPACE_RE.test(semanticInput);
}

// ============================================================
// OPTIMIZATION #3 (original): Parallel chunk processing
// ============================================================
const GEMINI_BATCH_SIZE = 1;

// ============================================================
// FIX 2b: Prewarm-analysis concurrency control.
// Only exercised when content.ts's ENABLE_PREWARM_ANALYSIS flag is turned on;
// with the flag OFF (shipping default) no prewarm runs and these are inert
// (the mutex is uncontended, realAnalysisActive toggles harmlessly).
// ============================================================

// Count of REAL (non-prewarm) analyses in flight. A prewarm pass checks this
// between chunks and bails, so a real send is never stuck behind prewarm work.
let realAnalysisActive = 0;

// Serializes access to the shared Gemini session. Overlapping session.prompt()
// calls throw and invalidate the session, so every prompt goes through here —
// guaranteeing a prewarm prompt and a real prompt can never run concurrently.
let promptChain: Promise<unknown> = Promise.resolve();
function runPromptExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = promptChain.then(fn, fn);
  promptChain = run.then(() => undefined, () => undefined);
  return run;
}

async function geminiSemanticDetector(
  text: string,
  alreadyDetected: DetectedEntity[] = [],
  requestId: string = 'default',
  tabId?: number,
  isPrewarm: boolean = false,
): Promise<DetectedEntity[]> {
  console.log(`[Onyx] geminiSemanticDetector starting for requestId: ${requestId}`);

  const semanticInput = buildSemanticInput(text, alreadyDetected);

  // OPTIMIZATION #4: bail before even touching the session if nothing is left
  // to analyze — avoids an unnecessary session acquisition on the common case
  // where regex + GLiNER already covered the whole document.
  if (hasNoRemainingContent(semanticInput)) {
    console.log('[Onyx] No remaining content after masking — skipping Gemini entirely.');
    return [];
  }

  const session = await getSession();

  if (!session) {
    console.warn(`[Onyx] Session unavailable or failed to initialize. Skipping semantic detection.`);
    return [];
  }

  console.log(`[Onyx] Session acquired, proceeding with ${text.length} chars of text...`);

  const chunks = chunkText(semanticInput, DEFAULT_MAX_CHUNK_CHARS, DEFAULT_OVERLAP_CHARS);
  let failedChunks = 0;

  reportProgress(tabId, requestId, 'gemini_reasoning', `${chunks.length} chunk(s)`);

  const resultsArray = await processInBatches(chunks, GEMINI_BATCH_SIZE, async (chunk, c) => {
    // OPTIMIZATION #7: early exit for a chunk that's empty/whitespace only
    // (can happen at masked-region boundaries) — never call Gemini for it.
    if (chunk.trim().length === 0) {
      return [];
    }

    // Fix 2b: a real analysis preempts prewarm — abandon the rest of a prewarm
    // pass the moment a real ANALYZE_PROMPT is in flight.
    if (isPrewarm && realAnalysisActive > 0) {
      console.log(`[Onyx][2b] Prewarm yielding to real analysis at chunk ${c + 1}/${chunks.length}.`);
      return [];
    }

    reportProgress(tabId, requestId, 'gemini_reasoning', `chunk ${c + 1}/${chunks.length}`);

    // OPTIMIZATION #5/#13: hash computed once, checked before any other work.
    const hash = await sha256(chunk);
    const cached = chunkResultCache.get(hash);
    if (cached) {
      // Fix 2b: temporary metric — measures how often a real send benefits from
      // a chunk the prewarm pass already computed. Remove once 2b is decided.
      if (!isPrewarm) console.log(`[Onyx][2b-metric] Cache HIT on real send — chunk ${c + 1}/${chunks.length} (skipped Gemini)`);
      return cached;
    }
    if (!isPrewarm) console.log(`[Onyx][2b-metric] Cache MISS on real send — chunk ${c + 1}/${chunks.length} (calling Gemini)`);

    try {
      console.log(`[Onyx] Chunk ${c + 1}/${chunks.length}: Sending ${chunk.length} chars to Gemini Nano...`);
      console.log(`[Onyx] Session valid:`, !!session, `- Type: ${session?.constructor?.name}`);

      const startTime = Date.now();

      // Fix 2b: run the model call under the shared mutex so a prewarm prompt and
      // a real prompt never touch session.prompt() at the same time.
      const raw: string = await runPromptExclusive(async () => {
        let completed = false;
        let timeoutId: ReturnType<typeof setTimeout>;

        // FIX: Capture the timeout handle so it can be cleared
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            const elapsedMs = Date.now() - startTime;
            if (!completed) {
              console.error(`[Onyx] TIMEOUT FIRED: Chunk ${c + 1}/${chunks.length} exceeded ${elapsedMs}ms (limit: ${CHUNK_TIMEOUT_MS}ms)`);
              reject(new Error(`Chunk timeout after ${CHUNK_TIMEOUT_MS}ms`));
            }
          }, CHUNK_TIMEOUT_MS);
        });

        try {
          const result = await Promise.race([
            session.prompt(chunk, {
              responseConstraint: responseSchema,
              omitResponseConstraintInput: true,
            }),
            timeoutPromise,
          ]) as string;
          completed = true;
          return result;
        } finally {
          // FIX: Clean up the event loop!
          clearTimeout(timeoutId!);
        }
      });

      const elapsedMs = Date.now() - startTime;
      console.log(`[Onyx] ✓ Chunk ${c + 1}/${chunks.length} completed in ${elapsedMs}ms (response: ${raw.length} chars)`);

      const parsed = parseSemanticResponse(raw);
      rememberChunkResult(hash, parsed);
      return parsed;
    } catch (err) {
      failedChunks++;
      const errMsg = err instanceof Error ? err.message : String(err);
      const isTimeout = errMsg.includes('timeout') || errMsg.includes('AbortError');

      if (isTimeout) {
        console.warn(`[Onyx] Gemini Nano timeout on chunk ${c + 1}/${chunks.length} (${CHUNK_TIMEOUT_MS}ms). Falling back to regex-only detection.`);
        const risks = detectBasicRisks(chunk);
        if (risks.length > 0) {
          console.log(`[Onyx] Fallback regex found: ${risks.join(', ')}`);
          return risks.map((risk): RawSemanticEntity => ({
            text: risk,
            type: 'CONFIDENTIAL',
            subtype: 'fallback_detection',
            risk: 'MEDIUM',
          }));
        }
        return [];
      }

      console.error(`[Onyx] Gemini Nano error on chunk ${c + 1}/${chunks.length}:`, err);

      if (err instanceof DOMException && err.name === 'InvalidStateError') {
        invalidateSession();
      }
      return [];
    }
  });

  if (failedChunks > 0) {
    console.warn(`[Onyx] ${failedChunks}/${chunks.length} chunks timed out. Consider increasing CHUNK_TIMEOUT_MS if Gemini Nano is slow on your device.`);
  }

  // OPTIMIZATION #11/#15: single pass over the flattened batch results instead
  // of allocating an intermediate .flat() array before iterating.
  const byText = new Map<string, RawSemanticEntity>();
  for (const batch of resultsArray) {
    for (const entity of batch) {
      const entityText = typeof entity?.text === 'string' ? entity.text.trim() : '';
      if (entityText.length < 2) continue;
      const prev = byText.get(entityText);
      if (!prev || (SEVERITY_ORDER[entity.risk] ?? 0) > (SEVERITY_ORDER[prev.risk] ?? 0)) {
        byText.set(entityText, entity);
      }
    }
  }

  reportProgress(tabId, requestId, 'merging_results');

  const docIndex = new DocumentIndex(text);
  const mapped: DetectedEntity[] = [];
  for (const [entityText, entity] of byText) {
    const positions = docIndex.findOccurrences(entityText);
    if (positions.length === 0) continue;

    const type = entity.type || 'CONFIDENTIAL';
    const subtype = entity.subtype || 'semantic_fallback';
    const risk = entity.risk || 'MEDIUM';

    for (const start of positions) {
      mapped.push({
        text: entityText,
        word: entityText,
        type,
        subtype,
        confidence: 0.9,
        start,
        end: start + entityText.length,
        source: 'semantic' as const,
        risk,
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

// ============================================================
// APPROVAL DECISION NOTIFICATIONS
// ============================================================
// Spec §5: when an admin approves/rejects a request, push a native
// browser notification to the employee (in addition to the live popup
// update). Best-effort — a sleeping MV3 service worker can miss the
// realtime event, and the popup still reflects the decision on open.
// ============================================================

const notifiedApprovalIds = new Set<string>();

function showDecisionNotification(record: any) {
  const approved = (record?.admin_decision ?? record?.status) === 'APPROVED';
  const title = approved ? 'Onyx: Request Approved ✅' : 'Onyx: Request Not Approved ⛔';
  const feedback: string = record?.admin_feedback || '';
  const base = approved
    ? 'Your flagged prompt was approved. You can now send it.'
    : 'Your flagged prompt was not approved.';
  const message = feedback ? `${base}\n\n"${feedback}"` : base;

  try {
    // iconUrl is optional in MV3 Chrome; omit it to avoid a missing-asset failure.
    browser.notifications.create(`onyx_approval_${record.id}_${Date.now()}`, {
      type: 'basic',
      title,
      message,
      iconUrl: browser.runtime.getURL('/wxt.svg'),
      priority: 2,
    } as any).catch(() => {
      // Some Chrome builds reject the SVG iconUrl — retry without it.
      browser.notifications.create({ type: 'basic', title, message } as any).catch(() => {});
    });
  } catch {
    // notifications permission missing or context torn down — non-fatal.
  }
}

async function initApprovalNotifications() {
  try {
    const userId = await getConfiguredUserId();
    supabase
      .channel(`bg_approval_notify_${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'approval_requests',
          filter: `user_id=eq.${userId}`,
        },
        (payload: any) => {
          const rec = payload.new;
          // Only fire once, and only after an admin decision has been recorded.
          if (!rec?.admin_decision || notifiedApprovalIds.has(rec.id)) return;
          notifiedApprovalIds.add(rec.id);
          showDecisionNotification(rec);
        },
      )
      .subscribe();
  } catch (err) {
    console.warn('[Onyx] Approval notification subscription failed:', err);
  }
}

async function runClassificationPipeline(
  text: string,
  requestId: string,
  tabId?: number,
  isPrewarm: boolean = false,
): Promise<DetectedEntity[]> {
  if (!text.trim()) return [];

  // Fix 2b: mark real analyses so an in-flight prewarm can preempt itself.
  if (!isPrewarm) realAnalysisActive++;
  try {
    reportProgress(tabId, requestId, 'running_regex');
    reportProgress(tabId, requestId, 'running_gliner');
    const localResult = await runLocalClassification(text, 'STANDARD');
    const localEntities: DetectedEntity[] = localResult.entities || [];

    reportProgress(tabId, requestId, 'filtering_for_semantic');
    const semanticEntities = await geminiSemanticDetector(text, localEntities, requestId, tabId, isPrewarm);

    // Drop Onyx's own placeholders ([EMAIL_1], [NAME_2], …) so a sanitized
    // prompt isn't re-flagged, then cap contact-info risk so the semantic layer
    // can't escalate a lone email/phone into the HIGH/CRITICAL approval queue.
    return normalizeEntityRisks(
      stripPlaceholderEntities(text, [...localEntities, ...semanticEntities]),
    );
  } finally {
    if (!isPrewarm) realAnalysisActive--;
  }
}

async function handleAnalyzePrompt(message: any, sender: any, sendResponse: (r: any) => void) {
  const requestId = message.requestId || `req_${Date.now()}`;
  const tabId = sender.tab?.id;
  try {
    const text: string = message.text || '';
    const fileFindings: Array<{ fileName: string; breaches: any[] }> = message.fileFindings || [];
    const userId = await getConfiguredUserId();
    const tabUrl = sender.tab?.url || sender.url;
    const sourceTool = getCleanDestination(undefined, tabUrl);

    // ── Pre-check: if this exact prompt was already approved, skip classification ──
    let promptExcerpt = text.slice(0, 1000);
    if (!promptExcerpt.trim() && fileFindings.length > 0) {
      promptExcerpt = fileFindings
        .map(f => `[${f.fileName}] ${(f.breaches || []).map((b: any) => b.word || b.text).join(', ')}`)
        .join('\n')
        .slice(0, 1000);
    }

    const { data: priorApproval } = await supabase
      .from('approval_requests')
      .select('id')
      .eq('status', 'APPROVED')
      .eq('flagged_prompt_excerpt', promptExcerpt)
      .maybeSingle();

    if (priorApproval) {
      console.log('[Onyx] Prompt matches prior approval — auto-allowing.');
      reportProgress(tabId, requestId, 'complete');
      sendResponse({ success: true, riskLevel: 'LOW', riskScore: 0, issues: [], requiresApproval: false, recordId: null, rewrittenText: null, requestId });
      return;
    }
    // ─────────────────────────────────────────────────────────────────────────────

    const entities = await runClassificationPipeline(text, requestId, tabId);
    const rewrittenText = rewriteWithPlaceholders(text, entities);
    const issues: InterceptIssue[] = entities.map((e: any) => entityToIssue(e));

    for (const finding of fileFindings) {
      for (const breach of finding.breaches || []) {
        issues.push(entityToIssue(breach, finding.fileName));
      }
    }

    issues.sort((a, b) => (SEVERITY_ORDER[b.severity] ?? 0) - (SEVERITY_ORDER[a.severity] ?? 0));

    const riskLevel = overallRisk(issues);
    const requiresApproval = ['HIGH', 'CRITICAL'].includes(riskLevel);

    // FIX: Derive risk reason from ALL issues (text + file), not just text entities
    const allEntitiesForReason = [
      ...entities,
      ...fileFindings.flatMap(f => f.breaches || [])
    ];
    const { category: riskCategory, reason: riskReason } = deriveCategoryFromEntities(allEntitiesForReason);
    const RISK_NUMERIC: Record<string, number> = { LOW: 15, MEDIUM: 40, HIGH: 65, CRITICAL: 85 };
    const riskScore = RISK_NUMERIC[riskLevel] ?? 15;

    reportProgress(tabId, requestId, 'saving_audit_log');

    let recordId: string | null = null;
    let approvalId: string | null = null;
    try {
      const { data, error } = await supabase
        .from('prompt_interceptions')
        .insert([{
          user_id: userId,
          source_tool: sourceTool,
          prompt_excerpt: promptExcerpt,
          prompt_length: text.length,
          file_names: fileFindings.map((f) => f.fileName),
          detected_issues: issues,
          total_issues: issues.length,
          risk_classification: riskLevel,
          risk_category: riskCategory,
          risk_reason: riskReason,
          user_action: riskLevel === 'LOW' ? 'auto_allowed' : null,
          is_blocked: requiresApproval,
          status: requiresApproval ? 'PENDING_APPROVAL' : (riskLevel === 'LOW' ? 'INTERCEPTED' : 'INTERCEPTED'),
          approval_status: requiresApproval ? 'PENDING' : null,
          ...(riskLevel === 'LOW' ? { decision_at: new Date().toISOString() } : {}),
        }])
        .select('id')
        .single();

      if (error) {
        console.error('[Onyx DB Error] Interception log failed:', error.message);
      } else {
        recordId = data?.id ?? null;
      }

      // Create approval request for HIGH/CRITICAL prompts
      if (requiresApproval && recordId) {
        const { data: approvalData, error: approvalError } = await supabase
          .from('approval_requests')
          .insert([{
            prompt_interception_id: recordId,
            user_id: userId,
            organization_id: 'default-org',
            flagged_prompt_excerpt: promptExcerpt,
            risk_score: riskScore,
            risk_category: riskCategory,
            risk_reason: riskReason,
            status: 'PENDING',
          }])
          .select('id')
          .single();

        if (approvalError) {
          console.error('[Onyx DB Error] Approval request creation failed:', approvalError.message);
        } else {
          approvalId = approvalData?.id ?? null;
          // Link approval back to interception
          if (approvalId) {
            await supabase
              .from('prompt_interceptions')
              .update({ approval_id: approvalId })
              .eq('id', recordId);
          }
        }
      }
    } catch (dbErr: unknown) {
      console.error('[Onyx DB Exception] Interception write failed:', dbErr);
    }

    reportProgress(tabId, requestId, 'complete');
    sendResponse({ success: true, riskLevel, riskScore, riskCategory, riskReason, requiresApproval, approvalId, issues, recordId, rewrittenText, requestId });
  } catch (err) {
    console.error('[Onyx Background] ANALYZE_PROMPT error:', err);
    sendResponse({ success: false, error: err instanceof Error ? err.message : String(err), requestId });
  }
}

async function handleLogDecision(message: any, sendResponse: (r: any) => void) {
  try {
    const { recordId, action } = message;
    if (!recordId) {
      sendResponse({ success: false, error: 'recordId not yet available' });
      return;
    }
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

async function handleRequestApproval(message: any, sendResponse: (r: any) => void) {
  try {
    const { recordId } = message;
    if (!recordId) {
      sendResponse({ success: false, error: 'recordId required' });
      return;
    }

    // Fetch the existing interception record
    const { data: interception, error: fetchError } = await supabase
      .from('prompt_interceptions')
      .select('*')
      .eq('id', recordId)
      .single();

    if (fetchError || !interception) {
      sendResponse({ success: false, error: 'Interception record not found' });
      return;
    }

    const userId = await getConfiguredUserId();

    // Create approval request using the same logic as HIGH/CRITICAL
    const { data: approvalData, error: approvalError } = await supabase
      .from('approval_requests')
      .insert([{
        prompt_interception_id: recordId,
        user_id: userId,
        organization_id: 'default-org',
        flagged_prompt_excerpt: interception.prompt_excerpt,
        risk_score: interception.risk_classification === 'MEDIUM' ? 40 : 65,
        risk_category: interception.risk_category,
        risk_reason: interception.risk_reason,
        status: 'PENDING',
      }])
      .select('id')
      .single();

    if (approvalError) {
      console.error('[Onyx DB Error] Approval request creation failed:', approvalError.message);
      sendResponse({ success: false, error: approvalError.message });
    } else {
      const approvalId = approvalData?.id;
      if (approvalId) {
        await supabase
          .from('prompt_interceptions')
          .update({ approval_id: approvalId })
          .eq('id', recordId);
      }
      console.log(`[Onyx DB] Approval challenged for record ${recordId}.`);
      sendResponse({ success: true, approvalId });
    }
  } catch (err) {
    console.error('[Onyx Background] REQUEST_APPROVAL error:', err);
    sendResponse({ success: false, error: err instanceof Error ? err.message : String(err) });
  }
}

// ============================================================
// OFFSCREEN DOCUMENT MANAGEMENT (for PDF parsing via pdf.js)
// ============================================================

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

  warmSessionInBackground();
  initApprovalNotifications();

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {

    if (message.type === 'ANALYZE_PROMPT') {
      handleAnalyzePrompt(message, sender, sendResponse);
      return true; // async response
    }

    if (message.type === 'LOG_DECISION') {
      handleLogDecision(message, sendResponse);
      return true; // async response
    }



    if (message.type === 'REQUEST_APPROVAL') {
      handleRequestApproval(message, sendResponse);
      return true;
    }

    if (message.type === 'PREWARM_SESSION') {
      // Fix 2a: fire-and-forget warm-up. Warms/reuses the singleton AI session so
      // the ~25s cold-start is paid during composition, and keeps the MV3 service
      // worker alive while the user types. NO classification, DB write, or response.
      Promise.resolve(getSession()).catch((err: unknown) =>
        console.warn('[Onyx] PREWARM_SESSION warm-up failed:', err)
      );
      return false; // no async response
    }

    if (message.type === 'PREWARM_ANALYZE') {
      // Fix 2b (OFF by default — only reached when content's
      // ENABLE_PREWARM_ANALYSIS flag is enabled). Silently run the SAME pipeline
      // as a real send so the chunk cache is primed and the eventual real Send
      // resolves instantly. Writes nothing, returns nothing, shows no UI:
      //   - tabId omitted -> reportProgress is a no-op (no modal/toast/progress)
      //   - isPrewarm=true -> no Supabase write, preemptible by real analysis
      const text: string = message.text || '';
      runClassificationPipeline(text, `prewarm_${Date.now()}`, undefined, true)
        .catch((err: unknown) => console.warn('[Onyx] PREWARM_ANALYZE failed:', err));
      return false; // fire-and-forget, no response
    }

    if (message.type === 'PARSE_AND_PROCESS_PDF') {
      (async () => {
        const requestId = message.requestId || `pdf_${Date.now()}`;
        const tabId = sender.tab?.id;
        try {
          reportProgress(tabId, requestId, 'reading_pdf');

          // FIX: Receive base64 directly, avoiding IPC crash on massive arrays
          const base64Data = message.base64Data;

          // FIX: Clean up the creation timeout
          let offscreenTimeoutId: ReturnType<typeof setTimeout>;
          const offscreenTimeout = new Promise<never>((_, reject) => {
             offscreenTimeoutId = setTimeout(() => reject(new Error('Offscreen creation timeout')), 15000);
          });

          try {
            await Promise.race([
              ensureOffscreenDocument(),
              offscreenTimeout,
            ]);
          } finally {
            clearTimeout(offscreenTimeoutId!);
          }

          await new Promise((resolve) => setTimeout(resolve, 500));

          reportProgress(tabId, requestId, 'extracting_text');

          // FIX: Clean up the PDF parsing timeout
          let parseTimeoutId: ReturnType<typeof setTimeout>;
          const parseTimeout = new Promise<never>((_, reject) => {
            parseTimeoutId = setTimeout(() => reject(new Error('PDF parsing timeout')), 30000);
          });

          let parseResponse;
          try {
            parseResponse = await Promise.race([
              chrome.runtime.sendMessage({
                type: 'OFFSCREEN_PARSE_PDF',
                base64: base64Data,
                fileName: message.fileName,
              }),
              parseTimeout,
            ]);
          } finally {
            clearTimeout(parseTimeoutId!);
          }

          if (!parseResponse?.success || !parseResponse.text) {
            throw new Error(parseResponse?.error || 'Offscreen document failed to parse PDF.');
          }

          const entities = await runClassificationPipeline(parseResponse.text, requestId, tabId);
          const tabUrl = sender.tab?.url || sender.url;
          const cleanDestination = getCleanDestination(undefined, tabUrl);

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
              confidence: entity.confidence || 0.9,
            })),
          };

          sendResponse({ success: true, payload: dashboardPayload });
          reportProgress(tabId, requestId, 'complete');

          Promise.resolve(
            supabase.from('privacy_breaches').insert([dashboardPayload])
          ).then(({ error }: any) => {
            if (error) console.error('[Onyx DB Error] Global log save failed:', error.message);
          }).catch((dbErr: unknown) => {
            console.error('[Onyx DB Exception] Network write execution blocked/failed:', dbErr);
          });

        } catch (err) {
          console.error('[Onyx Background] PARSE_AND_PROCESS_PDF error:', err);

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
                breaches: [],
              },
            });
          } else {
            sendResponse({ success: false, error: errorMsg });
          }
        }
      })();
      return true; // Keep message channel open for async response
    }
  });
});
