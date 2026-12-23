// npm run lint
// The app's scripts (app/js) are plain scripts that index.html loads in order, sharing their top-level names.
// So each file may use any top-level name from the others: they are gathered here, and anything else that is
// not defined (a typo, or something removed or renamed) is an error.
import fs from 'fs';
import path from 'path';
import js from '@eslint/js';
import globals from 'globals';
import * as espree from 'espree';

const APP_JS = 'app/js';
const shared = {}, declaredIn = {};
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
for (const f of walk(APP_JS)) {
  const ast = espree.parse(fs.readFileSync(f, 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' });
  for (const s of ast.body) {
    if (s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') { shared[s.id.name] = 'readonly'; (declaredIn[s.id.name] ||= []).push(f); }
    else if (s.type === 'VariableDeclaration') for (const d of s.declarations) {
      const names = d.id.type === 'Identifier' ? [d.id.name] : d.id.type === 'ObjectPattern' ? d.id.properties.map(p => p.value?.name).filter(Boolean) : [];
      for (const n of names) { shared[n] = s.kind === 'const' ? 'readonly' : 'writable'; (declaredIn[n] ||= []).push(f); }
    }
  }
}
// The same top-level name in two of these scripts stops the page loading (let/const) or silently replaces the
// earlier one (function): each name may be declared in one file only.
const twice = Object.entries(declaredIn).filter(([, files]) => files.length > 1);
if (twice.length) throw new Error('Top-level names declared in more than one app script:\n' + twice.map(([n, files]) => `  ${n}: ${files.join(', ')}`).join('\n'));

export default [
  { ignores: ['node_modules/**', 'dist/**', 'docs/**', 'app/stock/**', 'app/bibles/**'] },
  js.configs.recommended,
  {
    files: [APP_JS + '/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { ...globals.browser, ...shared } },
    rules: {
      'no-redeclare': ['error', { builtinGlobals: false }],
      'no-unused-vars': ['warn', { vars: 'local', args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['main.js', 'preload.js', 'preload-rehearsal.js', 'easyworship.js', 'desktop/**/*.js', 'scripts/**/*.js', 'tests/**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules: { 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }], 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
  {
    files: ['tests/**/*.mjs', 'scripts/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: { sourceType: 'module', globals: globals.node },
    rules: { 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }], 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
];
