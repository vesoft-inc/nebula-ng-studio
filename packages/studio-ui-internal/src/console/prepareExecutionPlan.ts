import type { GQLResultPlanInfo } from '@nebula-contrib/studio-core/contracts';

export const DEFAULT_GROUP_ID = 'webgui_group_id';

/** A copy of a query plan with the display metadata used by ExplainInfo. */
export interface PreparedExecutionPlan extends Omit<GQLResultPlanInfo, 'children'> {
  /** First bracketed group in the operator name, or webgui_group_id. */
  groupId: string;
  /**
   * The path starts with the root group ID. Each child appends its group ID
   * unless it matches the last hyphen-separated segment of the parent path.
   */
  unionGroupId: string;
  /** Operator name without the first group marker. */
  showName: string;
  /** Child operators in their original order. */
  children: PreparedExecutionPlan[];
}

/** Prepare an EXPLAIN or PROFILE tree for display or export without modifying the query result. */
export function prepareExecutionPlan(planInfo: GQLResultPlanInfo): PreparedExecutionPlan {
  const group = /\[(.*?)\]/;
  function visit(node: GQLResultPlanInfo, parentPath: string): PreparedExecutionPlan {
    const groupId = node.name?.match(group)?.[1] || DEFAULT_GROUP_ID;
    let unionGroupId = groupId;
    if (parentPath) {
      unionGroupId = parentPath.split('-').pop() === groupId ? parentPath : `${parentPath}-${groupId}`;
    }

    return {
      ...node,
      ...(node.columns && { columns: [...node.columns] }),
      groupId,
      unionGroupId,
      showName: node.name?.replace(group, '').trim(),
      children: (node.children ?? []).map((child) => visit(child, unionGroupId)),
    };
  }
  return visit(planInfo, '');
}
