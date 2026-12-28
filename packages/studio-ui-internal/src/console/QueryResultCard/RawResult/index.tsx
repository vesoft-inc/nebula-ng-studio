import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import type { editor } from 'monaco-editor';
import { useTheme, Box } from '@mui/material';
import { LazyMonacoEditor } from '../../../editor/GqlEditor';
import { JSONBig } from '../../../shared/utilities';
import { resultCell, type ResultDataProps } from '../resultData';

export default function RawResult<T extends object>(props: ResultDataProps<T>) {
  const themeMode = useTheme().palette.mode;
  const data = 'data' in props ? props.data : props.result.data;
  const viewer = useRef<editor.IStandaloneCodeEditor | null>(null);
  // Keep the editor alive across replacements. Disposing it during cursor highlighting
  // can cancel pending Monaco work. Reset even when two queries have identical JSON.
  useLayoutEffect(() => {
    viewer.current?.setPosition({ lineNumber: 1, column: 1 });
    viewer.current?.setScrollPosition({ scrollTop: 0, scrollLeft: 0 });
  }, [data]);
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
          onMount={(instance) => {
            // Only the embedded viewer replaces a live model with potentially shorter content.
            // Console cards keep Monaco's sticky context for their immutable result.
            if ('data' in props) instance.updateOptions({ stickyScroll: { enabled: false } });
            viewer.current = instance;
          }}
        />
      </Suspense>
    </Box>
  );
}
