import { afterEach, describe, expect, it, vi } from 'vitest';
import { observable, runInAction } from 'mobx';

import SchemaStore from './SchemaController';

describe('SchemaStore session reaction', () => {
  let store: SchemaStore;

  afterEach(() => {
    store.destroy();
  });

  it.each([false, true])('keeps standalone metadata in sync (host callback returns undefined: %s)', async (attach) => {
    store = new SchemaStore({ execute: vi.fn().mockResolvedValue({ code: 0 }) });
    if (attach) store.attach({ getCurrentSchemaPath: () => undefined });
    store.updateCurrentSchame({ path: '/first' });
    const first = { name: 'first', path: '/first', owner: 'first-owner' };
    const second = { name: 'second', path: '/second', owner: 'second-owner' };
    store.updateSchemas([first, second]);
    expect(store.currentSchema.owner).toBe('first-owner');

    store.updateSchemas([{ ...first, owner: 'updated-owner' }, second]);
    expect(store.currentSchema.owner).toBe('updated-owner');

    await store.switchSchema('/second');
    expect(store.currentSchema.path).toBe('/second');
    store.updateSchemas([first, { ...second, owner: 'updated-second-owner' }]);
    expect(store.currentSchema.owner).toBe('updated-second-owner');

    store.reset();
    store.updateCurrentSchame({ path: '/first' });
    store.updateSchemas([first]);
    store.updateSchemas([{ ...first, owner: 'owner-after-reset' }]);
    expect(store.currentSchema.owner).toBe('owner-after-reset');
  });

  it('follows the current host after reattachment and continues refreshing metadata', () => {
    store = new SchemaStore({ execute: vi.fn() });
    const firstHost = observable({ path: '/first' });
    const secondHost = observable({ path: '/first' });
    const first = { name: 'first', path: '/first', owner: 'first-owner' };
    const second = { name: 'second', path: '/second', owner: 'second-owner' };
    store.attach({ getCurrentSchemaPath: () => firstHost.path });
    store.updateSchemas([first, second]);
    expect(store.currentSchema.path).toBe('/first');

    store.attach({ getCurrentSchemaPath: () => secondHost.path });
    runInAction(() => {
      firstHost.path = '/second';
    });
    expect(store.currentSchema.path).toBe('/first');
    runInAction(() => {
      secondHost.path = '/second';
    });
    expect(store.currentSchema.path).toBe('/second');
    expect(store.currentSchema.owner).toBe('second-owner');

    store.updateSchemas([first, { ...second, owner: 'updated-owner' }]);
    expect(store.currentSchema.owner).toBe('updated-owner');
  });

  it('reads the selected schema from the host callback', () => {
    store = new SchemaStore({ execute: vi.fn() });
    store.attach({
      getCurrentSchemaPath: () => '/schema/demo',
    });

    expect(store.currentSchemaPath).toBe('/schema/demo');
  });

  it('keeps a single reaction after reset is called twice', () => {
    store = new SchemaStore({ execute: vi.fn() });
    store.attach({
      getCurrentSchemaPath: () => '/s',
    });
    const updateCurrentSchame = store.updateCurrentSchame;
    let calls = 0;
    store.updateCurrentSchame = (schema) => {
      calls += 1;
      updateCurrentSchame(schema);
    };

    runInAction(() => {
      store.schemas.replace([{ name: 's', path: '/s', owner: 'root' }]);
    });
    expect(calls).toBe(1);

    store.reset();
    store.reset();
    expect(store.reactionDisposer).toBeTypeOf('function');
    expect(store.schemas).toHaveLength(0);

    calls = 0;
    runInAction(() => {
      store.schemas.replace([{ name: 's', path: '/s', owner: 'root' }]);
    });
    expect(calls).toBe(1);
  });
});

