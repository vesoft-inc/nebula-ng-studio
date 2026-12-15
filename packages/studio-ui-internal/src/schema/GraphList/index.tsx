import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Typography,
  useTheme,
  IconButton,
  Box,
  Container,
  List,
  Grid,
  Button,
  PopoverProps,
} from '@mui/material';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Dropdown, ListCard } from '../../shared/index';
import { DeleteOutline, MoreHorizFilled, AddFilled, SpaceDashboardFilled } from '@vesoft-inc/icons';

import { useSchema } from '../context';
import CollapseItem from '../../shared/CollapseItem/index';
import { GraphItem, GraphType } from '../types';
import { generateTreeNodeKey } from '../SchemaTree/index';
import { SchemaItemType } from '../../shared/constants';
import EmptyGraph from '../../shared/EmptyGraph/index';
import emptyGraphImg from '../../assets/images/empty-graph.svg?url';
import emptyGraphDarkImg from '../../assets/images/empty-graph-dark.svg?url';
import TitleEllipsis from '../../shared/TitleEllipsis/index';
import DeleteGraphModal from '../DeleteGraphDialog/index';
import { CatalogCommentDialog } from '../CatalogCommentDialog';
import { CommentIcon, CommentPreview } from '../CommentPopover';
import { isTemporaryGraph } from '../comments';

export interface GraphListProps {
  onView?: (name: string) => void;
  onCreate?: () => void;
}

