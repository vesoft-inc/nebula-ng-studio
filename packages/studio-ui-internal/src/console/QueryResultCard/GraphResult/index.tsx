import type { GQLResult } from '@nebula-contrib/studio-core/contracts';
import { useTranslation } from 'react-i18next';
import { useUi } from '../../../provider';
import { GraphDataTable } from '../../../graph/types/console';
import { getUsedGraphsFromData } from '../../../graph/parseData';
import { Box } from '@mui/material';
import { observer } from 'mobx-react-lite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConsoleResult } from '../../types';
import { CommonGraphContent } from '../../../graph/components/Content/index';
import { useConsoleResultHost } from '../resultHost';
import { GraphWorkspaceStore } from '../../../graph/stores/workspace';
import Minimap, {
  MinimapActionButtonGraphLayout,
  MinimapActionButtonZoomIn,
  MinimapActionButtonZoomOut,
} from '../../../graph/components/Minimap/index';
import JsonPreview from './JsonPreview';
import PageLoading from '../../../graph/components/PageLoading/index';
import { RightSideToolDrawer } from '../../../graph/components/RightSideTool/index';
import { CONSOLE_DEFAULT_LOCAL_SETTINGS } from '../../../shared/Settings/constants';
import { createUuid, JSONBig, transformNebulaResult } from '../../../shared/utilities';

interface ResultCanvasProps {
  explorerItem: GraphWorkspaceStore;
  data: ReturnType<GraphWorkspaceStore['graph']['parseSubGraph']>;
}

export function StandaloneGraphResultView<T extends object>({
  data: { tables },
  maxNodes = CONSOLE_DEFAULT_LOCAL_SETTINGS.maxNodesLimit4Graph,
}: {
  data: GQLResult<T>;
  maxNodes?: number;
}) {
  const { t } = useTranslation('graph');
  const { modalStore } = useUi();
  const [canvas, setCanvas] = useState<ResultCanvasProps & { tables: T[]; limit: number }>();
  const limit = Number.isFinite(maxNodes)
    ? Math.max(0, Math.floor(maxNodes))
    : CONSOLE_DEFAULT_LOCAL_SETTINGS.maxNodesLimit4Graph;

  useEffect(() => {
    const explorerItem = new GraphWorkspaceStore({
      explorerId: createUuid(),
      stores: { modalStore },
      execGql: async () => {
        throw new Error('Standalone graph results cannot execute queries.');
      },
    });
    const data = explorerItem.graph.parseSubGraph(tables as GraphDataTable[], undefined, { maxNodesLimit: limit });
    // Without a catalog there are no primary-key labels. Only annotate the renderer's node wrappers.
    for (const node of data.vertexes) node.label = node.data.value.type;
    setCanvas({ explorerItem, data, tables, limit });
    return () => explorerItem.destroy();
  }, [tables, limit, modalStore]);

  // The renderer and its controls own mutable state, even when two results reuse every node ID.
  if (!canvas || canvas.tables !== tables || canvas.limit !== limit) return null;
  if (!canvas.data.vertexes.length) {
    return (
      <Box height="100%" display="grid" sx={{ placeItems: 'center' }}>
        {t('noDataTip')}
      </Box>
    );
  }
  return <ResultCanvas key={canvas.explorerItem.explorerId} explorerItem={canvas.explorerItem} data={canvas.data} />;
}

interface GraphResultProps {
  result: ConsoleResult<GraphDataTable>;
  onGraphInit?: (forceGraphStoreId: string) => void;
}