describe('catalog request isolation', () => {
  it('loads comments in each visible list query and discards the DDL after parsing', async () => {
    const execute = vi.fn().mockImplementation(async (gql: string) => {
      if (gql === 'SHOW VERSION') return { code: 0, data: { tables: [{ version: '5.4.0' }] } };
      if (gql.includes('show_create_graph_type(graph_type)'))
        return {
          code: 0,
          data: {
            tables: [
              {
                graph_type: 'a',
                create_graph_type_statement:
                  'CREATE GRAPH TYPE a AS { NODE n ({id INT64}) COMMENT "nested" } COMMENT "Type"',
              },
              {
                graph_type: 'b',
                comment: '',
                create_graph_type_statement: 'CREATE GRAPH TYPE b AS {} COMMENT "stale"',
              },
              { graph_type: 'c', create_graph_type_statement: 'CREATE GRAPH TYPE c AS {' },
            ],
          },
        };
      if (gql.includes('show_create_graph(name)'))
        return {
          code: 0,
          data: {
            tables: [
              { name: 'a', index_cnt: 3, create_graph_statement: 'CREATE GRAPH a TYPED a COMMENT "Graph"' },
              { name: 'b', index_cnt: 0, create_graph_statement: 'CREATE GRAPH b TYPED b' },
              { name: 'c', index_cnt: 0, create_graph_statement: null },
            ],
          },
        };
      return { code: 0, data: { tables: [] } };
    });
    const store = new SchemaStore({ execute });
    const releaseTypes = store.observeCardList('graph-types');
    const releaseGraphs = store.observeCardList('graphs');
    try {
      await Promise.all([store.updateGraphTypesBySchema(), store.updateGraphsBySchema()]);
      expect(store.currentSchema.graphTypes.map((row) => row.comment)).toEqual(['Type', '', undefined]);
      expect(store.currentSchema.graphs.map((row) => row.comment)).toEqual(['Graph', '', undefined]);
      expect(store.currentSchema.graphTypes[0]).not.toHaveProperty('create_graph_type_statement');
      expect(store.currentSchema.graphs[0]).not.toHaveProperty('create_graph_statement');
      expect(store.currentSchema.graphs[0].index_cnt).toBe(3);
      expect(await store.getGraphTypeComment('a')).toBe('Type');
      expect(await store.getGraphComment('b')).toBe('');
      expect(execute).toHaveBeenCalledTimes(3);
      releaseGraphs();
      releaseTypes();
      await Promise.all([store.updateGraphTypesBySchema(), store.updateGraphsBySchema()]);
      expect(execute.mock.calls.slice(3).map(([query]) => query)).toEqual([
        'SHOW GRAPH TYPES',
        expect.stringMatching(/^call show_graphs\(\)(?!.*show_create)/),
      ]);
    } finally {
      store.destroy();
    }
  });

  it('keeps the catalog available when the batch DDL procedure is denied', async () => {
    const execute = vi
      .fn()
      .mockResolvedValueOnce({ code: 1, message: 'denied' })
      .mockResolvedValueOnce({ code: 0, data: { tables: [{ graph_type: 'books' }] } })
      .mockResolvedValueOnce({
        code: 0,
        data: { tables: [{ create_graph_type_statement: 'CREATE GRAPH TYPE books AS {} COMMENT "Books"' }] },
      });
    const store = new SchemaStore({ execute });
    store.commentSupport = 'supported';
    const release = store.observeCardList('graph-types');
    try {
      await store.updateGraphTypesBySchema();
      expect(execute.mock.calls[0][1].errTip).toBe(false);
      expect(execute.mock.calls[1][0]).toBe('SHOW GRAPH TYPES');
      expect(store.currentSchema.graphTypes[0].comment).toBeUndefined();
      expect(await store.getGraphTypeComment('books')).toBe('Books');
      expect(execute).toHaveBeenCalledTimes(3);
    } finally {
      release();
      store.destroy();
    }
  });

  it('does not let a pending sidebar refresh erase a newer card comment', async () => {
    let resolve!: (value: object) => void;
    const execute = vi
      .fn()
      .mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        })
      )
      .mockResolvedValue({ code: 0, data: { tables: [{ name: 'book', comment: 'Fresh' }] } });
    const store = new SchemaStore({ execute });
    store.commentSupport = 'supported';
    const sidebar = store.updateGraphsBySchema();
    const release = store.observeCardList('graphs');
    try {
      await store.updateGraphsBySchema();
      resolve({ code: 0, data: { tables: [{ name: 'book' }] } });
      await sidebar;
      expect(store.currentSchema.graphs[0].comment).toBe('Fresh');
    } finally {
      release();
      store.destroy();
    }
  });

  it('keeps comments returned by graph and graph type lists without fetching DDL', async () => {
    const graph = {
      name: 'people',
      graph_type: 'person',
      schema: '/one',
      owner: '',
      index_cnt: 0,
      comment: 'Graph notes',
    };
    const graphType = { graph_type: 'person', schema: '/one', owner: '', comment: '' };
    const execute = vi.fn().mockImplementation(async (gql: string) => ({
      code: 0,
      data: { tables: gql === 'SHOW GRAPH TYPES' ? [graphType] : [graph] },
    }));
    const store = new SchemaStore({ execute });
    store.commentSupport = 'supported';
    try {
      await Promise.all([store.updateGraphTypesBySchema(), store.updateGraphsBySchema()]);
      expect(store.currentSchema.graphs[0]).toMatchObject({ graph: 'people', comment: 'Graph notes', index_cnt: 0 });
      expect(await store.getGraphComment('people')).toBe('Graph notes');
      expect(await store.getGraphTypeComment('person')).toBe('');
      expect(execute).toHaveBeenCalledTimes(2);
    } finally {
      store.destroy();
    }
  });

  it('caches missing comments after an on-demand read, including confirmed empty comments', async () => {
    const execute = vi.fn().mockImplementation(async (gql: string) => ({
      code: 0,
      data: {
        tables:
          gql === 'SHOW CREATE GRAPH TYPE `person`'
            ? [{ create_graph_type_statement: 'CREATE GRAPH TYPE person AS {} COMMENT "Type notes"' }]
            : [{ create_graph_statement: 'CREATE GRAPH people :: person' }],
      },
    }));
    const store = new SchemaStore({ execute });
    store.updateCurrentSchame({
      graphTypes: [{ graph_type: 'person', schema: '/one', owner: '', entities: [] }],
      graphs: [{ graph: 'people', graph_type: 'person', schema: '/one', owner: '', index_cnt: 0 }],
    });
    try {
      await Promise.all([store.getGraphTypeComment('person'), store.getGraphComment('people')]);
      expect(store.currentSchema.graphTypes[0].comment).toBe('Type notes');
      expect(store.currentSchema.graphs[0].comment).toBe('');
      expect(await store.getGraphTypeComment('person')).toBe('Type notes');
      expect(await store.getGraphComment('people')).toBe('');
      expect(execute).toHaveBeenCalledTimes(2);
      await store.alterGraphComment('people', 'Saved notes');
      expect(store.currentSchema.graphs[0].comment).toBe('Saved notes');
      expect(await store.getGraphComment('people')).toBe('Saved notes');
      expect(execute).toHaveBeenCalledTimes(3);
    } finally {
      store.destroy();
    }
  });

  it('reuses the login version for both supported and older connections without querying Graphd', async () => {
    const execute = vi.fn();
    const store = new SchemaStore({ execute });
    let version = 'v5.4.0, Build Time: Jan 1';
    store.attach({ getCurrentSchemaPath: () => undefined, getCoreVersion: () => version });
    try {
      expect(await store.loadCommentSupport()).toBe('supported');
      store.updateCurrentSchame({ path: '/two' });
      expect(await store.loadCommentSupport()).toBe('supported');
      store.reset();
      version = '5.3.9';
      expect(await store.loadCommentSupport()).toBe('unsupported');
      expect(execute).not.toHaveBeenCalled();
    } finally {
      store.destroy();
    }
  });

  it('shares a version probe across reads and schema switches, then rechecks after reconnecting', async () => {
    const execute = vi.fn().mockResolvedValue({ code: 0, data: { tables: [{ version: '5.4.0, Build Time: Jan 1' }] } });
    const store = new SchemaStore({ execute });
    try {
      await expect(Promise.all([store.loadCommentSupport(), store.loadCommentSupport()])).resolves.toEqual([
        'supported',
        'supported',
      ]);
      store.updateCurrentSchame({ path: '/two' });
      expect(await store.loadCommentSupport()).toBe('supported');
      expect(execute).toHaveBeenCalledTimes(1);
      store.reset();
      execute
        .mockResolvedValueOnce({ code: 1 })
        .mockResolvedValueOnce({ code: 0, data: { tables: [{ version: '5.3.9' }] } });
      expect(await store.loadCommentSupport()).toBe('unavailable');
      expect(await store.loadCommentSupport()).toBe('unsupported');
      expect(execute).toHaveBeenCalledTimes(3);
    } finally {
      store.destroy();
    }
  });

  it('shares on-demand graph metadata and expires the read when a comment is written', async () => {
    let finishRead!: (value: object) => void;
    const execute = vi.fn().mockResolvedValue({ code: 0 });
    execute.mockReturnValueOnce(new Promise((resolve) => (finishRead = resolve)));
    const store = new SchemaStore({ execute });
    store.updateCurrentSchame({
      graphs: [{ graph: 'people', graph_type: 't', schema: '/one', owner: '', index_cnt: 0 }],
    });
    try {
      const reads = [store.getGraphComment('people'), store.getGraphComment('people')];
      const results = Promise.allSettled(reads);
      expect(execute).toHaveBeenCalledTimes(1);
      await store.alterGraphComment('people', '');
      expect(execute.mock.calls[1][0]).toBe('ALTER GRAPH `people` COMMENT ""');
      finishRead({ code: 0, data: { tables: [{ create_graph_statement: 'CREATE GRAPH people :: t COMMENT "old"' }] } });
      for (const result of await results) {
        expect(result).toMatchObject({ status: 'rejected', reason: { name: 'AbortError' } });
      }
      expect(await store.getGraphComment('people')).toBe('');
      expect(store.currentSchema.graphs[0].comment).toBe('');
      await store.createGraph('team', 'org', '  项目 "A"\\Docs\n主管');
      expect(execute.mock.calls[2][0]).toBe('CREATE GRAPH `team` :: `org` COMMENT "  项目 \\"A\\"\\\\Docs\\n主管"');
    } finally {
      store.destroy();
    }
  });

  it('saves graph type comments independently, expires pending DDL and caches only successful writes', async () => {
    let finishRead!: (value: object) => void;
    const execute = vi.fn().mockResolvedValue({ code: 0 });
    execute.mockReturnValueOnce(new Promise((resolve) => (finishRead = resolve)));
    const store = new SchemaStore({ execute });
    store.updateCurrentSchame({
      graphTypes: [{ graph_type: 'people', schema: '/one', owner: '', entities: [] }],
      graphs: [{ graph: 'people', graph_type: 'people', schema: '/one', owner: '', index_cnt: 0, comment: 'Graph' }],
    });
    try {
      const pending = store.getGraphTypeComment('people');
      const note = '  "People"\\Docs\n成员';
      await store.alterGraphTypeComment('people', note);
      expect(execute.mock.calls[1][0]).toBe('ALTER GRAPH TYPE `people` COMMENT "  \\"People\\"\\\\Docs\\n成员"');
      finishRead({ code: 0, data: { tables: [{ create_graph_type_statement: 'CREATE GRAPH TYPE people AS {}' }] } });
      await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
      expect(await store.getGraphTypeComment('people')).toBe(note);
      execute.mockResolvedValueOnce({ code: 1, message: 'Denied' });
      await store.alterGraphTypeComment('people', '');
      expect(await store.getGraphTypeComment('people')).toBe(note);
      await store.alterGraphTypeComment('people', '');
      expect(execute.mock.calls[3][0]).toBe('ALTER GRAPH TYPE `people` COMMENT ""');
      expect(await store.getGraphTypeComment('people')).toBe('');
      expect(await store.getGraphComment('people')).toBe('Graph');
      expect(execute).toHaveBeenCalledTimes(4);
    } finally {
      store.destroy();
    }
  });

  it('keeps temporary graph comments read-only and rejects late reads from a previous schema', async () => {
    let finishRead!: (value: object) => void;
    const execute = vi.fn().mockReturnValueOnce(new Promise((resolve) => (finishRead = resolve)));
    const store = new SchemaStore({ execute });
    try {
      store.updateCurrentSchame({ path: '/one' });
      const first = store.getGraphComment('#sample').catch((error: Error) => error.name);
      expect(execute.mock.calls[0][0]).toBe('SHOW CREATE GRAPH #sample');
      await expect(store.alterGraphComment('#sample', 'new')).rejects.toThrow('read-only');
      expect(execute).toHaveBeenCalledOnce();
      store.updateCurrentSchame({ path: '/two' });
      finishRead({
        code: 0,
        data: { tables: [{ create_graph_statement: 'CREATE TEMPORARY GRAPH #sample TYPED {}' }] },
      });
      expect(await first).toBe('AbortError');
    } finally {
      store.destroy();
    }
  });

  it.each(['success', 'failure'])('ignores a late graph-list %s from before creation', async (outcome) => {
    let finish!: (value: unknown) => void;
    let fail!: (error: Error) => void;
    const oldGraph = { graph: 'old', graph_type: 'type', owner: '', schema: '/one', index_cnt: 0 };
    const newGraph = { ...oldGraph, graph: 'new' };
    const execute = vi.fn().mockResolvedValue({ code: 0, data: { tables: [oldGraph, newGraph] } });
    execute.mockReturnValueOnce(
      new Promise((resolve, reject) => {
        finish = resolve;
        fail = reject;
      })
    );
    const store = new SchemaStore({ execute });
    store.updateCurrentSchame({ path: '/one' });
    try {
      const stale = store.updateGraphsBySchema().catch((error: Error) => error.name);
      await store.createGraph('new', 'type');
      const fresh = store.updateGraphsBySchema();
      expect(execute.mock.calls.filter(([gql]) => gql.startsWith('call show_graphs()'))).toHaveLength(2);
      await fresh;
      expect(store.currentSchema.graphs.map(({ graph }) => graph)).toEqual(['old', 'new']);
      if (outcome === 'success') finish({ code: 0, data: { tables: [oldGraph] } });
      else fail(new Error('Old request failed'));
      await expect(stale).resolves.toBe('AbortError');
      expect(store.currentSchema.graphs.map(({ graph }) => graph)).toEqual(['old', 'new']);
    } finally {
      store.destroy();
    }
  });

  it('keeps current-schema discovery active when creating another schema', async () => {
    let finish!: (value: unknown) => void;
    const execute = vi.fn().mockResolvedValue({ code: 0 });
    execute.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const store = new SchemaStore({ execute });
    try {
      const discovery = store.refreshCurrentSchema();
      await store.createSchema('/new');
      finish({ code: 0, data: { tables: [{ name: 'one', path: '/one', owner: '' }] } });
      await discovery;
      expect(store.currentSchema.path).toBe('/one');
    } finally {
      store.destroy();
    }
  });

  it('does not commit a pre-write list while its response handlers are completing', async () => {
    let finish!: (value: unknown) => void;
    const execute = vi.fn().mockResolvedValue({ code: 0 });
    execute.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const store = new SchemaStore({ execute });
    try {
      const pending = store.updateGraphsBySchema().catch(() => {});
      finish({ code: 0, data: { tables: [{ graph: 'old' }] } });
      await store.createGraph('new', 'type');
      await pending;
      expect(store.currentSchema.graphs).toEqual([]);
    } finally {
      store.destroy();
    }
  });

  it.each(['createSchema', 'dropSchema'] as const)(
    'refreshes schemas after %s without reusing pre-write data',
    async (operation) => {
      let finish!: (value: unknown) => void;
      const schemas = [{ name: 'new', path: '/new', owner: '' }];
      const execute = vi.fn().mockResolvedValue({ code: 0, data: { tables: schemas } });
      execute.mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      const store = new SchemaStore({ execute });
      try {
        const stale = store.getSchemas().catch((error: Error) => error.name);
        await store[operation]('/new');
        const fresh = store.getSchemas();
        expect(execute.mock.calls.filter(([gql]) => gql === 'SHOW SCHEMAS')).toHaveLength(2);
        await fresh;
        finish({ code: 0, data: { tables: [{ name: 'old', path: '/old', owner: '' }] } });
        await expect(stale).resolves.toBe('AbortError');
        expect(store.schemas.map(({ path }) => path)).toEqual(['/new']);
      } finally {
        store.destroy();
      }
    }
  );

  it('retains request sharing when a catalog mutation fails', async () => {
    let finish!: (value: unknown) => void;
    const execute = vi.fn().mockResolvedValue({ code: 1, message: 'creation failed' });
    execute.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    const store = new SchemaStore({ execute });
    try {
      const original = store.updateGraphsBySchema();
      await store.createGraph('new', 'type');
      const shared = store.updateGraphsBySchema();
      expect(execute.mock.calls.filter(([gql]) => gql.startsWith('call show_graphs()'))).toHaveLength(1);
      finish({ code: 0, data: { tables: [] } });
      await Promise.all([original, shared]);
    } finally {
      store.destroy();
    }
  });

  it('ignores graph lists that resolve after a schema change', async () => {
    let complete!: (value: unknown) => void;
    const execute = vi.fn().mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      })
    );
    const store = new SchemaStore({ execute });
    store.updateCurrentSchame({ path: '/first' });
    const pending = store.updateGraphTypesBySchema();
    const signal = execute.mock.calls[0][1].signal as AbortSignal;
    store.updateCurrentSchame({ path: '/second' });
    complete({ code: 0, data: { tables: [{ graph_type: 'old' }] } });
    await pending;
    expect(signal.aborted).toBe(true);
    expect(store.currentSchema.path).toBe('/second');
    expect(store.currentSchema.graphTypes).toEqual([]);
    store.destroy();
  });

  it('ignores late schema discovery after logout without clearing another instance', async () => {
    let complete!: (value: unknown) => void;
    const first = new SchemaStore({
      execute: vi.fn().mockReturnValue(
        new Promise((resolve) => {
          complete = resolve;
        })
      ),
    });
    const second = new SchemaStore({ execute: vi.fn() });
    second.updateSchemas([{ name: 'second', path: '/second', owner: 'user' }]);
    const pending = first.getSchemas();
    first.reset();
    complete({ code: 0, data: { tables: [{ name: 'first', path: '/first', owner: 'user' }] } });
    await pending;
    expect(first.schemas).toHaveLength(0);
    expect(second.schemas).toHaveLength(1);
    first.destroy();
    second.destroy();
  });
});

