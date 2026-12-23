import assert from 'node:assert/strict';
import test from 'node:test';
import { nativePackageVersions } from './native-package-version.mjs';
import { webDownloads } from './release-web.mjs';

function fixture(version) {
  const { debFileVersion, rpmFileVersion } = nativePackageVersions(version);
  const names = [
    `nebula-studio_${debFileVersion}_amd64.deb`,
    `nebula-studio_${debFileVersion}_arm64.deb`,
    `nebula-studio-${rpmFileVersion}-1.x86_64.rpm`,
    `nebula-studio-${rpmFileVersion}-1.aarch64.rpm`,
    `nebula-studio-${version}-linux-amd64.tar.gz`,
    `nebula-studio-${version}-linux-arm64.tar.gz`,
  ];
  const assets = names.flatMap((name) => [name, `${name}.sha256`]).sort();
  const options = { assets, server: 'https://github.com', repository: 'example/studio', tag: `v${version}` };
  return { names, options };
}

for (const version of ['5.4.0', '5.4.0-rc.2']) {
  test(`Web downloads for ${version} link to AMD64 then ARM64 for each format`, () => {
    const { names, options } = fixture(version);
    const notes = webDownloads(options);
    assert.deepEqual(
      [...notes.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]),
      names.map((name) => `https://github.com/example/studio/releases/download/v${version}/${name}`)
    );
    assert.match(notes, /Debian \/ Ubuntu.*Download DEB/);
    assert.match(notes, /Rocky Linux.*Download RPM/);
    assert.match(notes, /glibc 2\.17\+.*Download tar\.gz/);
  });
}

test('rejects missing, ambiguous or unchecked Web packages', () => {
  const { names, options } = fixture('5.4.0');
  const { assets } = options;
  for (const invalid of [
    assets.filter((name) => name !== names[1]),
    [...assets, 'nebula-studio_5.3.0-1_arm64.deb'],
    assets.filter((name) => name !== `${names[1]}.sha256`),
  ]) {
    assert.throws(() => webDownloads({ ...options, assets: invalid }), /_arm64.deb/);
  }
});
