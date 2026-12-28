import { createRef, useEffect, useRef } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GQLResult } from '@nebula-contrib/studio-core/contracts';
import { JSONBig } from '@nebula-contrib/studio-core/graph';
import { StudioProvider, UiProvider } from './provider';
import { ExplainInfo, GraphResultView, RawResultView, TableResultView, type ExplainInfoProps } from './console';
import { ExplainInfo as StandaloneExplainInfo } from './explain';
import { SchemaList, GraphTypeList, GraphList, GraphInfo, SchemaTree, SchemaItemType } from './schema';
import { SchemaEditorWorkbench, SketchList } from './schema-editor';
import { SnapshotList } from './explorer';
import { GqlEditor, GqlViewer, type GqlEditorHandle } from './editor';
import type { GqlEditorProps } from '@nebula-contrib/studio-ui-internal/editor';
import type { QueryExecutor, StudioServices } from './services';

// Browser rendering engines are replaced; workbenches and their service/state lifecycles are real.
vi.mock('@antv/layout-gpu', () => ({ FruchtermanLayout: class {} }));
vi.mock('../../studio-ui-internal/src/editor/MonacoEditor', () => ({ default: () => null }));
vi.mock('../../studio-ui-internal/src/editor/GqlEditor', () => ({
  LazyMonacoEditor: ({ value }: { value: string }) => <pre>{value}</pre>,
  default: function Editor(props: GqlEditorProps) {
    const input = useRef<HTMLTextAreaElement>(null);
    useEffect(() => {
      props.onReady?.({ focus: () => input.current?.focus() } as never);
      return () => props.onReady?.(undefined);
    }, [props.onReady]);
    return (
      <textarea
        ref={input}
        aria-label="Query"
        value={props.value}
        readOnly={props.readOnly}
        onChange={(event) => props.onChange?.(event.target.value)}
      />
    );
  },
}));
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});
afterEach(async () => {
  cleanup();
  await act(async () => {});
  vi.unstubAllGlobals();
});

