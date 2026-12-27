import { useMemo } from 'react';
import Box from '@mui/material/Box';
import { Table } from '../../../shared/index';
import { useTranslation } from 'react-i18next';
import { MRT_TablePagination } from 'material-react-table';
import { MRT_Localization_ZH_HANS } from 'material-react-table/locales/zh-Hans';
import { JSONBig } from '../../../shared/utilities';
import { Language } from '../../../locales/index';
import { resultCell, type ResultDataProps } from '../resultData';

export default function TableResult<T extends object>(props: ResultDataProps<T> & { searchValue?: string }) {
  const { t, i18n } = useTranslation(['graph']);
  const result = 'data' in props ? props.data : props.result.data;
  const { columns, rows } = useMemo(() => {
    const { headers = [], tables = [] } = result ?? {};
    return {
      columns: headers.map((header, index) => ({
        id: `${index}:${header}`,
        accessorFn: (row: string[]) => row[index],
        header,
      })),
      rows: tables.map((row) => headers.map((key) => JSONBig.stringify(resultCell(row, key)) ?? '')),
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
        // The default toolbar uses the window width to absolutely position pagination.
        // Keep it in normal flow so wrapped controls also fit a narrow embed.
        renderBottomToolbar={({ table }) => (
          <Box display="flex" flexShrink={0} justifyContent="flex-end" overflow="auto" maxHeight="50%">
            <MRT_TablePagination table={table} />
          </Box>
        )}
        paginationDisplayMode="pages"
        muiTableContainerProps={{ sx: { flex: 1, minHeight: 0, maxHeight: 'none' } }}
        localization={localization}
      />
    </Box>
  );
}
