// utils/classifier.ts
// ============================================================
// ONYX LOCAL AI CLASSIFIER - ENHANCED MVP
// ============================================================
// Improvements over original:
// - Comprehensive international PII detection (NRIC, NIK, TFN, NINO, SSN, etc.)
// - Luhn validation for credit cards to eliminate false positives
// - Entropy-based detection for API keys, tokens, and secrets
// - Blacklist for known false positives (ISBN, IP, UUID, hex colors)
// - Overlapping entity merging for redaction
// - Fixed risk scoring with weighted sum and proper normalization
// - Full redaction of matched entities (no partial redaction)
// - Maintains all existing interfaces and compatibility
// ============================================================

export type EntityType =
  | "PERSON"
  | "ORGANIZATION"
  | "LOCATION"
  | "EMAIL"
  | "PHONE"
  | "IDENTIFIER"
  | "FINANCIAL"
  | "SECRET"
  | "SOURCE_CODE"
  | "LEGAL"
  | "CONFIDENTIAL";

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface DetectedEntity {
  text: string;
  word: string; // Legacy Onyx compatibility
  type: EntityType;
  subtype: string;
  confidence: number;
  start: number;
  end: number;
  source: "regex" | "semantic" | "context";
  risk: RiskLevel;
}

export interface ClassificationResult {
  safe: boolean;
  riskScore: number;
  entities: DetectedEntity[];
  summary: {
    pii: number;
    secrets: number;
    financial: number;
    code: number;
  };
  recommendation: "ALLOW" | "REDACT";
}

// ============================================================
// Detection Rules
// ============================================================

interface DetectorRule {
  type: EntityType;
  subtype: string;
  regex: RegExp;
  confidence: number;
  risk: RiskLevel;
  // Optional: a validation function (e.g., Luhn check for credit cards)
  validate?: (text: string) => boolean;
}

// Blacklist patterns for false positives (ISBN, IP, UUID, hex colors, etc.)
const BLACKLIST_PATTERNS: RegExp[] = [
  /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, // IPv4
  /\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b/, // UUID
  /\b(?:ISBN(?:-1[03])?:? )?(?=[0-9X]{10}$|(?=(?:[0-9]+[- ]){3})[- 0-9X]{13}$)[0-9- ]{10,17}\b/, // ISBN-10/13
  /#[0-9a-fA-F]{6}\b/, // Hex color (6-digit)
  /#[0-9a-fA-F]{8}\b/, // Hex color (8-digit with alpha)
  /\b(?:0x)?[0-9a-fA-F]{8}\b/, // Hex number (8-digit, common false positive)
];

