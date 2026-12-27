import { Suspense, useMemo } from 'react';
import { useTheme, Box } from '@mui/material';
import { LazyMonacoEditor } from '../../../editor/GqlEditor';
import { JSONBig } from '../../../shared/utilities';
import { resultCell, type ResultDataProps } from '../resultData';

export default function RawResult<T extends object>(props: ResultDataProps<T>) {
  const themeMode = useTheme().palette.mode;
  const data = 'data' in props ? props.data : props.result.data;
  const json = useMemo(() => {
    const { headers = [], tables = [] } = data ?? {};
    const rows = tables.map((row) => Object.fromEntries(headers.map((key) => [key, resultCell(row, key)])));
    return JSONBig.stringify(rows, null, 2);
  }, [data]);

  return (
    <Box
      m={0}
      p={0}
      height="100%"
      overflow="hidden"
      sx={{
        boxSizing: 'border-box',
        position: 'relative',
        border: (theme) => `1px solid ${theme.palette.vesoft.v2.divider2}`,
      }}
    >
      <Suspense>
        <LazyMonacoEditor
          value={json}
          readOnly
          language="json"
          themeMode={themeMode}
          // Sticky scroll can request line numbers from the previous, longer result.
          onMount={(editor) => editor.updateOptions({ stickyScroll: { enabled: false } })}
        />
      </Suspense>
    </Box>
  );
}
