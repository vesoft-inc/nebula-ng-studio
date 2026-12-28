// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleResult } from '../../types';
import type { GraphDataTable } from '../../../graph/types/console';
import type { GQLResult } from '@nebula-contrib/studio-core/contracts';
import { UiProvider } from '../../../provider';
import GraphResult, { StandaloneGraphResultView } from './index';

const state = vi.hoisted(() => ({ host: {} as any, workspaces: [] as any[] }));
vi.mock('../resultHost', () => ({ useConsoleResultHost: () => state.host }));
vi.mock('../../../graph/stores/workspace', () => ({
  GraphWorkspaceStore: class {
    graph = {
      nodesSelected: [],
      linksSelected: [],
      loading: false,
      parseSubGraph: vi.fn(() => ({ vertexes: [{ data: { value: { type: 'Person' } } }], edges: [] })),
    };
    destroy = vi.fn();
    initGraphTypeDetails = vi.fn();
    constructor() {
      state.workspaces.push(this);
    }
  },
}));
vi.mock('../../../graph/components/Content/index', () => ({ CommonGraphContent: () => <div /> }));
vi.mock('../../../graph/components/Minimap/index', () => ({
  default: () => null,
  MinimapActionButtonGraphLayout: () => null,
  MinimapActionButtonZoomIn: () => null,
  MinimapActionButtonZoomOut: () => null,
}));
vi.mock('../../../graph/components/RightSideTool/index', () => ({ RightSideToolDrawer: () => null }));
vi.mock('../../../graph/components/PageLoading/index', () => ({ default: () => null }));
vi.mock('./JsonPreview', () => ({ default: () => null }));

function setupHost() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  const cache = new Map();
  state.host = {
    prepareGraphTypes: () => promise,
    graphTypesFor: () => [],
    getWorkspace: (id: string) => cache.get(id),
    saveWorkspace: (id: string, workspace: any) => cache.set(id, workspace),
    deleteWorkspace: (id: string) => cache.delete(id),
    modalStore: { message: { error: vi.fn() } },
  };
  return { resolve, cache };
}
const result = { id: 'result-1', data: { tables: [] } } as unknown as ConsoleResult<GraphDataTable>;
afterEach(() => {
  cleanup();
  state.workspaces.length = 0;
});

describe('GraphResult lifetime', () => {
  it('releases each standalone workspace when rows or the effective node limit change', () => {
    const data: GQLResult = {
      headers: ['v'],
      tables: [{ v: { type: 'NODE', value: { id: 1, type: 'Person' } } }],
      latency: 0,
      duration: 0,
      summary: {
        buildTimeUs: 0,
        optimizeTimeUs: 0,
        totalServerTimeUs: 0,
        serializeTimeUs: 0,
        explainType: '',
        rowsCount: 1,
      },
    };
    const host = (result: GQLResult, maxNodes?: number) => (
      <StrictMode>
        <UiProvider>
          <StandaloneGraphResultView data={result} maxNodes={maxNodes} />
        </UiProvider>
      </StrictMode>
    );
    const view = render(host(data));
    const first = state.workspaces.at(-1);
    expect(first.graph.parseSubGraph).toHaveBeenCalledWith(data.tables, undefined, { maxNodesLimit: 1000 });
    expect(first.graph.parseSubGraph.mock.results[0].value.vertexes[0].label).toBe('Person');
    expect(first.initGraphTypeDetails).not.toHaveBeenCalled();
    view.rerender(host({ ...data }, 1000));
    expect(state.workspaces.at(-1)).toBe(first);
    expect(first.destroy).not.toHaveBeenCalled();
    const replacement = { ...data, tables: [...data.tables] };
    view.rerender(host(replacement));
    expect(first.destroy).toHaveBeenCalledOnce();
    const second = state.workspaces.at(-1);
    expect(second).not.toBe(first);
    view.rerender(host(replacement, -1));
    expect(second.destroy).toHaveBeenCalledOnce();
    expect(state.workspaces.at(-1).graph.parseSubGraph).toHaveBeenCalledWith(replacement.tables, undefined, {
      maxNodesLimit: 0,
    });
    view.unmount();
    for (const workspace of state.workspaces) expect(workspace.destroy).toHaveBeenCalledOnce();
  });

  it('does not create or cache a workspace when removed during metadata loading', async () => {
    const { resolve, cache } = setupHost();
    const view = render(
      <StrictMode>
        <GraphResult result={result} />
      </StrictMode>
    );
    view.unmount();
    await act(async () => resolve());
    expect(state.workspaces).toHaveLength(0);
    expect(cache.size).toBe(0);
  });

  it('disposes the rendered workspace and removes its cache entry on unmount', async () => {
    const { resolve, cache } = setupHost();
    const view = render(
      <StrictMode>
        <GraphResult result={result} />
      </StrictMode>
    );
    await act(async () => resolve());
    expect(state.workspaces).toHaveLength(1);
    expect(cache.get(result.id)).toBe(state.workspaces[0]);
    expect(state.host.modalStore.message.error).not.toHaveBeenCalled();
    view.unmount();
    expect(state.workspaces[0].destroy).toHaveBeenCalledOnce();
    expect(cache.size).toBe(0);
  });
});
