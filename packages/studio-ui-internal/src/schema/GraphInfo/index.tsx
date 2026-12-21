import { Alert, Box, Button, ButtonGroup, Container } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';

import BreadCrumbs from '../../shared/BreadCrumbs';
import GraphIndex from './GraphIndex';
import StatsInfo from './StatsInfo';
import GroupButton from '../../shared/SegmentButton/index';
import TitleEllipsis from '../../shared/TitleEllipsis/index';
import { useSchema } from '../context';
import { useCatalogComment } from '../useCatalogComment';
import { getQueryError } from '../../shared/query';

enum GraphFunction {
  Index,
  Statistic,
  Overview,
}

export interface GraphInfoProps {
  graphName: string;
  onBack?: () => void;
}

function GraphInfo({ graphName, onBack }: GraphInfoProps) {
  const { t } = useTranslation(['graph', 'common']);
  const catalog = useSchema();
  const readComment = useCallback(
    () => catalog.getGraphComment(graphName),
    [catalog, graphName, catalog.currentSchema.path]
  );
  const {
    value: comment,
    failed,
    error,
    retry,
  } = useCatalogComment(catalog.commentSupport === 'supported' ? readComment : undefined);
  useEffect(() => {
    void catalog.loadCommentSupport();
  }, [catalog]);
  const [curTab, setCurTab] = useState<GraphFunction>(GraphFunction.Index);
  const FunctionTabs = [
    // {
    //   name: t('overview', { ns: 'common' }),
    //   type: GraphFunction.Overview,
    // },
    {
      name: t('index', { ns: 'common' }),
      type: GraphFunction.Index,
    },
    {
      name: t('statistic', { ns: 'common' }),
      type: GraphFunction.Statistic,
    },
  ];

  const getBreadCrumbItems = () => {
    const items = [
      {
        title: t('graphList', { ns: 'route' }),
      },
      {
        title: (
          <TitleEllipsis
            title={graphName}
            description={comment}
            maxWidth={500}
            slotProps={{
              component: 'span',
              display: 'block',
            }}
          />
        ),
      },
    ];
    return items;
  };

  return (
    <Container maxWidth="xl">
      <Box display="flex" alignItems="center" gap={1} minHeight={32}>
        <BreadCrumbs
          onBack={() => {
            onBack?.();
          }}
          items={getBreadCrumbItems()}
        />
      </Box>
      {failed && (
        <Alert
          severity="error"
          sx={{ mt: 2 }}
          action={
            <Button size="small" color="inherit" onClick={retry}>
              {t('common:retry')}
            </Button>
          }
        >
          {getQueryError(error, t('commentLoadFailed', { ns: 'graphtype' }))}
        </Alert>
      )}
      {catalog.commentSupport === 'unavailable' && (
        <Alert
          severity="warning"
          sx={{ mt: 2 }}
          action={
            <Button size="small" color="inherit" onClick={catalog.loadCommentSupport}>
              {t('common:retry')}
            </Button>
          }
        >
          {t('commentVersionUnavailable', { ns: 'graphtype' })}
        </Alert>
      )}
      <Box width="100%" height="100%" display="flex" justifyContent="center" mt={2}>
        <ButtonGroup>
          {FunctionTabs.map((tab) => (
            <GroupButton active={curTab === tab.type} key={tab.type} onClick={() => setCurTab(tab.type)}>
              {tab.name}
            </GroupButton>
          ))}
        </ButtonGroup>
      </Box>
      <Box mt={2}>
        {curTab === GraphFunction.Index && <GraphIndex graphName={graphName} />}
        {curTab === GraphFunction.Statistic && <StatsInfo graphName={graphName} />}
      </Box>
    </Container>
  );
}

export default observer(GraphInfo);
