# studio-ui-internal: implementation contracts

## Composition and ownership

| Domain       | Composition                                                                            | Ownership                                                                                                                                                                              |
| ------------ | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Console      | `ConsoleWorkbench`, or ConsoleProvider + Composer/Toolbar/Results                      | Pass either services or an existing Controller. The workbench disposes the Controller it creates. A host-owned Controller survives page changes; the host clears it on logout.         |
| Schema       | SchemaProvider + lists/tree/details/dialogs; index forms use IndexQueryProvider        | Views share SchemaController; navigation returns to the host through events                                                                                                            |
| SchemaEditor | Workbench, or SchemaEditorProvider + canvas/forms/DDL/sketches                         | Manual composition calls initSchemaStore first; the owner calls destroy. layouts/sketches are optional                                                                                 |
| Explorer     | ExplorerSession + SnapshotList or ExplorerGraph; finer components use ExplorerProvider | Pass an Explorer Controller, or services with an optional shared SchemaController and initial settings. The session initializes Explorer and disposes only the Controllers it creates. |
| Graph        | `/graph` views, `/graph/model` workspace, `/graph/resources` icon catalog              | Canvas owns synchronization/highlighting; GraphStore owns filtering; SchemaController owns catalog synchronization                                                                     |
| Shell        | Header/Navigation/Login/Connection components                                          | Host owns branding, authentication, SSO, navigation; forms manage only their own submission                                                                                            |

`useSchemaTreeBindings` does not initialize data; load explicitly through onReady or the layout. Use UiProvider and call it inside observer. Notify the host only after a successful switch. Refresh failure does not invalidate creation; unmount/Controller replacement stops old follow-up refreshes and callbacks.

`selectItem()` changes the selection. Live panels call `commitNodeChanges()` or `commitEdgeChanges()` on change. Dialogs commit on confirmation. `useLayoutPersistence` owns autosave subscriptions, timers, and the final save on unmount. The service owns the write queue.

Console CSV downloads keep the query column order and UTF-8 BOM. Headers and serialized cells use the same CSV quoting, including commas, embedded quotes and line breaks.

Table and JSON views accept either a Console result or a host's `GQLResult`. Keep column lookup literal and share the conversion of Graphd values. Serialize large integers with `JSONBig` and compare numeric cells without converting them to JavaScript numbers. Scope column order, pagination and editor scroll state to the current result. Keep each page size label associated with its own selector. [Result projection tests](../packages/studio-ui-internal/src/console/QueryResultCard/resultData.test.tsx)

Keep the read-only Monaco editor mounted across embedded result replacements and reset its cursor and viewport when the result changes. Disable sticky lines only in the replaceable embedded viewer. Console cards have a separate editor for each result and keep sticky lines for nested JSON. [Console browser tests](../e2e/web/console.spec.ts)

`StandaloneGraphResultView` owns a local workspace for each instance and uses only the supplied rows. The Console variant keeps its host workspace cache and metadata loading. Both use the same canvas and release the resize observer, selection tools and keyboard handlers on unmount. Replace the standalone workspace when the row array or effective node limit changes, including when IDs repeat. [Workspace lifetime tests](../packages/studio-ui-internal/src/console/QueryResultCard/GraphResult/index.test.tsx)

Defer a requested graph fit until the canvas has room for its padding. Later resizes preserve manual zoom. In result views, a plain node or edge selection replaces the previous selection across both entity types. Keep modifier-assisted selection additive and retain independent node and edge selections in Explorer. [Canvas interaction tests](../packages/studio-ui-internal/src/graph/stores/two-graph.test.tsx)

`ExecutionPlanView` and public `/explain` share [prepareExecutionPlan](../packages/studio-ui-internal/src/console/prepareExecutionPlan.ts). It copies nodes and arrays, takes the first bracketed group from each name (default `webgui_group_id`), removes that marker for display, and appends the group to the parent path when it differs from the last hyphen-separated segment.

Every `PreparedExecutionPlan` node has a `unionGroupId`. Internal `PlanNodeData` makes both `unionGroupId` and `timeMsPercent` optional at every depth. Keep timing percentages, group visibility and layout in the view. [EXPLAIN and PROFILE fixtures](../packages/studio-ui-internal/src/console/ExecutionPlanView/usePlanData.test.tsx)

Use untimed coloring when the available timings sum to zero. For a timed plan with a missing or `NaN` operator duration, keep node percentages at zero and use the lowest color level. Complete plans include fractional milliseconds in the total.

