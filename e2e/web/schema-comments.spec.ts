import { expect, type Locator, type Page } from '@playwright/test';
import { escapeStringLiteral, readGraphComment, readGraphTypeComments } from '../../packages/studio-core/src/graph';
import {
  addCanvasNode,
  connectNodes,
  expectTitleComment,
  graphTypes,
  identifier,
  openTypeOnCanvas,
  schemaCanvas,
  schemaNode,
  serveSchemaTypes,
  setPropertyComment,
  type SchemaTypeFixture,
} from '../support/schema';
import { failure, table } from '../support/http';
import { test } from '../support/web';

// An unexpected SHOW VERSION is rejected by the shared HTTP fixture.
test.beforeEach(({ api }) => {
  api.coreVersion = '5.4.0, Build Time: test';
});

// Studio's small single-line inputs have a fixed-height outline. A growing textarea must fit inside it.
async function expectCommentInsideField(input: Locator) {
  await expect
    .poll(() =>
      input.evaluate((field) => {
        const text = field.getBoundingClientRect();
        const outline = field.parentElement!.getBoundingClientRect();
        return (
          text.top >= outline.top &&
          text.bottom <= outline.bottom &&
          text.height >= 2 * Math.floor(parseFloat(getComputedStyle(field).lineHeight))
        );
      })
    )
    .toBe(true);
}

async function setComment(page: Page, label: string, comment: string, confirm = true) {
  await page.getByRole('button', { name: label, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: label, exact: true });
  const field = dialog.getByRole('textbox', { name: 'Comment', exact: true });
  await field.fill(comment);
  if (comment.includes('\n')) await expectCommentInsideField(field);
  const action = dialog.getByRole('button', { name: confirm ? 'Confirm' : 'Cancel', exact: true });
  if (!confirm) {
    await expect(action).toHaveCSS('text-decoration-line', 'none');
    await action.hover();
    await expect(action).toHaveCSS('text-decoration-line', 'none');
  }
  await action.click();
}

async function expectCatalogDialogFits(dialog: Locator) {
  const field = dialog.getByRole('textbox', { name: 'Comment', exact: true });
  await expectCommentInsideField(field);
  const size = await dialog.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const input = element.querySelector('textarea')!.parentElement!.getBoundingClientRect();
    return {
      width: box.width,
      viewport: window.innerWidth,
      left: input.left - box.left,
      right: box.right - input.right,
      overflow: element.scrollWidth - element.clientWidth,
    };
  });
  expect(size.width).toBeLessThanOrEqual(Math.min(520, size.viewport));
  expect(size.left).toBeCloseTo(24, 0);
  expect(size.right).toBeCloseTo(size.left, 0);
  expect(size.overflow).toBe(0);
}

