// @vitest-environment jsdom
import type { GQLResult } from '@nebula-contrib/studio-core/contracts';
import { JSONBig } from '@nebula-contrib/studio-core/graph';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiProvider } from '../../provider';
import RawResult from './RawResult';
import TableResult from './TableResult';

vi.mock('../../editor/MonacoEditor', () => ({
  default: ({ value }: { value: string }) => <pre>{value}</pre>,
}));

function result<T extends object>(tables: T[], headers = Object.keys(tables[0] ?? {})): GQLResult<T> {
  return {
    headers,
    tables,
    latency: 0,
    duration: 0,
    summary: {
      buildTimeUs: 0,
      optimizeTimeUs: 0,
      totalServerTimeUs: 0,
      serializeTimeUs: 0,
      explainType: '',
      rowsCount: tables.length,
    },
  };
}

afterEach(cleanup);

describe('query result views', () => {
  it('displays literal column names, unwraps values and preserves 64-bit integers in both views', async () => {
    const row = Object.freeze({
      'n.id': JSONBig.parse('9223372036854775807'),
      ['__proto__']: { raw: 'encoded', value: 'Alice' },
      hidden: 'not projected',
    });
    const data = result([row], ['__proto__', 'n.id', 'missing']);
    const view = render(
      <UiProvider locale="en_US" cssBaseline={false}>
        <TableResult data={data} searchValue="alice" />
        <RawResult data={data} />
      </UiProvider>
    );
    expect(screen.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['"Alice"', '9223372036854775807', '']);
    expect(await screen.findByText(/"n.id": 9223372036854775807/)).toBeTruthy();
    expect(view.container.querySelector('pre')?.textContent).toContain('"__proto__": "Alice"');
    expect(screen.queryByText(/not projected/)).toBeNull();
    view.rerender(
      <UiProvider locale="en_US" cssBaseline={false}>
        <TableResult data={result([])} />
        <RawResult data={result([])} />
      </UiProvider>
    );
    expect(screen.getByText('No data to display')).toBeTruthy();
    expect(screen.getByText('[]')).toBeTruthy();
    expect(screen.queryByText(/Alice/)).toBeNull();
  });

  it('keeps pagination on host rerenders and returns to the first page when the result changes', async () => {
    const data = result(Array.from({ length: 12 }, (_, index) => ({ name: `item-${index}` })));
    const host = (rows: typeof data) => (
      <UiProvider locale="en_US" cssBaseline={false}>
        <TableResult data={rows} />
      </UiProvider>
    );
    const view = render(host(data));
    fireEvent.click(screen.getByRole('button', { name: 'Go to page 2' }));
    expect(await screen.findByText('"item-11"')).toBeTruthy();
    view.rerender(host(data));
    expect(screen.getByText('"item-11"')).toBeTruthy();
    view.rerender(host(result([{ name: 'replacement' }])));
    expect(await screen.findByText('"replacement"')).toBeTruthy();
  });
});
