// Writes the release's software bill of materials (CycloneDX JSON): node scripts/sbom.mjs <out-file>
// npm lists the packages that ship inside the app (dependencies, not the build tools). Electron is a build-time
// package to npm but its runtime (Chromium, Node.js, V8) is inside every build, so it is added as a component too.
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const out = process.argv[2];
if (!out) { console.error('usage: node scripts/sbom.mjs <out-file>'); process.exit(2); }
const bom = JSON.parse(execSync('npm sbom --sbom-format cyclonedx --sbom-type application --omit dev', { encoding: 'utf8', maxBuffer: 64 << 20 }));
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const el = JSON.parse(fs.readFileSync('node_modules/electron/package.json', 'utf8'));
bom.metadata.component = { ...bom.metadata.component, name: 'SanctuaryCue', version: pkg.version };
bom.components = (bom.components || []).filter(c => c.name !== 'electron');
bom.components.push({
  type: 'framework', name: 'electron', version: el.version, 'bom-ref': `electron@${el.version}`, purl: `pkg:npm/electron@${el.version}`,
  description: 'Runtime bundled in the build: Chromium, Node.js and V8 as shipped by this Electron version',
  licenses: [{ license: { id: 'MIT' } }], externalReferences: [{ type: 'website', url: 'https://www.electronjs.org/' }],
});
fs.writeFileSync(out, JSON.stringify(bom, null, 2) + '\n');
console.log(`SBOM: ${bom.components.length} components, SanctuaryCue ${pkg.version}, electron ${el.version} → ${out}`);