function GraphResult(props: GraphResultProps) {
  const { result, onGraphInit } = props;
  const host = useConsoleResultHost();

  const [canvas, setCanvas] = useState<ResultCanvasProps>();

  const usedGraphs = useMemo(() => {
    return getUsedGraphsFromData(result.data?.tables || []);
  }, [result]);

  const latestLocalSettings = { ...CONSOLE_DEFAULT_LOCAL_SETTINGS, ...host.settings };
  const hostRef = useRef(host);
  hostRef.current = host;

  useEffect(() => {
    let cancelled = false;
    let workspace: GraphWorkspaceStore | undefined;
    const currentHost = hostRef.current;
    const initialize = async () => {
      await currentHost.prepareGraphTypes(usedGraphs);
      if (cancelled) return;
      workspace =
        currentHost.getWorkspace(result.id) ??
        new GraphWorkspaceStore({
          stores: { modalStore: currentHost.modalStore },
          execGql: currentHost.execGql,
          explorerId: result.id,
          settings: currentHost.settings,
        });
      currentHost.saveWorkspace(result.id, workspace);
      setCanvas({
        explorerItem: workspace,
        data: workspace.graph.parseSubGraph(result.data?.tables || [], workspace.nodeTypePrimaryKeysMap, {
          maxNodesLimit: latestLocalSettings.maxNodesLimit4Graph,
        }),
      });
      onGraphInit?.(result.id);
      for (const type of new Set(currentHost.graphTypesFor(usedGraphs))) workspace.initGraphTypeDetails(type);
    };
    void initialize().catch((error) => {
      if (!cancelled) currentHost.modalStore.message.error(String(error));
    });
    return () => {
      cancelled = true;
      workspace?.destroy();
      if (workspace && currentHost.getWorkspace(result.id) === workspace) currentHost.deleteWorkspace(result.id);
    };
  }, [result.id]);

  return canvas ? <ResultCanvas {...canvas} /> : null;
}

const ResultCanvas = observer(function ResultCanvas({ explorerItem, data }: ResultCanvasProps) {
  const { nodesSelected, linksSelected } = explorerItem.graph;
  const itemForJsonPreview = Array.from(nodesSelected)[0] ?? Array.from(linksSelected)[0];
  const selectedEntityJsonPreviewData = useMemo(() => {
    if (!itemForJsonPreview) {
      return '';
    }
    // Keep the selected type visible before long endpoint IDs in a narrow preview.
    const { type, ...fields } = itemForJsonPreview.data.value;
    return JSONBig.stringify(transformNebulaResult({ type, ...fields }));
  }, [itemForJsonPreview]);

  return (
    <Box m={0} p={0} height="100%" position="relative">
      <CommonGraphContent
        explorerItem={explorerItem}
        onInitGraph={async (hooks) => {
          const graph = hooks.initGraph({
            replaceSelectionAcrossTypes: true,
            disabledDoubleClickLink: true,
            disableDoubleClickNode: true,
            disableLinkHover: true,
            disableNodeHover: true,
            disableHighlightNeighborsOnHover: false,
          });

          const brushSelect = hooks.addBrushSelect();

          const removeShortcuts = hooks.addShortcuts(explorerItem, {
            undo: false,
            redo: false,
            delete: false,
            enter: false,
          });

          hooks.addCleanup(() => {
            brushSelect.destroy();
            removeShortcuts();
          });

          if (graph.graphContainer && typeof ResizeObserver !== 'undefined') {
            const resize = new ResizeObserver(graph.resize);
            resize.observe(graph.graphContainer);
            hooks.addCleanup(() => resize.disconnect());
          }
          await graph.getExploreInfo({ data });
        }}
        sx={{
          border: (theme) => `1px solid ${theme.palette.vesoft.v2.divider1}`,
          '&, & *, & *::before, & *::after': { boxSizing: 'border-box' },
        }}
      >
        <Minimap explorerItem={explorerItem}>
          {({ Wrapper, minimapToggleButton }) => (
            <Wrapper>
              <MinimapActionButtonGraphLayout explorerItem={explorerItem} />
              <MinimapActionButtonZoomIn explorerItem={explorerItem} />
              <MinimapActionButtonZoomOut explorerItem={explorerItem} />
              {minimapToggleButton}
            </Wrapper>
          )}
        </Minimap>
        <RightSideToolDrawer explorerItem={explorerItem} />
      </CommonGraphContent>
      {selectedEntityJsonPreviewData && (
        <Box
          sx={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            padding: '8px 0 0 0',
            border: (theme) => `1px solid ${theme.palette.vesoft.v2.divider1}`,
            backgroundColor: (theme) => theme.palette.vesoft.v2.bg1,
            overflow: 'auto',
            zIndex: (theme) => theme.zIndex.drawer - 1,
          }}
        >
          <JsonPreview key={itemForJsonPreview?.id} data={selectedEntityJsonPreviewData} />
        </Box>
      )}
      {explorerItem.graph.loading && (
        <Box
          display="flex"
          justifyContent="center"
          alignItems="center"
          position="absolute"
          top={0}
          left={0}
          width="100%"
          height="100%"
          zIndex={(theme) => theme.zIndex.drawer + 10}
        >
          <PageLoading logo />
        </Box>
      )}
    </Box>
  );
});

const observedGraphResult = observer(GraphResult);

export default observedGraphResult;
