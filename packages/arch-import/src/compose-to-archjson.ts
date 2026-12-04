// SPDX-License-Identifier: AGPL-3.0-only
import { parse as parseYaml } from 'yaml';
import {
  type ArchElement,
  type ArchElementType,
  type ArchProject,
  type ArchRelation,
  type ArchView,
  parseArchProjectValue,
} from '@linked-workspace/arch-core';

/**
 * Docker Compose → `ArchProject` importer.
 *
 * Mapping:
 * - service            → element (type from image-name heuristics, default `SERVICE`)
 * - depends_on         → `ASSOCIATION` relation labeled with the dependency condition
 * - named volume mount → `ARTIFACT` element + `ACCESS` relation ("uses volume")
 * - published ports    → `docker:ports` property on the service element
 * - profiles/restart   → `docker:*` properties
 *
 * IDs are deterministic slugs (`svc-*`, `vol-*`, `rel-*`) so re-importing the same
 * compose file is idempotent and diffs stay reviewable.
 */

type ComposeService = {
  image?: string;
  build?: string | { context?: string; dockerfile?: string };
  profiles?: string[];
  depends_on?: string[] | Record<string, { condition?: string } | null>;
  ports?: Array<string | number | { published?: string | number; target?: string | number }>;
  volumes?: Array<string | { source?: string; target?: string; type?: string }>;
  restart?: string;
};

type ComposeFile = {
  name?: string;
  services?: Record<string, ComposeService>;
  volumes?: Record<string, unknown>;
};

const TYPE_HEURISTICS: Array<{ pattern: RegExp; type: ArchElementType }> = [
  {
    pattern:
      /postgres|pgvector|mysql|mariadb|mongo|couchdb|surrealdb|sqlite|qdrant|clickhouse|elasticsearch|opensearch|neo4j|influxdb|timescale|cockroach|minio|leveldb/,
    type: 'SYSTEM_SOFTWARE',
  },
  { pattern: /redis|memcached|valkey|keydb/, type: 'SYSTEM_SOFTWARE' },
  {
    pattern: /rabbitmq|kafka|redpanda|nats|mosquitto|activemq|pulsar|zeromq/,
    type: 'SYSTEM_SOFTWARE',
  },
  {
    pattern: /apisix|nginx|traefik|kong|haproxy|caddy|envoy|krakend|agentgateway|gateway/,
    type: 'APPLICATION_COMPONENT',
  },
];

export function elementTypeForService(name: string, svc: ComposeService): ArchElementType {
  const imageOrBuild =
    svc.image ??
    (typeof svc.build === 'string' ? `build:${svc.build}` : `build:${svc.build?.context ?? '.'}`);
  const haystack = `${name} ${imageOrBuild}`.toLowerCase();
  for (const { pattern, type } of TYPE_HEURISTICS) {
    if (pattern.test(haystack)) return type;
  }
  return 'APPLICATION_SERVICE';
}

