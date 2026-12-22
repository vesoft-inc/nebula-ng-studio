import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { packageNames } from '../scripts/artifacts.mjs';
import { verifyChecksums } from '../scripts/verify.mjs';

test('desktop distribution contains exactly five versioned packages', () => {
  const version = '5.4.0-rc.1';
  assert.deepEqual(
    [
      ...packageNames('darwin', 'arm64', version),
      ...packageNames('darwin', 'x64', version),
      ...packageNames('win32', 'x64', version),
      ...packageNames('linux', 'x64', version),
    ],
    [
      'NebulaGraph-Studio-5.4.0-rc.1-mac-arm64.dmg',
      'NebulaGraph-Studio-5.4.0-rc.1-mac-x64.dmg',
      'NebulaGraph-Studio-5.4.0-rc.1-win-x64.exe',
      'NebulaGraph-Studio-5.4.0-rc.1-win-x64.zip',
      'NebulaGraph-Studio-5.4.0-rc.1-linux-x64.AppImage',
    ]
  );
  assert.throws(() => packageNames('linux', 'arm64', version), /No desktop packages/);
});

test('SHA256SUMS must cover every expected package exactly once', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-checksums-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const names = packageNames('win32', 'x64', '5.4.0');
  const sums = path.join(dir, 'SHA256SUMS');
  const lines = names.map((name) => {
    fs.writeFileSync(path.join(dir, name), name);
    return `${crypto.createHash('sha256').update(name).digest('hex')}  ${name}\n`;
  });
  fs.writeFileSync(sums, lines[0]);
  assert.throws(() => verifyChecksums(dir, names), /Missing/);
  fs.writeFileSync(sums, lines[0].repeat(2));
  assert.throws(() => verifyChecksums(dir, names), /duplicate/);
  fs.writeFileSync(sums, lines.join(''));
  verifyChecksums(dir, names);
  fs.writeFileSync(path.join(dir, names[1]), 'changed');
  assert.throws(() => verifyChecksums(dir, names), /Checksum mismatch/);
});
