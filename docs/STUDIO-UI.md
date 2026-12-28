# studio-ui: public contracts

Exact Props and service signatures live in [services.ts](../packages/studio-ui/src/services.ts), the [public entries](../packages/studio-ui/public-api.json), and the [API report](../packages/studio-ui/etc/studio-ui.api.md).

## Component granularity

| Entry                                                           | Composition unit                                                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Root                                                            | `UiProvider`: theme, locale, instance modals; `StudioProvider`: domain services and scope                     |
| `/console`                                                      | `ConsoleWorkbench`, `TableResultView`, `RawResultView`, `GraphResultView`, `ExplainInfo`                      |
| `/explain`                                                      | `ExplainInfo`, `ExplainInfoProps`, `prepareExecutionPlan`, `PreparedExecutionPlan`                            |
| `/schema`                                                       | `SchemaList`, `GraphTypeList`, `GraphList`, `GraphInfo`, `CreateGraphDialog`, `SchemaTree`, `SchemaTreePanel` |
| `/schema-editor`                                                | `SchemaEditorWorkbench`, `SketchList`                                                                         |
| `/explorer`                                                     | `SnapshotList`, `ExplorerGraph` for a specific `snapshotId`                                                   |
| `/editor`                                                       | Controlled `GqlEditor` and `GqlViewer`; the handle exposes only `focus()`                                     |
| `/contracts`, `/locales/zh_CN`, `/locales/en_US`, `/styles.css` | Plain DTOs/codecs, static locales, required styles                                                            |
| `/adapters/studio-server`                                       | [Five optional service factories](STUDIO-SERVER-ADAPTERS.md), not re-exported by root or component entries    |

## Provider lifecycle

- The host defines `scopeKey` for the user, database, and connection session. It is not parsed into API or storage keys. Keep it and the mounted Provider stable across page changes.
- Domain state is lazy. Services are identified by reference: replacing a dependency cancels and rebuilds its state; unrelated domains or a new outer `services` container do not trigger a rebuild.
- Console text, results, query state, and snapshot associations survive page changes. Unmounting the page releases its view resources and expires its navigation callbacks. Provider unmount, scope changes, or dependency replacement dispose old state. Schema changes clear the query context. Explorer and SchemaEditor use their own save workflows.
- `schemaPath` represents a successfully selected remote Schema. The host switches remotely before updating Props. A component switch notifies the host through Provider `onSchemaChange`; changing Props does not perform the remote switch.
- Each StudioProvider permits one active instance of each workbench. `SchemaTreePanel` can share a Provider with a Schema list or detail view. `SnapshotList` and `ExplorerGraph` share one Explorer slot. Mount them on alternate routes, or use separate Providers to display both at once.
- `UiProvider` disables CSS baseline by default and owns its modals. Import `/styles.css` once. Monaco themes apply to the entire page; editors must use a consistent mode.
- Share the host's React 19, React DOM, MUI 7 and Emotion 11 peers. `UiProvider` accepts a MUI `theme` or inherits the surrounding theme. Built-in translations recognize `en`, `en-US`, `en_US`, `zh`, `zh-CN`, `zh_CN` and `zh-Hans`. When supplying your own `i18n` instance, use its language keys.
- Studio's table controls use `@mui/x-date-pickers` `^7.29.4` as a runtime dependency compatible with React 19 and MUI 7. The host can use version 8 independently. The execution plan entry loads neither the table nor its date controls.

Evidence: [provider.test.tsx](../packages/studio-ui/src/provider.test.tsx), [scope.ts](../packages/studio-ui/src/internal/scope.ts).

## Standalone query results

Pass the same `GQLResult<T>` to any combination of result views under one `UiProvider`. The host runs the query and handles errors. These views also work inside an existing `StudioProvider` and do not occupy the Console workbench slot.

