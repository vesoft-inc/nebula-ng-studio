import { createRoot } from 'react-dom/client';
import { UiProvider } from '@nebula-contrib/studio-ui';
import { ExplainInfo, type ExplainInfoProps } from '@nebula-contrib/studio-ui/console';
import '@nebula-contrib/studio-ui/styles.css';
import { Graphs, Rows } from './results';

const summary: ExplainInfoProps['summary'] = {
  buildTimeUs: 100,
  optimizeTimeUs: 200,
  totalServerTimeUs: 1500,
  serializeTimeUs: 100,
  explainType: 'profile',
  rowsCount: 1,
  planInfo: {
    id: '1',
    name: 'NodeScan',
    details: 'Scan Person',
    columns: ['name'],
    timeMs: 1,
    rows: 1,
    memoryKib: 0,
    blockedMs: 0,
    queuedMs: 0,
    consumeMs: 0,
    produceMs: 0,
    finishMs: 0,
    batches: 1,
    concurrency: 1,
    otherStatsJson: '',
    children: [],
  },
};

createRoot(document.querySelector('main')!).render(
  <UiProvider locale="en_US">
    {location.search === '?rows' ? (
      <Rows />
    ) : location.search === '?graphs' ? (
      <Graphs />
    ) : (
      <ExplainInfo className="embedded-plan" summary={summary} />
    )}
  </UiProvider>
);
