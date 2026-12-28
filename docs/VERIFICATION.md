# Verification and generation

## Packages and API

Run behavior tests and `lint:types` for the changed domain and affected hosts. For package entry or dependency changes, check all three packages from source before building, then check the artifacts.

```sh
pnpm --filter @nebula-contrib/studio-core check:boundaries
pnpm --filter @nebula-contrib/studio-ui-internal check:boundaries
pnpm --filter @nebula-contrib/studio-ui check:boundaries

# Turbo builds core/graph engine → internal → public UI.
pnpm build:studio-ui
pnpm --filter @nebula-contrib/studio-core check:boundaries --dist
pnpm --filter @nebula-contrib/studio-ui-internal check:boundaries --dist
pnpm --filter @nebula-contrib/studio-ui check:boundaries --dist
pnpm --filter @nebula-contrib/studio-ui check:api
```

Public API changes update `package.json.exports`, `public-api.json`, TSDoc, and the owning guide. Regenerate declarations before `update:api`, review the report, then run `check:api`. Do not edit reports manually; CI does not accept changes automatically.

UI `check:boundaries --dist` checks native ESM imports of the root, `/explain` and `/schema` (including table date controls) and [builds three Vite consumers](../packages/studio-ui/scripts/check-explain.mjs). Gzip limits are 400 kB of JS with React and the Provider, 150 kB of JS above the Provider and 5 kB of CSS. The helper alone must stay below 2 kB of JS with no CSS. The check rejects workers, extra chunks, inline GIFs and unrelated layout, table or editor imports.

For dependency changes, run `node scripts/studio-ui-release.mjs pack dist/studio-ui-npm`. Install both tarballs outside the workspace with pnpm 9 and `--strict-peer-dependencies`. Point the transitive Core dependency to the same local tarball for this test. Check React 19, MUI 7.1.1 and Emotion 11.14 with host date pickers 7.29.4 and 8.5.2. Type-check with `skipLibCheck: false`, render the [plan consumer](../packages/studio-ui/e2e/plan.tsx) with Vitest 2 and build it with Vite 5 without aliases, inlining or deduplication overrides. To repeat the size check, copy `check-explain.mjs` into the consumer's `scripts/` directory and run `node scripts/check-explain.mjs`.

## Frontend builds and routes

```sh
pnpm --filter nebula-studio exec vite build
pnpm --filter nebula-gui exec vite build
# Build dependencies before checking package artifact resolution.
STUDIO_UI_INTERNAL_DIST=1 pnpm --filter nebula-studio exec vite build
STUDIO_UI_INTERNAL_DIST=1 pnpm --filter nebula-gui exec vite build
```

Root `pnpm build` / Web `build` runs copy:server, replacing `apps/server/assets/public`. Use the Vite commands above for frontend-only verification. Builds do not produce installation packages.

Web/GUI each maintain their own generated `routeTree.gen.ts`. Generate them with `pnpm --filter nebula-studio routes:generate` or `pnpm --filter nebula-gui routes:generate`; each app's lint:types includes generation. Do not edit the trees manually. Prefix route helpers/tests with `-` to exclude them from the route tree.

## Workspace tests

Run `pnpm test` for the six Vitest suites and the Desktop Node tests. The command runs one package at a time with up to two workers to keep DOM-heavy suites within their existing deadlines on four-core runners. Use `pnpm --filter <package> test` for a single workspace.

## Desktop

Run `pnpm desktop:test` for the shell and packaging tests. Run `pnpm desktop:build`
and `pnpm desktop:verify` on the target platform for installer and smoke checks.
On Linux, launch both the unpacked application and the checksummed AppImage under
Xvfb with FUSE available. Use `pnpm desktop:verify --dir` only for directory builds.
Each smoke test must use a fresh profile even if `STUDIO_DESKTOP_USER_DATA` points
at a running instance. Only clean up the backend belonging to that test run.
Check that the bundled server creates `data/studio.db` under the literal profile
path and that the login controls appear on `/login` even when CI cannot capture
a screenshot. A missing Web entry script must fail the test. Verify a full
restart separately from a window reopen. The [server session](STUDIO-SERVER.md)
ends when the bundled process exits. See the [desktop guide](../apps/desktop/README.md).

