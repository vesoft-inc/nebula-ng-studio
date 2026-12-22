import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { stageDesktop } from './release-desktop.mjs';

function hash(data) {
  return createHash('sha256').update(data).digest('hex');
}

function fixture(t, version = '5.4.0-rc.1') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-desktop-release-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const input = path.join(root, 'desktop');
  const output = path.join(root, 'release-assets');
  fs.mkdirSync(output);
  const names = [];
  for (const [platform, suffixes] of Object.entries({
    mac: ['mac-arm64.dmg', 'mac-x64.dmg'],
    win: ['win-x64.exe', 'win-x64.zip'],
    linux: ['linux-x64.AppImage'],
  })) {
    const dir = path.join(input, `desktop-${platform}`);
    fs.mkdirSync(dir, { recursive: true });
    const sums = suffixes.map((suffix) => {
      const name = `NebulaGraph-Studio-${version}-${suffix}`;
      names.push(name);
      fs.writeFileSync(path.join(dir, name), suffix);
      return `${hash(suffix)}  ${name}\n`;
    });
    fs.writeFileSync(path.join(dir, 'SHA256SUMS'), sums.reverse().join(''));
  }
  const options = {
    input,
    output,
    version,
    tag: `v${version}`,
    server: 'https://github.com',
    repository: 'example/studio',
  };
  return { options, names };
}

for (const version of ['5.4.0', '5.4.0-rc.1']) {
  test(`desktop downloads for ${version} link to the five checked packages in platform order`, (t) => {
    const { options, names } = fixture(t, version);
    stageDesktop(options);
    const read = (file) => fs.readFileSync(path.join(options.output, file), 'utf8');
    const manifest = read('assets-desktop.txt').trim().split('\n');
    assert.deepEqual(manifest, names.flatMap((name) => [name, `${name}.sha256`]).sort());
    for (const name of names) assert.equal(read(`${name}.sha256`), `${hash(read(name))}  ${name}\n`);
    const notes = read('desktop-downloads.md');
    assert.deepEqual(
      [...notes.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]),
      names.map((name) => `https://github.com/example/studio/releases/download/v${version}/${name}`)
    );
    assert.match(notes, /Windows.*Installer.*\.exe.*Portable.*\.zip/);
    assert.match(notes, /chmod \+x/);
  });
}

test('rejects a desktop artifact from another version or tag', (t) => {
  const { options } = fixture(t);
  assert.throws(() => stageDesktop({ ...options, tag: 'v5.4.0' }), /tag and version/);
  assert.throws(() => stageDesktop({ ...options, tag: 'v5.4.0', version: '5.4.0' }), /Unexpected/);
});

test('rejects tampering and extra files before creating the download table', (t) => {
  const { options, names } = fixture(t);
  const dir = path.join(options.input, 'desktop-mac');
  const unexpected = path.join(dir, 'unexpected.zip');
  fs.writeFileSync(unexpected, 'extra');
  assert.throws(() => stageDesktop(options), /Unexpected/);
  fs.unlinkSync(unexpected);
  fs.writeFileSync(path.join(dir, names[0]), 'wrong bytes');
  assert.throws(() => stageDesktop(options), /Checksum mismatch/);
  assert.deepEqual(fs.readdirSync(options.output), []);
});
