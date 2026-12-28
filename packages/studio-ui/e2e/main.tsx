import { createRoot } from 'react-dom/client';
import { UiProvider } from '@nebula-contrib/studio-ui';
import '@nebula-contrib/studio-ui/styles.css';
import { Plan } from './plan';
import { Graphs, Rows } from './results';

const results = location.search === '?rows' ? <Rows /> : location.search === '?graphs' ? <Graphs /> : null;
createRoot(document.querySelector('main')!).render(
  results ? <UiProvider locale="en_US">{results}</UiProvider> : <Plan />
);