## Release downloads

Run `pnpm test:release-policy` for Web and desktop download links and release staging.
The release candidate must include five desktop packages and their five individual
SHA-256 files in addition to the twelve Linux server assets. Check that the draft
links use the selected tag and point to the attached files. **Web Downloads** lists
DEB, RPM, and tar.gz packages for amd64 and arm64 from the verified manifest.
It appears after **Desktop Downloads** and before **Changes**. Targets predating
the desktop app retain the server-only manifest and show only the Web table.

## Browser regression

Run `pnpm test:e2e:install` and `pnpm test:e2e:studio-ui` for the [standalone execution plans](../e2e/studio-ui/explain-info.spec.ts) and [query result views](../e2e/studio-ui/query-results.spec.ts). The command builds the public package, type-checks and bundles a [consumer](../packages/studio-ui/e2e/main.tsx) against its published entry points, and serves it on loopback port 4178. Tests exercise host sizing without CssBaseline, narrow containers, drawers, independent pagination, numeric sorting, projection and scroll resets, hidden panels, canvas selection and concurrent graphs. They need neither Web nor a running database.

After building both apps, run `pnpm test:e2e e2e/web/console.spec.ts e2e/gui/console.spec.ts` to check the original Console paths. [Web](../e2e/web/console.spec.ts) exercises selection changes, JSON sticky scroll and simultaneous result cards. [GUI](../e2e/gui/console.spec.ts) checks numeric sorting and the original query order in Raw.

Run `pnpm build:server`, `pnpm test:e2e:install` and `pnpm test:e2e:server` to check the production login page. Playwright starts two local Go Server processes on ports 4176 and 4177. Both serve the same staged Web build from `apps/server/assets/public`, one at the root and one under `/studio`. The [login regression](../e2e/server/login.spec.ts) checks the browser's module and stylesheet responses and waits for the form to render. It requires no Graphd credentials.

Build Web and GUI with Vite, then run `pnpm test:e2e:install`, `pnpm test:e2e:types` and `pnpm test:e2e`. Playwright serves the built apps on loopback with mocked HTTP. Web exercises the `/studio` deployment prefix and Studio Server responses. GUI exercises its native Console protocol. Use `--project=web` or `--project=gui` to select a host, and `pnpm test:e2e --list` to list current scenarios.

The [advisory browser workflow](../.github/workflows/browser-regression.yml) runs on pull requests for pre-merge feedback and on pushes to `main` to check the merged result. Failures produce a warning and job summary, with available screenshots and traces retained in the `browser-regression` artifact for seven days. Keep the advisory job outside the branch's required status checks.

- Match fixture responses to the identity and resource in the actual request. Delay selected responses to exercise cancellation, session changes and recovery.
- Verify saved data through a fresh read after navigation or reload. Use the live suite to check real persistence independently of the fixture.
- Drive the canvas with mouse input. For SVG edges, wait for the screen geometry to settle after automatic fitting and hit-test the path before clicking. Assert the rendered result using geometry, opacity or decoded image pixels so the test detects a wrong layout, missing entity or blank export.

Run `pnpm test:e2e:live` separately against English-language test deployments. Missing configuration reports the affected scenarios as skipped. Live tracing, screenshots and video are disabled.

| Deployment | Configuration                                                                                                                                                                                          | Optional scenario                                                                                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web        | `STUDIO_INTEGRATION_BASE_URL` (deployed Web URL including its prefix), `STUDIO_INTEGRATION_GRAPHD_ADDRESS` (host and port), `STUDIO_INTEGRATION_GRAPHD_USERNAME`, `STUDIO_INTEGRATION_GRAPHD_PASSWORD` | Set `STUDIO_INTEGRATION_WRITE_SCHEMA` to a dedicated test schema with permission to create and drop graphs and graph types. The Explorer scenario also needs Studio snapshot storage. `STUDIO_INTEGRATION_GRAPH_TYPE` enables the existing graph-list readback case with the specified graph type. |
| GUI        | `GUI_INTEGRATION_BASE_URL` (deployment root before `/ui/console`), `GUI_INTEGRATION_USERNAME`, `GUI_INTEGRATION_PASSWORD`                                                                              | Set `GUI_INTEGRATION_LONG_QUERY` to a cancellable read-only query for the test account to exercise remote cancellation.                                                                                                                                                                            |

