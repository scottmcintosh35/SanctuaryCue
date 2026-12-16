// Checks a folder of release files before anything is published:
//   node scripts/verify-release.mjs <folder> <version> [--signed]
// - latest.yml (what automatic updates read) names this version's installer, with the installer's real SHA-512 and size;
// - SHA256SUMS.txt lists every .exe with its real SHA-256 (and the SBOM, when there is one);
// - the SBOM (SanctuaryCue-<version>-sbom.cdx.json) is CycloneDX for this version;
// - with --signed, every .exe carries a valid Authenticode signature (checked by Windows; run on Windows).
// Used by the Release workflow on the built files, and by hand on the downloaded draft (docs/RELEASE_CHECKLIST.md).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const digest = (file, alg, enc) => crypto.createHash(alg).update(fs.readFileSync(file)).digest(enc);

// latest.yml as electron-builder writes it: a few top-level keys and a files list. Only what is checked is read.
export function readLatest(text) {
  const out = { files: [] }; let cur = null;
  for (const line of String(text).split(/\r?\n/)) {
    let m;
    if ((m = /^(version|path|sha512):\s*'?([^']*)'?\s*$/.exec(line))) out[m[1]] = m[2];
    else if ((m = /^\s*-\s*url:\s*'?([^']*)'?\s*$/.exec(line))) out.files.push(cur = { url: m[1] });
    else if (cur && (m = /^\s+(sha512|size):\s*'?([^']*)'?\s*$/.exec(line))) cur[m[1]] = m[1] === 'size' ? +m[2] : m[2];
  }
  return out;
}

export function verifyRelease(dir, version, { signed = false } = {}) {
  const problems = [], checked = [];
  const has = n => fs.existsSync(path.join(dir, n));
  const setup = `SanctuaryCue-Setup-${version}.exe`, portable = `SanctuaryCue-${version}-portable.exe`, sbom = `SanctuaryCue-${version}-sbom.cdx.json`;
  for (const n of [setup, portable, 'latest.yml', 'SHA256SUMS.txt']) if (!has(n)) problems.push(`${n} is missing`);
  if (problems.length) return { problems, checked };

  const latest = readLatest(fs.readFileSync(path.join(dir, 'latest.yml'), 'utf8'));
  if (latest.version !== version) problems.push(`latest.yml is for version ${latest.version}, not ${version}`);
  if (latest.path !== setup) problems.push(`latest.yml points updates at ${latest.path}, not ${setup}`);
  const sha512 = digest(path.join(dir, setup), 'sha512', 'base64'), size = fs.statSync(path.join(dir, setup)).size;
  if (latest.sha512 !== sha512) problems.push('latest.yml has a different SHA-512 from the installer (updates would refuse it)');
  const f = latest.files.find(x => x.url === setup);
  if (!f) problems.push(`latest.yml does not list ${setup}`);
  else { if (f.sha512 !== sha512) problems.push(`latest.yml lists ${setup} with a different SHA-512`); if (f.size !== size) problems.push(`latest.yml lists ${setup} as ${f.size} bytes; it is ${size}`); }
  checked.push('latest.yml');

  const sums = new Map(fs.readFileSync(path.join(dir, 'SHA256SUMS.txt'), 'utf8').split(/\r?\n/).map(l => /^([0-9a-f]{64})\s+\*?(.+?)\s*$/i.exec(l)).filter(Boolean).map(m => [m[2], m[1].toLowerCase()]));
  const listed = fs.readdirSync(dir).filter(n => n.endsWith('.exe') || n === sbom);
  for (const n of listed) {
    if (!sums.has(n)) problems.push(`SHA256SUMS.txt does not list ${n}`);
    else if (sums.get(n) !== digest(path.join(dir, n), 'sha256', 'hex')) problems.push(`${n} does not match its SHA-256 in SHA256SUMS.txt`);
  }
  for (const n of sums.keys()) if (!has(n)) problems.push(`SHA256SUMS.txt lists ${n}, which isn't here`);
  checked.push('SHA256SUMS.txt');

  if (has(sbom)) {
    let b; try { b = JSON.parse(fs.readFileSync(path.join(dir, sbom), 'utf8')); } catch { problems.push(`${sbom} is not JSON`); }
    if (b) {
      if (b.bomFormat !== 'CycloneDX') problems.push(`${sbom} is not a CycloneDX SBOM`);
      const comp = b.metadata && b.metadata.component;
      if (!comp || comp.version !== version) problems.push(`${sbom} describes version ${comp && comp.version}, not ${version}`);
      if (!Array.isArray(b.components) || !b.components.some(c => c.name === 'electron-updater')) problems.push(`${sbom} does not list the app's packages`);
      checked.push('SBOM');
    }
  }

  if (signed) {
    for (const n of [setup, portable]) {
      let status = '';
      try { status = execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-AuthenticodeSignature -LiteralPath '${path.resolve(dir, n).replace(/'/g, "''")}').Status`], { encoding: 'utf8' }).trim(); }
      catch (e) { status = 'could not be checked: ' + e.message; }
      if (status !== 'Valid') problems.push(`${n}: signature ${status || 'missing'}`);
    }
    checked.push('signatures');
  }
  return { problems, checked };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const [dir, version] = process.argv.slice(2).filter(a => !a.startsWith('--'));
  if (!dir || !version) { console.error('usage: node scripts/verify-release.mjs <folder> <version> [--signed]'); process.exit(2); }
  const r = verifyRelease(dir, version.replace(/^v/, ''), { signed: process.argv.includes('--signed') });
  if (r.problems.length) { console.error('Release check FAILED:\n- ' + r.problems.join('\n- ')); process.exit(1); }
  console.log(`Release check passed (${r.checked.join(', ')}).`);
}
