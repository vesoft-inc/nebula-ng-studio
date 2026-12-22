import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageNames, verifyChecksums } from '../apps/desktop/scripts/artifacts.mjs';

export function stageDesktop({ input, output, version, tag, server, repository }) {
  if (!/^[0-9][0-9A-Za-z.-]*$/.test(version) || tag !== `v${version}`) {
    throw new Error('Desktop release tag and version must match');
  }
  const mac = [...packageNames('darwin', 'arm64', version), ...packageNames('darwin', 'x64', version)];
  const win = packageNames('win32', 'x64', version);
  const linux = packageNames('linux', 'x64', version);

  // Keep the three SHA256SUMS files separate until each platform has been verified.
  // The Release uses the same per-file checksums as the Linux server packages.
  const files = [];
  for (const [platform, names] of Object.entries({ mac, win, linux })) {
    const dir = path.join(input, `desktop-${platform}`);
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    if (entries.length !== names.length + 1 || entries.some((entry) => !entry.isFile())) {
      throw new Error(`Unexpected files in desktop-${platform}`);
    }
    const checksums = verifyChecksums(dir, names);
    for (const [name, digest] of checksums) {
      fs.copyFileSync(path.join(dir, name), path.join(output, name), fs.constants.COPYFILE_EXCL);
      fs.writeFileSync(path.join(output, `${name}.sha256`), `${digest}  ${name}\n`, { flag: 'wx' });
      files.push(name, `${name}.sha256`);
    }
  }

  const download = (label, name) => `[${label}](${server}/${repository}/releases/download/${tag}/${name})`;
  const notes = `## 📦 Desktop Downloads

Choose the package for your operating system and processor.

| Platform | Architecture | Download |
| :--- | :--- | :--- |
| macOS | Apple Silicon (M1 and later) | **${download('Download DMG', mac[0])}** |
| macOS | Intel (x64) | **${download('Download DMG', mac[1])}** |
| Windows | x64 | **${download('Installer (.exe)', win[0])}** · ${download('Portable (.zip)', win[1])} |
| Linux | x64 | **${download('Download AppImage', linux[0])}** |

> **Linux:** Make the AppImage executable with \`chmod +x\` before launching.

`;
  fs.writeFileSync(path.join(output, 'desktop-downloads.md'), notes, { flag: 'wx' });
  fs.writeFileSync(path.join(output, 'assets-desktop.txt'), `${files.sort().join('\n')}\n`, { flag: 'wx' });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  stageDesktop({
    input: path.join(process.env.RUNNER_TEMP, 'desktop'),
    output: path.join(process.env.RUNNER_TEMP, 'release-assets'),
    version: process.env.STUDIO_VERSION,
    tag: process.env.TAG_NAME,
    server: process.env.GITHUB_SERVER_URL,
    repository: process.env.GITHUB_REPOSITORY,
  });
}
