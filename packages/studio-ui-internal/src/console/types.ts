import type { GQLResult } from '@nebula-contrib/studio-core/contracts';
import type { PreparedExecutionPlan } from './prepareExecutionPlan';

export type ConsoleResult<T extends object = Record<string, unknown>> = {
  id: string;
  gql: string;
  code: number;
  message: string;
  warnings?: { code?: string; message?: string }[];
  queryStats?: string[];
  data?: GQLResult<T>;
  destroy: () => void;
};

export interface PlanNodeData extends PreparedExecutionPlan {
  timeMsPercent?: number;
}
