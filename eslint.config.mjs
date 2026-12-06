// Pipeline rules come from the factory (tools/pipeline-checks/eslint). Add project rules after them.
import pipelineRules from './tools/pipeline-checks/eslint/pipeline-rules.mjs';

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/out/**',
      'tools/pipeline-checks/**',
      'apps/workspace/public/**',
      'apps/workspace/test-results/**',
    ],
  },
  ...pipelineRules,
];
