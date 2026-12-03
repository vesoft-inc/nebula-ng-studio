# Verification and generation

## Packages and API

Run behavior tests and `lint:types` for the changed domain and affected hosts. For package entry or dependency changes, check all three packages from source before building, then check the artifacts.

```sh
pnpm --filter @vesoft-inc/studio-core check:boundaries
pnpm --filter @vesoft-inc/studio-ui-internal check:boundaries
pnpm --filter @vesoft-inc/studio-ui check:boundaries

# Turbo builds core/graph engine → internal → public UI.
pnpm build:studio-ui
pnpm --filter @vesoft-inc/studio-core check:boundaries --dist
pnpm --filter @vesoft-inc/studio-ui-internal check:boundaries --dist
pnpm --filter @vesoft-inc/studio-ui check:boundaries --dist
pnpm --filter @vesoft-inc/studio-ui check:api
```

Public API changes update `package.json.exports`, `public-api.json`, TSDoc, and the owning guide. Regenerate declarations before `update:api`, review the report, then run `check:api`. Do not edit reports manually; CI does not accept changes automatically.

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

Run `pnpm test` for all six Vitest suites. The command runs one package at a time with up to two workers to keep DOM-heavy suites within their existing deadlines on four-core runners. Use `pnpm --filter <package> test` for a single workspace.

## Browser regression

Run `pnpm build:server`, `pnpm test:e2e:install` and `pnpm test:e2e:server` to check the production login page. Playwright starts two local Go Server processes on ports 4176 and 4177. Both serve the same staged Web build from `apps/server/assets/public`, one at the root and one under `/studio`. The [login regression](../../e2e/server/login.spec.ts) checks the browser's module and stylesheet responses and waits for the form to render. It requires no Graphd credentials.

Build Web and GUI with Vite, then run `pnpm test:e2e:install`, `pnpm test:e2e:types` and `pnpm test:e2e`. Playwright serves the built apps on loopback with mocked HTTP. Web exercises the `/studio` deployment prefix and Studio Server responses. GUI exercises its native Console protocol. Use `--project=web` or `--project=gui` to select a host, and `pnpm test:e2e --list` to list current scenarios.

The [advisory browser workflow](../../.github/workflows/browser-regression.yml) runs on pull requests for pre-merge feedback and on pushes to `main` to check the merged result. Failures produce a warning and job summary, with available screenshots and traces retained in the `browser-regression` artifact for seven days. Keep the advisory job outside the branch's required status checks.

- Match fixture responses to the identity and resource in the actual request. Delay selected responses to exercise cancellation, session changes and recovery.
- Verify saved data through a fresh read after navigation or reload. Use the live suite to check real persistence independently of the fixture.
- Drive the canvas with mouse input. Assert the rendered result using geometry, opacity or decoded image pixels so the test detects a wrong layout, missing entity or blank export.

Run `pnpm test:e2e:live` separately against English-language test deployments. Missing configuration reports the affected scenarios as skipped. Live tracing, screenshots and video are disabled.

| Deployment | Configuration                                                                                                                                                                                          | Optional scenario                                                                                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web        | `STUDIO_INTEGRATION_BASE_URL` (deployed Web URL including its prefix), `STUDIO_INTEGRATION_GRAPHD_ADDRESS` (host and port), `STUDIO_INTEGRATION_GRAPHD_USERNAME`, `STUDIO_INTEGRATION_GRAPHD_PASSWORD` | Set `STUDIO_INTEGRATION_WRITE_SCHEMA` to a dedicated test schema with permission to create and drop graphs and graph types. The Explorer scenario also needs Studio snapshot storage. `STUDIO_INTEGRATION_GRAPH_TYPE` enables the existing graph-list readback case with the specified graph type. |
| GUI        | `GUI_INTEGRATION_BASE_URL` (deployment root before `/ui/console`), `GUI_INTEGRATION_USERNAME`, `GUI_INTEGRATION_PASSWORD`                                                                              | Set `GUI_INTEGRATION_LONG_QUERY` to a cancellable read-only query for the test account to exercise remote cancellation.                                                                                                                                                                            |

The [Web live workflows](../../e2e/live/deployments.spec.ts) wait for Console after signing in, then navigate to the target page. The Schema smoke test accepts both populated and empty GraphType lists. The canvas workflow opens the editor from the selected Schema, verifies the DDL preview, and checks saved Graphd metadata in separate Studio Server requests. The Explorer workflow queries a temporary graph through Console, saves a selection, and verifies its schema, nodes, directed edge, and selection from a fresh page. The tests use unique names and clean up the resources they create.

## Development and Server

Web `pnpm dev` starts only the frontend and proxies `/api` to `127.0.0.1:7001`; run `pnpm dev:server` separately. `/api-studio/health` confirms only Server availability; Server establishes the Graphd connection. GUI `pnpm dev:gui` uses its own protocol and GUI_API_TARGET.

See [CONTRIBUTING](../../CONTRIBUTING.md) for Go tests, scratch-directory generation with pinned goctl, mockgen, and optional Graphd integration. Handlers contain manual customizations; never overwrite them through in-place regeneration. Delivery/version changes run `pnpm test:release-policy`.

## npm package publication

The first publication of `@vesoft-inc/studio-core` and `@vesoft-inc/studio-ui` uses the explicit
`NPM_TOKEN` path in `publish-studio-ui.yml`; it must not grant `id-token: write`. npm cannot configure
Trusted Publishing for a package that does not exist yet, and its failed OIDC exchange obscures
traditional-token failures. Without GitHub's OIDC request variables, npm uses the configured token
even when the package is absent. Set the `NPM_TOKEN` secret and an `NPM_EXPECTED_USER` repository or
environment variable naming the token owner. The temporary `.npmrc` and all preflight inputs are
passed unchanged to the read-only preflight and `npm publish`.

Before the first package write, `scripts/studio-ui-release.mjs publish` runs `npm whoami` and
`npm org ls vesoft-inc <user> --json` with that configuration. It fails separately when the token is
missing, expired, revoked or invalid; when the authenticated user differs from `NPM_EXPECTED_USER`;
and when the user is not a member of `@vesoft-inc` or the token cannot read that organization.
Purely idempotent reruns skip the preflight because they make no registry writes.
The read-only checks cannot prove package-creation scope or 2FA bypass; confirm in npm token
settings that the token has read/write package access and can publish without an interactive OTP.

Dispatch the workflow with `auth_only=true` to run the same read-only checks using the
`npm-release` environment. This mode reports the actual user and role even when `NPM_EXPECTED_USER`
is unset. `dry_run=true` alone only builds and uploads the tarballs. Setting both flags runs
the authentication checks and skips publication.

After both packages exist and are public, enable [Trusted
Publishing](https://docs.npmjs.com/trusted-publishers/) for each package and this workflow in npm
package settings, allowing `npm publish`. Only then grant `id-token: write` and switch the publish
step to OIDC. Do not add the permission while a package is still unpublished or use a real publish
to probe the transition.

## Documentation

For documentation changes, check links, commands, and Markdown. Validate changed code examples directly. Markdown is ignored by default, so check it explicitly:

```sh
pnpm exec prettier --check --ignore-path /dev/null AGENTS.md 'docs/agents/*.md'
git diff --check
```

General PR checks follow [CONTRIBUTING](../../CONTRIBUTING.md) and [CI](../../.github/workflows/ci.yml).
