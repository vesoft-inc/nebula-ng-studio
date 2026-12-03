import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { publicationManifest, publishPackages, verifyNpmAuth } from './studio-ui-release.mjs';

const core = { name: '@vesoft-inc/studio-core', version: '0.0.2', integrity: 'sha512-core' };
const ui = { name: '@vesoft-inc/studio-ui', version: '0.1.0', integrity: 'sha512-ui' };

function makeRegistry() {
  const metadata = new Map();
  const writes = [];
  function record(artifact, tag) {
    const { name, version, integrity } = artifact;
    if (!metadata.has(name)) metadata.set(name, { versions: {}, 'dist-tags': {} });
    const entry = metadata.get(name);
    entry.versions[version] = { dist: { integrity } };
    entry['dist-tags'][tag] = version;
  }
  const operations = {
    inspect: async (name) => metadata.get(name) ?? {},
    publish: async (artifact, tag) => {
      writes.push([artifact.name, tag]);
      record(artifact, tag);
    },
    wait: async () => {},
    report: async () => {},
  };
  return { operations, record, writes };
}

test('publication manifests expose built entries and pin the installable Core version', async () => {
  for (const pkg of [core, ui]) {
    const path = new URL(`../packages/${pkg.name.split('/')[1]}/package.json`, import.meta.url);
    const source = JSON.parse(await readFile(path, 'utf8'));
    const manifest = publicationManifest(source, core.version);
    assert.equal(source.private, true);
    assert.equal(manifest.private, undefined);
    assert.equal(manifest.devDependencies, undefined);
    assert.equal(manifest.scripts, undefined);
    assert.ok(manifest.files.includes('LICENSE'));
    assert.ok(
      Object.values(manifest.exports).every((entry) => Object.values(entry).every((path) => path.startsWith('./dist/')))
    );
    if (pkg === ui) assert.equal(manifest.dependencies[core.name], core.version);
    assert.throws(
      () =>
        publicationManifest({ ...source, dependencies: { '@vesoft-inc/studio-ui-internal': '1.0.0' } }, core.version),
      /Unpublishable dependency/
    );
  }
});

test('publishes Core before UI, waits for registry readback, and repeats without writes', async () => {
  const { operations, record, writes } = makeRegistry();
  const publish = operations.publish;
  let waiting;
  operations.publish = async (artifact, tag) => {
    if (artifact === core) {
      writes.push([core.name, tag]);
      waiting = tag;
    } else {
      assert.equal(waiting, undefined);
      await publish(artifact, tag);
    }
  };
  operations.wait = async () => {
    record(core, waiting);
    waiting = undefined;
  };
  await publishPackages([core, ui], operations);
  await publishPackages([core, ui], operations);
  assert.deepEqual(writes, [
    [core.name, 'latest'],
    [ui.name, 'latest'],
  ]);
});

test('retries a partial publication without publishing Core again', async () => {
  const { operations, writes } = makeRegistry();
  const failUi = {
    ...operations,
    publish: async (artifact, tag) => {
      if (artifact === ui) throw new Error('npm write failed');
      await operations.publish(artifact, tag);
    },
  };
  await assert.rejects(publishPackages([core, ui], failUi), /npm write failed/);
  await publishPackages([core, ui], operations);
  assert.deepEqual(writes, [
    [core.name, 'latest'],
    [ui.name, 'latest'],
  ]);
});

test('recognizes an accepted publication after a lost response', async () => {
  const { operations, writes } = makeRegistry();
  await publishPackages([ui], {
    ...operations,
    publish: async (...args) => {
      await operations.publish(...args);
      throw new Error('connection lost');
    },
  });
  assert.deepEqual(writes, [[ui.name, 'latest']]);
});

test('fails before writing either package on a version collision or failed lookup', async () => {
  const { operations, record, writes } = makeRegistry();
  record({ ...ui, integrity: 'different' }, 'latest');
  await assert.rejects(publishPackages([core, ui], operations), /different contents/);
  await assert.rejects(
    publishPackages([core, ui], {
      ...operations,
      inspect: async () => {
        throw new Error('HTTP 403');
      },
    }),
    /HTTP 403/
  );
  assert.deepEqual(writes, []);
});

test('uses next for prereleases and preserves newer channel pointers', async () => {
  const { operations, record, writes } = makeRegistry();
  record({ ...ui, version: '0.2.0' }, 'latest');
  const preview = { ...ui, version: '0.3.0-rc.2' };
  await publishPackages([ui], operations);
  await publishPackages([preview], operations);
  await publishPackages([{ ...preview, version: '0.3.0-rc.1' }], operations);
  assert.deepEqual(writes, [
    [ui.name, 'release-0.1.0'],
    [ui.name, 'next'],
    [ui.name, 'release-0.3.0-rc.1'],
  ]);
  assert.deepEqual((await operations.inspect(ui.name))['dist-tags'], {
    latest: '0.2.0',
    'release-0.1.0': '0.1.0',
    next: '0.3.0-rc.2',
    'release-0.3.0-rc.1': '0.3.0-rc.1',
  });
});

