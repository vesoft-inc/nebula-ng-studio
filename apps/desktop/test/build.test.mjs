import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseArgs, prepareOutput } from '../scripts/build.mjs';

test('rejects empty output, working directories and repository ancestors', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  for (const value of ['', ' ', '.', '..', root, path.dirname(root), path.parse(root).root]) {
    assert.throws(() => parseArgs([`--output=${value}`]), /directory/);
  }
});

test('custom outputs never remove existing files, including with --force', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-output-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { output } = parseArgs(['--output', path.join(dir, 'artifacts'), '--force']);
  prepareOutput(output);
  const existing = path.join(output, 'keep');
  fs.writeFileSync(existing, 'original');
  assert.throws(() => prepareOutput(output), /empty/);
  assert.equal(fs.readFileSync(existing, 'utf8'), 'original');
});
