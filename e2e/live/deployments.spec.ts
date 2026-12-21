import { expect, test, type APIResponse, type Page, type Response } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { SnapshotPayload } from '../../packages/studio-ui-internal/src/contracts/snapshot';
import { signIn, runQuery, disconnect } from '../support/browser';
import { graphCanvas, selected } from '../support/explorer';
import {
  addCanvasNode,
  connectNodes,
  expectTitleComment,
  openTypeOnCanvas,
  schemaCanvas,
  schemaNode,
  setPropertyComment,
} from '../support/schema';
import { escapeStringLiteral, readGraphComment, readGraphTypeComments } from '../../packages/studio-core/src/graph';

const env = process.env;
const web = env.STUDIO_INTEGRATION_BASE_URL;
const address = env.STUDIO_INTEGRATION_GRAPHD_ADDRESS;
const username = env.STUDIO_INTEGRATION_GRAPHD_USERNAME;
const password = env.STUDIO_INTEGRATION_GRAPHD_PASSWORD;
const gui = env.GUI_INTEGRATION_BASE_URL;
const guiUser = env.GUI_INTEGRATION_USERNAME;
const guiPassword = env.GUI_INTEGRATION_PASSWORD;
const writeSchema = env.STUDIO_INTEGRATION_WRITE_SCHEMA;
const graphTypesPath = '/schema-manager/graphtype';

const studioUrl = (path: string) => web!.replace(/\/$/, '') + path;
const studioApi = (page: Page, path: string) => new URL('/api-studio' + path, page.url()).href;
const uniqueName = () => 'studio_e2e_' + randomUUID().replaceAll('-', '');

async function webLogin(page: Page) {
  const host = new URL('http://' + address);
  await page.goto(studioUrl('/login'));
  await signIn(page, username!, password!, host.hostname, host.port);
  await expect(page).toHaveURL(studioUrl('/console'));
}

async function studioData<T>(response: Response | APIResponse, operation: string): Promise<T> {
  expect(response.ok(), operation + ' HTTP status ' + response.status()).toBe(true);
  const { code, data } = await response.json();
  expect(code, operation + ' business status').toBe(0);
  return data;
}

async function execGql<Row = unknown>(page: Page, gql: string) {
  const response = await page.request.post(studioApi(page, '/gql/exec'), { data: { gql } });
  return studioData<{ tables: Row[] }>(response, gql);
}

async function selectWriteSchema(page: Page, schema: string) {
  await webLogin(page);
  await page.goto(studioUrl('/schema-list'));
  await page.getByRole('button', { name: 'Path: ' + schema, exact: true }).click();
  await expect(page).toHaveURL(studioUrl(graphTypesPath));
  const current = await execGql<{ path: string }>(page, 'SHOW CURRENT_SCHEMA');
  expect(current.tables.map(({ path }) => path)).toEqual([schema]);
}

function snapshotResponse(response: Response, method: string, path?: string) {
  const endpoint = new URL(response.url()).pathname;
  return response.request().method() === method && endpoint === '/api-studio/explorer/snapshots' + (path ?? '');
}

interface StoredSnapshot {
  id: string;
  graph: string;
  graph_type: string;
  schemaPath: string;
  data: string;
}

