// SPDX-License-Identifier: AGPL-3.0-only
import { spawn, spawnSync } from 'bun';

type ParsedArgs = {
  branchOverride: string | null;
  gateway: boolean;
  composeArgs: string[];
};

function parseArgs(argv: string[]): ParsedArgs {
  const args = [...argv];
  if (args[0] === '--') args.shift();

  let branchOverride: string | null = null;
  let gateway = false;
  const composeArgs: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--branch') {
      const value = args[i + 1];
      if (!value) {
        throw new Error('Missing value for --branch');
      }
      branchOverride = value;
      i++;
      continue;
    }
    if (arg === '--gateway') {
      gateway = true;
      continue;
    }
    if (arg === '--direct') {
      // Legacy flag: default stack is already direct (no APISIX).
      gateway = false;
      continue;
    }
    composeArgs.push(arg!);
  }

  return { branchOverride, gateway, composeArgs };
}

function currentGitBranch(): string {
  const res = spawnSync(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (res.exitCode !== 0) {
    const err = new TextDecoder().decode(res.stderr).trim();
    throw new Error(err || 'Failed to detect current git branch');
  }
  const branch = new TextDecoder().decode(res.stdout).trim();
  if (!branch) {
    throw new Error('Detected empty git branch name');
  }
  return branch;
}

const { branchOverride, gateway, composeArgs } = parseArgs(process.argv.slice(2));
const branch = branchOverride ?? currentGitBranch();
let args: string[];
if (composeArgs.length === 0) {
  args = ['up', '--build'];
} else {
  args = composeArgs;
}

const composeFileArgs = gateway
  ? ['-f', 'docker-compose.yml', '-f', 'docker-compose.gateway.yml']
  : ['-f', 'docker-compose.yml'];

console.log(`[stack:up] OPAL_POLICY_REPO_MAIN_BRANCH=${branch}`);
if (gateway) {
  console.log('[stack:up] gateway overlay: APISIX on :9081 + OPAL/OPA');
} else {
  console.log('[stack:up] simple stack: http://localhost:8080/');
}
console.log(`[stack:up] docker compose ${composeFileArgs.join(' ')} ${args.join(' ')}`);

const proc = spawn(['docker', 'compose', ...composeFileArgs, ...args], {
  stdio: ['inherit', 'inherit', 'inherit'],
  env: {
    ...process.env,
    OPAL_POLICY_REPO_MAIN_BRANCH: branch,
  },
});

const exitCode = await proc.exited;
process.exit(exitCode);
