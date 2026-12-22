# NebulaGraph Studio Desktop

This package wraps the existing NebulaGraph Studio web application in Electron. The
application is not a thin shell around a remote site: the bundled Go Studio server
serves the frontend **and** exposes `/api-studio`, so the desktop app works with any
reachable NebulaGraph 5.x deployment without a separate Studio installation.

## Downloads

Choose a package from **Desktop Downloads** in [GitHub Releases](https://github.com/vesoft-inc/nebula-ng-studio/releases).
Each link points to a specific release tag. Download the matching `.sha256` file from
**Assets** to verify the package. On Linux, run `sha256sum --check *-linux-x64.AppImage.sha256`
in the download directory before making the AppImage executable.

## Supported targets

| Platform          | Packages            | Notes                           |
| ----------------- | ------------------- | ------------------------------- |
| macOS arm64 / x64 | `.dmg`              | Ad-hoc signed, not notarized    |
| Windows x64       | NSIS `.exe`, `.zip` | Unsigned. SmartScreen may warn. |
| Linux x64         | `.AppImage`         | Unsigned                        |

`pnpm desktop:build` builds the host platform. On macOS it builds **both** arm64 and
x64 by default. Windows and Linux builds are native because the Go server uses CGO
for SQLite; the desktop CI matrix runs one native job per platform.

## Prerequisites

Common:

- Go 1.25+ (the `apps/server` module pins its toolchain; Go downloads it if needed)
- Node.js >= 22.12 and pnpm 9.12.2
- Network access for the first Electron download; in restricted networks set
  `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` before installing

Platform-specific CGO compiler:

- macOS: Xcode Command Line Tools (`xcode-select --install`). Apple Silicon can build
  both arm64 and x64 with clang.
- Windows: MinGW-w64 with `gcc` on `PATH` (for example `choco install mingw`).
- Linux: `gcc` (for example `sudo apt-get install build-essential`).

## Build and run

```bash
pnpm install
pnpm desktop:build
```

### Build outputs

The three desktop jobs produce five packages in total. Each platform build writes
its packages and a separate `SHA256SUMS` file to `apps/desktop/release/`.

| Platform | Package filenames                                  |
| -------- | -------------------------------------------------- |
| macOS    | `NebulaGraph-Studio-<version>-mac-{arm64,x64}.dmg` |
| Windows  | `NebulaGraph-Studio-<version>-win-x64.{exe,zip}`   |
| Linux    | `NebulaGraph-Studio-<version>-linux-x64.AppImage`  |

### Local build directories

Keep `win-unpacked/` (Windows), `linux-unpacked/` (Linux), and the `.app` bundles in
`mac-arm64/` and `mac/` (macOS) for local debugging and smoke tests. These are
build intermediates. The desktop workflow excludes them from uploads.

### Run or install

```bash
# macOS
open "apps/desktop/release/mac-arm64/NebulaGraph Studio.app"
# Windows
start "" "apps\desktop\release\NebulaGraph-Studio-<version>-win-x64.exe"
# Linux (requires FUSE support, including libfuse2t64 on Ubuntu 24.04)
chmod +x apps/desktop/release/*-linux-x64.AppImage
apps/desktop/release/*-linux-x64.AppImage
```

`pnpm desktop:build` performs the full pipeline:

1. builds `apps/web` and copies the output to `apps/server/assets/public`;
2. builds the Go server for the target platform/arch with the web package version and
   Git metadata;
3. assembles `apps/desktop/build/server` (binary, assets, config template, license);
4. packages the Electron app and platform installers.

Other commands:

```bash
pnpm desktop:pack     # app bundle only, faster iteration
pnpm desktop:verify   # structure + architecture + installers + packaged smoke test
pnpm desktop:test     # unit tests (pure Node)
pnpm desktop:dev      # launch Electron using an existing desktop/server build
```

Useful build flags:

```bash
node apps/desktop/scripts/build.mjs --arch arm64          # one mac architecture
node apps/desktop/scripts/build.mjs --arch x64
node apps/desktop/scripts/build.mjs --output /tmp/studio  # build without touching release/
node apps/desktop/scripts/build.mjs --skip-web            # Electron-only iteration
node apps/desktop/scripts/build.mjs --force               # rebuild while the app is running
```

`STUDIO_DESKTOP_SKIP_WEB=1` is the environment-variable form of `--skip-web`.
`pnpm desktop:build` refuses to overwrite `release/` while NebulaGraph Studio is
running. Quit the app or use `--output` with a new or empty directory. Only the default
`release/` directory is cleared during a rebuild. `--force` does not permit clearing
a custom directory.

## Verification

`pnpm desktop:verify` checks each packaged app's executable and bundled Go server
architecture, resources, installer artifacts, `SHA256SUMS`, and (where the host can run
that architecture) the packaged `--smoke-test`. Local macOS builds can use Rosetta
to launch the x64 app on Apple Silicon. Linux verification launches both the unpacked
app and the final AppImage in separate data directories. Each must start the bundled
server and render the login form at `/login`. For a directory-only build from
`pnpm desktop:pack`, run `pnpm desktop:verify --dir` to skip distribution packages
and checksums.

The cross-platform workflow is [`.github/workflows/desktop.yml`](../../.github/workflows/desktop.yml):

- macOS arm64 + x64
- Windows x64 (installs MinGW-w64 for CGO when needed)
- Linux x64 (FUSE for the AppImage and Xvfb for both smoke tests)

Each job uploads its packages and `SHA256SUMS` as a workflow artifact.

The [Studio release workflow](../../.github/workflows/release.yml) calls the same
jobs at the selected commit. It checks the three platform manifests separately and
stages the five packages with individual `.sha256` files alongside the server assets.
The release draft lists the five direct download links above the changelog. Public
links become available when a maintainer publishes the draft.

## Development

`pnpm desktop:dev` starts the packaged-style sidecar using `apps/desktop/build/server`
when present, otherwise `apps/server/bin/studio` plus `apps/server/assets/public`.

For web hot reload, run three terminals:

```bash
pnpm dev:server
pnpm dev
STUDIO_DESKTOP_URL=http://127.0.0.1:3000 pnpm --filter nebula-studio-desktop dev
```

The Vite dev server proxies `/api` to the Go server on `127.0.0.1:7001`.

## Runtime data

| Platform | Data directory                                      |
| -------- | --------------------------------------------------- |
| macOS    | `~/Library/Application Support/NebulaGraph Studio/` |
| Windows  | `%APPDATA%\NebulaGraph Studio\`                     |
| Linux    | `~/.config/NebulaGraph Studio/`                     |

```
config.yaml          generated on every launch, owner-only
auth.json            stable desktop auth secrets
data/studio.db       SQLite database (plus -wal/-shm)
logs/                desktop.log, server-stdout.log, Go server logs
window-state.json
```

Development launches use a separate `NebulaGraph Studio Dev` directory. Set
`STUDIO_DESKTOP_USER_DATA` to override the profile for normal launches. The database
and logs stay under that directory even if its name contains a literal `$`. Quote
the path in your shell to prevent expansion. Deleting this folder resets the
desktop app and leaves your NebulaGraph data untouched.

The bundled server binds to `127.0.0.1` only. Port `7001` is preferred so the browser
origin stays stable for localStorage preferences. If `7001` is
already in use, the app asks whether to retry, use another port for this session, or
quit. Set `STUDIO_DESKTOP_PORT` to force a specific port.

SQLite data and the desktop auth keys survive a restart. Graphd connections live in
the server process, so sign in again after quitting the app or restarting the local
service. Closing the window on macOS leaves that process running.

| Variable                   | Purpose                                                   |
| -------------------------- | --------------------------------------------------------- |
| `STUDIO_DESKTOP_PORT`      | Force the local Studio port (fails if it is busy)         |
| `STUDIO_DESKTOP_USER_DATA` | Override the Application Support data directory           |
| `STUDIO_DESKTOP_URL`       | Load an existing Studio URL and skip spawning the sidecar |

## Signing and distribution

The default builds are **not code-signed for distribution**:

- macOS uses ad-hoc signing (`mac.identity: '-'`) so the app runs locally without an
  Apple Developer account. It is not notarized; copied/downloaded apps are blocked by
  Gatekeeper. Right-click the app and choose **Open**, or run
  `xattr -dr com.apple.quarantine "/Applications/NebulaGraph Studio.app"`.
- Windows produces an unsigned NSIS installer; SmartScreen may show an “Unknown
  publisher” warning.
- Linux artifacts are unsigned.

A future macOS Developer ID release needs:

- `CSC_LINK` and `CSC_KEY_PASSWORD` for a Developer ID Application certificate;
- `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` (or App Store Connect API
  key variables) for notarization;
- removing `com.apple.security.cs.disable-library-validation` from
  `resources/entitlements.mac.plist`;
- signing `Contents/Resources/server/studio` with the same identity (it is currently
  linker-signed ad-hoc by the Go toolchain).

## Architecture notes

- `src/main.mjs` owns the lifecycle: single-instance lock, port selection, sidecar
  startup, splash window, navigation, quit handling, and the `--smoke-test` mode.
- `src/server/paths.mjs` resolves `studio` or `studio.exe` for the packaged platform.
- `src/server/config.mjs` keeps `7001` stable, generates the auth passphrase, and
  converts Windows paths to forward slashes for the SQLite DSN.
- `src/server/manager.mjs` renders the user config, spawns the Go binary, waits for
  `/api-studio/health/ready`, rotates server output, tears the process down with
  SIGTERM then SIGKILL, and checks the full executable and profile configuration
  arguments before stopping a stale process. Linux AppImage mount names can change
  between launches.
- The renderer uses a persistent `persist:studio` session. External links open in the
  default browser. Cross-origin redirects and new Electron windows are blocked. Only
  the active Studio main frame can request sanitized clipboard writes. Clipboard reads
  are denied.
- `--smoke-test` ignores `STUDIO_DESKTOP_USER_DATA` and creates a fresh profile for
  every run. It starts the backend, renders `/login`,
  waits for the address, password and submit controls to be visible, attempts to
  capture `smoke-login.png`, prints a `DESKTOP_SMOKE_RESULT` JSON line, and exits.
  `pnpm desktop:verify` keeps per-run evidence under `apps/desktop/.smoke/` and
  checks that the server created the SQLite database inside that run's profile.

## Current limitations

- Windows and Linux packages are x64; macOS packages arm64 and x64 separately (no
  universal single bundle).
- No auto-update, Windows code signing, or Linux package repository publishing.
- Graphd TLS/SSO are not configurable from the desktop UI; the generated config keeps
  SSO disabled and does not set graphd TLS files.
- Existing Docker/Linux Studio data is not migrated.
