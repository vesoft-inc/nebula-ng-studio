import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function webDownloads({ assets, server, repository, tag }) {
  // Use the verified filenames because native packages and archives encode prereleases differently.
  function download(label, suffix) {
    const matches = assets.filter((name) => name.startsWith('nebula-studio') && name.endsWith(suffix));
    if (matches.length !== 1 || !assets.includes(`${matches[0]}.sha256`)) {
      throw new Error(`Expected one Web package ending in ${suffix} and its checksum`);
    }
    return `[Download ${label}](${server}/${repository}/releases/download/${tag}/${matches[0]})`;
  }

  return `## 🌐 Web Downloads

Choose a package to host Studio on Linux and access it from a browser.

| Linux distribution | AMD64 (x86_64) | ARM64 (aarch64) |
| :--- | :--- | :--- |
| Debian / Ubuntu | ${download('DEB', '_amd64.deb')} | ${download('DEB', '_arm64.deb')} |
| Rocky Linux | ${download('RPM', '.x86_64.rpm')} | ${download('RPM', '.aarch64.rpm')} |
| Linux with glibc 2.17+ | ${download('tar.gz', '-linux-amd64.tar.gz')} | ${download('tar.gz', '-linux-arm64.tar.gz')} |

Each package has a matching \`.sha256\` file under **Assets**.

`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(
    webDownloads({
      assets: fs.readFileSync('expected-assets.txt', 'utf8').trim().split('\n'),
      server: process.env.GITHUB_SERVER_URL,
      repository: process.env.GITHUB_REPOSITORY,
      tag: process.env.TAG_NAME,
    })
  );
}
