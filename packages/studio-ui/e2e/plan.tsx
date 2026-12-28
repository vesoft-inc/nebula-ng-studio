import { useMemo, useState } from 'react';
import { createTheme } from '@mui/material/styles';
import { UiProvider } from '@nebula-contrib/studio-ui';
import { ExplainInfo, type ExplainInfoProps } from '@nebula-contrib/studio-ui/explain';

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

export function Plan() {
  const [locale, setLocale] = useState('en-US');
  const [dark, setDark] = useState(false);
  const [empty, setEmpty] = useState(false);
  const theme = useMemo(() => createTheme({ palette: { mode: dark ? 'dark' : 'light' } }), [dark]);
  return (
    <UiProvider locale={locale} theme={theme}>
      <ExplainInfo className="embedded-plan" summary={empty ? { ...summary, planInfo: undefined } : summary} />
      <button onClick={() => setLocale(locale === 'en-US' ? 'zh-CN' : 'en-US')}>Language</button>
      <button onClick={() => setDark(!dark)}>Theme</button>
      <button onClick={() => setEmpty(!empty)}>Toggle data</button>
    </UiProvider>
  );
}