The [Web live workflows](../e2e/live/deployments.spec.ts) wait for Console after signing in, then navigate to the target page. The Schema smoke test accepts both populated and empty GraphType lists. The canvas workflow opens the editor from the selected Schema, verifies the DDL preview, and checks saved Graphd metadata in separate Studio Server requests. The Explorer workflow queries a temporary graph through Console, saves a selection, and verifies its schema, nodes, directed edge, and selection from a fresh page. The tests use unique names and clean up the resources they create.

Run the [comment browser scenarios](../e2e/web/schema-comments.spec.ts) with `pnpm test:e2e --project=web e2e/web/schema-comments.spec.ts`. They cover editing and clearing graph and graph type comments from list dialogs, staying on the list after saving, title tooltips for visible and truncated names with or without comments, dialog sizing on desktop and narrow screens, two-line card previews with aligned titles and single-row metadata, immediate updates after saving and list queries without per-card requests. The canvas cases verify single-row comment editors, neutral **More settings** buttons without comment previews, aligned comment cells with full text in the details popover, complete property types and key state without extra DDL reads. The [Schema workflows](../e2e/web/schema.spec.ts) verify that creating a graph from the sidebar preserves an unfinished model. The [canvas workflows](../e2e/web/schema-canvas.spec.ts) check immediate layout restoration and sidebar selection after a rename.

The Web fixture supplies Graphd's `coreVersion` through user info and rejects unexpected `SHOW VERSION` requests. Only the fallback scenario supplies an unreadable login version and expects one probe.

In a configured test deployment, run `pnpm test:e2e:live -g 'round-trips comments'` to edit comments through Studio and read them back independently with `SHOW CREATE` and `DESCRIBE`. The scenario includes primary keys, multiedge keys, and indexed properties with implicit and explicit NULL defaults. It requires permission to create an index in the dedicated test Schema.

## Development and Server

Web `pnpm dev` starts only the frontend and proxies `/api` to `127.0.0.1:7001`; run `pnpm dev:server` separately. `/api-studio/health` confirms only Server availability; Server establishes the Graphd connection. GUI `pnpm dev:gui` uses its own protocol and GUI_API_TARGET.

See [CONTRIBUTING](../CONTRIBUTING.md) for Go tests, scratch-directory generation with pinned goctl, mockgen, and optional Graphd integration. Handlers contain manual customizations; never overwrite them through in-place regeneration. Delivery/version changes run `pnpm test:release-policy`.

## Manual npm release

After the package checks above, run `node scripts/studio-ui-release.mjs pack dist/studio-ui-npm`. To publish, run `node scripts/studio-ui-release.mjs publish dist/studio-ui-npm`. Prereleases normally use `next`.

[npm scans](https://github.blog/changelog/2026-07-28-npm-publish-time-malware-scanning-and-dual-use-metadata/) can delay availability. The script polls for up to 15 minutes of wait time per accepted upload and checks Core integrity before publishing UI. A `0.0.0-stage` placeholder does not confirm availability. If the wait expires, check the package version on npm. Once the requested version is visible, rerun the publish command with the same tarballs. Matching versions are skipped.

## Documentation

For documentation changes, check links, commands, and Markdown. Validate changed code examples directly. Markdown is ignored by default, so check it explicitly:

```sh
pnpm exec prettier --check --ignore-path /dev/null AGENTS.md 'docs/*.md'
git diff --check
```

General PR checks follow [CONTRIBUTING](../CONTRIBUTING.md) and [CI](../.github/workflows/ci.yml).
