// The release check (scripts/verify-release.mjs) on a made-up release folder: it passes as built, and catches each kind of mismatch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { verifyRelease, readLatest } from '../../scripts/verify-release.mjs';

const V = '9.8.7';
function makeRelease() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-rel-'));
  const setup = `SanctuaryCue-Setup-${V}.exe`, port = `SanctuaryCue-${V}-portable.exe`, sbom = `SanctuaryCue-${V}-sbom.cdx.json`;
  fs.writeFileSync(path.join(dir, setup), crypto.randomBytes(5000)); fs.writeFileSync(path.join(dir, port), crypto.randomBytes(3000));
  fs.writeFileSync(path.join(dir, sbom), JSON.stringify({ bomFormat: 'CycloneDX', metadata: { component: { name: 'sanctuarycue', version: V } }, components: [{ name: 'electron-updater' }] }));
  const sha512 = crypto.createHash('sha512').update(fs.readFileSync(path.join(dir, setup))).digest('base64'), size = fs.statSync(path.join(dir, setup)).size;
  fs.writeFileSync(path.join(dir, 'latest.yml'), `version: ${V}\nfiles:\n  - url: ${setup}\n    sha512: ${sha512}\n    size: ${size}\npath: ${setup}\nsha512: ${sha512}\nreleaseDate: '2026-12-16T00:00:00.000Z'\n`);
  const sums = [setup, port, sbom].map(n => `${crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, n))).digest('hex')}  ${n}`).join('\n');
  fs.writeFileSync(path.join(dir, 'SHA256SUMS.txt'), sums + '\n');
  return { dir, setup, port, sbom };
}

test('latest.yml is read as electron-builder writes it', () => {
  const r = readLatest("version: 1.2.3\nfiles:\n  - url: A.exe\n    sha512: abc==\n    size: 42\npath: A.exe\nsha512: abc==\nreleaseDate: '2026-01-01'\n");
  assert.deepEqual({ ...r, files: r.files.map(f => ({ ...f })) }, { version: '1.2.3', path: 'A.exe', sha512: 'abc==', files: [{ url: 'A.exe', sha512: 'abc==', size: 42 }] });
});

test('a release as built passes; each kind of mismatch is caught', () => {
  const ok = makeRelease();
  assert.deepEqual(verifyRelease(ok.dir, V).problems, []);
  assert.deepEqual(verifyRelease(ok.dir, V).checked, ['latest.yml', 'SHA256SUMS.txt', 'SBOM']);
  const cases = [
    [r => fs.appendFileSync(path.join(r.dir, r.setup), 'x'), /different SHA-512/],
    [r => fs.appendFileSync(path.join(r.dir, r.port), 'x'), /portable\.exe does not match its SHA-256/],
    [r => fs.writeFileSync(path.join(r.dir, 'extra.exe'), 'x'), /does not list extra\.exe/],
    [r => fs.rmSync(path.join(r.dir, r.port)), /portable\.exe is missing/],
    [r => fs.writeFileSync(path.join(r.dir, 'latest.yml'), fs.readFileSync(path.join(r.dir, 'latest.yml'), 'utf8').replace(`version: ${V}`, 'version: 1.0.0')), /for version 1\.0\.0/],
    [r => fs.writeFileSync(path.join(r.dir, r.sbom), '{"bomFormat":"CycloneDX","metadata":{"component":{"version":"1.0.0"}},"components":[]}'), /describes version 1\.0\.0/],
  ];
  for (const [spoil, re] of cases) { const r = makeRelease(); spoil(r); const p = verifyRelease(r.dir, V).problems; assert.ok(p.some(x => re.test(x)), re + ' → ' + p.join('; ')); }
});
