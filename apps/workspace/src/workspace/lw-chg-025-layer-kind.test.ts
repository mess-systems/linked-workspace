// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-025 AC-1: the policy decides by layer KIND, never by literal layer
 * name. layerKindOf maps the write target; the Rego sources contain no
 * literal toBe/asIs matching; the adapter surfaces reasonCode from an object
 * decision.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Server } from 'node:http';
import { createPolicyEngine } from '@linked-workspace/arch-access';
import { LOCAL_PRINCIPAL, type PolicyInput } from '@linked-workspace/arch-access';
import { layerKindOf, writeResourceFor } from './layer-kind.js';

const CHANGE = 'lw-chg-025-save-ux-and-layer-kind-policy';
const here = dirname(fileURLToPath(import.meta.url));
const OPA_DIR = join(here, '../../../../deploy/opa');

describe(`${CHANGE} AC-1 layer kind`, () => {
  it(`[${CHANGE}/AC-1] layerKindOf maps base and named override layers`, () => {
    expect(layerKindOf('base')).toBe('base');
    expect(layerKindOf(undefined)).toBe('base');
    expect(layerKindOf('')).toBe('base');
    expect(layerKindOf('2026-q4')).toBe('override');
    expect(layerKindOf('any-named-layer')).toBe('override');
    const res = writeResourceFor('2026-q4', { kind: 'model', modelId: 'demo', operation: 'save' });
    expect(res.layerKind).toBe('override');
    expect(res.layer).toBe('2026-q4');
    expect(writeResourceFor(undefined, { kind: 'model' }).layerKind).toBe('base');
  });

  it(`[${CHANGE}/AC-1] Rego sources contain no literal layer-name matching`, () => {
    for (const f of readdirSync(OPA_DIR).filter((f) => f.endsWith('.rego'))) {
      const src = readFileSync(join(OPA_DIR, f), 'utf8');
      expect(src, `${f} must not match literal layer names`).not.toMatch(/layer\\?s*==\\s*"(toBe|asIs)"/);
      expect(src, `${f} must not reference resource.layer with a literal`).not.toMatch(/resource\.layer\\s*==\\s*"/);
    }
    // and the kind matcher is present
    const main = readFileSync(join(OPA_DIR, 'arch_diagram.rego'), 'utf8');
    expect(main).toContain('input.resource.layerKind == "override"');
    expect(main).toContain('input.resource.layerKind == "base"');
  });

  it(`[${CHANGE}/AC-1] the OPA adapter surfaces reasonCode from an object decision`, async () => {
    let server: Server | null = createServer((req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ result: { allow: false, reason: 'base layer writes are allowed for the arch-agent only', reasonCode: 'policy.write.baseAgentOnly' } }));
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const policy = createPolicyEngine({ mode: 'opa', url: `http://127.0.0.1:${port}/v1/data/arch/diagram/decision`, timeoutMs: 1000, failOpen: false, cacheTtlMs: 0 });
    const input: PolicyInput = { action: 'write', principal: LOCAL_PRINCIPAL, resource: writeResourceFor('base', { kind: 'model', operation: 'save' }) };
    const decision = await policy.decide(input);
    expect(decision.allowed).toBe(false);
    expect(decision.reasonCode).toBe('policy.write.baseAgentOnly');
    await new Promise<void>((r) => server!.close(() => r()));
    server = null;
  });
});

describe(`${CHANGE} AC-7 reason hygiene`, () => {
  it(`[${CHANGE}/AC-7] no Rego fragments or English-only reason strings reach the client UI code or catalogs`, () => {
    // Client sources must not embed Rego source fragments.
    const clientFiles = execSync(
      "git ls-files 'apps/workspace/src/client/**/*.ts' 'apps/workspace/public/i18n/*/strings.json'",
      { cwd: join(here, '../../../..'), encoding: 'utf8' },
    )
      .trim()
      .split('\n');
    const regoFragment = /input\.(action|resource|principal)\b|rego\.v1|package arch\.|\ballow if\b/;
    for (const f of clientFiles) {
      const src = readFileSync(join(here, '../../../..', f), 'utf8');
      expect(src, `${f} must not embed Rego fragments`).not.toMatch(regoFragment);
    }
    // Reason codes the UI can render exist in all three catalogs.
    for (const lang of ['en', 'ru', 'zh-CN']) {
      const catalog = JSON.parse(readFileSync(join(here, `../../public/i18n/${lang}/strings.json`), 'utf8')) as Record<string, string>;
      for (const code of ['policy.write.baseAgentOnly', 'policy.write.roleDenied', 'policy.write.denied', 'policy.denied']) {
        expect(catalog[`reason.${code}`], `${lang} catalog missing reason.${code}`).toBeTruthy();
      }
    }
  });
});
