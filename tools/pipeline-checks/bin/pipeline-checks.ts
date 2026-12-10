#!/usr/bin/env bun
/**
 * pipeline-checks: the checks of the app-factory pipeline.
 *
 *   pipeline-checks forbidden [--config pipeline/forbidden.json]
 *   pipeline-checks lockfile [--base origin/main] [--registry https://registry.npmjs.org/]
 *   pipeline-checks acceptance
 *   pipeline-checks coverage [--change <name>]   # AC test coverage; scoped on a PR, unscoped on main
 *   pipeline-checks plan [--check | --write]
 *   pipeline-checks thresholds [--range origin/main..HEAD]
 *   pipeline-checks skills
 *   pipeline-checks report AGENT-REPORT-<change>.md
 *   pipeline-checks release-notes --milestone v0.2.0 [--repo owner/name] [--out file] [--input prs.json]
 *   pipeline-checks logged <name> [--tail N] -- <command...>
 *   pipeline-checks clean-tree      # after the tests: fails when they changed tracked files or left new unignored files
 *   pipeline-checks fill-lockfile  # fill empty tarball URLs after bun add
 *   pipeline-checks archive       # fail when a done change is still under openspec/changes/
 *   pipeline-checks decisions     # fail on duplicate entry numbers in the shared decision log
 *   pipeline-checks ports         # fail on duplicate e2e fixture port defaults
 *   pipeline-checks all            # what CI runs: forbidden, lockfile, acceptance, archive, plan --check, skills, decisions, thresholds
 *
 * The project root is the current directory (PIPELINE_ROOT overrides it).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runAcceptance, runCoverage } from '../src/acceptance.ts';
import { runArchive } from '../src/archive.ts';
import { formatFindings, loadConfig, runForbidden } from '../src/forbidden.ts';
import { checkLockfile, fillEmptyTarballUrls, PUBLIC_REGISTRY } from '../src/lockfile.ts';
import { runLogged } from '../src/logged.ts';
import { runCleanTree } from '../src/clean-tree.ts';
import { runDecisions } from '../src/decisions.ts';
import { runPorts } from '../src/ports.ts';
import { runPlan } from '../src/plan-next.ts';
import { renderReleaseNotes, type PullRequest } from '../src/release-notes.ts';
import { runReport } from '../src/report.ts';
import { runSkills } from '../src/skills.ts';
import { runThresholds } from '../src/thresholds.ts';

const root = process.env.PIPELINE_ROOT ?? process.cwd();
const [cmd, ...args] = process.argv.slice(2);

function opt(name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function report(name: string, problems: string[]): boolean {
  if (problems.length > 0) {
    console.error(`${name}: FAILED`);
    for (const p of problems) console.error(`  ${p}`);
    return false;
  }
  console.log(`${name}: ok`);
  return true;
}

function forbidden(): boolean {
  const findings = runForbidden(root, loadConfig(root, opt('--config') ?? 'pipeline/forbidden.json'));
  if (findings.length === 0) return report('forbidden', []);
  console.error('forbidden: FAILED');
  console.error(formatFindings(findings));
  return false;
}

function lockfile(): boolean {
  const file = join(root, 'bun.lock');
  if (!existsSync(file)) {
    console.log('lockfile: no bun.lock, skipped');
    return true;
  }
  const registry = opt('--registry') ?? PUBLIC_REGISTRY;
  let baseRef = opt('--base');
  if (!baseRef && process.env.GITHUB_BASE_REF) baseRef = `origin/${process.env.GITHUB_BASE_REF}`;
  let baseText: string | undefined;
  if (baseRef) {
    const res = spawnSync('git', ['-C', root, 'show', `${baseRef}:bun.lock`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (res.status === 0) baseText = res.stdout;
    else console.log(`lockfile: no bun.lock at ${baseRef}, base comparison skipped`);
  }
  const r = checkLockfile(readFileSync(file, 'utf8'), baseText, registry);
  if (r.diff && (r.diff.added.length > 0 || r.diff.removed.length > 0)) {
    console.log(`lockfile: changes against ${baseRef}`);
    for (const i of r.diff.added) console.log(`  + ${i}`);
    for (const i of r.diff.removed) console.log(`  - ${i}`);
  }
  return report('lockfile', r.problems);
}

function thresholds(): boolean {
  let range = opt('--range');
  if (!range && process.env.GITHUB_BASE_REF) range = `origin/${process.env.GITHUB_BASE_REF}..HEAD`;
  if (!range) {
    console.log('thresholds: no range (use --range origin/main..HEAD), skipped');
    return true;
  }
  return report('thresholds', runThresholds(root, range));
}

async function main(): Promise<number> {
  switch (cmd) {
    case 'forbidden':
      return forbidden() ? 0 : 1;
    case 'lockfile':
      return lockfile() ? 0 : 1;
    case 'fill-lockfile': {
      const file = join(root, 'bun.lock');
      if (!existsSync(file)) {
        console.error('fill-lockfile: no bun.lock');
        return 1;
      }
      const before = readFileSync(file, 'utf8');
      const result = fillEmptyTarballUrls(before, opt('--registry') ?? PUBLIC_REGISTRY);
      if (result.problems.length > 0) {
        console.error('fill-lockfile: FAILED');
        for (const p of result.problems) console.error(`  ${p}`);
        return 1;
      }
      if (result.text !== before) writeFileSync(file, result.text);
      console.log(`fill-lockfile: filled ${result.filled.length} empty tarball URL(s)`);
      if (result.filled.length > 0 && result.filled.length <= 20) {
        for (const ident of result.filled) console.log(`  ${ident}`);
      }
      return 0;
    }
    case 'acceptance':
      return report('acceptance', runAcceptance(root)) ? 0 : 1;
    case 'coverage':
      return report('coverage', runCoverage(root, opt('--change'))) ? 0 : 1;
    case 'archive':
      return report('archive', runArchive(root)) ? 0 : 1;
    case 'clean-tree':
      return report('clean-tree', runCleanTree(root)) ? 0 : 1;
    case 'plan':
      return report('plan', runPlan(root, args.includes('--write'))) ? 0 : 1;
    case 'thresholds':
      return thresholds() ? 0 : 1;
    case 'skills':
      return report('skills', runSkills(root)) ? 0 : 1;
    case 'report': {
      const file = args[0];
      if (!file) {
        console.error('report: give the report file');
        return 2;
      }
      return report('report', runReport(file)) ? 0 : 1;
    }
    case 'release-notes': {
      const milestone = opt('--milestone');
      if (!milestone) {
        console.error('release-notes: --milestone <name> is required');
        return 2;
      }
      let prs: PullRequest[];
      const input = opt('--input');
      if (input) prs = JSON.parse(readFileSync(input, 'utf8')) as PullRequest[];
      else {
        const repo = opt('--repo');
        const res = spawnSync(
          'gh',
          ['pr', 'list', ...(repo ? ['--repo', repo] : []), '--state', 'merged', '--search', `milestone:"${milestone}"`, '--limit', '500', '--json', 'number,title,url,body,labels'],
          { encoding: 'utf8' },
        );
        if (res.status !== 0) {
          console.error(`release-notes: gh failed: ${res.stderr.trim() || 'no output'}`);
          return 1;
        }
        prs = JSON.parse(res.stdout) as PullRequest[];
      }
      const text = renderReleaseNotes(milestone, prs);
      const out = opt('--out');
      if (out) {
        writeFileSync(out, text);
        console.log(`release-notes: wrote ${out} (${prs.length} pull requests)`);
      } else process.stdout.write(text);
      return 0;
    }
    case 'logged': {
      const dash = args.indexOf('--');
      const name = args[0];
      if (!name || dash < 0) {
        console.error('usage: pipeline-checks logged <name> [--tail N] -- <command...>');
        return 2;
      }
      const tail = Number(opt('--tail') ?? 40);
      const r = runLogged(root, name, args.slice(dash + 1), tail);
      console.log(r.tail);
      console.log(`logged: ${name} exit=${r.status} lines=${r.lines} log=${r.logPath}${r.leaked.length > 0 ? ` leaked=${r.leaked.length}` : ''}`);
      return r.status;
    }
    case 'decisions':
      return report('decisions', runDecisions(root)) ? 0 : 1;
    case 'ports':
      return report('ports', runPorts(root)) ? 0 : 1;
    case 'all': {
      const results = [
        forbidden(),
        lockfile(),
        report('acceptance', runAcceptance(root)),
        report('archive', runArchive(root)),
        report('plan', runPlan(root, false)),
        report('skills', runSkills(root)),
        report('decisions', runDecisions(root)),
        report('ports', runPorts(root)),
        thresholds(),
      ];
      return results.every(Boolean) ? 0 : 1;
    }
    default:
      console.error('usage: pipeline-checks <forbidden|lockfile|fill-lockfile|acceptance|coverage|archive|plan|thresholds|skills|report|release-notes|logged|clean-tree|decisions|ports|all> [options]');
      return 2;
  }
}

process.exit(await main());
