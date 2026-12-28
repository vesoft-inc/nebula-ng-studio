# studio-core

| Entry        | Capabilities                                                        | Environment       |
| ------------ | ------------------------------------------------------------------- | ----------------- |
| Root         | `createUuid`, `safeArray`, `groupArray`, `hexToRgba`                | No DOM            |
| `/contracts` | Response, Schema, GQL, graph protocols, domain enums                | No DOM/React/MobX |
| `/graph`     | Edge identity, GQL name escaping, type parameters, DECIMAL, JSONBig | No DOM/React/MobX |
| `/request`   | `parseResponseBody`, `RequestQueue`, `mergeAbortSignals`            | HTTP/AbortSignal  |
| `/browser`   | `LocalStorageUtil`                                                  | Browser           |
| `/crypto`    | Existing credential encryption protocol                             | Web Crypto/Base64 |

`parseResponseBody` reads `application/json` case-insensitively, accepts media type parameters such as `charset=utf-8`, and preserves large integers. GUI applies the same decoder to legacy string-wrapped JSON results.

Import each capability from its listed entry.

`parsePropertyDataType` returns plain `PropertyTypeDefinition`, without editor IDs, styles, or clone methods. `GQLResultPlanInfo` describes the server tree. [UI execution plans](STUDIO-UI.md#standalone-execution-plans) add display groups and labels to a copy. Internal `PlanNodeData` adds timing percentages.

Schema metadata rows may include `comment`. Use `readGraphTypeComments` and `readGraphComment` on canonical `SHOW CREATE` results when a row omits the column. The graph type reader keeps node and edge names separate and exposes each property's definition without its key or comment clauses. Its `notNull` flag records an explicit `NOT NULL` option. Compare it with the effective nullability from `DESCRIBE` before generating a comment-only modification.

Source and built root/contracts/graph entries undergo complete declaration graph checks with ES-only libraries and Bundler/NodeNext resolution. Required third-party source types ship in dependencies. Call `dispose()` on combined cancellation signals to release listeners.

The SM4-CBC credential format uses Base64 for the IV followed by complete ciphertext blocks. The Server validates the block length and PKCS#7 padding before reading credentials. [Server decryption](../apps/server/pkg/utils/sm4.go)

References: [exports](../packages/studio-core/package.json), [source entries](../packages/studio-core/src), [cross-platform encryption tests](../packages/studio-core/src/crypto.cross.test.ts), [boundary checker](../packages/studio-core/scripts/check-boundaries.mjs).