export function slugId(prefix: string, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${prefix}-${slug || 'unnamed'}`;
}

function imageOrBuildLabel(svc: ComposeService): string {
  if (svc.image) return svc.image;
  if (typeof svc.build === 'string') return `build:${svc.build}`;
  return `build:${svc.build?.context ?? '.'}`;
}

function portsLabel(svc: ComposeService): string | undefined {
  if (!svc.ports || svc.ports.length === 0) return undefined;
  const labels = svc.ports.map((p) => {
    if (typeof p === 'string' || typeof p === 'number') return String(p);
    return `${p.published ?? '?'}:${p.target ?? '?'}`;
  });
  return labels.join(', ');
}

function dependsOnEntries(svc: ComposeService): Array<{ dep: string; condition: string }> {
  if (!svc.depends_on) return [];
  if (Array.isArray(svc.depends_on)) {
    return svc.depends_on.map((dep) => ({ dep, condition: 'service_started' }));
  }
  return Object.entries(svc.depends_on).map(([dep, opts]) => ({
    dep,
    condition: opts?.condition ?? 'service_started',
  }));
}

function namedVolumeMounts(svc: ComposeService, namedVolumes: Set<string>): string[] {
  const out: string[] = [];
  for (const mount of svc.volumes ?? []) {
    if (typeof mount === 'string') {
      const src = mount.split(':')[0]!;
      if (namedVolumes.has(src)) out.push(src);
    } else if (mount.type === 'volume' && mount.source && namedVolumes.has(mount.source)) {
      out.push(mount.source);
    }
  }
  return out;
}

export type ComposeImportOptions = {
  /** Project name for the `.archjson` (defaults to compose `name` or "compose-import"). */
  name?: string;
  /** View id for the generated single view (default `default`). */
  viewId?: string;
};

/** Convert raw docker-compose YAML text into a validated `ArchProject`. */
export function composeToArchProject(yamlText: string, opts: ComposeImportOptions = {}): ArchProject {
  const compose = (parseYaml(yamlText) ?? {}) as ComposeFile;
  const services = compose.services ?? {};
  const serviceNames = Object.keys(services);
  if (serviceNames.length === 0) {
    throw new Error('Compose file has no services; nothing to import.');
  }
  const namedVolumes = new Set(Object.keys(compose.volumes ?? {}));

  const elements: ArchElement[] = [];
  const relations: ArchRelation[] = [];
  const usedVolumes = new Set<string>();

  for (const [svcName, svc] of Object.entries(services)) {
    const properties: Record<string, string> = { 'docker:image': imageOrBuildLabel(svc) };
    const ports = portsLabel(svc);
    if (ports) properties['docker:ports'] = ports;
    if (svc.restart) properties['docker:restart'] = svc.restart;
    if (svc.profiles?.length) properties['docker:profiles'] = svc.profiles.join(',');

    elements.push({
      id: slugId('svc', svcName),
      type: elementTypeForService(svcName, svc),
      name: svcName,
      description: imageOrBuildLabel(svc),
      properties,
    });

    for (const { dep, condition } of dependsOnEntries(svc)) {
      if (!services[dep]) continue;
      relations.push({
        id: slugId('rel-dep', `${svcName}--${dep}`),
        type: 'ASSOCIATION',
        source: slugId('svc', svcName),
        target: slugId('svc', dep),
        label: condition,
      });
    }

    for (const vol of namedVolumeMounts(svc, namedVolumes)) {
      usedVolumes.add(vol);
      relations.push({
        id: slugId('rel-vol', `${svcName}--${vol}`),
        type: 'ACCESS',
        source: slugId('svc', svcName),
        target: slugId('vol', vol),
        label: 'uses volume',
      });
    }
  }

  for (const vol of [...usedVolumes].sort()) {
    elements.push({
      id: slugId('vol', vol),
      type: 'ARTIFACT',
      name: vol,
      description: 'Docker named volume',
      properties: { 'docker:volume': vol },
    });
  }

  const view = buildGridView(elements, relations, opts.viewId ?? 'default');

  const project = {
    version: 2,
    name: opts.name ?? compose.name ?? 'compose-import',
    elements,
    relations,
    views: [view],
  };
  return parseArchProjectValue(project);
}

const GRID_X_SPACING = 260;
const GRID_Y_SPACING = 160;

function buildGridView(elements: ArchElement[], relations: ArchRelation[], viewId: string): ArchView {
  const serviceElements = elements.filter((el) => el.type !== 'ARTIFACT');
  const volumeElements = elements.filter((el) => el.type === 'ARTIFACT');
  const columns = Math.max(1, Math.ceil(Math.sqrt(serviceElements.length)));

  const viewNodes = serviceElements.map((el, i) => ({
    elementId: el.id,
    x: 40 + (i % columns) * GRID_X_SPACING,
    y: 40 + Math.floor(i / columns) * GRID_Y_SPACING,
  }));
  const volumeRowY = 40 + Math.ceil(serviceElements.length / columns) * GRID_Y_SPACING + 60;
  viewNodes.push(
    ...volumeElements.map((el, i) => ({
      elementId: el.id,
      x: 40 + i * GRID_X_SPACING,
      y: volumeRowY,
    })),
  );

  return {
    id: viewId,
    name: 'Compose services',
    viewNodes,
    viewEdges: relations.map((rel) => ({ relationId: rel.id })),
  };
}