// Luhn algorithm for credit card validation
function isLuhnValid(digits: string): boolean {
  const clean = digits.replace(/\D/g, "");
  if (clean.length < 13 || clean.length > 19) return false;
  let sum = 0;
  let alternate = false;
  for (let i = clean.length - 1; i >= 0; i--) {
    let n = parseInt(clean[i], 10);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

// Entropy calculation (Shannon entropy)
function calculateEntropy(str: string): number {
  const len = str.length;
  if (len === 0) return 0;
  const freq: Record<string, number> = {};
  for (const char of str) {
    freq[char] = (freq[char] || 0) + 1;
  }
  let entropy = 0;
  for (const char in freq) {
    const p = freq[char] / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

// Check if a match is a known false positive
function isBlacklisted(text: string): boolean {
  for (const pattern of BLACKLIST_PATTERNS) {
    if (pattern.test(text)) {
      return true;
    }
  }
  return false;
}

const RULES: DetectorRule[] = [
  // ===========================
  // EMAILS
  // ===========================
  {
    type: "EMAIL",
    subtype: "email_address",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    confidence: 0.98,
    risk: "MEDIUM",
  },

  // ===========================
  // PHONE NUMBERS (international)
  // ===========================
  {
    type: "PHONE",
    subtype: "phone_number",
    regex:
      /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}\b/g,
    confidence: 0.90,
    risk: "MEDIUM",
  },


  // Add these to your RULES array in classifier.ts
  {
    type: "LOCATION",
    subtype: "street_address",
    // Matches common address patterns: 123 Main St, 456 Avenue, etc.
    regex: /\b\d{1,5}\s+[A-Z][a-z\s]+(?:Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Boulevard|Blvd|Lane|Ln|Court|Ct|Circle|Pl|Place)[,.]?\s*[A-Z][a-z]+[,.]?\s*[A-Z]{2,3}\b/gi,
    confidence: 0.85,
    risk: "HIGH",
  },
  {
    type: "CONFIDENTIAL",
    subtype: "confidential_marker",
    // Catches markers like "GPA: 3.8", "Confidential: True", "Restricted Access"
    regex: /\b(?:GPA|grade point|internal\s+(?:code|id|project)|confidential|restricted|secret|private)\b[:\s]*([0-9.]+|[\w-]+)/gi,
    confidence: 0.85,
    risk: "MEDIUM",
  },

  // ===========================
  // MALAYSIAN NRIC
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "nric_malaysia",
    regex: /\b\d{6}-\d{2}-\d{4}\b/g,
    confidence: 0.95,
    risk: "HIGH",
  },

  // ===========================
  // SINGAPORE NRIC/FIN
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "nric_singapore",
    regex: /\b[STFG]\d{7}[A-Z]\b/g,
    confidence: 0.95,
    risk: "HIGH",
  },

  // ===========================
  // INDONESIAN NIK
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "nik_indonesia",
    regex: /\b\d{16}\b/g,
    confidence: 0.90,
    risk: "HIGH",
  },

  // ===========================
  // THAI NATIONAL ID
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "national_id_thailand",
    regex: /\b\d-\d{4}-\d{5}-\d{2}-\d\b/g,
    confidence: 0.90,
    risk: "HIGH",
  },

  // ===========================
  // JAPANESE MY NUMBER
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "my_number_japan",
    regex: /\b\d{4}-\d{4}-\d{4}\b/g,
    confidence: 0.90,
    risk: "HIGH",
  },

  // ===========================
  // AUSTRALIAN TFN
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "tfn_australia",
    regex: /\b\d{3}\s\d{3}\s\d{3}\b/g,
    confidence: 0.90,
    risk: "HIGH",
  },

  // ===========================
  // UK NINO
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "nino_uk",
    regex: /\b[A-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-Z]\b/g,
    confidence: 0.90,
    risk: "HIGH",
  },

  // ===========================
  // FRENCH SOCIAL SECURITY NUMBER
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "social_security_france",
    regex: /\b\d\s?\d{2}\s?\d{2}\s?\d{2}\s?\d{3}\s?\d{3}\s?\d{2}\b/g,
    confidence: 0.85,
    risk: "HIGH",
  },

  // ===========================
  // US SSN
  // ===========================
  {
    type: "IDENTIFIER",
    subtype: "ssn_us",
    regex: /\b\d{3}-\d{2}-\d{4}\b/g,
    confidence: 0.95,
    risk: "HIGH",
  },

  // ===========================
  // CREDIT CARDS (with Luhn validation)
  // ===========================
  {
    type: "FINANCIAL",
    subtype: "credit_card",
    regex: /\b(?:\d[ -]*?){13,16}\b/g,
    confidence: 0.90,
    risk: "HIGH",
    validate: (text: string) => isLuhnValid(text),
  },

  // ===========================
  // SECRETS: API keys, tokens, etc.
  // ===========================
  {
    type: "SECRET",
    subtype: "api_key_openai",
    regex: /\b(sk-[A-Za-z0-9]{20,})\b/g,
    confidence: 0.99,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "api_key_generic",
    regex: /\b(AIza[A-Za-z0-9-_]{20,})\b/g,
    confidence: 0.99,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "github_token",
    regex: /\b(ghp_[A-Za-z0-9]{36,})\b/g,
    confidence: 0.99,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "aws_access_key",
    regex: /\b(AKIA[0-9A-Z]{16})\b/g,
    confidence: 0.98,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "aws_secret_key",
    regex: /\b([A-Za-z0-9/+=]{40})\b/g,
    confidence: 0.95,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "stripe_key",
    regex: /\b(sk_live_[A-Za-z0-9]{24,})\b/g,
    confidence: 0.99,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "jwt_token",
    regex:
      /\beyJ[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\b/g,
    confidence: 0.98,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "password_in_text",
    regex: /(password|passwd|pwd)\s*[:=]\s*["']?[^"'\s]+/gi,
    confidence: 0.95,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "private_key",
    regex: /-----BEGIN (RSA|EC|OPENSSH) PRIVATE KEY-----/g,
    confidence: 0.99,
    risk: "CRITICAL",
  },
  {
    type: "SECRET",
    subtype: "generic_secret",
    regex:
      /\b(API_KEY|TOKEN|SECRET|PASSWORD)\s*=\s*["'][^"']+["']/gi,
    confidence: 0.95,
    risk: "CRITICAL",
  },

  // ===========================
  // SOURCE CODE
  // ===========================
  {
    type: "SOURCE_CODE",
    subtype: "code_block",
    regex: /```[\s\S]*?```/g,
    confidence: 0.90,
    risk: "HIGH",
  },
  {
    type: "SOURCE_CODE",
    subtype: "credential_assignment",
    regex: /\b(API_KEY|TOKEN|SECRET|PASSWORD)\s*=\s*["'][^"']+["']/gi,
    confidence: 0.95,
    risk: "CRITICAL",


  },
];

// ============================================================
// Context Awareness
// ============================================================

const SENSITIVE_CONTEXT = [
  "confidential",
  "internal",
  "private",
  "restricted",
  "customer",
  "employee",
  "salary",
  "contract",
  "production",
  "database",
  "credential",
  "secret",
];

function contextScore(text: string, start: number, end: number): number {
  const area = text
    .slice(Math.max(0, start - 50), Math.min(text.length, end + 50))
    .toLowerCase();
  let score = 0;
  for (const word of SENSITIVE_CONTEXT) {
    if (area.includes(word)) {
      score += 0.05;
    }
  }
  return Math.min(score, 0.2);
}

// ============================================================
// Regex Scanner
// ============================================================

function scanPatterns(text: string): DetectedEntity[] {
  const entities: DetectedEntity[] = [];

  for (const rule of RULES) {
    const matches = text.matchAll(rule.regex);
    for (const match of matches) {
      if (match.index === undefined) continue;
      const start = match.index;
      const end = start + match[0].length;
      const matchedText = match[0];

      // Skip if blacklisted (false positive)
      if (isBlacklisted(matchedText)) continue;

      // If rule has a validation function, apply it
      if (rule.validate && !rule.validate(matchedText)) continue;

      // Compute confidence with context boost
      const confidence = Math.min(
        rule.confidence + contextScore(text, start, end),
        1,
      );

      entities.push({
        text: matchedText,
        word: matchedText, // compatibility
        type: rule.type,
        subtype: rule.subtype,
        confidence,
        start,
        end,
        source: "regex",
        risk: rule.risk,
      });
    }
  }

  return entities;
}

// ============================================================
// Entropy-based Secret Detection
// ============================================================

function detectHighEntropySecrets(
  text: string,
  existingEntities: DetectedEntity[],
): DetectedEntity[] {
  const secrets: DetectedEntity[] = [];
  const ENTROPY_THRESHOLD = 4.5;
  const MIN_LENGTH = 20;
  // Use a regex to split text into tokens (alphanumeric + some punctuation)
  const tokens = text.match(/\S+/g) || [];
  const existingIntervals = existingEntities.map((e) => ({
    start: e.start,
    end: e.end,
  }));

  for (const token of tokens) {
    // Skip short tokens
    if (token.length < MIN_LENGTH) continue;
    // Skip tokens that are mostly digits or have low entropy (e.g., numbers)
    if (/^\d+$/.test(token)) continue;
    // Compute entropy
    const entropy = calculateEntropy(token);
    if (entropy < ENTROPY_THRESHOLD) continue;

    // Find the token position in the original text
    const index = text.indexOf(token);
    if (index === -1) continue;
    const start = index;
    const end = start + token.length;

    // Check if this interval overlaps with any existing entity
    const overlaps = existingIntervals.some(
      (i) => start < i.end && end > i.start,
    );
    if (overlaps) continue;

    // Also check blacklist (though tokens are unlikely to match)
    if (isBlacklisted(token)) continue;

    // Determine risk: if it looks like a typical secret pattern (mixed case, digits, symbols)
    let risk: RiskLevel = "HIGH";
    // If it contains common key patterns, bump to CRITICAL
    if (
      /[A-Z]{5,}/.test(token) ||
      /[a-z]{5,}/.test(token) ||
      /[0-9]{5,}/.test(token)
    ) {
      risk = "CRITICAL";
    }

    secrets.push({
      text: token,
      word: token,
      type: "SECRET",
      subtype: "high_entropy",
      confidence: 0.80,
      start,
      end,
      source: "context",
      risk,
    });
  }

  return secrets;
}

// ============================================================
// Entity Merging (for overlapping intervals)
// ============================================================

function mergeEntities(entities: DetectedEntity[]): DetectedEntity[] {
  if (entities.length === 0) return [];

  // Sort by start, then by end descending (prefer longer matches)
  const sorted = [...entities].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return b.end - a.end;
  });

  const merged: DetectedEntity[] = [];
  let current = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i];
    // If intervals overlap or touch, merge
    if (next.start < current.end) {
      // Merge: keep the one with higher risk and higher confidence
      const riskOrder = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
      const currentRisk = riskOrder[current.risk];
      const nextRisk = riskOrder[next.risk];
      if (
        nextRisk > currentRisk ||
        (nextRisk === currentRisk && next.confidence > current.confidence)
      ) {
        // Replace current with next but extend the interval to cover both
        current = {
          ...next,
          start: Math.min(current.start, next.start),
          end: Math.max(current.end, next.end),
          // Keep the longer text (concatenate? better to keep the one with higher risk)
          // We'll keep the text from the entity we choose, but we also need to include the full merged text.
          // Since we might have overlapping but not identical text, we need to extract from original later.
          // For redaction, we can use the start/end to redact the whole range.
          // For simplicity, we'll keep the text from the chosen entity, but it might not cover the full range.
          // We'll later redact using start/end, so text is not critical for redaction.
          // But we keep it for completeness.
        };
      } else {
        // Keep current, but extend its end if next goes further
        if (next.end > current.end) {
          current = { ...current, end: next.end };
        }
      }
    } else {
      // No overlap, push current and start new
      merged.push(current);
      current = next;
    }
  }
  merged.push(current);
  return merged;
}