Replacing `summary.planInfo` or changing `summary.explainType` remounts the flow and its details panel together, even when node IDs repeat. [Standalone plan regression](../packages/studio-ui/src/workbenches.test.tsx)

Use React Flow's measured canvas dimensions to fit the plan and set the drawer default. Crossing twice the drawer width switches between collapsed and expanded. Within the same range, preserve the user's toggle on resize. Reserve space for the toggle even when the drawer fills a narrow panel. Scope border-box sizing to the plan so embedding works with the public Provider's default CSS baseline setting.

GUI Console sends a positive query deadline in milliseconds through `X-Request-Timeout`. Its `/gql` body contains only `gql`. Axios uses the host transport timeout. Web sends the query deadline in the Studio Server request body.

## Snapshots and runtime

| Boundary            | Types                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| Service/persistence | `SnapshotRecord` with optional JSON string data, `SnapshotMetadata`, `SnapshotPayload`, `FilterDefinition`     |
| Canvas/history      | `OpenedSnapshot`, `GraphRuntimeState`, `GraphHistoryFrame`; preserve entity references and index-copy behavior |
| Icons               | Raw `IconGroupRecord/IconItemRecord`; plain catalog `IconGroupData/IconItemData`                               |

Snapshot codecs operate on plain data. Decoding migrates legacy edge IDs. Restoration uses entity-index string keys as canvas IDs and binds duplicate edge endpoints once. Preserve raw IDs, endpoints, and property encodings in `data.value`. Convert between persisted and runtime data on load, save, or handoff.

