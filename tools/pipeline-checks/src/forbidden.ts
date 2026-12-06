/**
 * Forbidden-content check with configurable patterns.
 *
 * Built-in defaults catch what a public repository must never contain (private addresses, home paths,
 * private DNS suffixes), plus two rules that came out of agent runs: a pipe into tail or head in automation
 * (it hides the output of long runs) and non-English text outside localisation paths.
 * A project extends the defaults in pipeline/forbidden.json. It never has to copy them.
 *
 * Inline exception: put `pipeline-allow:<label>` (or `pipeline-allow:*`) on the same line.
 */
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { globMatch, listFiles, readText } from './files.ts';

export interface Pattern {
  label: string;
  regex: string;
  flags?: string;
  hint?: string;
  /** Only files matching one of these globs are scanned. Default: all files. */
  paths?: string[];
  /** Files matching one of these globs are skipped for this pattern. */
  ignorePaths?: string[];
}

export interface ForbiddenConfig {
  /** Extra globs that are never scanned. */
  ignorePaths?: string[];
  /** Project patterns, added to the defaults. */
  patterns?: Pattern[];
  /** Labels of default patterns this project turns off (give a reason in the pull request). */
  disable?: string[];
  urlHosts?: { enabled?: boolean; hosts?: string[]; allowDotless?: boolean; ignorePaths?: string[] };
  language?: { enabled?: boolean; scripts?: string[]; allowPaths?: string[]; ignorePaths?: string[] };
}

export interface Finding {
  file: string;
  line: number;
  label: string;
  text: string;
  hint?: string;
}

const PRIVATE_IPV4 =
  '\\b(?:10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}|192\\.168\\.\\d{1,3}\\.\\d{1,3}|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}|100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7])\\.\\d{1,3}\\.\\d{1,3})\\b';

export const DEFAULT_PATTERNS: Pattern[] = [
  {
    label: 'private-ipv4',
    regex: PRIVATE_IPV4,
    hint: 'use the documentation ranges of RFC 5737: 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24',
  },
  { label: 'home-path', regex: '/home/[A-Za-z0-9._-]+|/Users/[A-Za-z0-9._-]+', hint: 'a machine path belongs in AGENTS.local.md' },
  {
    label: 'private-dns-suffix',
    regex: '\\b[a-z0-9-]+\\.(?:lab|lan|home\\.arpa)\\b(?![.-]?[a-z0-9])',
    hint: 'use example.com or a documentation domain',
  },
  {
    label: 'pipe-to-tail',
    regex: '\\|\\s*(?:tail|head)\\b',
    paths: ['package.json', '.github/workflows/**', 'prompts/**', 'docs/pipeline/prompts/**'],
    hint: 'a pipe into tail or head hides the output of a long run; write the full log to a file (pipeline-checks logged)',
  },
  {
    label: 'merge-conflict-marker',
    regex: '^(?:<{7}|>{7})(?: |$)',
    hint: 'an unresolved merge or `copier update` conflict; resolve it before committing',
  },
  {
    label: 'long-dash',
    regex: '[\\u2013\\u2014]',
    paths: ['**/*.md'],
    ignorePaths: ['LICENSE*', 'docs/third-party/**'],
    hint: 'style rule of the template: no em or en dash in documentation',
  },
];

export const DEFAULT_URL_HOSTS = [
  'github.com',
  'githubusercontent.com',
  'registry.npmjs.org',
  'npmjs.com',
  'bun.sh',
  'w3.org',
  'example.com',
  'example.org',
  'example.net',
  'rfc-editor.org',
  'json-schema.org',
  'developercertificate.org',
  'docs.renovatebot.com',
  'copier.readthedocs.io',
  'agents.md',
  'agentskills.io',
  'openspec.dev',
  'adr.github.io',
  'eslint.org',
  'nodejs.org',
  'man7.org',
];

export const DEFAULT_IGNORE = [
  '**/node_modules/**',
  '**/dist/**',
  '**/coverage/**',
  'bun.lock',
  'bun.lockb',
  'package-lock.json',
  'LICENSE*',
  'tools/pipeline-checks/**',
  '.copier-answers.yml',
];