test.describe('Studio Server and Graphd', () => {
  test.skip(!(web && address && username && password), 'Studio deployment and Graphd credentials required');
  test('signs in, reads the server version, opens Schema and disconnects', async ({ page }) => {
    const target = studioUrl('/console?view=table#history');
    const graphd = new URL('http://' + address);
    await page.goto(target);
    await signIn(page, username!, password!, graphd.hostname, graphd.port);
    await expect(page).toHaveURL(target);
    await runQuery(page, 'SHOW VERSION');
    await expect(page.getByRole('cell', { name: /\d+\.\d+/ }).first()).toBeVisible();
    // Studio Server already supplied Graphd's version in the login session.
    let schemaVersionProbes = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api-studio/gql/exec' && request.postDataJSON()?.gql === 'SHOW VERSION')
        schemaVersionProbes++;
    });
    await page.getByRole('tab', { name: 'Schema', exact: true }).click();
    await expect(page).toHaveURL(studioUrl(graphTypesPath));
    await expect(
      page
        .getByRole('heading', { name: /^Graph Type List \(\d+\)$/ })
        .or(page.getByRole('button', { name: 'Create', exact: true }))
    ).toBeVisible();
    expect(schemaVersionProbes).toBe(0);
    await disconnect(page, username!);
    await expect(page.locator('input[name=password]')).toBeVisible();
  });
  test('reads back a new graph after reload in the explicitly selected test schema', async ({ page }) => {
    const type = env.STUDIO_INTEGRATION_GRAPH_TYPE;
    test.skip(!(writeSchema && type), 'Requires a dedicated writable test schema and an existing graph type');
    const name = uniqueName();
    await selectWriteSchema(page, writeSchema!);
    await page.getByText('Graph', { exact: true }).first().click();
    await page.getByRole('button', { name: 'Create Graph', exact: true }).last().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox').click();
    await page.getByRole('option', { name: type!, exact: true }).click();
    await dialog.locator('input[name=graphName]').fill(name);
    try {
      await dialog.getByRole('button', { name: 'Confirm' }).click();
      await expect(dialog).toBeHidden();
      await page.reload();
      await expect(page.getByText(name, { exact: true }).last()).toBeVisible();
    } finally {
      await execGql(page, 'DROP GRAPH IF EXISTS `' + name + '`');
    }
  });

  test('round-trips comments through Graphd on a graph and its model', async ({ page }) => {
    test.skip(!writeSchema, 'Requires a dedicated writable test schema');
    test.setTimeout(90000);
    page.setDefaultTimeout(10000);
    await selectWriteSchema(page, writeSchema!);
    const { tables: versions } = await execGql<{ version: string }>(page, 'SHOW VERSION');
    const [major, minor] = versions[0].version.split('.').map(Number);
    test.skip(major < 5 || (major === 5 && minor < 4), 'Graphd comments require 5.4.0 or newer');
    const name = uniqueName();
    const graph = `\`${name}\``;
    const type = `\`${name}_type\``;
    const note = '  测试 "Studio"\\Graph\n第二行';
    const rowFor = async (entity: 'NODE' | 'EDGE', typeName: string, property: string) => {
      const { tables } = await execGql<{ property_name: string; comment?: string }>(
        page,
        `DESCRIBE ${entity} TYPE ${typeName} OF ${type}`
      );
      return tables.find((row) => row.property_name === property);
    };
    try {
      await execGql(
        page,
        `CREATE GRAPH TYPE ${type} AS {
        NODE Person ({id INT64 NOT NULL PRIMARY KEY COMMENT "id", score INT64 COMMENT "score",
          explicit_score INT64 DEFAULT NULL COMMENT "explicit score"}) COMMENT "member",
        NODE Company ({id INT64 NOT NULL PRIMARY KEY}),
        EDGE WorksAt (Person)-[{since INT64 NOT NULL MULTIEDGE KEY COMMENT "since"}]->(Company) COMMENT "network"
      } COMMENT "model"`
      );
      await execGql(page, `CREATE GRAPH ${graph} :: ${type} COMMENT "${escapeStringLiteral(note)}"`);
      await execGql(page, `USE ${graph} CREATE INDEX \`${name}_score\` ON NODE Person (score ASC, explicit_score ASC)`);
      const id = await rowFor('NODE', 'Person', 'id');
      const score = await rowFor('NODE', 'Person', 'score');
      const explicitScore = await rowFor('NODE', 'Person', 'explicit_score');
      const since = await rowFor('EDGE', 'WorksAt', 'since');
      expect(id?.comment).toBe('id');
      expect(score?.comment).toBe('score');
      expect(since?.comment).toBe('since');

      await page.goto(studioUrl(graphTypesPath + '/edit/' + name + '_type'));
      await expectTitleComment(page, name + '_type', 'model');
      await openTypeOnCanvas(page, 'node');
      await page.getByRole('textbox', { name: 'Comment', exact: true }).fill('person');
      await setPropertyComment(page, 'id', 'identifier');
      await setPropertyComment(page, 'score', 'indexed score');
      await setPropertyComment(page, 'explicit_score', 'explicit default retained');
      await page.getByRole('button', { name: 'Node Type', exact: true }).click();
      const personRow = page.getByRole('row').filter({ hasText: 'Person' });
      await expect(personRow.getByText('person', { exact: true })).toBeVisible();
      await personRow.getByRole('button', { name: 'Expand', exact: true }).click();
      await expect(page.getByRole('cell', { name: 'indexed score', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Edge Type', exact: true }).click();
      await expect(page.getByRole('cell', { name: 'network', exact: true })).toBeVisible();
      await page
        .getByRole('row')
        .filter({ hasText: 'WorksAt' })
        .getByRole('cell')
        .last()
        .getByRole('button')
        .first()
        .click();
      const edgeDialog = page.getByRole('dialog', { name: 'Edit Edge Type' });
      await edgeDialog.getByRole('textbox', { name: 'Comment', exact: true }).fill('');
      await setPropertyComment(page, 'since', '');
      await edgeDialog.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(edgeDialog).toBeHidden();
      await expect(page.getByRole('row').filter({ hasText: 'WorksAt' }).getByRole('cell').nth(-2)).toBeEmpty();
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      await page.getByRole('button', { name: 'Commit Edit', exact: true }).click();
      await expect(page).toHaveURL(studioUrl(graphTypesPath + '/view/' + name + '_type'), { timeout: 15000 });
      expect(await rowFor('NODE', 'Person', 'id')).toEqual({ ...id, comment: 'identifier' });
      expect(await rowFor('NODE', 'Person', 'score')).toEqual({ ...score, comment: 'indexed score' });
      expect(await rowFor('NODE', 'Person', 'explicit_score')).toEqual({
        ...explicitScore,
        comment: 'explicit default retained',
      });
      expect(await rowFor('EDGE', 'WorksAt', 'since')).toEqual({ ...since, comment: '' });
      const { tables: types } = await execGql<{ create_graph_type_statement: string }>(
        page,
        `SHOW CREATE GRAPH TYPE ${type}`
      );
      const annotations = readGraphTypeComments(types[0].create_graph_type_statement);
      expect(annotations.comment).toBe('model');
      expect(annotations.nodes.get('Person')?.comment).toBe('person');
      expect(annotations.edges.get('WorksAt')?.comment).toBe('');

      await openTypeOnCanvas(page, 'node');
      await expect(page.getByRole('note', { name: 'Comment for id', exact: true })).toContainText('identifier');
      await schemaCanvas(page)
        .locator('.react-flow__pane')
        .click({ position: { x: 105, y: 120 } });
      await openTypeOnCanvas(page, 'edge');
      await expect(page.getByRole('note', { name: 'Comment for since', exact: true })).toHaveCount(0);
      await expect(page.getByRole('checkbox', { name: 'Multi Edge Key: since' })).toBeChecked();

      const editFromList = async (path: string, item: string, current: string, next: string) => {
        await page.goto(studioUrl(path));
        const card = page.locator('.MuiCard-root').filter({ has: page.getByText(item, { exact: true }) });
        await expect(card.getByRole('note')).toHaveText(current);
        await card.getByRole('button', { name: 'Manage', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Edit Comment', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Edit Comment', exact: true });
        const input = dialog.getByRole('textbox', { name: 'Comment', exact: true });
        await expect(input).toHaveValue(current);
        await input.fill(next);
        await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
        await expect(dialog).toBeHidden();
        await expect(page).toHaveURL(studioUrl(path));
        if (next) await expect(card.getByRole('note')).toHaveText(next);
        else await expect(card.getByRole('note')).toHaveCount(0);
      };
      await editFromList(graphTypesPath, name + '_type', 'model', note);
      await page.goto(studioUrl(graphTypesPath + '/view/' + name + '_type'));
      await expectTitleComment(page, name + '_type', note);
      await editFromList(graphTypesPath, name + '_type', note, '');
      const { tables: cleared } = await execGql<{ create_graph_type_statement: string }>(
        page,
        `SHOW CREATE GRAPH TYPE ${type}`
      );
      const after = readGraphTypeComments(cleared[0].create_graph_type_statement);
      expect(after.comment).toBe('');
      expect(after.nodes.get('Person')?.comment).toBe('person');
      expect(after.nodes.get('Person')?.properties.get('id')?.comment).toBe('identifier');

      const graphDDL = () => execGql<{ create_graph_statement: string }>(page, `SHOW CREATE GRAPH ${graph}`);
      expect(readGraphComment((await graphDDL()).tables[0].create_graph_statement)).toBe(note);
      await page.goto(studioUrl('/schema-manager/graphs/' + name));
      await expectTitleComment(page, name, note);
      await editFromList('/schema-manager/graphs', name, note, '');
      expect(readGraphComment((await graphDDL()).tables[0].create_graph_statement)).toBe('');
    } finally {
      try {
        await execGql(page, `DROP GRAPH IF EXISTS ${graph}`);
      } finally {
        await execGql(page, `DROP GRAPH TYPE IF EXISTS ${type}`);
      }
    }
  });

  test('reads back the GraphType submitted from the Schema canvas', async ({ page }) => {
    test.skip(!writeSchema, 'Requires a dedicated writable test schema');
    test.setTimeout(90000);
    const name = uniqueName();
    await selectWriteSchema(page, writeSchema!);
    await page.getByRole('navigation').getByRole('button', { name: 'Create Graph Type', exact: true }).click();
    await expect(page).toHaveURL(studioUrl(graphTypesPath + '/create'));
    await page.getByRole('textbox', { name: 'Graph Type Name' }).fill(name);
    for (const [node, position] of [
      ['Person', 0.21],
      ['Company', 0.36],
    ] as const) {
      await addCanvasNode(page, node, position);
      await page.getByRole('checkbox', { name: 'Primary Key: id' }).check();
      await schemaCanvas(page)
        .locator('.react-flow__pane')
        .click({ position: { x: 105, y: 120 } });
    }
    await connectNodes(
      page,
      schemaNode(page, 'Person').locator('.react-flow__handle.source[data-handlepos="right"]'),
      schemaNode(page, 'Company').locator('.react-flow__handle.target[data-handlepos="left"]')
    );
    await page.getByRole('textbox', { name: 'Edge Type Name' }).fill('WorksAt');
    await page.getByRole('button', { name: 'Add Property', exact: true }).click();
    await page.getByRole('textbox', { name: 'Prop Name' }).fill('department');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('.monaco-editor .view-lines')).toContainText(name);

    try {
      await page.getByRole('button', { name: 'Create Graph Type', exact: true }).last().click();
      await expect(page).toHaveURL(studioUrl(graphTypesPath));

      const { tables: types } = await execGql<{ type_name: string; entity_type: string; type_pattern: string }>(
        page,
        `CALL describe_graph_type("${name}") RETURN *`
      );
      expect(types.map(({ entity_type, type_name }) => entity_type + ' ' + type_name).sort()).toEqual([
        'Edge WorksAt',
        'Node Company',
        'Node Person',
      ]);
      expect(types.find(({ type_name }) => type_name === 'WorksAt')?.type_pattern.replace(/[\s`]/g, '')).toBe(
        '(Person)-[WorksAt]->(Company)'
      );

      for (const node of ['Person', 'Company']) {
        const { tables } = await execGql(page, `CALL describe_node_type("${name}", "${node}") RETURN *`);
        expect(tables).toContainEqual(
          expect.objectContaining({ property_name: 'id', data_type: 'STRING', nullable: false, primary_key: 'Y' })
        );
      }
      const { tables: edge } = await execGql(page, `CALL describe_edge_type("${name}", "WorksAt") RETURN *`);
      expect(edge).toContainEqual(expect.objectContaining({ property_name: 'department', data_type: 'STRING' }));

      await page.goto(studioUrl(graphTypesPath + '/view/' + name));
      await expect(schemaNode(page, 'Person')).toBeVisible();
      await expect(schemaNode(page, 'Company')).toBeVisible();
      await expect(schemaCanvas(page).locator('.react-flow__edge-path')).toHaveAttribute(
        'marker-end',
        'url(#arrow-forward)'
      );
    } finally {
      await execGql(page, `DROP GRAPH TYPE IF EXISTS \`${name}\``);
    }
  });

  test('saves a Console graph result in Explorer and reopens it in a fresh page', async ({ page, context }) => {
    test.skip(!writeSchema, 'Requires a dedicated writable test schema and Studio snapshot storage');
    test.setTimeout(90000);
    const graph = uniqueName();
    const type = uniqueName();
    let snapshotPath: string | undefined;
    await selectWriteSchema(page, writeSchema!);

    try {
      await execGql(
        page,
        [
          `CREATE GRAPH TYPE \`${type}\` AS {`,
          'NODE `Person` ({`id` STRING NOT NULL, PRIMARY KEY(`id`)}),',
          'NODE `Company` ({`id` STRING NOT NULL, PRIMARY KEY(`id`)}),',
          'EDGE `WorksAt` (`Person`)-[ {`department` STRING}]->(`Company`)',
          '}',
        ].join('\n')
      );
      await execGql(page, `CREATE GRAPH \`${graph}\` :: \`${type}\``);
      const useGraph = 'USE `' + graph + '` ';
      await execGql(page, useGraph + 'INSERT (@`Person`{`id`: "Ada"}), (@`Company`{`id`: "Acme"})');
      await execGql(
        page,
        useGraph +
          'MATCH (a@`Person` where a.id = "Ada"), (b@`Company` where b.id = "Acme") ' +
          'INSERT (a)-[@`WorksAt`{`department`: "Research"}]->(b)'
      );

      await page.getByRole('tab', { name: 'Console', exact: true }).click();
      await runQuery(page, useGraph + 'MATCH (a@`Person`)-[e@`WorksAt`]->(b@`Company`) RETURN a, e, b');
      await page.getByRole('tab', { name: 'Graph', exact: true }).click();
      const [created] = await Promise.all([
        page.waitForResponse((response) => snapshotResponse(response, 'POST')),
        page.getByRole('button', { name: 'Explore in Explorer' }).click(),
      ]);
      const { id } = await studioData<{ id: string }>(created, 'Create snapshot from Console');
      expect(id).toBeTruthy();
      snapshotPath = '/' + encodeURIComponent(id);
      const endpoint = studioApi(page, '/explorer/snapshots' + snapshotPath);
      const detailUrl = studioUrl('/explorer/snapshots' + snapshotPath);
      await expect(page).toHaveURL(detailUrl);
      const original = await studioData<StoredSnapshot>(await page.request.get(endpoint), 'Read Console snapshot');
      expect((JSON.parse(original.data) as SnapshotPayload).linksSelected).toEqual([]);

      await page.getByRole('button', { name: 'Search in Exploration' }).click();
      await page.getByRole('combobox', { name: 'Search in Exploration' }).fill('Research');
      await page.getByRole('option').filter({ hasText: 'Research' }).click();
      await expect(selected(page, 0, 1)).toBeVisible();

      const [saved] = await Promise.all([
        page.waitForResponse((response) => snapshotResponse(response, 'PUT', snapshotPath)),
        page.getByRole('button', { name: 'Save', exact: true }).click(),
      ]);
      await studioData(saved, 'Save Explorer selection');
      await expect(page.getByText('Save Success', { exact: true })).toBeVisible();

      const reopened = await context.newPage();
      try {
        const [response] = await Promise.all([
          reopened.waitForResponse((response) => snapshotResponse(response, 'GET', snapshotPath)),
          reopened.goto(detailUrl),
        ]);
        const stored = await studioData<StoredSnapshot>(response, 'Read saved Explorer snapshot');
        expect(stored).toMatchObject({ id, graph, graph_type: type, schemaPath: writeSchema });
        const payload = JSON.parse(stored.data) as SnapshotPayload;
        expect(payload.nodes).toHaveLength(2);
        expect(payload.links).toHaveLength(1);
        expect(payload.linksSelected).toEqual(payload.links);
        expect(payload.nodesSelected).toEqual([]);
        const link = payload.nowDataMap[payload.links[0]];
        expect(link).toMatchObject({
          data: {
            type: 'EDGE',
            value: { graph, type: 'WorksAt', isDirected: true, properties: { department: 'Research' } },
          },
        });
        expect(payload.nodes).toEqual(expect.arrayContaining([link.source, link.target]));
        expect(payload.nowDataMap[String(link.source)]).toMatchObject({
          data: { type: 'NODE', value: { graph, type: 'Person', properties: { id: 'Ada' } } },
        });
        expect(payload.nowDataMap[String(link.target)]).toMatchObject({
          data: { type: 'NODE', value: { graph, type: 'Company', properties: { id: 'Acme' } } },
        });
        await expect(reopened).toHaveURL(detailUrl);
        await expect(graphCanvas(reopened)).toBeVisible();
        await expect(selected(reopened, 0, 1)).toBeVisible();
      } finally {
        await reopened.close();
      }
    } finally {
      try {
        if (snapshotPath) {
          await studioData(
            await page.request.delete(studioApi(page, '/explorer/snapshots' + snapshotPath)),
            'Delete test snapshot'
          );
        }
      } finally {
        await execGql(page, `DROP GRAPH IF EXISTS \`${graph}\``);
        await execGql(page, `DROP GRAPH TYPE IF EXISTS \`${type}\``);
      }
    }
  });
});
async function guiLogin(page: Page) {
  await page.goto(gui!.replace(/\/$/, '') + '/ui/console');
  await signIn(page, guiUser!, guiPassword!);
  await expect(page.getByRole('dialog')).toBeHidden();
}
test.describe('GUI deployment', () => {
  test.skip(!(gui && guiUser && guiPassword), 'GUI deployment and credentials required');
  test('reads the server version after GUI authentication', async ({ page }) => {
    await guiLogin(page);
    await runQuery(page, 'SHOW VERSION');
    await expect(page.getByRole('cell', { name: /\d+\.\d+/ }).first()).toBeVisible();
  });
  test('cancels a running read-only query then runs a fresh query', async ({ page }) => {
    test.skip(!env.GUI_INTEGRATION_LONG_QUERY, 'Requires an operator-provided cancellable read-only query');
    await guiLogin(page);
    await runQuery(page, env.GUI_INTEGRATION_LONG_QUERY!);
    const accepted = page.waitForResponse(
      (r) => r.request().method() === 'DELETE' && /\/sessions\/[^/]+\/query$/.test(new URL(r.url()).pathname)
    );
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    expect((await accepted).ok()).toBeTruthy();
    await runQuery(page, 'SHOW VERSION');
    await expect(page.getByRole('cell', { name: /\d+\.\d+/ }).first()).toBeVisible();
  });
});
