// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Stage 2 tests: Pillar 1 (metadata, secret-scan, impact_analysis),
 * Pillar 2 (docs index), Pillar 3 (ingestion adapters + runner).
 */
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArchProjectValue } from '@linked-workspace/arch-core';
import { scanForSecrets, isClean } from './secret-scan.js';
import { buildDocsIndex } from './docs-index.js';
import { normalizeEvidenceItem, type EvidenceItem } from './proposals.js';

const CHANGE = 'lw-chg-034-architecture-knowledge-standards';

// ---------------------------------------------------------------------------
// Pillar 1: secret-scan gate (AC-3)
// ---------------------------------------------------------------------------

describe(`${CHANGE} Pillar 1: secret-scan`, () => {
  it(`[${CHANGE}/AC-3] detects private key headers`, () => {
    const findings = scanForSecrets({ key: '-----BEGIN RSA PRIVATE KEY-----\nMII...' });
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0]!.category).toBe('private-key');
  });

  it(`[${CHANGE}/AC-3] detects AWS access keys`, () => {
    const findings = scanForSecrets({ credential: 'AKIAIOSFODNN7EXAMPLE' });
    expect(findings.some((f) => f.category === 'cloud-credential')).toBe(true);
  });

  it(`[${CHANGE}/AC-3] detects GitHub tokens`, () => {
    const findings = scanForSecrets({ token: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789' });
    expect(findings.some((f) => f.category === 'cloud-credential')).toBe(true);
  });

  it(`[${CHANGE}/AC-3] detects basic-auth URLs`, () => {
    const findings = scanForSecrets({ url: 'https://user:password@example.com/path' });
    expect(findings.some((f) => f.category === 'basic-auth-url')).toBe(true);
  });

  it(`[${CHANGE}/AC-3] detects credential assignments`, () => {
    const findings = scanForSecrets({ config: 'password = "supersecret123"' });
    expect(findings.some((f) => f.category === 'credential-assignment')).toBe(true);
  });

  it(`[${CHANGE}/AC-3] clean payloads pass the gate`, () => {
    const clean = {
      operations: [
        { op: 'add_element', type: 'APPLICATION_COMPONENT', name: 'Gateway' },
        { op: 'place', ref: 'gw', x: 100, y: 100 },
      ],
    };
    expect(isClean(clean)).toBe(true);
    expect(scanForSecrets(clean)).toHaveLength(0);
  });

  it(`[${CHANGE}/AC-3] findings name field paths without echoing values`, () => {
    const findings = scanForSecrets({ operations: [{ set: { password: 'hunter2hunter2' } }] });
    expect(findings.length).toBeGreaterThan(0);
    for (const f of findings) {
      expect(f.message).not.toContain('hunter2');
      expect(f.path).toBeDefined();
    }
  });
});

// ---------------------------------------------------------------------------
// Pillar 1: EvidenceItem unification (AC-2)
// ---------------------------------------------------------------------------

describe(`${CHANGE} Pillar 1: EvidenceItem unification`, () => {
  it(`[${CHANGE}/AC-2] normalizes legacy kind/ref to source/artifact`, () => {
    const legacy: EvidenceItem = { kind: 'trace', ref: 'req-123', observedAt: '2026-01-01T00:00:00Z', note: 'test' } as EvidenceItem;
    const normalized = normalizeEvidenceItem(legacy);
    expect(normalized.source).toBe('trace');
    expect(normalized.artifact).toBe('req-123');
    expect(normalized.observedAt).toBe('2026-01-01T00:00:00Z');
    expect(normalized.note).toBe('test');
  });

  it(`[${CHANGE}/AC-2] canonical fields pass through unchanged`, () => {
    const canonical: EvidenceItem = {
      source: 'compose',
      artifact: 'docker-compose.yml',
      observedAt: '2026-01-01T00:00:00Z',
      generatedBy: 'compose-adapter',
      confidence: 0.9,
    };
    const normalized = normalizeEvidenceItem(canonical);
    expect(normalized.source).toBe('compose');
    expect(normalized.artifact).toBe('docker-compose.yml');
    expect(normalized.generatedBy).toBe('compose-adapter');
    expect(normalized.confidence).toBe(0.9);
  });
});

// ---------------------------------------------------------------------------
// Pillar 1: L0 metadata fields on elements (AC-1)
// ---------------------------------------------------------------------------