// ============================================================
// Semantic Detector Hook (unchanged)
// ============================================================

export type SemanticDetector = (text: string) => Promise<DetectedEntity[]>;

let semanticDetector: SemanticDetector | null = null;

export function registerSemanticDetector(detector: SemanticDetector): void {
  semanticDetector = detector;
}

// ============================================================
// Risk Calculation (fixed)
// ============================================================

function calculateRisk(entities: DetectedEntity[]): number {
  const riskWeights: Record<RiskLevel, number> = {
    LOW: 5,
    MEDIUM: 15,
    HIGH: 30,
    CRITICAL: 50,
  };

  let totalWeighted = 0;
  for (const entity of entities) {
    const weight = riskWeights[entity.risk] || 0;
    totalWeighted += weight * entity.confidence;
  }

  // Normalize to 0-100, assuming maximum possible is sum of all weights (if all entities were CRITICAL and confidence 1)
  // But we cap at 100.
  const maxPossible = entities.reduce(
    (sum, e) => sum + riskWeights[e.risk],
    0,
  );
  if (maxPossible === 0) return 0;
  const normalized = (totalWeighted / maxPossible) * 100;
  return Math.min(Math.round(normalized), 100);
}

// ============================================================
// Main Classifier
// ============================================================

export async function classifyPrompt(
  text: string,
): Promise<ClassificationResult> {
  // 1. Regex-based detection
  let entities = scanPatterns(text);

  // 2. Semantic detection (if registered)
  let semanticEntities: DetectedEntity[] = [];
  if (semanticDetector) {
    semanticEntities = await semanticDetector(text);
    semanticEntities = semanticEntities.map((entity) => ({
      ...entity,
      word: entity.text,
    }));
  }

  // Combine all
  let allEntities = [...entities, ...semanticEntities];

  // 3. Entropy-based secret detection (only on text not covered by other rules)
  const entropySecrets = detectHighEntropySecrets(text, allEntities);
  allEntities = [...allEntities, ...entropySecrets];

  // 4. Merge overlapping entities
  const mergedEntities = mergeEntities(allEntities);

  // 5. Calculate risk score
  const riskScore = calculateRisk(mergedEntities);

  // 6. Build summary
  const summary = {
    pii: mergedEntities.filter((e) =>
      ["EMAIL", "PHONE", "PERSON", "LOCATION", "CONFIDENTIAL"].includes(e.type),
    ).length,
    secrets: mergedEntities.filter((e) => e.type === "SECRET").length,
    financial: mergedEntities.filter((e) => e.type === "FINANCIAL").length,
    code: mergedEntities.filter((e) => e.type === "SOURCE_CODE").length,
  };

  return {
    safe: riskScore < 30,
    riskScore,
    entities: mergedEntities,
    summary,
    recommendation: riskScore >= 30 ? "REDACT" : "ALLOW",
  };
}

// ============================================================
// Compatibility Export
// ============================================================

export async function runLocalClassification(
  text: string,
  _mode?: string,
): Promise<ClassificationResult> {
  return classifyPrompt(text);
}

// ============================================================
// Redaction Helper (enhanced)
// ============================================================

export function redact(text: string, entities: DetectedEntity[]): string {
  // First, merge entities to avoid overlaps
  const merged = mergeEntities(entities);
  // Sort by start descending so we can replace from right to left
  const sorted = [...merged].sort((a, b) => b.start - a.start);

  let output = text;
  for (const entity of sorted) {
    const before = output.slice(0, entity.start);
    const after = output.slice(entity.end);
    const replacement = `[${entity.type}_REDACTED]`;
    output = before + replacement + after;
  }
  return output;
}
