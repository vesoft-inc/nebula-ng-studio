// @vitest-environment jsdom
import { describe, expect, expectTypeOf, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { GQLResultPlanInfo, GQLResultSummary } from '@nebula-contrib/studio-core/contracts';
import { prepareExecutionPlan, type PreparedExecutionPlan } from '../prepareExecutionPlan';
import type { PlanNodeData } from '../types';
import explain from './explain-eg.json?raw';
import profile from './profile-eg.json?raw';
import { usePlanData } from './usePlanData';

function node(id: string, name: string, children: GQLResultPlanInfo[] = []): GQLResultPlanInfo {
  return {
    id,
    name,
    children,
    details: '',
    columns: [],
    timeMs: 10,
    rows: 1,
    memoryKib: 0,
    blockedMs: 0,
    queuedMs: 0,
    consumeMs: 0,
    produceMs: 0,
    finishMs: 0,
    batches: 0,
    concurrency: 1,
    otherStatsJson: '',
  };
}
function freezeTree(plan: GQLResultPlanInfo) {
  plan.children.forEach(freezeTree);
  Object.freeze(plan.children);
  Object.freeze(plan.columns);
  Object.freeze(plan);
}
describe('query protocol and plan presentation', () => {
  it('allows internal nodes without a group path and keeps timing metadata on children', () => {
    expectTypeOf<Pick<PlanNodeData, 'unionGroupId'>>().toEqualTypeOf<{ unionGroupId?: string }>();
    expectTypeOf<PlanNodeData['children'][number]['timeMsPercent']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<PreparedExecutionPlan['children'][number]['unionGroupId']>().toEqualTypeOf<string>();
  });

  it.each([
    ['A', 'A', 'A'],
    ['A-B', 'A-B', 'A-B-A-B'],
    ['A-B', 'B', 'A-B'],
  ])('uses the last path segment when nesting parent [%s] and child [%s]', (parent, child, path) => {
    const plan = node('root', `Project[${parent}]`, [node('scan', `Scan[${child}]`)]);
    freezeTree(plan);
    const prepared = prepareExecutionPlan(plan);
    expect(prepared.unionGroupId).toBe(parent);
    expect(prepared.children[0]).toMatchObject({ groupId: child, unionGroupId: path, showName: 'Scan' });
  });

  it.each([
    ['explain', explain, '109', 'webgui_group_id-S'],
    ['profile', profile, 'S2-0-0-110', 'P0-P1-SP0-SP2'],
  ] as const)('preserves the full %s payload and nested group paths', (explainType, json, id, path) => {
    // Read the wire examples verbatim, including their null otherStatsJson values.
    const plan = JSON.parse(json);
    freezeTree(plan);
    const prepared = prepareExecutionPlan(plan);
    const nodes: PreparedExecutionPlan[] = [];
    function stripMetadata({
      groupId,
      unionGroupId,
      showName,
      children,
      ...raw
    }: PreparedExecutionPlan): GQLResultPlanInfo {
      nodes.push({ ...raw, groupId, unionGroupId, showName, children });
      return { ...raw, children: children.map(stripMetadata) };
    }
    expect(stripMetadata(prepared)).toStrictEqual(JSON.parse(json));
    expect(nodes.find((item) => item.id === id)).toMatchObject({ showName: 'EdgeScan', unionGroupId: path });
    const { result } = renderHook(() =>
      usePlanData({
        buildTimeUs: 0,
        optimizeTimeUs: 0,
        totalServerTimeUs: 0,
        serializeTimeUs: 0,
        rowsCount: 0,
        explainType,
        planInfo: plan,
      })
    );
    expect(result.current.allNodesData).toEqual(nodes);
    expect(result.current.nodes.some((item) => item.type === 'group')).toBe(explainType === 'profile');
    expect(plan).toStrictEqual(JSON.parse(json));
  });

  it('keeps ungrouped operators, removes only the first marker and isolates exported arrays', () => {
    const plan = node('root', 'Limit', [node('scan', ' Scan [A] [B] ', [node('leaf', '[A]Filter')])]);
    freezeTree(plan);
    const prepared = prepareExecutionPlan(plan);
    expect(prepared).toMatchObject({ groupId: 'webgui_group_id', unionGroupId: 'webgui_group_id', showName: 'Limit' });
    expect(prepared.children[0]).toMatchObject({
      groupId: 'A',
      unionGroupId: 'webgui_group_id-A',
      showName: 'Scan  [B]',
    });
    expect(prepared.children[0].children[0].unionGroupId).toBe('webgui_group_id-A');
    prepared.children[0].columns.push('extra');
    expect(plan.children[0].columns).toEqual([]);
  });

  it.each([
    { parent: 5, child: undefined, percentages: [0, 0], levels: ['level1', 'level1'] },
    { parent: 5, child: NaN, percentages: [0, 0], levels: ['level1', 'level1'] },
    { parent: 0, child: undefined, percentages: [5, 15], levels: ['level1', 'level1'] },
    { parent: 0, child: 0, percentages: [5, 15], levels: ['level1', 'level1'] },
    { parent: 5, child: 0, percentages: [100, 0], levels: ['level5', 'level1'] },
    { parent: 0.0001, child: 0.0002, percentages: [33.33, 66.67], levels: ['level3', 'level5'] },
  ])('handles PROFILE timings of $parent and $child ms', ({ parent, child, percentages, levels }) => {
    const scan = node('scan', 'Scan');
    // External plans can omit the field even though Studio Server always sends it.
    if (child === undefined) Reflect.deleteProperty(scan, 'timeMs');
    else scan.timeMs = child;
    const planInfo = { ...node('project', 'Project', [scan]), timeMs: parent };
    freezeTree(planInfo);
    const { result } = renderHook(() =>
      usePlanData({
        buildTimeUs: 0,
        optimizeTimeUs: 0,
        totalServerTimeUs: 0,
        serializeTimeUs: 0,
        rowsCount: 1,
        explainType: 'profile',
        planInfo,
      })
    );
    const operators = result.current.nodes.filter((item) => item.type !== 'group');
    expect(operators.map((item) => item.data.timeMsPercent)).toEqual(percentages);
    expect(operators.map((item) => item.type)).toEqual(levels);
  });

  it('builds display metadata without modifying raw query results across renders', () => {
    const plan = node('project', 'Project[group]', [node('scan', 'Scan[group]')]);
    const original = JSON.stringify(plan);
    freezeTree(plan);
    const summary: GQLResultSummary = {
      buildTimeUs: 0,
      optimizeTimeUs: 0,
      totalServerTimeUs: 0,
      serializeTimeUs: 0,
      explainType: 'profile',
      rowsCount: 1,
      planInfo: plan,
    };
    const { result, rerender } = renderHook(() => usePlanData(summary));
    const displayed = result.current.nodes.find((item) => item.id === 'scan');
    expect(displayed?.data).toMatchObject({ groupId: 'group', showName: 'Scan', timeMsPercent: 50 });
    expect(result.current.edges).toHaveLength(1);
    rerender();
    expect(result.current.nodes.find((item) => item.id === 'scan')?.data).toMatchObject({
      groupId: 'group',
      showName: 'Scan',
      timeMsPercent: 50,
    });
    expect(JSON.stringify(plan)).toBe(original);
  });
});
