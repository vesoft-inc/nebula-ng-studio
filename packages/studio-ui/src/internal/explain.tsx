import type { CSSProperties, ReactElement } from 'react';
import type { GQLResultSummary } from '@nebula-contrib/studio-core/contracts';
import { ExecutionPlanView } from '@nebula-contrib/studio-ui-internal/explain';
import { WorkbenchContainer } from './container';

/** Props for a standalone EXPLAIN or PROFILE result. */
export interface ExplainInfoProps {
  /** Query result summary. Omit planInfo to show the empty state. */
  summary: GQLResultSummary;
  /** Class applied to the plan container. */
  className?: string;
  /** Container styles. Height defaults to 100% of the parent. */
  style?: CSSProperties;
}

/** Displays a query plan under UiProvider without requiring Console services. */
export function ExplainInfo({ summary, className, style }: ExplainInfoProps): ReactElement {
  return (
    <WorkbenchContainer className={className} style={style}>
      <ExecutionPlanView summary={summary} />
    </WorkbenchContainer>
  );
}