`openSnapshot()` verifies the owning Schema, switches if needed, and applies the decoded state and history through `restoreSnapshot()`. It starts `loadGraphTypeDetails()` in the background when the snapshot names a graph type. Switching workspaces or disposing one invalidates its pending metadata reads. [Snapshot ownership](STUDIO-UI.md#explorer-and-handoff)

Reapply active filters on graph queries, property edits and history restores, preserving unrelated manual dismissals. Hide an edge when either endpoint is hidden, including while the renderer still holds endpoint IDs.

For Explorer's GPU layout, check that the browser can create a WebGL context with the required extensions. Fall back to CPU layout when that check fails and release the loading overlay when layout ends. [Layout regression](../e2e/web/explorer-visuals.spec.ts)

On the Schema canvas, let React Flow hit-test overlapping handles. Configure one to start and the other to end a connection, and use the reported source and target IDs. [Connection regression](../e2e/web/schema-canvas.spec.ts)

### Schema and graph comments

Keep the graph type comment popover’s Cancel button free of underlines, including on hover. Scope this override to the popover so the default text button style remains unchanged elsewhere.

- Web passes its shared catalog to the Schema Editor. Read Graphd's `userInfo.coreVersion` from the current session through `getCoreVersion`. The separate `userInfo.version` identifies Studio. Only issue `SHOW VERSION` if the host omits the Graphd version or it cannot be parsed. Share concurrent probes, reuse the result across Schema switches and reset it on disconnect. Comment controls require Graphd 5.4.0 or newer. The Web outlet and creation dialog use distinct keys when remounting after a Schema switch.
- Edit existing graph type and graph comments only through the list card menu. The shared dialog issues `ALTER GRAPH TYPE` or `ALTER GRAPH`, updates the matching catalog row on success and stays on the list. Temporary graphs are read-only.
- Align each card's title, optional two-line comment and footer to the same text edge. Keep the graph type icon outside that column. Put the graph index count and owner on one line at the bottom. Omit blank comments.
- While a graph or graph type list is mounted, include the matching `OPTIONAL CALL show_create_graph(name)` or `OPTIONAL CALL show_create_graph_type(graph_type)` in its catalog refresh. Keep graph index counts. Prefer a structured comment, including the empty string, and otherwise parse the returned DDL. Store only the comment on the row. Standalone sidebar and selector queries stay lightweight.
- If a batch fails, fall back to the ordinary list. A missing or malformed DDL leaves that comment unknown. Retry individually on opening the dialog, and protect the catalog from stale reads after writes and Schema switches.
- On graph details and existing graph type view and edit pages, show only the full comment in the breadcrumb tooltip when the name fits. When the name is clipped, show it above the comment with a thin divider and the same font size. Recheck overflow on resize. Blank comments retain the ordinary name tooltip. Creation forms and graph type sketches still accept multiline comments.
- Node, edge and expanded property tables show comment columns on supported connections and refresh after edits to the shallow editor models. Leave empty cells and dialog values blank. In the read-only canvas drawer, show the labeled type comment field only when populated. Show property comments in a dedicated column after the type and optional key column. Limit previews to two lines. **More settings** shows the full original text together with nullable and default values. Whitespace-only previews stay blank without changing the saved text.
- Node, edge and property comment editors stay one row high and preserve existing or pasted line breaks. In both the canvas and type dialogs, edit property comments in **More settings** beside the default value. Closing the popover keeps edits in the parent form. Keep the button neutral and omit comment tooltips on it. A locked key definition still allows editing its comment. Hide the field for an existing property whose comment is unknown.
- Web keeps the current page when a graph dialog closes after creation or comment editing. Creating a graph type returns to its list. Saving edits opens the saved graph type in read-only mode. On rename, finish the layout migration attempt before opening the new name and refresh the sidebar. Layout failure does not invalidate a successful DDL change.
- Opening a panel or popover does not issue a comment request. Opening an existing graph type loads structured metadata first, then shares one `SHOW CREATE GRAPH TYPE` read for missing graph type, node, edge and property comments. Graph details load comments on mount, using `SHOW CREATE GRAPH` when the catalog omits the field.
- Include existing comments when issuing `MODIFY PROPERTIES`. The kernel clears a stored comment when the clause is omitted. Preserve the original type, nullability and default for comment-only changes, including primary keys, multiedge keys and indexed properties. In `DESCRIBE`, a bare `NULL` default represents an omitted default. Omit the corresponding `DEFAULT NULL` from `SHOW CREATE` when generating an ALTER, and preserve explicit expressions such as `CAST(NULL AS INT64)`. When a property comment is unknown, reload it before sending a modification. [ALTER GRAPH TYPE](https://internal-docs.yueshu.com.cn/master/database-gql-reference/ddl/graph-type/alter-graph-type.md)
- Execute only the ordered statements the user previewed. If a version retry, metadata refresh or draft edit changes any statement, show the new preview and require confirmation again. When the statements still match, use the snapshots regenerated at submission so a partial save retains comments loaded during preview.
- Match properties by ID for both DDL and primary key locks. A new property that reuses a renamed key's old name remains editable. Modify a property under its original name, rename it, then add any new property that needs the released name. Reject ambiguous same-name replacements before writing. Rename the graph type last.
- After a partial save, fill missing draft comments from the successful statement's snapshot by ID and refresh the open canvas form. A newly added object without a comment has a confirmed empty string. Preserve unknown metadata on existing objects, explicit clears and pending edits across retries.
- Advance the baseline after each successful statement with only the changes it applied. Retain both the emitted property definition and its default expression separately from the form value. Reuse the expression only when the effective property type and default value are unchanged. After a type change, encode the value for the new type, including STRING quoting and escaping. Sketches store optional comments in the existing Schema JSON.

## Console → Explorer

`ensureExplorerSnapshot` in `/integrations/console-explorer` receives Console/Schema Controllers, snapshot read/create services, version, Schema fallback, and a cancellation signal:

- Reuse valid associations; recreate only on `ErrNotFound`. Serialize graph data before awaiting metadata; fill graph type and Schema information at creation and record the association.
- Return null for data that cannot be explored. Throw service failures; an empty message delegates localized fallback text to the host. Check cancellation at each async stage to prevent late associations/navigation.
- Do not load ExplorerController or introduce reverse imports from business modules. Web's [-exploreResult.ts](../apps/web/src/routes/_app/console/-exploreResult.ts) is the host adapter.

## Provider and resources

- Web and GUI pass their i18n instance directly to UiProvider. ThemeWrapper tracks the host theme and supplies the CSS baseline and style injection order. Fill missing Vesoft colors according to the MUI theme mode without mutating the input. Custom i18n loads uiResources from `/locales`. Internal CSS baseline defaults to enabled; disable as needed. Use renderGlobalModal=false if the host already renders it.
- React uses the current Provider's useModal; HTTP/session modules use the same host modalStore injected into that Provider. Import `/styles.css` once. Monaco themes apply to the entire page.
- IconCatalog creates reactive collections and display fields at the catalog boundary; missing category falls back to groupId. Services need not fabricate icons/editable/category. Built-in icons work offline.
- `IProperty`, node/edge models, LINE_STYLE, ToolNodeColor, ConsoleResult, and plan display fields stay in UI. CSV download lives in `shared/download.ts`, exported by `/utilities`, and handles BOM, filenames, and error messages.
