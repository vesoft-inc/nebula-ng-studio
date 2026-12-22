import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function packageNames(platform, arch, version) {
  const prefix = `NebulaGraph-Studio-${version}`;
  if (platform === 'darwin' && (arch === 'arm64' || arch === 'x64')) {
    return [`${prefix}-mac-${arch}.dmg`];
  }
  if (platform === 'win32' && arch === 'x64') {
    return [`${prefix}-win-x64.exe`, `${prefix}-win-x64.zip`];
  }
  if (platform === 'linux' && arch === 'x64') {
    return [`${prefix}-linux-x64.AppImage`];
  }
  throw new Error(`No desktop packages for ${platform}/${arch}. Use --dir for a local build.`);
}

export function verifyChecksums(outputDir, artifacts) {
  const remaining = new Set(artifacts);
  const checksums = new Map();
  const checksumFile = path.join(outputDir, 'SHA256SUMS');
  const lines = fs
    .readFileSync(checksumFile, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) throw new Error('SHA256SUMS is empty');

  for (const line of lines) {
    const match = /^([a-f0-9]{64})\s+(.+)$/.exec(line);
    if (!match) throw new Error(`Malformed SHA256SUMS line: ${line}`);
    const [, expected, name] = match;
    if (!remaining.delete(name)) throw new Error(`Unexpected or duplicate SHA256SUMS entry: ${name}`);
    const file = path.join(outputDir, name);
    const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    if (actual !== expected) throw new Error(`Checksum mismatch for ${name}`);
    checksums.set(name, actual);
  }
  if (remaining.size) throw new Error(`Missing SHA256SUMS entries: ${[...remaining].join(', ')}`);
  return checksums;
}
