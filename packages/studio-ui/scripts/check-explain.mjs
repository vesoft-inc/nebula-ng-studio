import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build, normalizePath } from 'vite';

// Resolve public exports exactly as an application would. Also runnable in a tarball consumer.
const root = resolve(import.meta.dirname, '..');
const input = normalizePath(resolve(root, 'explain-consumer.js'));
const host = `
  import { createRoot } from 'react-dom/client';
  import { UiProvider } from '@nebula-contrib/studio-ui';
  import '@nebula-contrib/studio-ui/styles.css';
  window.host = [createRoot, UiProvider];
`;

async function measure(label, source) {
  const { output } = await build({
    root,
    configFile: false,
    publicDir: false,
    css: { postcss: { plugins: [] } },
    plugins: [
      {
        name: 'consumer',
        resolveId: (id) => (id === input ? input : null),
        load: (id) => (id === input ? source : null),
      },
    ],
    build: {
      write: false,
      reportCompressedSize: false,
      rollupOptions: {
        input,
        onwarn(warning, warn) {
          if (warning.code !== 'MODULE_LEVEL_DIRECTIVE') warn(warning);
        },
      },
    },
    logLevel: 'error',
  });
  let js = 0;
  let css = 0;
  for (const file of output) {
    if (file.type === 'asset') {
      assert.match(file.fileName, /\.css$/, 'Unexpected standalone asset or worker: ' + file.fileName);
      assert.doesNotMatch(Buffer.from(file.source).toString(), /data:image\/(gif|png);base64/);
      css += gzipSync(file.source).length;
    } else {
      assert.equal(file.isEntry, true, 'Unexpected additional chunk: ' + file.fileName);
      assert.doesNotMatch(file.code, /data:image\/(gif|png);base64/);
      for (const id of file.moduleIds) {
        if (label === 'prepareExecutionPlan')
          assert.doesNotMatch(id, /\/node_modules\/(?:react|react-dom|@mui|@xyflow)\//);
        assert.doesNotMatch(
          id,
          /\/(?:@antv|monaco-editor|@monaco-editor|@mui\/x-date-pickers|material-react-table|react-syntax-highlighter|highlight\.js)\//
        );
        assert.doesNotMatch(id, /studio-ui\/dist\/(?:chunks\/)?(?:console|explorer|resources|schema|editor)\b/);
      }
      js += gzipSync(file.code).length;
    }
  }
  console.log(`${label}: ${js} JS + ${css} CSS bytes (gzip)`);
  return { js, css };
}

// Native imports catch extensionless ESM re-exports and browser globals accessed at module load.
await import('@nebula-contrib/studio-ui');
await import('@nebula-contrib/studio-ui/explain');
const provider = await measure('UiProvider', host);
const plan = await measure(
  'ExplainInfo',
  host +
    `
  import { ExplainInfo } from '@nebula-contrib/studio-ui/explain';
  window.plan = ExplainInfo;
`
);
const prepare = await measure(
  'prepareExecutionPlan',
  `
  import { prepareExecutionPlan } from '@nebula-contrib/studio-ui/explain';
  window.prepare = prepareExecutionPlan;
`
);

assert.ok(plan.js <= 400_000 && plan.js - provider.js <= 150_000, 'Standalone plan JS exceeds its budget');
assert.ok(plan.css > 0 && plan.css <= 5_000, 'Missing or oversized plan stylesheet');
assert.ok(prepare.js <= 2_000 && prepare.css === 0, 'Preparing a plan pulled in UI code');