describe('schema switch ordering', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    return { promise, resolve, reject };
  }
  const success = { code: 0, message: '' };

  it.each([false, true])('serializes session changes (host service: %s)', async (useHostService) => {
    const firstResponse = deferred<typeof success>();
    const secondResponse = deferred<typeof success>();
    let serverSchema = '/initial';
    const switchSession = vi.fn((path: string) => {
      const response = path === '/first' ? firstResponse : secondResponse;
      return response.promise.then((result) => {
        serverSchema = path;
        return result;
      });
    });
    const store = new SchemaStore({
      execute: vi.fn((gql: string) => switchSession(gql.includes('/first') ? '/first' : '/second')),
      ...(useHostService ? { switchSchema: switchSession } : {}),
    });
    store.updateCurrentSchame({ path: '/initial' });
    try {
      const first = store.switchSchema('/first');
      const second = store.switchSchema('/second');
      expect(store.switchingSchema).toBe(true);
      await vi.waitFor(() => expect(switchSession).toHaveBeenCalledTimes(1));
      firstResponse.resolve(success);
      await first;
      expect(store.currentSchema.path).toBe(serverSchema);
      expect(store.switchingSchema).toBe(true);
      await vi.waitFor(() => expect(switchSession).toHaveBeenCalledTimes(2));
      secondResponse.resolve(success);
      await second;
      expect(serverSchema).toBe('/second');
      expect(store.currentSchema.path).toBe(serverSchema);
      expect(store.switchingSchema).toBe(false);
    } finally {
      store.destroy();
    }
  });

  it.each(['reject', 'error response'])('continues the queue after an earlier %s', async (failure) => {
    const firstResponse = deferred<typeof success>();
    const switchSchema = vi.fn().mockReturnValueOnce(firstResponse.promise).mockResolvedValue(success);
    const store = new SchemaStore({ execute: vi.fn(), switchSchema });
    store.updateCurrentSchame({ path: '/initial' });
    try {
      const first = store.switchSchema('/first');
      const firstResult = first.catch((error) => error);
      const second = store.switchSchema('/second');
      if (failure === 'reject') firstResponse.reject(new Error('transport failure'));
      else firstResponse.resolve({ code: 1, message: 'switch failed' });
      await firstResult;
      await second;
      expect(store.currentSchema.path).toBe('/second');
      expect(store.switchingSchema).toBe(false);
    } finally {
      store.destroy();
    }
  });

  it('cancels queued switches on reset without clearing a new session request', async () => {
    const oldResponse = deferred<typeof success>();
    const newResponse = deferred<typeof success>();
    const switchSchema = vi.fn().mockReturnValueOnce(oldResponse.promise).mockReturnValueOnce(newResponse.promise);
    const store = new SchemaStore({ execute: vi.fn(), switchSchema });
    try {
      const first = store.switchSchema('/old-first').catch((error: Error) => error.name);
      const second = store.switchSchema('/old-second').catch((error: Error) => error.name);
      await vi.waitFor(() => expect(switchSchema).toHaveBeenCalledOnce());
      store.reset();
      const next = store.switchSchema('/new-session');
      await vi.waitFor(() => expect(switchSchema).toHaveBeenCalledTimes(2));
      oldResponse.resolve(success);
      expect(await first).toBe('AbortError');
      expect(await second).toBe('AbortError');
      expect(switchSchema.mock.calls.map(([path]) => path)).toEqual(['/old-first', '/new-session']);
      expect(store.switchingSchema).toBe(true);
      newResponse.resolve(success);
      await next;
      expect(store.currentSchema.path).toBe('/new-session');
      expect(store.switchingSchema).toBe(false);
    } finally {
      store.destroy();
    }
  });

  it('accepts a host service that synchronizes the schema before returning', async () => {
    const store = new SchemaStore({
      execute: vi.fn(),
      switchSchema: async (path) => {
        store.updateCurrentSchame({ path });
        return success;
      },
    });
    try {
      await expect(store.switchSchema('/host-schema')).resolves.toEqual(success);
      expect(store.currentSchema.path).toBe('/host-schema');
    } finally {
      store.destroy();
    }
  });
});
