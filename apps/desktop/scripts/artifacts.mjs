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
