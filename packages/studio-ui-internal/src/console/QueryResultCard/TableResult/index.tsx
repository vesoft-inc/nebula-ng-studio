import { useId, useMemo } from 'react';
import Box from '@mui/material/Box';
import InputLabel from '@mui/material/InputLabel';
import NativeSelect from '@mui/material/NativeSelect';
import BigNumber from 'bignumber.js';
import { Table } from '../../../shared/index';
import { useTranslation } from 'react-i18next';
import { MRT_SortingFns, MRT_TablePagination, type MRT_SortingFn } from 'material-react-table';
import { MRT_Localization_ZH_HANS } from 'material-react-table/locales/zh-Hans';
import { createUuid, JSONBig } from '../../../shared/utilities';
import { Language } from '../../../locales/index';
import { resultCell, type ResultDataProps } from '../resultData';

// Only JSON numbers start with a digit or minus sign. Quoted strings remain text.
const numeric = /^[-0-9]/;
const sortCells: MRT_SortingFn<string[]> = (a, b, columnId) => {
  const left = a.getValue<string>(columnId);
  const right = b.getValue<string>(columnId);
  if (numeric.test(left)) return numeric.test(right) ? (new BigNumber(left).comparedTo(right) ?? 0) : -1;
  return numeric.test(right) ? 1 : MRT_SortingFns.alphanumeric(a, b, columnId);
};

export default function TableResult<T extends object>(props: ResultDataProps<T> & { searchValue?: string }) {
  const { t, i18n } = useTranslation(['graph']);
  const result = 'data' in props ? props.data : props.result.data;
  // MRT caches column order and scroll state even when a query replaces its columns.
  const tableKey = useMemo(() => createUuid(), [result]);
  const pageSizeId = useId();
  const { columns, rows } = useMemo(() => {
    const { headers = [], tables = [] } = result ?? {};
    const rows = tables.map((row) => headers.map((key) => JSONBig.stringify(resultCell(row, key)) ?? ''));
    return {
      columns: headers.map((header, index) => ({
        id: `${index}:${header}`,
        accessorFn: (row: string[]) => row[index],
        sortingFn: rows.some((row) => numeric.test(row[index])) ? sortCells : 'auto',
        header,
      })),
      rows,
    };
  }, [result]);
  const search = props.searchValue?.toLowerCase();
  const data = useMemo(
    () => (search ? rows.filter((row) => row.some((value) => value.toLowerCase().includes(search))) : rows),
    [rows, search]
  );

  const localization = i18n.language === Language.EN_US ? undefined : MRT_Localization_ZH_HANS;

  return (
    <Box
      m={0}
      p={0}
      height="100%"
      overflow="hidden"
      sx={{ '&, & *, & *::before, & *::after': { boxSizing: 'border-box' } }}
    >
      <Table
        key={tableKey}
        localeText={{
          noDataTip: t('noDataTip', { ns: 'graph' }),
        }}
        columns={columns}
        data={data}
        enableStickyHeader
        enableSorting
        enableBottomToolbar={data.length > 5}
        muiPaginationProps={{
          size: 'small',
          sx: {
            boxShadow: 'none',
          },
        }}
        muiTableHeadRowProps={{
          sx: {
            boxShadow: 'none',
          },
        }}
        muiTableHeadProps={{
          sx: {
            tr: {
              backgroundColor: (theme) => theme.palette.vesoft.v2.bg5,
              height: '32px',
            },
          },
        }}
        muiTablePaperProps={{
          elevation: 0,
          sx: {
            borderRadius: 0,
            border: 'none',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            background: (theme) => theme.palette.vesoft.v2.bg1,
          },
        }}
        // MRT uses one fixed label target for every table. Pair a local selector with its page buttons.
        renderBottomToolbar={({ table }) => (
          <Box
            display="flex"
            flexShrink={0}
            flexWrap="wrap"
            alignItems="center"
            justifyContent="flex-end"
            overflow="auto"
            maxHeight="50%"
          >
            <Box display="flex" alignItems="center" gap={1} px={1}>
              <InputLabel htmlFor={pageSizeId}>{table.options.localization.rowsPerPage}</InputLabel>
              <NativeSelect
                disableUnderline
                inputProps={{ id: pageSizeId }}
                value={table.getState().pagination.pageSize}
                onChange={(event) => table.setPageSize(Number(event.target.value))}
              >
                {[5, 10, 15, 20, 25, 30, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </NativeSelect>
            </Box>
            <MRT_TablePagination table={table} showRowsPerPage={false} />
          </Box>
        )}
        paginationDisplayMode="pages"
        muiTableContainerProps={{ sx: { flex: 1, minHeight: 0, maxHeight: 'none' } }}
        localization={localization}
      />
    </Box>
  );
}
