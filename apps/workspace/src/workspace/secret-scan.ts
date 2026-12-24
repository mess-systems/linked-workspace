// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 1 (AC-3): deterministic secret-scan gate.
 *
 * scanForSecrets walks an arbitrary JSON payload and returns structured
 * findings with field paths. Secret values are never echoed back. Only the
 * field path and the pattern category are reported.
 *
 * Patterns (Decision A3 in design.md):
 * - Private key headers (-----BEGIN ... PRIVATE KEY-----)
 * - Cloud/API credential patterns (AWS AKIA..., GitHub ghp_..., generic
 *   api_key/token/password/secret assignments)
 * - Inline basic-auth URLs (://user:pass@)
 * - High-entropy tokens (Shannon entropy above threshold on long strings)
 */

export type SecretFinding = {
  /** JSON-path-like location, e.g. "operations[0].set.password". */
  path: string;
  /** Pattern category that matched. */
  category: 'private-key' | 'cloud-credential' | 'basic-auth-url' | 'high-entropy' | 'credential-assignment';
  /** Human-readable description (never contains the secret value). */
  message: string;
};

const PRIVATE_KEY_RE = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const AWS_KEY_RE = /\bAKIA[0-9A-Z]{16}\b/;
const GITHUB_TOKEN_RE = /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/;
const GENERIC_CREDENTIAL_RE = /\b(api[_-]?key|api[_-]?token|access[_-]?token|secret[_-]?key|password|passwd|credential)s?\b\s*[:=]\s*['"]?([^'"\s]{8,})['"]?/i;
const BASIC_AUTH_URL_RE = /:\/\/[^\s:/]+:[^\s@]+@/;

/** Keys whose values should be treated as potential secrets. */
const SENSITIVE_KEY_RE = /^(api[_-]?key|api[_-]?token|access[_-]?token|secret[_-]?key|secret|password|passwd|credential|private[_-]?key|token)s?$/i;

/** Shannon entropy of a string, in bits per character. */
function shannonEntropy(s: string): number {
  const freq = new Map<string, number>();
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / s.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

const HIGH_ENTROPY_THRESHOLD = 4.5;
const HIGH_ENTROPY_MIN_LENGTH = 20;

/** Strings that look like identifiers, not secrets (skip entropy check). */
const NON_SECRET_PATTERNS = [
  /^[a-z][a-z0-9-]*$/,
  // sha256:... revision hashes
  /^sha256:[0-9a-f]{64}$/,
  // UUIDs
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  // ISO dates
  /^\d{4}-\d{2}-\d{2}/,
  // URLs
  /^https?:\/\//,
  // File paths
  /^[./]/,
  // Element/relation/view ids
  /^(el|rel|view|prop|vn|ve)-/,
];

function isLikelyNonSecret(value: string): boolean {
  return NON_SECRET_PATTERNS.some((re) => re.test(value));
}

function scanValue(value: unknown, path: string, findings: SecretFinding[]): void {
  if (typeof value === 'string') {
    if (PRIVATE_KEY_RE.test(value)) {
      findings.push({ path, category: 'private-key', message: 'Private key header detected' });
      return;
    }
    if (AWS_KEY_RE.test(value)) {
      findings.push({ path, category: 'cloud-credential', message: 'AWS access key pattern detected' });
      return;
    }
    if (GITHUB_TOKEN_RE.test(value)) {
      findings.push({ path, category: 'cloud-credential', message: 'GitHub token pattern detected' });
      return;
    }
    if (BASIC_AUTH_URL_RE.test(value)) {
      findings.push({ path, category: 'basic-auth-url', message: 'Inline basic-auth URL detected' });
      return;
    }
    const credMatch = GENERIC_CREDENTIAL_RE.exec(value);
    if (credMatch) {
      findings.push({ path, category: 'credential-assignment', message: `Credential assignment detected (${credMatch[1]})` });
      return;
    }
    // High-entropy check on long alphanumeric-ish strings.
    if (
      value.length >= HIGH_ENTROPY_MIN_LENGTH &&
      !isLikelyNonSecret(value) &&
      (['name', 'title', 'reason'].includes(path.split('.').at(-1) ?? '')
        ? value.split(/\s+/).some(part => part.length >= HIGH_ENTROPY_MIN_LENGTH && shannonEntropy(part) > HIGH_ENTROPY_THRESHOLD)
        : shannonEntropy(value) > HIGH_ENTROPY_THRESHOLD)
    ) {
      findings.push({ path, category: 'high-entropy', message: 'High-entropy string detected (possible token)' });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => scanValue(item, `${path}[${i}]`, findings));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      // Skip well-known non-secret fields.
      if (['id', 'type', 'x', 'y', 'width', 'height', 'revision', 'modelId', 'viewId'].includes(key)) {
        // Still scan nested objects but skip the scalar value itself.
        if (typeof val === 'object' && val !== null) {
          scanValue(val, `${path}.${key}`, findings);
        }
        continue;
      }
      const childPath = path ? `${path}.${key}` : key;
      // Scan the value first for specific patterns (AWS, GitHub, private key, etc.).
      const beforeCount = findings.length;
      scanValue(val, childPath, findings);
      // If no specific pattern matched but the key name is credential-like and
      // the value is a non-trivial string, flag it as a credential assignment.
      if (
        findings.length === beforeCount &&
        typeof val === 'string' &&
        val.length >= 4 &&
        SENSITIVE_KEY_RE.test(key)
      ) {
        findings.push({
          path: childPath,
          category: 'credential-assignment',
          message: `Sensitive field "${key}" contains a string value`,
        });
      }
    }
  }
}

/**
 * Scan an arbitrary JSON payload for secret patterns.
 * Returns structured findings with field paths; secret values are never echoed.
 */
export function scanForSecrets(payload: unknown): SecretFinding[] {
  const findings: SecretFinding[] = [];
  scanValue(payload, '', findings);
  return findings;
}

/** Returns true when the payload contains no secret findings. */
export function isClean(payload: unknown): boolean {
  return scanForSecrets(payload).length === 0;
}