function fixture() {
  const execute = vi.fn<QueryExecutor>().mockResolvedValue({ code: 0, message: '', data: { tables: [] } });
  const list = vi.fn().mockResolvedValue({ code: 0, data: { items: [], total: 0, page: 1, pageSize: 10 } });
  const services: StudioServices = {
    schema: { execute: execute as QueryExecutor },
    schemaEditor: { execute: execute as QueryExecutor },
    explorer: {
      execute: execute as QueryExecutor,
      snapshots: { list, read: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    },
  };
  return { services, execute, list };
}

describe('Host-independent workbenches', () => {
  it('keeps the existing console export identical to the standalone execution plan', () => {
    expect(ExplainInfo).toBe(StandaloneExplainInfo);
  });

  it.each(['schemas', 'graph-types', 'graphs', 'graph', 'sketches', 'schema-editor', 'explorer'])(
    'mounts %s without a router or optional persistence services',
    async (kind) => {
      const { services, list } = fixture();
      const view = render(
        <StudioProvider scopeKey="session" schemaPath="/one" services={services} locale="en_US">
          {kind === 'schemas' ? (
            <SchemaList />
          ) : kind === 'graph-types' ? (
            <GraphTypeList onCreate={vi.fn()} />
          ) : kind === 'graphs' ? (
            <GraphList onCreate={vi.fn()} />
          ) : kind === 'graph' ? (
            <GraphInfo graphName="People" />
          ) : kind === 'sketches' ? (
            <SketchList />
          ) : kind === 'schema-editor' ? (
            <SchemaEditorWorkbench mode="create" />
          ) : (
            <SnapshotList />
          )}
        </StudioProvider>
      );
      if (kind === 'explorer') {
        await waitFor(() => expect(list).toHaveBeenCalled());
        expect(await screen.findByRole('button', { name: 'New Exploration' })).toBeTruthy();
      } else if (kind === 'graph-types') {
        expect(await screen.findByRole('button', { name: 'Create' })).toBeTruthy();
        expect(list).not.toHaveBeenCalled();
      } else {
        await waitFor(() => expect(view.container.querySelector('.MuiContainer-root')).not.toBeNull());
        expect(list).not.toHaveBeenCalled();
      }
    }
  );

  it('keeps a standalone list usable when initial schema metadata fails', async () => {
    const { services, execute } = fixture();
    execute.mockRejectedValueOnce(new Error('metadata unavailable'));
    render(
      <StudioProvider scopeKey="session" services={services} locale="en_US">
        <GraphTypeList onCreate={vi.fn()} />
      </StudioProvider>
    );
    expect(await screen.findByRole('button', { name: 'Create' })).toBeTruthy();
  });

  it('retains the Explorer instance when an unrelated adapter changes', async () => {
    const { services, list } = fixture();
    const renderHost = (value: StudioServices) => (
      <StudioProvider scopeKey="session" schemaPath="/one" services={value} locale="en_US">
        <SnapshotList />
      </StudioProvider>
    );
    const view = render(renderHost(services));
    await waitFor(() => expect(list).toHaveBeenCalledOnce());
    view.rerender(renderHost({ ...services, console: { execute: vi.fn(), query: vi.fn() } }));
    await act(async () => {});
    expect(list).toHaveBeenCalledOnce();
  });

  it('rebinds the Schema editor after a schema change cancels its previous services', async () => {
    const { services } = fixture();
    const editorExecute = vi.fn<QueryExecutor>().mockResolvedValue({ code: 0, message: '', data: { tables: [] } });
    services.schemaEditor = { execute: editorExecute as QueryExecutor };
    const host = (schemaPath: string) => (
      <StudioProvider scopeKey="session" schemaPath={schemaPath} services={services} locale="en_US">
        <SchemaEditorWorkbench mode="readonly" graphTypeName="People" />
      </StudioProvider>
    );
    const view = render(host('/one'));
    await waitFor(() => expect(editorExecute).toHaveBeenCalled());
    const count = editorExecute.mock.calls.length;
    view.rerender(host('/two'));
    await waitFor(() => expect(editorExecute.mock.calls.length).toBeGreaterThan(count));
    expect(editorExecute.mock.calls.at(-1)?.[1]?.signal?.aborted).toBe(false);
  });

  it('reports plain tree selection data with UiProvider alone', async () => {
    const selected = vi.fn();
    render(
      <UiProvider locale="en_US">
        <SchemaTree
          schema={{
            name: 'one',
            owner: '',
            path: '/one',
            graphs: [{ graph: 'People', graph_type: 'Person', owner: '', schema: '/one', index_cnt: 0 }],
            graphTypes: [],
          }}
          onItemSelected={selected}
          onLoadNode={vi.fn().mockResolvedValue(undefined)}
          selector={{
            schemas: [{ path: '/one', name: 'one', owner: '' }],
            collapsed: false,
            onSwitchSchema: vi.fn(),
            onCreateSchema: vi.fn(),
            onViewAllSchemas: vi.fn(),
          }}
        />
      </UiProvider>
    );
    fireEvent.click(await screen.findByText('People'));
    expect(selected).toHaveBeenCalledWith({
      key: expect.any(String),
      rawData: expect.objectContaining({ type: SchemaItemType.GraphDescItem }),
    });
    expect(Object.keys(selected.mock.calls[0][0]).sort()).toEqual(['key', 'rawData']);
  });

  it('shares a typed result across standalone views without applying the table filter to other views', async () => {
    interface Row {
      name: string;
      id: number;
    }
    const data: GQLResult<Row> = {
      headers: ['name', 'id'],
      tables: JSONBig.parse('[{"name":"Ada","id":9223372036854775807},{"name":"Lin","id":2}]'),
      latency: 0,
      duration: 0,
      summary: {
        buildTimeUs: 0,
        optimizeTimeUs: 0,
        serializeTimeUs: 0,
        totalServerTimeUs: 0,
        explainType: '',
        rowsCount: 2,
      },
    };
    const view = render(
      <UiProvider locale="en_US">
        <TableResultView data={data} searchValue="ada" />
        <RawResultView data={data} />
        <GraphResultView data={data} />
      </UiProvider>
    );
    expect(await screen.findByRole('cell', { name: '9223372036854775807' })).toBeTruthy();
    expect(screen.queryByRole('cell', { name: /Lin/ })).toBeNull();
    await waitFor(() => expect(view.container.querySelector('pre')?.textContent).toContain('9223372036854775807'));
    expect(view.container.querySelector('pre')?.textContent).toContain('Lin');
    expect(await screen.findByText('No data to display')).toBeTruthy();
  });

  it('displays a standalone plan and clears stale selections when a new plan reuses node IDs', async () => {
    const summary = {
      buildTimeUs: 0,
      optimizeTimeUs: 0,
      totalServerTimeUs: 1000,
      serializeTimeUs: 0,
      explainType: 'explain',
      rowsCount: 0,
      planInfo: {
        id: '1',
        name: 'NodeScan',
        details: 'Scan Person',
        columns: [],
        timeMs: 0,
        rows: 0,
        memoryKib: 0,
        blockedMs: 0,
        queuedMs: 0,
        consumeMs: 0,
        produceMs: 0,
        finishMs: 0,
        batches: 0,
        concurrency: 1,
        otherStatsJson: '',
        children: [],
      },
    } satisfies ExplainInfoProps['summary'];
    const host = (value: ExplainInfoProps['summary']) => (
      <UiProvider locale="en_US">
        <ExplainInfo summary={value} style={{ height: 480 }} />
      </UiProvider>
    );
    const view = render(host(summary));
    fireEvent.click(await screen.findByText('NodeScan'));
    expect(screen.getByText('Scan Person')).toBeTruthy();
    view.rerender(host({ ...summary }));
    expect(screen.getByText('Scan Person')).toBeTruthy();

    view.rerender(host({ ...summary, planInfo: { ...summary.planInfo, name: 'Project', details: 'Project name' } }));
    expect(await screen.findByText('Project')).toBeTruthy();
    expect(screen.queryByText('NodeScan')).toBeNull();
    expect(screen.queryByText('Scan Person')).toBeNull();

    view.rerender(host({ ...summary, planInfo: undefined }));
    expect(screen.getByText('No plan information available')).toBeTruthy();
    view.rerender(host(summary));
    fireEvent.click(await screen.findByText('NodeScan'));
    expect(screen.getByText('Scan Person')).toBeTruthy();
    view.rerender(host({ ...summary, explainType: 'profile' }));
    expect(screen.getByText('Top 5 by')).toBeTruthy();
  });

  it('keeps standalone editors controlled and exposes only focus', async () => {
    const ref = createRef<GqlEditorHandle>();
    const changed = vi.fn();
    const view = render(
      <UiProvider>
        <GqlEditor value="RETURN 1" onChange={changed} ref={ref} />
      </UiProvider>
    );
    const input = await screen.findByRole('textbox', { name: 'Query' });
    expect(Object.keys(ref.current!)).toEqual(['focus']);
    ref.current?.focus();
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'RETURN 2' } });
    expect(changed).toHaveBeenCalledWith('RETURN 2');
    view.rerender(
      <UiProvider>
        <GqlEditor value="RETURN 3" ref={ref} />
      </UiProvider>
    );
    expect(input).toHaveProperty('value', 'RETURN 3');
    view.rerender(
      <UiProvider>
        <GqlViewer value="RETURN 4" ref={ref} />
      </UiProvider>
    );
    expect(screen.getByRole('textbox', { name: 'Query' })).toHaveProperty('readOnly', true);
  });
});