function GraphList({ onView, onCreate }: GraphListProps) {
  const schemaStore = useSchema();
  const theme = useTheme();
  const { currentSchema } = schemaStore;
  const isDarkMode = theme.palette.mode === 'dark';
  const { t } = useTranslation('common');
  const [graphTypes, setGraphTypes] = useState<GraphType[]>([]);
  const [dataLoaded, setDataLoaded] = useState<boolean>(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState<boolean>(false);
  const [deleteModalGraphName, setDeleteModalGraphName] = useState<string | null>(null);
  const [commentGraph, setCommentGraph] = useState<string>();
  const readComment = useCallback(() => schemaStore.getGraphComment(commentGraph!), [schemaStore, commentGraph]);

  useEffect(() => {
    const release = schemaStore.observeCardList('graphs');
    fetchData();
    return release;
  }, []);

  const fetchData = async () => {
    setDataLoaded(false);
    Promise.all([schemaStore.getGraphTypes(), schemaStore.updateGraphsBySchema()])
      .then(([graphTypes]) => {
        setGraphTypes(graphTypes);
      })
      .catch(() => {})
      .finally(() => {
        setDataLoaded(true);
      });
  };

  const handleDeleteGraph = async () => {
    if (deleteModalGraphName) {
      const res = await schemaStore.dropGraph(deleteModalGraphName);
      if (res.code === 0) {
        await schemaStore.updateGraphsBySchema();
      }
      setDeleteModalOpen(false);
      setDeleteModalGraphName(null);
    }
  };

  const graphMap = graphTypes.map((graphType) => ({
    graphTypeName: graphType.graph_type,
    graphs: currentSchema.graphs.filter((graph) => graph.graph_type === graphType.graph_type) || [],
  }));

  const handleViewGraphInfo = (graphItem: GraphItem) => () => {
    const key = generateTreeNodeKey(SchemaItemType.GraphDescItem, {
      graphName: graphItem.graph,
    });
    schemaStore.updateSelectedKeys([key]);
    onView?.(graphItem.graph);
  };

  if (dataLoaded && (!graphMap?.length || graphMap.every(({ graphs }) => !graphs.length))) {
    return (
      <EmptyGraph
        title={t('createGraph', { ns: 'graphtype' })}
        description={[t('emptyGraphDes1', { ns: 'graphtype' }), t('emptyGraphDes2', { ns: 'graphtype' })]}
        slotProps={{
          emptyImgSrc: isDarkMode ? emptyGraphDarkImg : emptyGraphImg,
        }}
        buttonProps={
          onCreate
            ? {
                okText: t('create', { ns: 'common' }),
                handleOk: onCreate,
              }
            : undefined
        }
      />
    );
  }

  return (
    <Container maxWidth={false}>
      <Box display="flex" justifyContent="space-between">
        <Typography
          variant="h3"
          fontSize={20}
          fontWeight={500}
          lineHeight={'36px'}
          color={theme.palette.vesoft.textColor1}
        >
          {`${t('graphList', { ns: 'route' })} (${currentSchema?.graphs.length || 0})`}
        </Typography>
        <Box>
          {/* <Button onClick={goToSketchList} variant="outlined" color="primary" sx={{ marginRight: 2 }}>
            {t('sketchBtn', { ns: 'graphtype', number: sketchNum })}
          </Button> */}
          {onCreate && (
            <Button onClick={onCreate} startIcon={<AddFilled />} variant="contained" color="primary">
              {t('createGraph')}
            </Button>
          )}
        </Box>
      </Box>
      {schemaStore.commentSupport === 'unavailable' && (
        <Alert
          variant="outlined"
          severity="warning"
          sx={{ mt: 2 }}
          action={
            <Button color="inherit" size="small" onClick={fetchData}>
              {t('retry')}
            </Button>
          }
        >
          {t('commentVersionUnavailable', { ns: 'graphtype' })}
        </Alert>
      )}
      <Box mt={2}>
        <List sx={{ width: '100%', paddingTop: 0 }} component="nav">
          {graphMap.map(({ graphTypeName, graphs }, index: number) => (
            <CollapseItem
              title={
                <Box sx={{ display: 'flex', alignItems: 'center', fontSize: 16, mb: theme.spacing(0.5) }}>
                  <SpaceDashboardFilled sx={{ mr: theme.spacing(0.5), color: theme.palette.vesoft.v2.text3 }} />
                  {`${graphTypeName}(${graphs.length})`}
                </Box>
              }
              key={index}
              defaultOpen
              slots={{
                subItemSx: {
                  pl: 0,
                },
                container: {
                  sx: {
                    mb: 2,
                  },
                },
              }}
            >
              <Grid container spacing={2}>
                {graphs.map((graphItem, idx) => (
                  <Grid size={{ xs: 12, md: 6, xl: 4 }} key={`schema_graphList_${idx}`}>
                    <ListCard
                      description={
                        schemaStore.commentSupport === 'supported' && graphItem.comment?.trim() ? (
                          <CommentPreview value={graphItem.comment} label={t('comment', { ns: 'graphtype' })} />
                        ) : undefined
                      }
                      title={
                        <TitleEllipsis
                          title={graphItem.graph}
                          slotProps={{
                            maxWidth: '100%',
                            fontSize: 15,
                            fontWeight: 500,
                            color: theme.palette.vesoft.v2.text2,
                          }}
                        />
                      }
                      onClick={handleViewGraphInfo(graphItem)}
                      infos={[
                        {
                          label: t('index'),
                          value: graphItem.index_cnt,
                        },
                        {
                          label: t('owner'),
                          value: <TitleEllipsis title={graphItem.owner} slotProps={{ variant: 'inherit' }} />,
                        },
                      ]}
                      actions={
                        // <Box position="absolute" right={20} bottom={15}>
                        <Box>
                          <Dropdown
                            items={[
                              ...(schemaStore.commentSupport === 'supported'
                                ? [
                                    {
                                      icon: <CommentIcon />,
                                      label: t(isTemporaryGraph(graphItem.graph) ? 'viewComment' : 'editComment', {
                                        ns: 'graphtype',
                                      }),
                                      key: 'comment',
                                      onClick: () => setCommentGraph(graphItem.graph),
                                    },
                                  ]
                                : []),
                              {
                                icon: <DeleteOutline color="error" />,
                                label: <Typography color="error">{t('delete', { ns: 'graphtype' })}</Typography>,
                                key: 'delete',
                                onClick: () => {
                                  setDeleteModalGraphName(graphItem.graph);
                                  setDeleteModalOpen(true);
                                },
                              },
                            ]}
                            slotProps={{
                              popover: {
                                onMouseDown: (e) => e.stopPropagation(),
                                onClick: (e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                },
                              } as PopoverProps,
                            }}
                          >
                            <IconButton
                              size="small"
                              aria-label={t('manage')}
                              onClick={(e) => {
                                e.stopPropagation();
                              }}
                            >
                              <MoreHorizFilled
                                fontSize="medium"
                                sx={{
                                  color: theme.palette.vesoft.v2.text2,
                                }}
                              />
                            </IconButton>
                          </Dropdown>
                        </Box>
                      }
                    />
                  </Grid>
                ))}
              </Grid>
            </CollapseItem>
          ))}
        </List>
      </Box>
      <DeleteGraphModal open={deleteModalOpen} onCancel={() => setDeleteModalOpen(false)} onOk={handleDeleteGraph} />
      {commentGraph && (
        <CatalogCommentDialog
          key={`${currentSchema.path}:${commentGraph}`}
          read={readComment}
          onClose={() => setCommentGraph(undefined)}
          save={
            isTemporaryGraph(commentGraph) ? undefined : (value) => schemaStore.alterGraphComment(commentGraph, value)
          }
        />
      )}
    </Container>
  );
}

export default observer(GraphList);
