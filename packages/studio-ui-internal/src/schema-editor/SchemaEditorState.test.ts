import { afterEach, describe, expect, it, vi } from 'vitest';
import { INodeTypeItem, IEdgeTypeItem, IProperty } from '../schema/types';
import { VisualEditorType } from '../shared/constants';
import SchemaEditorState from './SchemaEditorState';
import SchemaController from '../schema/SchemaController';
import { generateAlterGraphTypeSteps } from './Builder/VisualBuilder/util';

const states: SchemaEditorState[] = [];
const state = () => {
  const execute = vi.fn();
  const read = vi.fn(async () => null);
  const store = new SchemaEditorState({ execute, layouts: { read, write: async () => true } });
  states.push(store);
  return { store, execute, read };
};
afterEach(() => {
  states.splice(0).forEach((store) => store.disposeReaction());
});

describe('schema editor instances and asynchronous loads', () => {
  it('keeps confirmed empty comments across partial saves without overwriting later edits or unknown metadata', () => {
    const { store } = state();
    const original = new INodeTypeItem({
      name: 'Person',
      properties: [new IProperty({ name: 'id', isPrimaryKey: true })],
    });
    const node = new INodeTypeItem(original);
    node.properties.push(new IProperty({ name: 'notes' }));
    const edge = new IEdgeTypeItem({
      name: 'Knows',
      srcNode: node,
      dstNode: node,
      properties: [new IProperty({ name: 'since' }), new IProperty({ name: 'memo', comment: 'saved' })],
    });
    store.originalNodeTypeList = [original];
    store.updateNodeTypeList([node]);
    store.updateEdgeTypeList([edge]);
    const plan = () =>
      generateAlterGraphTypeSteps(
        { graphTypeName: 'people', nodeTypeList: store.originalNodeTypeList, edgeTypeList: store.originalEdgeTypeList },
        { graphTypeName: 'renamed', nodeTypeList: [node], edgeTypeList: [edge] },
        { requirePropertyComments: true }
      );
    const [added, rename] = plan();
    expect(added.gql).toContain('ADD EDGE');
    edge.properties[1].comment = '';
    store.acceptSavedGraphType(added.saved);
    expect(node.properties[0].comment).toBeUndefined();
    expect(node.properties[1].comment).toBe('');
    expect(edge.comment).toBe('');
    expect(edge.properties.map((p) => p.comment)).toEqual(['', '']);
    const [cleared] = plan();
    expect(cleared.gql).toContain('MODIFY PROPERTIES {`memo` STRING COMMENT ""}');
    node.properties[1].comment = 'pending';
    store.acceptSavedGraphType(cleared.saved);
    expect(store.originalNodeTypeList[0].properties[1].comment).toBe('');
    expect(node.properties[1].comment).toBe('pending');
    edge.properties[0].nullable = false;
    const [modified, remaining] = plan();
    expect(modified.gql).toContain('`notes` STRING COMMENT "pending"');
    expect(modified.gql).toContain('`since` STRING NOT NULL');
    expect(remaining.gql).toBe(rename.gql);
  });

  it('merges structured comments with one DDL fallback and retries without replacing the draft', async () => {
    const execute = vi.fn();
    let available = false;
    execute.mockImplementation(async (gql: string) => {
      if (gql === 'SHOW VERSION') return { code: 0, data: { tables: [{ version: '5.4.0' }] } };
      if (gql.startsWith('CALL describe_graph_type')) {
        return { code: 0, data: { tables: [{ type_name: 'Person', entity_type: 'Node', labels: [] }] } };
      }
      if (gql.includes('CALL describe_node_type')) {
        return {
          code: 0,
          data: {
            tables: [
              {
                type_name: 'Person',
                property_name: 'id',
                data_type: 'INT64',
                primary_key: 'Y',
                comment: 'From DESCRIBE',
              },
              { type_name: 'Person', property_name: 'name', data_type: 'STRING', default: 'NULL', nullable: true },
            ],
          },
        };
      }
      if (gql.startsWith('SHOW CREATE GRAPH TYPE')) {
        if (!available) return { code: 1, message: 'Read unavailable' };
        return {
          code: 0,
          data: {
            tables: [
              {
                create_graph_type_statement:
                  'CREATE GRAPH TYPE people AS {NODE Person ({id INT64 NOT NULL, name STRING DEFAULT NULL COMMENT "Name", PRIMARY KEY(id)}) COMMENT "Node"} COMMENT "Model"',
              },
            ],
          },
        };
      }
      return { code: 0, data: { tables: [] } };
    });
    const catalog = new SchemaController({ execute });
    const store = new SchemaEditorState({ execute }, catalog);
    states.push(store);
    try {
      await store.transformGraphTypeToEditorFromDDL('people');
      expect(store.commentReadError).toBe('Read unavailable');
      const node = store.nodeTypeList[0];
      expect(node.properties.map((property) => property.comment)).toEqual(['From DESCRIBE', undefined]);
      const draft = new INodeTypeItem(node);
      draft.labels.push('Reviewer');
      draft.properties[0].comment = 'Draft edit';
      store.commitNodeChanges(node.id, draft);

      available = true;
      await store.loadGraphTypeComments();
      expect(store.commentReadError).toBeUndefined();
      expect(store.originalComment).toBe('Model');
      expect(node.comment).toBe('Node');
      expect(node.labels).toContain('Reviewer');
      expect(node.properties.map((property) => property.comment)).toEqual(['Draft edit', 'Name']);
      expect(store.originalNodeTypeList[0].properties.map((property) => property.comment)).toEqual([
        'From DESCRIBE',
        'Name',
      ]);
      expect(store.originalPropertyDefinitions.get(node.properties[1].id)?.definition).toBe('STRING');
      expect(execute.mock.calls.filter(([gql]) => gql.startsWith('SHOW CREATE GRAPH TYPE'))).toHaveLength(2);
    } finally {
      catalog.destroy();
    }
  });

  it.each([undefined, '模型注释'])('restores sketch annotations and supports older sketches (%s)', async (comment) => {
    const doc = {
      comment,
      nodes: [{ name: 'Person', comment, properties: [{ name: 'id', comment }] }],
      edges: [{ name: 'Knows', srcNode: { name: 'Person' }, dstNode: { name: 'Person' }, comment, properties: [] }],
    };
    const read = vi
      .fn()
      .mockResolvedValue({ code: 0, data: { item: { name: 'people', schema: JSON.stringify(doc) } } });
    const store = new SchemaEditorState({
      execute: vi.fn(),
      sketches: { read, list: vi.fn(), create: vi.fn(), delete: vi.fn() },
    });
    states.push(store);
    await store.transformGrapTypeBySketch(1);
    expect(store.comment).toBe(comment ?? '');
    expect(store.nodeTypeList[0].properties[0].comment).toBe(comment);
    expect(store.edgeTypeList[0].comment).toBe(comment);
    expect(store.edgeTypeList[0].srcNode).toBe(store.nodeTypeList[0]);
  });

  it('selects and cancels a node draft without committing, then applies an explicit commit', () => {
    const { store } = state();
    const node = new INodeTypeItem({ name: 'Person', properties: [new IProperty({ name: 'name' })] });
    store.updateNodeTypeList([node]);
    const draft = new INodeTypeItem({ id: node.id, name: 'Renamed', properties: node.properties });
    store.selectItem({ type: VisualEditorType.Tag, value: draft });
    expect(node.name).toBe('Person');
    store.selectItem();
    expect(node.name).toBe('Person');

    const propertyId = node.properties[0].id;
    store.commitNodeChanges(node.id, draft);
    expect(node.name).toBe('Renamed');
    expect(node.properties[0].id).toBe(propertyId);
  });

  it('keeps edge selection separate from persistence and retains the existing edge identity on commit', () => {
    const { store } = state();
    const node = new INodeTypeItem({ name: 'Person' });
    const edge = new IEdgeTypeItem({ name: 'Knows', srcNode: node, dstNode: node });
    store.updateEdgeTypeList([edge]);
    const draft = new IEdgeTypeItem({ id: edge.id, name: 'Follows', srcNode: node, dstNode: node });
    store.selectItem({ type: VisualEditorType.Edge, value: draft });
    store.selectItem();
    expect(edge.name).toBe('Knows');
    const id = edge.id;
    store.commitEdgeChanges(id, draft);
    expect(edge.name).toBe('Follows');
    expect(edge.id).toBe(id);
    expect(edge.srcNode).toBe(node);
  });

  it('keeps the legacy setter commit behavior without a background reaction', () => {
    const { store } = state();
    const node = new INodeTypeItem({ name: 'Person' });
    store.updateNodeTypeList([node]);
    const draft = new INodeTypeItem({ id: node.id, name: 'Renamed' });
    store.activeItem = { type: VisualEditorType.Tag, value: draft };
    expect(node.name).toBe('Person');
    store.selectItem();
    store.setActiveItem({ type: VisualEditorType.Tag, value: draft });
    expect(node.name).toBe('Renamed');
  });

  it('ignores a late response after disposal and aborts query requests', async () => {
    const { store, execute } = state();
    let complete!: (value: unknown) => void;
    execute.mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      })
    );
    const loaded = store.transformGraphTypeToEditorFromDDL('people');
    const signal = execute.mock.calls[0][1].signal as AbortSignal;
    store.disposeReaction();
    complete({ code: 1 });
    await loaded;
    expect(signal.aborted).toBe(true);
    expect(store.nodeTypeList).toHaveLength(0);
  });

  it('restores only the newest graph type and keeps another editor isolated', async () => {
    const first = state();
    const second = state();
    let resolveOld!: (value: [INodeTypeItem[], IEdgeTypeItem[]]) => void;
    first.store.transformGrapTypeByDDL = vi
      .fn()
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveOld = resolve;
        })
      )
      .mockResolvedValueOnce([[new INodeTypeItem({ name: 'New' })], []]);
    const pending = first.store.transformGraphTypeToEditorFromDDL('old');
    await first.store.transformGraphTypeToEditorFromDDL('new');
    resolveOld([[new INodeTypeItem({ name: 'Old' })], []]);
    await pending;
    expect(first.store.nodeTypeList.map((n) => n.name)).toEqual(['New']);
    expect(second.store.nodeTypeList).toHaveLength(0);
  });

  it('opens the schema when optional layout storage fails', async () => {
    const { store, read } = state();
    read.mockRejectedValueOnce(new Error('storage unavailable'));
    store.transformGrapTypeByDDL = vi.fn().mockResolvedValue([[new INodeTypeItem({ name: 'A' })], []]);
    await store.transformGraphTypeToEditorFromDDL('people');
    expect(store.nodeTypeList.map((n) => n.name)).toEqual(['A']);
    expect(store.savedLayout).toBeNull();
  });

  it.each(['DECIMAL', 'DECIMAL(12)', 'DECIMAL(256,128)'])('preserves %s metadata', async (data_type) => {
    const { store, execute } = state();
    store.updateGraphTypeName('payments');
    const node = new INodeTypeItem({ name: 'Payment' });
    const edge = new IEdgeTypeItem({ name: 'Pays', srcNode: node, dstNode: node });
    execute.mockResolvedValue({
      code: 0,
      data: {
        tables: [
          { type_name: 'Payment', property_name: 'amount', data_type, primary_key: 'Y', nullable: false },
          { type_name: 'Pays', property_name: 'amount', data_type, multi_edge_key: '', nullable: true },
        ],
      },
    });
    await store.updateNodeTypeItemProperty([node]);
    await store.updateEdgeTypeItemProperty([edge]);
    const expected = data_type === 'DECIMAL' ? [10, 0] : data_type === 'DECIMAL(12)' ? [12, 0] : [256, 128];
    for (const entity of [node, edge])
      expect([entity.properties[0].decimalPrecision, entity.properties[0].decimalScale]).toEqual(expected);
    expect(node.properties[0].isPrimaryKey).toBe(true);
    expect(edge.properties[0].nullable).toBe(true);
  });
});