```tsx
import type { GQLResult } from '@nebula-contrib/studio-core/contracts';
import { UiProvider } from '@nebula-contrib/studio-ui';
import { GraphResultView, RawResultView, TableResultView } from '@nebula-contrib/studio-ui/console';
import '@nebula-contrib/studio-ui/styles.css';

export function Results<T extends object>({ data, search }: { data: GQLResult<T>; search?: string }) {
  return (
    <UiProvider>
      <TableResultView data={data} searchValue={search} style={{ height: 320 }} />
      <RawResultView data={data} style={{ height: 320 }} />
      <GraphResultView data={data} maxNodes={500} style={{ height: 480 }} />
    </UiProvider>
  );
}
```

Give each view a height through `className`, `style` or its parent. Keep the result stable during unrelated renders and supply a new result with a new `tables` array for each query. For HTTP responses containing 64-bit integers, decode the response text with `parseResponseBody` from `@nebula-contrib/studio-core/request` before passing the successful response's `data` to the views. Precision lost during native JSON parsing cannot be recovered.

- `TableResultView` reads `headers` literally and in order. Numeric cells sort by value, including 64-bit integers. The optional `searchValue` filters the displayed cells by case-insensitive substring and leaves other views unchanged. Each table owns its pagination. A new result resets the columns, sorting, pagination and scroll position.
- `RawResultView` shows a read-only, formatted JSON array of the projected rows in query order. A new result starts at the top. Both views unwrap Graphd values like the Console. An empty result shows `[]` in the JSON viewer.
- `GraphResultView` displays returned nodes, edges with both endpoints present, and paths. Return both endpoints alongside each edge, for example `MATCH (a)-[e]->(b) RETURN a, e, b`. No graph metadata, snapshot or query service is needed. A graph mounted in a hidden tab fits its contents when the tab becomes visible. Clicking a node or edge switches the JSON preview to that entity. Results without nodes show the localized empty state.
- `maxNodes` limits unique nodes in encounter order and drops edges to omitted nodes. The default is 1000. Zero shows the empty state. Changing the effective limit or replacing `tables` resets layout and selection for that instance.

[Browser tests for standalone results](../e2e/studio-ui/query-results.spec.ts)

## Standalone execution plans

Use `/explain` to display an EXPLAIN or PROFILE result without loading Console, Monaco, graph result layouts or their assets. It needs only `UiProvider` and makes no queries. Existing `/console` imports of `ExplainInfo` and `ExplainInfoProps` remain supported and use the same component.

```tsx
import type { Theme } from '@mui/material/styles';
import type { GQLResultSummary } from '@nebula-contrib/studio-core/contracts';
import { UiProvider } from '@nebula-contrib/studio-ui';
import { ExplainInfo, prepareExecutionPlan } from '@nebula-contrib/studio-ui/explain';
import '@nebula-contrib/studio-ui/styles.css';

type Props = { summary: GQLResultSummary; theme: Theme; locale: string };

export function QueryPlan({ summary, theme, locale }: Props) {
  return (
    <UiProvider theme={theme} locale={locale}>
      <ExplainInfo summary={summary} style={{ height: 480 }} />
    </UiProvider>
  );
}

export function planJson({ planInfo }: GQLResultSummary) {
  return planInfo ? JSON.stringify(prepareExecutionPlan(planInfo), null, 2) : undefined;
}
```

Pass `result.summary` directly. Missing `planInfo` shows a localized empty state. Supply a new `planInfo` object for a new plan. Keeping its reference and `explainType` stable preserves the viewport and selection across renders.

For JSON export, call `prepareExecutionPlan(planInfo: GQLResultPlanInfo): PreparedExecutionPlan` on the root operator. It preserves the original fields and child order and returns a new tree with `groupId`, `unionGroupId` and `showName` on every node. The view uses the same function. An export-only Vite consumer can import just this function and omit the stylesheet and Provider.

The root's `unionGroupId` equals its `groupId`. Each child compares its full `groupId` with the last hyphen-separated segment of the parent path. If they match, the child keeps that path. Otherwise it appends a hyphen and its group ID. Under `A-B`, a child named `Scan[B]` keeps `A-B`, while `Scan[A-B]` produces `A-B-A-B`.

