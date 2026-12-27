// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TypeMode from '../components/RightSideTool/TypeMode';
import { RawEntityType } from '../types/gql';
import { GraphWorkspaceStore } from './workspace';

vi.mock('../utils/layouts', () => ({ default: {} }));
vi.mock('../components/RightSideTool/TypeItem', () => ({
  default: ({ name, onClick }: { name: string; onClick: () => void }) => <button onClick={onClick}>{name}</button>,
}));
const canvas = vi.hoisted(() => ({
  zoom: vi.fn().mockReturnThis(),
  onNodeClick: vi.fn().mockReturnThis(),
  onLinkClick: vi.fn().mockReturnThis(),
}));
vi.mock('@nebula-contrib/force-graph', () => ({
  // Keep the renderer's fluent configuration but capture clicks and zoom requests.
  default: () => () =>
    new Proxy(canvas, { get: (target, key) => Reflect.get(target, key) ?? vi.fn().mockReturnThis() }),
}));

let workspace: GraphWorkspaceStore;
function mount(replaceSelectionAcrossTypes = false, edgeType = 'WorksAt', targetType = 'Company') {
  workspace = new GraphWorkspaceStore({ execGql: vi.fn() });
  const { graph } = workspace;
  graph.initGraph({ container: document.createElement('div'), graphSettings: { replaceSelectionAcrossTypes } });
  const common = { graph: 'people', labels: [], properties: {} };
  const {
    vertexes: [node, other],
    edges: [link],
  } = graph.parseSubGraph([
    {
      path: {
        type: RawEntityType.PATH,
        raw: 'path',
        value: [
          { ...common, id: 1, type: 'Person' },
          { ...common, srcId: 1, dstId: 2, rank: 0, isDirected: true, type: edgeType },
          { ...common, id: 2, type: targetType },
        ],
      },
    },
  ]);
  node.x = node.y = 0;
  other.x = other.y = 200;
  link.id = 'e';
  graph.initData({ nodes: [node, other], links: [link] });
  return {
    graph,
    clickNode: (event = {}) => act(() => canvas.onNodeClick.mock.calls[0][0](node, event)),
    clickLink: (event = {}) => act(() => canvas.onLinkClick.mock.calls[0][0](link, event)),
  };
}

afterEach(() => {
  cleanup();
  workspace.destroy();
  vi.clearAllMocks();
});

it('fits a hidden result once when it has room, retaining subsequent user zoom on resize', () => {
  const { graph } = mount();
  const renderer = graph.twoGraph!;
  canvas.zoom.mockClear();
  renderer.autoFit();
  renderer.resize();
  expect(canvas.zoom).not.toHaveBeenCalled();
  graph.rect = { width: 320, height: 280 };
  renderer.resize();
  expect(canvas.zoom).toHaveBeenCalledWith(1, 500);
  graph.rect = { width: 640, height: 420 };
  renderer.resize();
  expect(canvas.zoom).toHaveBeenCalledTimes(1);
});

it('replaces the opposite selection in results for plain clicks and style selections, preserving modifier clicks', () => {
  const { graph, clickNode, clickLink } = mount(true);
  render(<TypeMode entityType="all" explorerItem={workspace} />);
  clickNode();
  clickLink();
  expect(graph.selectedNodeIds).toEqual([]);
  expect(graph.selectedLinkIds).toEqual(['e']);
  clickNode();
  expect(graph.selectedLinkIds).toEqual([]);
  clickLink({ shiftKey: true });
  expect(graph.selectedNodeIds).toEqual(['1']);
  expect(graph.selectedLinkIds).toEqual(['e']);
  fireEvent.click(screen.getByText('WorksAt'));
  expect(graph.selectedNodeIds).toEqual([]);
  fireEvent.click(screen.getByText('Person'));
  expect(graph.selectedLinkIds).toEqual([]);
  clickLink();
  fireEvent.click(screen.getByText('Person'));
  expect(graph.selectedLinkIds).toEqual([]);
  expect(graph.selectedNodeIds).toEqual(['1']);
});

it('selects and deselects a node type and an edge type with the same name in the All panel', () => {
  const { graph } = mount(true, 'Person');
  render(<TypeMode entityType="all" explorerItem={workspace} />);
  const types = screen.getAllByRole('button', { name: 'Person' });
  expect(types).toHaveLength(2);
  const [node, edge] = types;
  fireEvent.click(node);
  expect(graph.selectedNodeIds).toEqual(['1']);
  fireEvent.click(edge);
  expect(graph.selectedNodeIds).toEqual([]);
  expect(graph.selectedLinkIds).toEqual(['e']);
  fireEvent.click(edge);
  expect(graph.hasEntitySelected).toBe(false);
  fireEvent.click(node);
  expect(graph.selectedNodeIds).toEqual(['1']);
  fireEvent.click(node);
  expect(graph.hasEntitySelected).toBe(false);
});

it('reselects the full type when a canvas click narrowed a group selection', () => {
  const { graph, clickNode } = mount(true, 'Knows', 'Person');
  render(<TypeMode entityType="all" explorerItem={workspace} />);
  const person = screen.getByRole('button', { name: 'Person' });
  fireEvent.click(person);
  expect(graph.selectedNodeIds).toEqual(['1', '2']);
  clickNode();
  expect(graph.selectedNodeIds).toEqual(['1']);
  fireEvent.click(person);
  expect(graph.selectedNodeIds).toEqual(['1', '2']);
  fireEvent.click(person);
  expect(graph.hasEntitySelected).toBe(false);
});

it('retains independent selections for Explorer', () => {
  const { graph, clickNode, clickLink } = mount();
  clickNode();
  clickLink();
  expect(graph.selectedNodeIds).toEqual(['1']);
  expect(graph.selectedLinkIds).toEqual(['e']);
});