test('creates and reads graph type, node, edge and property comments, then clears comments on edit', async ({
  page,
  api,
}) => {
  test.setTimeout(90000);
  const comment = '图模型 "People"\\Docs\n第二行';
  const updated = 'Edited from the list\n第二行';
  const roleComment = 'Job title\n角色说明\n第三行完整注释';
  const person = { ...identifier, comment: 'Member ID' };
  const role = { property_name: 'role', data_type: 'STRING', nullable: true };
  const people: SchemaTypeFixture = { schemaPath: '/initial', name: 'People', node: [person], edge: [role] };
  const types: SchemaTypeFixture[] = [];
  const writes: string[] = [];
  let ddl = '';
  let reads = 0;
  serveSchemaTypes(api, types);
  const schemaResponses = api.override!;
  api.override = async (path, request) => {
    if (path === '/gql/exec') {
      const { gql } = request.postDataJSON();
      if (gql.includes('show_create_graph_type(graph_type)'))
        return table(
          types.map(({ name }) => ({ graph_type: name, owner: api.user, create_graph_type_statement: ddl }))
        );
      if (gql.startsWith('CREATE GRAPH TYPE `People`')) {
        writes.push(gql);
        types.push(people);
        ddl = gql;
        return table([]);
      }
      if (gql === 'SHOW CREATE GRAPH TYPE `People`') {
        reads += 1;
        return table([{ create_graph_type_statement: ddl }]);
      }
      if (gql.startsWith('ALTER GRAPH TYPE `People`')) {
        writes.push(gql);
        if (gql.includes('MODIFY PROPERTIES {`id` STRING NOT NULL COMMENT ""}')) {
          person.comment = '';
          ddl = ddl.replace(' COMMENT "Member ID"', '');
        }
        if (gql === `ALTER GRAPH TYPE \`People\` COMMENT "${escapeStringLiteral(updated)}"`)
          ddl = ddl.replace(escapeStringLiteral(comment), escapeStringLiteral(updated));
        if (gql === 'ALTER GRAPH TYPE `People` COMMENT ""')
          ddl = ddl.replace(` COMMENT "${escapeStringLiteral(updated)}"`, '');
        return table([]);
      }
    }
    return schemaResponses(path, request);
  };

  await page.goto(graphTypes + '/create');
  await page.getByRole('textbox', { name: 'Graph Type Name' }).fill('People');
  await setComment(page, 'Comment', 'Discard this', false);
  await setComment(page, 'Comment', comment);
  await expect(page.getByRole('button', { name: 'Comment', exact: true })).toHaveText(comment);
  await addCanvasNode(page, 'Person', 0.21);
  await page.getByRole('checkbox', { name: 'Primary Key: id' }).check();
  const nodeComment = page.getByRole('textbox', { name: 'Comment', exact: true });
  await nodeComment.fill('Member\nSecond line\nThird line');
  await expect(nodeComment).toHaveAttribute('rows', '1');
  await expect(nodeComment).toHaveValue('Member\nSecond line\nThird line');
  await expect.poll(() => nodeComment.evaluate((input) => input.parentElement!.clientHeight)).toBe(32);
  await nodeComment.fill('A member of the network');
  await expect(page.getByRole('button', { name: 'Comment for id' })).toHaveCount(0);
  const settings = page.getByRole('button', { name: 'More settings: id', exact: true });
  const iconColor = () => settings.locator('svg').evaluate((icon) => getComputedStyle(icon).color);
  const emptyColor = await iconColor();
  await setPropertyComment(page, 'id', 'Member ID');
  await expect.poll(iconColor).toBe(emptyColor);
  await settings.hover();
  await expect(settings).not.toHaveAttribute('title');
  await expect(page.getByRole('tooltip').filter({ hasText: 'Member ID' })).toHaveCount(0);
  await schemaCanvas(page)
    .locator('.react-flow__pane')
    .click({ position: { x: 105, y: 120 } });

  await addCanvasNode(page, 'Company', 0.36);
  await page.getByRole('checkbox', { name: 'Primary Key: id' }).check();
  await schemaCanvas(page)
    .locator('.react-flow__pane')
    .click({ position: { x: 105, y: 120 } });
  await connectNodes(
    page,
    schemaNode(page, 'Person').locator('.react-flow__handle.source[data-handlepos="right"]'),
    schemaNode(page, 'Company').locator('.react-flow__handle.target[data-handlepos="left"]')
  );
  await page.getByRole('textbox', { name: 'Edge Type Name' }).fill('WorksAt');
  await expect(nodeComment).toHaveAttribute('rows', '1');
  await page.getByRole('textbox', { name: 'Comment', exact: true }).fill('Employment');
  await page.getByRole('button', { name: 'Add Property', exact: true }).click();
  await page.getByRole('textbox', { name: 'Prop Name' }).fill('role');
  await setPropertyComment(page, 'role', roleComment);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('COMMENT');
  await page.getByRole('button', { name: 'Create Graph Type', exact: true }).last().click();
  await expect(page).toHaveURL(graphTypes);
  const created = readGraphTypeComments(writes[0]);
  expect(created.comment).toBe(comment);
  expect(created.nodes.get('Person')?.comment).toBe('A member of the network');
  expect(created.nodes.get('Person')?.properties.get('id')?.comment).toBe('Member ID');
  expect(created.edges.get('WorksAt')?.comment).toBe('Employment');
  expect(created.edges.get('WorksAt')?.properties.get('role')?.comment).toBe(roleComment);
  expect(reads).toBe(0);

  const card = page.locator('.MuiCard-root').filter({ hasText: 'People' });
  const edit = page.getByRole('dialog', { name: 'Edit Comment', exact: true });
  const field = edit.getByRole('textbox', { name: 'Comment', exact: true });
  const openComment = async (expected: string) => {
    await card.getByRole('button', { name: 'Manage', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Edit Comment', exact: true }).click();
    await expect(field).toHaveValue(expected);
  };
  await expect(card.getByRole('note')).toHaveText(comment);
  await openComment(comment);
  await expectCatalogDialogFits(edit);
  expect(reads).toBe(0);
  await field.fill('Discard');
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(card.getByRole('note')).toHaveText(comment);
  await openComment(comment);
  await field.fill(updated);
  await edit.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(page).toHaveURL(graphTypes);
  expect(writes[1]).toBe(`ALTER GRAPH TYPE \`People\` COMMENT "${escapeStringLiteral(updated)}"`);
  await expect(card.getByRole('note')).toHaveText(updated);
  await openComment(updated);
  expect(reads).toBe(0);
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await card.getByText('People', { exact: true }).click();
  await expectTitleComment(page, 'People', updated);
  await page.getByRole('button', { name: 'Edit Graph Type', exact: true }).click();
  await expect(page).toHaveURL(graphTypes + '/edit/People');
  await expectTitleComment(page, 'People', updated);
  await expect(schemaNode(page, 'Person').locator('.custom-node')).toHaveAttribute('title', 'A member of the network');
  await page.getByRole('button', { name: 'Node Type', exact: true }).click();
  const nodeRow = page.getByRole('row').filter({ hasText: 'A member of the network' });
  await expect(nodeRow.getByText('A member of the network', { exact: true })).toBeVisible();
  await nodeRow.getByRole('button', { name: 'Expand', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Member ID', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edge Type', exact: true }).click();
  const edgeRow = page.getByRole('row').filter({ hasText: 'Employment' });
  await expect(edgeRow.getByText('Employment', { exact: true })).toBeVisible();
  await edgeRow.getByRole('button', { name: 'Expand', exact: true }).click();
  await expect(page.getByRole('cell', { name: roleComment, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Visual Builder', exact: true }).click();
  await schemaNode(page, 'Person').click();
  await expect(page.getByRole('textbox', { name: 'Comment', exact: true })).toHaveValue('A member of the network');
  await setPropertyComment(page, 'id', '');
  await expect.poll(iconColor).toBe(emptyColor);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Commit Edit', exact: true }).click();
  await expect(page).toHaveURL(graphTypes + '/view/People');
  expect(writes[2]).toContain('MODIFY PROPERTIES {`id` STRING NOT NULL COMMENT ""}');
  expect(writes).toHaveLength(3);

  await expect(schemaNode(page, 'Person')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Comment', exact: true })).toHaveCount(0);
  const loadedReads = reads;
  await openTypeOnCanvas(page, 'node');
  await expect(nodeComment).toHaveValue('A member of the network');
  await expect(nodeComment).not.toBeEditable();
  await expect(page.getByRole('note', { name: 'Comment for id', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Primary Key: id' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Comment for id', exact: true })).toHaveCount(0);
  await schemaCanvas(page)
    .locator('.react-flow__pane')
    .click({ position: { x: 105, y: 120 } });
  await openTypeOnCanvas(page, 'edge');
  await expect(nodeComment).toHaveValue('Employment');
  const roleNote = page.getByRole('note', { name: 'Comment for role', exact: true });
  await expect(roleNote).toHaveText(roleComment);
  await expect(roleNote).toHaveCSS('-webkit-line-clamp', '2');
  const more = page.getByRole('button', { name: 'More settings: role', exact: true });
  const [cellBox, buttonBox] = await Promise.all([roleNote.boundingBox(), more.boundingBox()]);
  expect(cellBox!.x + cellBox!.width).toBeLessThanOrEqual(buttonBox!.x);
  expect(cellBox!.y + cellBox!.height / 2).toBeCloseTo(buttonBox!.y + buttonBox!.height / 2, 0);
  await more.click();
  await expect(page.locator('.MuiPopover-paper').getByText(roleComment, { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Comment for role', exact: true })).toHaveCount(0);
  expect(reads).toBe(loadedReads);

  await page.goto(graphTypes);
  await openComment(updated);
  await field.fill('');
  await edit.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(edit).toBeHidden();
  expect(writes[3]).toBe('ALTER GRAPH TYPE `People` COMMENT ""');
  await expect(card.getByRole('note')).toHaveCount(0);
  await page.reload();
  await openComment('');
  await expect(edit).not.toContainText('—');
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await card.getByText('People', { exact: true }).click();
  await expect(schemaNode(page, 'Person')).toBeVisible();
  await expectTitleComment(page, 'People', '');
});

test('persists graph comments across detail reloads and lets users retry a rejected edit', async ({ page, api }) => {
  const graph = 'people-notes';
  const list = '/studio/schema-manager/graphs';
  const before = '图注释 "People"';
  let ddl = '';
  let reads = 0;
  let rejectWrite = true;
  api.override = async (path, request) => {
    if (path !== '/gql/exec') return;
    const { gql } = request.postDataJSON();
    if (gql.includes('show_create_graph(name)'))
      return table(
        api.graphs.map((name) => ({
          name,
          graph_type: 'People',
          schema: api.schema,
          owner: api.user,
          index_cnt: 0,
          create_graph_statement: name === graph ? ddl : undefined,
        }))
      );
    if (gql.startsWith(`CREATE GRAPH \`${graph}\` ::`)) {
      api.graphs.push(graph);
      ddl = gql;
      return table([]);
    }
    if (gql === `SHOW CREATE GRAPH \`${graph}\``) {
      reads++;
      return table([{ create_graph_statement: ddl }]);
    }
    if (gql === `ALTER GRAPH \`${graph}\` COMMENT ""`) {
      if (rejectWrite) {
        rejectWrite = false;
        return failure('Comment write rejected', 1, 200);
      }
      ddl = `CREATE GRAPH \`${graph}\` :: \`People\``;
      return table([]);
    }
    return undefined;
  };
  await page.goto(list);
  await page.getByRole('button', { name: 'Create Graph', exact: true }).last().click();
  const form = page.getByRole('dialog');
  await form.getByRole('combobox').click();
  await page.getByRole('option', { name: 'People', exact: true }).click();
  await form.locator('input[name=graphName]').fill(graph);
  await form.getByRole('textbox', { name: 'Comment', exact: true }).fill(before);
  await form.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(form).toBeHidden();
  expect(readGraphComment(ddl)).toBe(before);
  const card = page.locator('.MuiCard-root').filter({ hasText: graph });
  await expect(card.getByRole('note')).toHaveText(before);
  expect(reads).toBe(0);

  await page.getByRole('button', { name: 'Manage', exact: true }).last().click();
  await page.getByRole('menuitem', { name: 'Edit Comment', exact: true }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Comment', exact: true });
  const field = edit.getByRole('textbox', { name: 'Comment', exact: true });
  await expect(field).toHaveValue(before);
  await expectCatalogDialogFits(edit);
  await edit.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(card.getByRole('note')).toHaveText(before);
  expect(reads).toBe(0);
  await page.getByRole('button', { name: 'Manage', exact: true }).last().click();
  await page.getByRole('menuitem', { name: 'Edit Comment', exact: true }).click();
  await expect(field).toHaveValue(before);
  expect(reads).toBe(0);
  await field.fill('');
  await edit.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(edit.getByRole('alert')).toContainText('Comment write rejected');
  await expect(field).toHaveValue('');
  await edit.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(page).toHaveURL(list);
  await expect(card.getByRole('note')).toHaveCount(0);

  await page.getByText(graph, { exact: true }).last().click();
  await expect(page).toHaveURL(list + '/' + graph);
  await page.reload();
  await expect.poll(() => reads).toBeGreaterThan(0);
  await expectTitleComment(page, graph, '');
  expect(readGraphComment(ddl)).toBe('');
});

async function expectCompactCard(card: Locator, title: string) {
  const name = await card.getByText(title, { exact: true }).boundingBox();
  const comment = await card.getByRole('note').boundingBox();
  const footer = card.locator('dl');
  const boxes = (items: Locator) => items.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
  const labels = await boxes(footer.locator('dt'));
  const values = await boxes(footer.locator('dd'));
  expect(comment!.x).toBeCloseTo(name!.x, 0);
  expect(labels[0].x).toBeCloseTo(name!.x, 0);
  expect(labels[0].y).toBeGreaterThanOrEqual(comment!.y + comment!.height);
  for (const [i, label] of labels.entries()) {
    expect(label.y).toBeCloseTo(labels[0].y, 0);
    expect(values[i].y).toBeCloseTo(label.y, 0);
    expect(values[i].x).toBeGreaterThan(label.x + label.width);
  }
}

test('shows structured card comments and reuses them in dialogs and details without per-item requests', async ({
  page,
  api,
}) => {
  let ddlReads = 0;
  const typeComment = 'Model notes\n第二行\n' + 'Long'.repeat(150);
  const graphComment = 'Graph notes';
  api.override = async (path, request) => {
    if (path !== '/gql/exec') return;
    const { gql } = request.postDataJSON();
    if (gql === 'SHOW GRAPH TYPES' || gql.startsWith('call show_graph_types()'))
      return table([{ graph_type: 'People', owner: api.user, comment: typeComment }]);
    if (gql.startsWith('call show_graphs()'))
      return table([
        {
          name: 'people',
          graph_type: 'People',
          schema: api.schema,
          owner: api.user,
          index_cnt: 0,
          comment: graphComment,
        },
      ]);
    if (gql.startsWith('SHOW CREATE')) {
      ddlReads += 1;
      return table([]);
    }
    return undefined;
  };
  await page.goto(graphTypes);
  const card = page.locator('.MuiCard-root');
  const dialog = page.getByRole('dialog');
  const field = dialog.getByRole('textbox', { name: 'Comment', exact: true });
  const preview = card.getByRole('note');
  await expect(preview).toHaveText(typeComment);
  await expect(card.locator('dt')).toHaveText(['Owner']);
  await expectCompactCard(card, 'People');
  await expect(preview).toHaveCSS('-webkit-line-clamp', '2');
  expect(await preview.evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(
    true
  );
  await card.getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('menuitem', { name: 'Edit Comment' }).click();
  await expect(field).toHaveValue(typeComment);
  await page.setViewportSize({ width: 390, height: 720 });
  await expectCatalogDialogFits(dialog);
  await page.setViewportSize({ width: 1280, height: 720 });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.goto('/studio/schema-manager/graphs');
  await expect(preview).toHaveText(graphComment);
  await expect(card.locator('dt')).toHaveText(['Index', 'Owner']);
  await expectCompactCard(card, 'people');
  await card.getByRole('button', { name: 'Manage' }).click();
  await page.getByRole('menuitem', { name: 'Edit Comment' }).click();
  await expect(field).toHaveValue(graphComment);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await card.getByText('people', { exact: true }).click();
  await expect(page).toHaveURL('/studio/schema-manager/graphs/people');
  await expectTitleComment(page, 'people', graphComment);
  expect(ddlReads).toBe(0);
});

test('shows the graph type comment in the title tooltip and complete property types in the drawer', async ({
  page,
  api,
}) => {
  const name = 'Members_International_Office_Registration_Archive_2026';
  serveSchemaTypes(api, [
    {
      name,
      schemaPath: '/initial',
      edge: [],
      node: [
        { ...identifier, comment: 'Member ID' },
        { property_name: 'amount', data_type: 'DECIMAL(12, 0)', nullable: true, default: '0', comment: '' },
      ],
    },
  ]);
  const schemaResponses = api.override!;
  const note = 'Membership records\nFor all offices';
  api.override = async (path, request) => {
    if (path === '/gql/exec') {
      const { gql } = request.postDataJSON();
      if (gql === `SHOW CREATE GRAPH TYPE \`${name}\``) {
        return table([
          {
            create_graph_type_statement:
              `CREATE GRAPH TYPE ${name} AS { NODE Person ({id STRING PRIMARY KEY, amount DECIMAL(12, 0) DEFAULT 0}), NODE Company ({id STRING PRIMARY KEY}), EDGE WorksAt (Person)-[{}]->(Company) } COMMENT "` +
              escapeStringLiteral(note) +
              '"',
          },
        ]);
      }
    }
    return schemaResponses(path, request);
  };
  await page.goto(graphTypes + '/view/' + name);
  const breadcrumb = page.locator('.MuiBreadcrumbs-root').getByText(name, { exact: true });
  await expect(breadcrumb).toBeVisible();
  expect(await breadcrumb.evaluate((el) => el.parentElement!.scrollWidth > el.parentElement!.clientWidth)).toBe(true);
  await expectTitleComment(page, name, note);
  await openTypeOnCanvas(page, 'node');
  await expect(page.getByRole('textbox', { name: 'Comment', exact: true })).toHaveCount(0);
  await expect(page.getByRole('note', { name: 'Comment for id' })).toContainText('Member ID');
  await expect(page.getByText('DECIMAL(12, 0)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More settings: amount' }).click();
  await expect(page.getByText('0', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await schemaCanvas(page)
    .locator('.react-flow__pane')
    .click({ position: { x: 105, y: 120 } });
  await openTypeOnCanvas(page, 'edge');
  await expect(page.getByRole('textbox', { name: 'Comment', exact: true })).toHaveCount(0);
  await expect(page.getByText('No properties', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Node Type', exact: true }).click();
  const person = page.getByRole('row').filter({ hasText: 'Person' });
  await expect(person.getByRole('cell').last()).toBeEmpty();
  await person.getByRole('button', { name: 'Expand', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Member ID', exact: true })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'amount' }).last().getByRole('cell').last()).toBeEmpty();
});

test('keeps the comment fields hidden on an older database', async ({ page, api }) => {
  api.coreVersion = '5.3.9, Build Time: test';
  await page.goto(graphTypes + '/create');
  await expect(page.getByRole('textbox', { name: 'Graph Type Name' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Comment', exact: true })).toHaveCount(0);
});

test('probes Graphd once when the login version is unreadable', async ({ page, api }) => {
  api.coreVersion = 'Unknown';
  let probes = 0;
  api.override = async (path, request) => {
    if (path === '/gql/exec' && request.postDataJSON().gql === 'SHOW VERSION') {
      probes++;
      return table([{ version: '5.4.0, Build Time: test' }]);
    }
    return undefined;
  };
  await page.goto(graphTypes + '/create');
  await expect(page.getByRole('button', { name: 'Comment', exact: true })).toBeVisible();
  expect(probes).toBe(1);
});
