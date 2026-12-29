'use strict';

// The static-check policy that eslint.config.js applies and tools/qa/lint_guard.js enforces: what is
// linted and which rules hold everywhere (tsconfig.json lists the files TypeScript checks). Loosening any
// of it is a change to this file, never an override somewhere else.

// Correctness and dead code: zero tolerance everywhere, never baselined.
const correctnessRules = {
  'no-undef': 'error',
  'no-redeclare': ['error', { builtinGlobals: true }],
  // Classic scripts share one global scope, so their top-level names are checked across files by the guard.
  'no-unused-vars': ['error', { vars: 'local', args: 'after-used', caughtErrors: 'all', ignoreRestSiblings: true }],
  'no-unreachable': 'error',
  'no-unreachable-loop': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-else-if': 'error',
  'no-duplicate-case': 'error',
  'no-constant-condition': 'error',
  'no-constant-binary-expression': 'error',
  'no-loss-of-precision': 'error',
  'no-self-assign': 'error',
  'no-self-compare': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'no-unsafe-optional-chaining': 'error',
  'no-cond-assign': 'error',
  'no-fallthrough': 'error',
  'no-func-assign': 'error',
  'no-const-assign': 'error',
  'no-ex-assign': 'error',
  'no-sparse-arrays': 'error',
  'no-unexpected-multiline': 'error',
  'no-unused-labels': 'error',
  'no-useless-catch': 'error',
  'no-empty-pattern': 'error',
  'no-async-promise-executor': 'error',
  'no-compare-neg-zero': 'error',
  'no-setter-return': 'error',
  'getter-return': 'error',
  'for-direction': 'error',
  'no-debugger': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  eqeqeq: ['error', 'smart'],
  // A catch block may stay empty only with a comment saying why.
  'no-empty': 'error',
};

// Structural red lines for AI-written code. Existing violations are frozen in eslint-suppressions.json,
// whose repository-wide total per rule may only shrink; new or changed code must stay under these limits.
const structureRules = {
  complexity: ['error', 20],
  'max-depth': ['error', 4],
  'max-nested-callbacks': ['error', 4],
  'max-params': ['error', 5],
  'max-lines-per-function': ['error', { max: 120, skipBlankLines: true, skipComments: true }],
};

const lintTargets = [
  'app/src/main/assets/js/core',
  'app/src/main/assets/js/app',
  'app/src/main/assets/js/workers',
  'tools/tests',
  'tools/qa',
  'tools/packaging',
  'eslint.config.js',
];

// Third-party copies, and hand-run probes with their fixtures that never ship and sit outside every gate.
// Any other script must sit under a lint target.
const unlintedScripts = ['app/src/main/assets/js/vendor', 'tools/probes', 'tools/fixtures'];


const eslint = `eslint ${lintTargets.join(' ')}`;
const scripts = {
  lint: `${eslint} && node tools/qa/lint_guard.js`,
  'lint:prune': `${eslint} --prune-suppressions`,
  typecheck: 'tsc -p tsconfig.json',
};

module.exports = {
  rules: { ...correctnessRules, ...structureRules },
  structureRuleIds: Object.keys(structureRules),
  lintTargets,
  unlintedScripts,
  scripts,
};