test('checks npm authentication only when a package write is required', async () => {
  const { operations } = makeRegistry();
  const events = [];
  const tracked = {
    ...operations,
    beforePublish: async () => events.push('auth'),
    publish: async (...args) => {
      events.push('publish');
      await operations.publish(...args);
    },
  };
  await publishPackages([ui], tracked);
  assert.deepEqual(events, ['auth', 'publish']);
  await publishPackages([ui], tracked);
  assert.deepEqual(events, ['auth', 'publish']);
});

test('reports the npm user and organization role after token preflight', async () => {
  const reports = [];
  const calls = [];
  const result = await verifyNpmAuth({
    env: { NODE_AUTH_TOKEN: 'secret', NPM_CONFIG_USERCONFIG: '/tmp/release.npmrc', NPM_EXPECTED_USER: 'Release-Bot' },
    run: (args) => {
      calls.push(args);
      return args[0] === 'whoami' ? 'release-bot\n' : JSON.stringify({ 'release-bot': 'developer' });
    },
    report: async (message) => reports.push(message),
  });
  assert.deepEqual(result, { user: 'release-bot', role: 'developer' });
  assert.deepEqual(calls, [
    ['whoami', '--registry', 'https://registry.npmjs.org'],
    ['org', 'ls', 'vesoft-inc', 'release-bot', '--json', '--registry', 'https://registry.npmjs.org'],
  ]);
  assert.deepEqual(reports, [
    'npm authentication preflight: npm user is "release-bot".',
    'npm authentication preflight: @vesoft-inc role is "developer".',
  ]);
});

test('distinguishes an invalid token from a mismatched account', async () => {
  const env = {
    NODE_AUTH_TOKEN: 'secret',
    NPM_CONFIG_USERCONFIG: '/tmp/release.npmrc',
    NPM_EXPECTED_USER: 'release-bot',
  };
  await assert.rejects(
    verifyNpmAuth({
      env,
      run: () => {
        throw Object.assign(new Error('command failed'), { stderr: 'npm error code E401' });
      },
      report: async () => {},
    }),
    /authentication preflight failed \(E401\).*expired, revoked, invalid/s
  );
  await assert.rejects(
    verifyNpmAuth({
      env,
      run: () => 'other-user\n',
      report: async () => {},
    }),
    /account mismatch: NPM_TOKEN belongs to "other-user"/
  );
});

test('allows an unset expected user only in the read-only preflight', async () => {
  const options = {
    env: { NODE_AUTH_TOKEN: 'secret', NPM_CONFIG_USERCONFIG: '/tmp/release.npmrc' },
    run: ([command]) => (command === 'whoami' ? 'release-bot\n' : '{"release-bot":"developer"}'),
    report: async () => {},
  };
  await assert.rejects(verifyNpmAuth(options), /NPM_EXPECTED_USER is not configured/);
  assert.deepEqual(await verifyNpmAuth({ ...options, requireExpectedUser: false }), {
    user: 'release-bot',
    role: 'developer',
  });
});

test('reports organization membership failures without exposing the token', async () => {
  const token = 'npm_secret_value';
  const env = { NODE_AUTH_TOKEN: token, NPM_CONFIG_USERCONFIG: '/tmp/release.npmrc', NPM_EXPECTED_USER: 'release-bot' };
  const check = (run, pattern) =>
    assert.rejects(
      verifyNpmAuth({ env, run, report: async () => {} }),
      (error) => pattern.test(error.message) && !error.message.includes(token)
    );

  await check((args) => {
    if (args[0] === 'whoami') return 'release-bot\n';
    return JSON.stringify({});
  }, /not listed in @vesoft-inc/);
  await check((args) => {
    if (args[0] === 'whoami') return 'release-bot\n';
    throw Object.assign(new Error(`E403 ${token}`), { stderr: `npm error code E403 ${token}` });
  }, /organization permission preflight failed \(E403\)/);
  await check((args) => {
    if (args[0] === 'whoami') return 'release-bot\n';
    throw Object.assign(new Error(`E401 ${token}`), { stderr: `npm error code E401 ${token}` });
  }, /authentication preflight failed \(E401\) while checking @vesoft-inc/);
});

test('keeps the first-publication workflow on explicit token authentication', async () => {
  const workflow = await readFile(new URL('../.github/workflows/publish-studio-ui.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(workflow, /\bid-token:\s*write\b/);
  assert.match(workflow, /NODE_AUTH_TOKEN: \$\{\{ secrets\.NPM_TOKEN \}\}/);
  assert.match(workflow, /NPM_EXPECTED_USER: \$\{\{ vars\.NPM_EXPECTED_USER \}\}/);
});