describe(`${CHANGE} Pillar 1: L0 metadata fields`, () => {
  it(`[${CHANGE}/AC-1] elements accept owner, lifecycle, trustBoundary, resourceAttrs, externalRefs, evidence`, () => {
    const project = parseArchProjectValue({
      name: 'm',
      elements: [
        {
          id: 'el-1',
          type: 'APPLICATION_COMPONENT',
          name: 'Gateway',
          owner: 'team-platform',
          lifecycle: 'production',
          trustBoundary: 'dmz',
          resourceAttrs: { 'service.name': 'gateway', 'k8s.namespace.name': 'prod' },
          externalRefs: [{ type: 'repo', title: 'Gateway repo', url: 'https://example.com/repo' }],
          evidence: [
            { source: 'manual', artifact: 'design-doc.md', observedAt: '2026-01-01T00:00:00Z', confidence: 0.8 },
          ],
        },
      ],
      relations: [],
      views: [{ id: 'default', name: 'Default', viewNodes: [{ elementId: 'el-1', x: 0, y: 0 }], viewEdges: [] }],
    });
    const el = project.elements[0]!;
    expect((el as unknown as { owner: string }).owner).toBe('team-platform');
    expect((el as unknown as { lifecycle: string }).lifecycle).toBe('production');
    expect((el as unknown as { trustBoundary: string }).trustBoundary).toBe('dmz');
    expect((el as unknown as { resourceAttrs: Record<string, string> }).resourceAttrs['service.name']).toBe('gateway');
  });

  it(`[${CHANGE}/AC-1] elements without metadata still validate (backward compat)`, () => {
    const project = parseArchProjectValue({
      name: 'm',
      elements: [{ id: 'el-1', type: 'APPLICATION_COMPONENT', name: 'A' }],
      relations: [],
      views: [{ id: 'default', name: 'Default', viewNodes: [], viewEdges: [] }],
    });
    expect(project.elements).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Pillar 2: docs index (AC-5, AC-6)
// ---------------------------------------------------------------------------

describe(`${CHANGE} Pillar 2: docs index`, () => {
  it(`[${CHANGE}/AC-5] parses ADR frontmatter refs and inline wikilinks`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-docs-'));
    try {
      await mkdir(join(dir, 'adr'), { recursive: true });
      await mkdir(join(dir, 'notes'), { recursive: true });
      await writeFile(
        join(dir, 'adr', 'ADR-001-test.md'),
        `---
refs:
  nodes: [el-gateway, el-db]
  views: [default]
---
# ADR-001: Test decision

See [[el:el-api]] for details.
`,
      );
      const index = await buildDocsIndex(dir);
      expect(index.docs).toHaveLength(1);
      const doc = index.docs[0]!;
      expect(doc.kind).toBe('adr');
      expect(doc.nodes).toContain('el-gateway');
      expect(doc.nodes).toContain('el-db');
      expect(doc.nodes).toContain('el-api'); // from inline wikilink
      expect(doc.views).toContain('default');
      expect(index.byNode.get('el-gateway')).toHaveLength(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-6] builds reverse index byNode and byView`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-docs-'));
    try {
      await mkdir(join(dir, 'notes'), { recursive: true });
      await writeFile(
        join(dir, 'notes', 'arch-overview.md'),
        `---
status: active
x-lw-refs:
  nodes: [el-a, el-b]
  views: [k8s]
---
# Architecture Overview
`,
      );
      const index = await buildDocsIndex(dir);
      expect(index.byNode.get('el-a')).toHaveLength(1);
      expect(index.byNode.get('el-b')).toHaveLength(1);
      expect(index.byView.get('k8s')).toHaveLength(1);
      expect(index.docs[0]!.status).toBe('active');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-6] empty docs directory produces empty index`, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lw-docs-'));
    try {
      const index = await buildDocsIndex(dir);
      expect(index.docs).toHaveLength(0);
      expect(index.byNode.size).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

// ---------------------------------------------------------------------------
// Pillar 2 / AC-8: proposal-gated doc updates
// ---------------------------------------------------------------------------

describe(`${CHANGE} Pillar 2: proposal-gated doc updates (AC-8)`, () => {
  it(`[${CHANGE}/AC-8] doc proposal kind is stored with docPath and docContent`, async () => {
    const { createProposal, readProposal } = await import('./proposals.js');
    const dir = await mkdtemp(join(tmpdir(), 'lw-docprop-'));
    try {
      const archjsonDir = join(dir, 'archjson');
      await mkdir(archjsonDir, { recursive: true });
      // Need a model file for proposalsDir to resolve.
      const { writeModel } = await import('./models.js');
      await writeModel(archjsonDir, 'm', parseArchProjectValue({
        name: 'm',
        elements: [],
        relations: [],
        views: [{ id: 'default', name: 'Default', viewNodes: [], viewEdges: [] }],
      }), 'seed');

      const proposal = await createProposal(archjsonDir, {
        modelId: 'm',
        kind: 'doc',
        operations: [],
        docPath: 'adr/ADR-001-test.md',
        docContent: '# ADR-001\n\nTest decision.\n',
        provenance: {
          principal: { kind: 'agent', id: 'bot' },
          client: null,
          transport: 'http',
          createdAt: new Date().toISOString(),
          source: { kind: 'agent' },
          reason: 'test doc proposal',
        },
        status: 'pending',
        results: [],
      });

      expect(proposal.kind).toBe('doc');
      expect(proposal.docPath).toBe('adr/ADR-001-test.md');
      expect(proposal.docContent).toContain('ADR-001');

      const read = await readProposal(archjsonDir, 'm', proposal.id);
      expect(read?.kind).toBe('doc');
      expect(read?.docPath).toBe('adr/ADR-001-test.md');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-8] accepting a doc proposal writes the file to docs/`, async () => {
    const { createProposal } = await import('./proposals.js');
    const { decideProposal } = await import('./proposal-decide.js');
    const { writeModel } = await import('./models.js');
    const { createPolicyEngine } = await import('@linked-workspace/arch-access');
    const { AuditLog } = await import('./audit.js');
    const { readFile: rf } = await import('node:fs/promises');

    const dir = await mkdtemp(join(tmpdir(), 'lw-docacc-'));
    try {
      const archjsonDir = join(dir, 'archjson');
      await mkdir(archjsonDir, { recursive: true });

      await writeModel(archjsonDir, 'm', parseArchProjectValue({
        name: 'm',
        elements: [],
        relations: [],
        views: [{ id: 'default', name: 'Default', viewNodes: [], viewEdges: [] }],
      }), 'seed');

      const proposal = await createProposal(archjsonDir, {
        modelId: 'm',
        kind: 'doc',
        operations: [],
        docPath: 'adr/ADR-001-test.md',
        docContent: '# ADR-001\n\nTest decision content.\n',
        provenance: {
          principal: { kind: 'agent', id: 'bot' },
          client: null,
          transport: 'http',
          createdAt: new Date().toISOString(),
          source: { kind: 'agent' },
          reason: 'test',
        },
        status: 'pending',
        results: [],
      });

      // The decideProposal resolves docs/ as ../../docs relative to archjsonDir.
      const expectedDocsRoot = join(archjsonDir, '..', '..', 'docs');
      await mkdir(join(expectedDocsRoot, 'adr'), { recursive: true });

      const deps = {
        archjsonDir,
        policy: createPolicyEngine({ mode: 'allow-all' }),
        audit: new AuditLog(dir),
      };
      const HUMAN = { type: 'human', id: 'alice', role: 'admin', authenticated: true } as never;

      const result = await decideProposal(deps as never, HUMAN, 'm', proposal.id, 'accept');
      expect(result.ok).toBe(true);

      // Verify the file was written.
      const written = await rf(join(expectedDocsRoot, 'adr', 'ADR-001-test.md'), 'utf8');
      expect(written).toContain('ADR-001');
      expect(written).toContain('Test decision content');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it(`[${CHANGE}/AC-8] accepting a doc proposal with secrets is rejected`, async () => {
    const { createProposal } = await import('./proposals.js');
    const { decideProposal } = await import('./proposal-decide.js');
    const { writeModel } = await import('./models.js');
    const { createPolicyEngine } = await import('@linked-workspace/arch-access');
    const { AuditLog } = await import('./audit.js');

    const dir = await mkdtemp(join(tmpdir(), 'lw-docsec-'));
    try {
      const archjsonDir = join(dir, 'archjson');
      await mkdir(archjsonDir, { recursive: true });

      await writeModel(archjsonDir, 'm', parseArchProjectValue({
        name: 'm',
        elements: [],
        relations: [],
        views: [{ id: 'default', name: 'Default', viewNodes: [], viewEdges: [] }],
      }), 'seed');

      const proposal = await createProposal(archjsonDir, {
        modelId: 'm',
        kind: 'doc',
        operations: [],
        docPath: 'notes/secret-note.md',
        docContent: '# Note\n\npassword: hunter2hunter2\n',
        provenance: {
          principal: { kind: 'agent', id: 'bot' },
          client: null,
          transport: 'http',
          createdAt: new Date().toISOString(),
          source: { kind: 'agent' },
          reason: 'test',
        },
        status: 'pending',
        results: [],
      });

      const deps = {
        archjsonDir,
        policy: createPolicyEngine({ mode: 'allow-all' }),
        audit: new AuditLog(dir),
      };
      const HUMAN = { type: 'human', id: 'alice', role: 'admin', authenticated: true } as never;

      const result = await decideProposal(deps as never, HUMAN, 'm', proposal.id, 'accept');
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe('SECRET_DETECTED');
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
