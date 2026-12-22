// SPDX-License-Identifier: AGPL-3.0-only
/**
 * lw-chg-034 Pillar 3 (AC-9): read-only IngestAdapter contract.
 *
 * Adapters read local artifact files strictly read-only and return normalized
 * candidates. The shared runner matches candidates against an existing L0
 * model, computes a delta, runs the secret-scan gate, and emits a Proposal.
 */

export type ExternalRef = {
  type: 'repo' | 'terraform' | 'helm' | 'ansible' | 'docker' | 'openmetadata' | 'runbook' | 'dashboard' | 'issue' | 'pr';
  title: string;
  url: string;
};

export type CandidateEvidence = {
  source: string;
  artifact: string;
  observedAt: string;
  generatedBy?: string;
  note?: string;
  confidence?: number;
};

export type CandidateElement = {
  stableId: string;
  type: string;
  name: string;
  description?: string;
  resourceAttrs: Record<string, string>;
  externalRefs: ExternalRef[];
  evidence: CandidateEvidence[];
  owner?: string;
  lifecycle?: 'experimental' | 'production' | 'deprecated';
  trustBoundary?: string;
};

export type CandidateRelation = {
  stableId: string;
  type: string;
  sourceStableId: string;
  targetStableId: string;
  label?: string;
  evidence: CandidateEvidence[];
};

export type IngestResult = {
  elements: CandidateElement[];
  relations: CandidateRelation[];
};

/**
 * Read-only ingestion adapter. Implementations parse one artifact format
 * (Docker Compose, Kubernetes YAML, OpenLineage JSON, ...) into normalized
 * candidates. Adapters never write to disk or to the canonical model.
 */
export interface IngestAdapter {
  readonly name: string;
  read(inputPath: string): Promise<IngestResult>;
}