const DEFAULT_SCRIPTS = ['Cyrillic', 'Han', 'Hiragana', 'Katakana', 'Hangul', 'Arabic', 'Hebrew', 'Thai'];

export function loadConfig(root: string, path = 'pipeline/forbidden.json'): ForbiddenConfig {
  const file = join(root, path);
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, 'utf8')) as ForbiddenConfig;
}

function isDocIp(host: string): boolean {
  return /^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$/.test(host);
}

export function hostAllowed(host: string, allowed: string[], allowDotless: boolean): boolean {
  if (host === 'localhost' || host === '127.0.0.1' || isDocIp(host)) return true;
  if (allowDotless && !host.includes('.')) return true;
  return allowed.some((d) => host === d || host.endsWith(`.${d}`));
}

function inlineAllowed(line: string, label: string): boolean {
  const m = /pipeline-allow:([A-Za-z0-9*_-]+)/.exec(line);
  return !!m && (m[1] === '*' || m[1] === label);
}

export function scanText(file: string, text: string, cfg: ForbiddenConfig = {}): Finding[] {
  const findings: Finding[] = [];
  const disabled = new Set(cfg.disable ?? []);
  const patterns = [...DEFAULT_PATTERNS.filter((p) => !disabled.has(p.label)), ...(cfg.patterns ?? [])];
  const compiled = patterns
    .filter((p) => (!p.paths || globMatch(p.paths, file)) && !(p.ignorePaths && globMatch(p.ignorePaths, file)))
    .map((p) => ({ p, re: new RegExp(p.regex, p.flags ?? '') }));

  const urlCfg = cfg.urlHosts ?? {};
  const urlOn = urlCfg.enabled !== false && !(urlCfg.ignorePaths && globMatch(urlCfg.ignorePaths, file));
  const hosts = [...DEFAULT_URL_HOSTS, ...(urlCfg.hosts ?? [])];

  const langCfg = cfg.language ?? {};
  const langOn =
    langCfg.enabled !== false &&
    !(langCfg.allowPaths && globMatch(langCfg.allowPaths, file)) &&
    !(langCfg.ignorePaths && globMatch(langCfg.ignorePaths, file));
  const langRe = new RegExp(`[${(langCfg.scripts ?? DEFAULT_SCRIPTS).map((s) => `\\p{Script=${s}}`).join('')}]`, 'u');

  text.split('\n').forEach((line, i) => {
    const add = (label: string, hint?: string) => {
      if (!inlineAllowed(line, label)) findings.push({ file, line: i + 1, label, text: line.trim().slice(0, 160), hint });
    };
    for (const { p, re } of compiled) if (re.test(line)) add(p.label, p.hint);
    if (urlOn) {
      for (const m of line.matchAll(/https?:\/\/([A-Za-z0-9._-]+)/g)) {
        if (!hostAllowed(m[1]!, hosts, urlCfg.allowDotless !== false)) add('url-host-not-allowlisted', `host ${m[1]} is not in the allowlist (pipeline/forbidden.json urlHosts.hosts)`);
      }
    }
    if (langOn && langRe.test(line)) add('non-english-text', 'the repository language is English; keep other languages in localisation paths (language.allowPaths)');
  });
  return findings;
}

export function runForbidden(root: string, cfg: ForbiddenConfig = loadConfig(root)): Finding[] {
  const ignore = [...DEFAULT_IGNORE, ...(cfg.ignorePaths ?? [])];
  const findings: Finding[] = [];
  for (const file of listFiles(root)) {
    if (globMatch(ignore, file)) continue;
    if (file.endsWith('.rej')) {
      findings.push({ file, line: 1, label: 'rejected-hunk-file', text: file, hint: 'a .rej file is left by a conflicting `copier update --conflict rej`; apply or discard it' });
      continue;
    }
    const text = readText(join(root, file));
    if (text === null) continue;
    findings.push(...scanText(file, text, cfg));
  }
  return findings;
}

export function formatFindings(findings: Finding[]): string {
  return findings.map((f) => `  ${f.file}:${f.line} [${f.label}] ${f.text}${f.hint ? `\n    hint: ${f.hint}` : ''}`).join('\n');
}
