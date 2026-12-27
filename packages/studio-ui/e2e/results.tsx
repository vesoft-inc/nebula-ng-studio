import { useState } from 'react';
import { RawEntityType, type GQLResult, type GraphDataTable } from '@nebula-contrib/studio-core/contracts';
import { JSONBig } from '@nebula-contrib/studio-core/graph';
import { GraphResultView, RawResultView, TableResultView } from '@nebula-contrib/studio-ui/console';

function result<T extends object>(tables: T[]): GQLResult<T> {
  return {
    headers: Object.keys(tables[0] ?? {}),
    tables,
    duration: 100,
    latency: 50,
    summary: {
      rowsCount: tables.length,
      buildTimeUs: 10,
      optimizeTimeUs: 10,
      totalServerTimeUs: 50,
      serializeTimeUs: 5,
      explainType: '',
    },
  };
}

const rows = result(
  Array.from({ length: 34 }, (_, index) => ({
    'p.name': index === 0 ? 'Alice' : `Guest ${index}`,
    id: index === 0 ? JSONBig.parse('9223372036854775807') : index,
  }))
);
const shorterRows = result(Array.from({ length: 15 }, (_, id) => ({ 'p.name': `Member ${id}`, id })));
const numbers = result(
  [JSONBig.parse('9223372036854775807'), 10, 2, -2, -10, JSONBig.parse('9223372036854775806')].map((id) => ({
    'p.name': 'Number',
    id,
  }))
);

export function Rows() {
  const [data, setData] = useState<GQLResult>(rows);
  const [search, setSearch] = useState('');
  const [second, setSecond] = useState(false);
  return (
    <>
      <input aria-label="Search table" value={search} onChange={(event) => setSearch(event.target.value)} />
      <button onClick={() => setData(result([{ 'p.name': 'Bob', id: 42 }]))}>Replace rows</button>
      <button onClick={() => setData(result([]))}>Clear rows</button>
      <button onClick={() => setData(shorterRows)}>Shorter result</button>
      <button onClick={() => setData(numbers)}>Show numbers</button>
      <button onClick={() => setData(result([{ city: 'Oslo', id: 42 }]))}>Replace first column</button>
      <button onClick={() => setSecond(!second)}>Toggle second table</button>
      <TableResultView className="embedded-table" data={data} searchValue={search} />
      <RawResultView className="embedded-raw" data={data} style={{ height: 260 }} />
      {second && <TableResultView className="second-table" data={rows} style={{ height: 320 }} />}
    </>
  );
}

function person(name: string) {
  const graph = 'people';
  return result<GraphDataTable>([
    {
      p: {
        type: RawEntityType.NODE,
        raw: '1',
        value: { id: 1, graph, type: 'Person', labels: [], properties: { name } },
      },
      e: {
        type: RawEntityType.EDGE,
        raw: '1 -> 2',
        value: { srcId: 1, dstId: 2, rank: 0, isDirected: true, graph, type: 'WorksAt', labels: [], properties: {} },
      },
      c: {
        type: RawEntityType.NODE,
        raw: '2',
        value: { id: 2, graph, type: 'Company', labels: [], properties: { name: 'Acme' } },
      },
    },
  ]);
}

const graph = person('Alice');
export function Graphs() {
  const [data, setData] = useState(graph);
  const [mounted, setMounted] = useState(true);
  return (
    <>
      <button onClick={() => setData(person('Bob'))}>Replace graph</button>
      <button onClick={() => setData(result([]))}>Clear graph</button>
      <button onClick={() => setMounted(!mounted)}>Toggle second graph</button>
      <div className="graphs">
        <GraphResultView className="embedded-graph primary" data={data} />
        {mounted && <GraphResultView className="embedded-graph limited" data={graph} maxNodes={1} />}
      </div>
    </>
  );
}