Set the height with `className` or `style`, or give the parent a height and let the plan fill it. The plan fits itself to the available space on resize. Below 700px of canvas width, the details panel starts collapsed. Click an operator to inspect it or use the **Plan details** button to toggle the panel. [Standalone browser tests](../e2e/studio-ui/explain-info.spec.ts)

## SchemaTree and SchemaTreePanel

| Behavior       | SchemaTree                          | SchemaTreePanel                                                                                                                 |
| -------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Dependencies   | `UiProvider` plus host data/actions | `StudioProvider.services.schema` and shared Schema state                                                                        |
| Initialization | Host loads data                     | Loads the Schema list; discovers the current Schema if absent; merges identical in-flight metadata requests                     |
| Selection      | Host supplies node keys             | Semantic `SchemaTreeSelection`; omitted selected is uncontrolled, null clears, another Schema is not highlighted                |
| Expansion      | Host loads children                 | Loads categories/entities/properties on expansion; defaults to `showDetail=false`, `collapsed=false`                            |
| Creation       | Host composes actions               | Handles Schema creation and the Graph dialog; Graph success refreshes shared lists and closes the dialog without changing pages |

Panel `collapsed=true` uses the selector's fixed heading. Schema creation attempts a refresh before `onSchemaCreated`; refresh failure does not undo successful creation. Creation does not switch Schema or navigate by default. Missing GraphType creation or view-all callbacks hide those actions. Loading failures offer local retry; creation failures retain the form; cancellation shows no failure message.

Schema changes clear selection, expansion, and dialogs. Unmount stops page callbacks but retains shared data. A pending remote Schema switch still synchronizes the active scope after page unmount; identity/service replacement invalidates it. Consumers need no `observer`. See [Panel regressions](../packages/studio-ui/src/schema-tree-panel.test.tsx).

## Explorer and handoff

- `ExplorerGraph.onDirtyChange` informs the host. The host blocks navigation/browser close and supplies `blocker.state/proceed/reset`; the component provides no fallback navigation or blocker.
- With Console `onOpenSnapshot`, the scope reuses or creates a snapshot and emits only `{ snapshotId }`. Deletion clears Console associations. See [internal integration](STUDIO-UI-INTERNAL.md).
- Creation uses `schema_path`; reads use optional `schemaPath` and serialized `data`. Resolve ownership from details, then the confirmed list entry with the same ID, then a verification query under the current Schema.
- Verification calls `list({ page: 1, pageSize: 1, filter: JSON.stringify({ id, schema_path }) })`; the service must apply both filters. Reject restoration if ownership cannot be verified. Do not assume the current Schema owns the snapshot; sharing across Schemas requires details to return the actual owner.

## Queries and errors

Schema and Schema Editor services can support comments on Graphd 5.4.0 and newer by forwarding `SHOW VERSION` and `SHOW CREATE GRAPH [TYPE]` through `execute`. The catalog caches version detection for the scope. Hosts can provide optional `comment` fields in structured Schema metadata. The editor and Graph dialogs handle the comment writes through the existing callbacks and query service.

`execute` handles user and warning queries. `query` handles metadata. Public `QueryOptions` accepts a cancellation signal and a query timeout in milliseconds. Components convert the UI setting from seconds. Aborting a browser request can leave the database query running. Console enables Stop once the host supplies `getSessionId`, `cancelQuery`, and an active query session ID. Otherwise Run stays disabled until execution finishes. Scope disposal aborts outstanding requests.

Business failures preserve `code/message`; transport failures may reject. Console creates results for business failures but does not guarantee a visible message for network rejection. Explorer already shows local open/save errors. Hosts choose error presentation per operation; components have no universal deduplication. [Studio Server adapters](STUDIO-SERVER-ADAPTERS.md) additionally require HTTP business-error normalization.
