// Lint rules that came out of agent runs. Import them in the project's eslint.config.mjs:
//   import pipelineRules from './tools/pipeline-checks/eslint/pipeline-rules.mjs';
//   export default [...pipelineRules, /* project rules */];
//
// no-use-before-define (ESLint core rule, https://eslint.org/docs/latest/rules/no-use-before-define):
// a function that reads a `let` or `const` declared further down the file fails with a ReferenceError when it
// runs before that line (the temporal dead zone). With `variables: true` the rule also checks references from
// inside functions to variables of an upper scope, which is the shape of the real bug.
import tseslint from 'typescript-eslint';

export default [
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    languageOptions: { parser: tseslint.parser },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      'no-use-before-define': 'off',
      '@typescript-eslint/no-use-before-define': ['error', { functions: false, classes: true, variables: true, allowNamedExports: false }],
    },
  },
];
