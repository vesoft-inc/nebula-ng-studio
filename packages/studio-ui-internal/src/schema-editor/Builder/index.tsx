import { Alert, Box, Button, ButtonGroup, CircularProgress, Container, Tooltip, useTheme } from '@mui/material';
import BreadCrumbs from '../../shared/BreadCrumbs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { observer } from 'mobx-react-lite';
import { FormContainer, TextFieldElement, useForm } from 'react-hook-form-mui';
import domtoimage from 'dom-to-image';

import { useModal } from '../../shared/useModal';
import { useGraphTypeStore } from '../context';
import {
  ActionContainer,
  ContentContainer,
  CreateGraphContainer,
  FooterContainer,
  StepContainer,
  TableContainer,
} from './styles';
import VisualBuilder from './VisualBuilder/index';
import NodeTypeTable from './NodeType/index';
import EdgeTypeTable from './EdgeType/index';
import Preview from './Preview';
import { GraphTypeBuildMode } from '../../schema/types';
import { ActiveItemInfo } from '../SchemaEditorState';
import LabelTable from './LabelTable/index';
import {
  formatGraphTypePreview,
  generateAlterGraphTypeSteps,
  generateCreateGraphTypeGQL,
  type GraphTypeStep,
  PropertyNameConflictError,
  UnloadedPropertyCommentError,
} from './VisualBuilder/util';
import { CloseFilled, EditFilled } from '@vesoft-inc/icons';

import { VisualEditorType } from '../../shared/constants';
import GroupButton from '../../shared/SegmentButton/index';
import TitleEllipsis from '../../shared/TitleEllipsis';
import { getNodesBounds, getViewportForBounds } from '@xyflow/react';
import { MassiveGraphConfirmMask } from './VisualBuilder/MassiveGraphConfirmMask';
import { validateGraphTypeDecimals, validateGraphTypePrimaryKeys } from './validation';
import { getGraphTypeSubmissionError } from './submissionError';
import { CommentPopover } from '../../schema/CommentPopover';

enum CreateGraphTypeStep {
  create,
  preview,
}

enum CreateFunction {
  VisualBuilder,
  NodeType,
  EdgeType,
  Label,
  Index,
}

interface FunctionTabs {
  name: string;
  type: CreateFunction;
}

const thumbnailMaxWidth = 195;
const thumbnailMaxHeight = 113;

export interface SchemaEditorProps {
  mode: GraphTypeBuildMode;
  graphTypeName?: string;
  sketchId?: number;
  onSaved?: (graphTypeName: string) => void;
  onBack?: () => void;
  onEdit?: (graphTypeName: string) => void;
  onView?: (graphTypeName: string) => void;
}

function GraphTypeBuilder(props: SchemaEditorProps) {
  const { mode, sketchId, onSaved, onBack, onEdit, onView } = props;
  const params = { graphTypeName: props.graphTypeName };
  const rootRef = useRef<HTMLDivElement>(null);
  const theme = useTheme();
  const { t } = useTranslation(['graphtype', 'common']);
  const [curStep, setCurStep] = useState<CreateGraphTypeStep>(CreateGraphTypeStep.create);
  const graphtypeStore = useGraphTypeStore();
  const [curTab, setCurTab] = useState<CreateFunction>(CreateFunction.VisualBuilder);
  const message = useModal().message;
  const [previewSteps, setPreviewSteps] = useState<(GraphTypeStep | { gql: string; saved?: never })[]>([]);
  const [pendingInvalidItem, setPendingInvalidItem] = useState<ActiveItemInfo | null>(null);
  const [submissionError, setSubmissionError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryingComments, setRetryingComments] = useState(false);
  const submittingRef = useRef<symbol | null>(null);
  const readonlyMode = mode === GraphTypeBuildMode.Readonly;
  const existing = mode === GraphTypeBuildMode.Edit || readonlyMode;
  const { schemaStore: schema, catalog } = graphtypeStore;
  const commentsEnabled = catalog?.commentSupport === 'supported';
  const graphTypeReady = !existing || (!!schema && schema.graphTypeLoaded !== false);
  const commentsPending = retryingComments || schema?.loadingComments;

  const FunctionTabs = useMemo<FunctionTabs[]>(
    () => [
      {
        name: t('visualBuilder', { ns: 'graphtype' }),
        type: CreateFunction.VisualBuilder,
      },
      {
        name: t('nodeType', { ns: 'graphtype' }),
        type: CreateFunction.NodeType,
      },
      {
        name: t('edgeType', { ns: 'graphtype' }),
        type: CreateFunction.EdgeType,
      },
      {
        name: t('label', { ns: 'graphtype' }),
        type: CreateFunction.Label,
      },
    ],
    [t]
  );

  const form = useForm({
    defaultValues: {
      graphTypeName: '',
    },
  });
  const graphTypeName = form.watch('graphTypeName');
  const isLegacyRename = () => !commentsEnabled && form.getValues('graphTypeName') !== schema?.graphtypeName;
  const getPrimaryKeyErrors = () => {
    // Preserve the legacy rename-only workflow for older databases.
    if (mode === GraphTypeBuildMode.Edit && isLegacyRename()) return [];
    return validateGraphTypePrimaryKeys({
      mode,
      nodeTypeList: graphtypeStore.schemaStore?.nodeTypeList.slice() || [],
      originalNodeTypeList: graphtypeStore.schemaStore?.originalNodeTypeList || [],
    });
  };

  useEffect(() => {
    if (!existing) void catalog?.loadCommentSupport();
  }, [existing, catalog]);

  useEffect(() => {
    setCurStep(CreateGraphTypeStep.create); // Reset to initial status on location change (menu item changed)
    setPreviewSteps([]);
    setPendingInvalidItem(null);
    setSubmissionError('');
    setIsSubmitting(false);
    setRetryingComments(false);
    submittingRef.current = null;
    graphtypeStore.updateMode(mode);
    const load = (pending?: Promise<unknown>) =>
      pending?.catch((error) => {
        if (active)
          setSubmissionError(getGraphTypeSubmissionError(error, t('graphTypeSubmitFailed', { ns: 'graphtype' })));
      });
    let active = true;
    switch (mode) {
      case GraphTypeBuildMode.Create:
        graphtypeStore.initSchemaStore();
        break;
      case GraphTypeBuildMode.Edit:
      case GraphTypeBuildMode.Readonly: {
        const { graphTypeName } = params;
        if (graphTypeName) {
          graphtypeStore.initSchemaStore();
          load(graphtypeStore.schemaStore?.transformGraphTypeToEditorFromDDL(graphTypeName));
        }
        break;
      }
      case GraphTypeBuildMode.Sketch: {
        if (sketchId) {
          graphtypeStore.initSchemaStore();
          load(graphtypeStore.schemaStore?.transformGrapTypeBySketch(sketchId));
        }
        break;
      }
      default:
        break;
    }
    return () => {
      active = false;
      submittingRef.current = null;
      graphtypeStore.destroySchemaStore();
    };
  }, [mode, props.graphTypeName, sketchId, graphtypeStore]);

  useEffect(() => {
    const graphTypeName = graphtypeStore.schemaStore?.graphtypeName;
    if (graphTypeName) {
      form.reset({
        graphTypeName,
      });
    } else {
      form.reset({
        graphTypeName: '',
      });
    }
  }, [graphtypeStore.schemaStore?.graphtypeName]);

  useEffect(() => {
    setSubmissionError('');
  }, [graphTypeName, curStep]);

  const validateSchema = () => {
    const schema = graphtypeStore.schemaStore;
    const decimalError = validateGraphTypeDecimals(schema?.nodeTypeList || [], schema?.edgeTypeList || [])[0];
    const firstError = getPrimaryKeyErrors()[0];
    if (!firstError && !decimalError) return true;
    setCurStep(CreateGraphTypeStep.create);
    setCurTab(CreateFunction.VisualBuilder);
    setHasConfirmedHeavyRender(true);
    if (firstError) setPendingInvalidItem({ type: VisualEditorType.Tag, value: firstError.node });
    else if (decimalError) {
      const node = schema?.nodeTypeList.find((node) => node.id === decimalError.entity.id);
      const edge = schema?.edgeTypeList.find((edge) => edge.id === decimalError.entity.id);
      if (node) setPendingInvalidItem({ type: VisualEditorType.Tag, value: node });
      else if (edge) setPendingInvalidItem({ type: VisualEditorType.Edge, value: edge });
    }
    return false;
  };

  const handeNextClick = () => {
    form.handleSubmit(() => {
      if (!graphTypeReady || commentsPending || !validateSchema()) return;
      const steps = prepareStatements();
      if (!steps) return;
      setPreviewSteps(steps);
      setCurStep(CreateGraphTypeStep.preview);
    })();
  };

  const handlePreviousClick = () => {
    setPreviewSteps([]);
    setCurStep(curStep - 1);
  };

  const retryComments = async () => {
    setRetryingComments(true);
    try {
      await catalog?.loadCommentSupport();
      if (schema?.signal.aborted || !existing) return;
      graphtypeStore.canvasStore?.selectItem(null);
      await schema?.loadGraphTypeComments();
    } finally {
      if (!schema?.signal.aborted) setRetryingComments(false);
    }
  };

  const retryGraphType = async () => {
    if (!schema || !props.graphTypeName) return;
    setSubmissionError('');
    try {
      await schema.transformGraphTypeToEditorFromDDL(props.graphTypeName);
    } catch (error) {
      if (!schema.signal.aborted) setSubmissionError(getGraphTypeSubmissionError(error, t('graphTypeSubmitFailed')));
    }
  };

  const getCreateGraphTypeNgql = () => {
    const { graphTypeName } = form.getValues();
    const nodeTypeList = graphtypeStore.schemaStore?.nodeTypeList || [];
    const edgeTypeList = graphtypeStore.schemaStore?.edgeTypeList || [];
    return generateCreateGraphTypeGQL(
      { graphTypeName, nodeTypeList, edgeTypeList, comment: schema?.comment },
      commentsEnabled
    );
  };

  const detectNameConflicts = (): string[] => {
    if (!schema) return [];
    const reusedNames = (original: { id: string; name: string }[], current: { id: string; name: string }[]) => {
      const owners = new Map(original.map(({ id, name }) => [name, id]));
      return current.filter(({ id, name }) => owners.has(name) && owners.get(name) !== id).map(({ name }) => name);
    };
    return [
      ...reusedNames(schema.originalNodeTypeList, schema.nodeTypeList).map((name) => `${t('nodeType')}: ${name}`),
      ...reusedNames(schema.originalEdgeTypeList, schema.edgeTypeList).map((name) => `${t('edgeType')}: ${name}`),
    ];
  };

  const getAlterSteps = () => {
    if (!schema?.graphtypeName) return [];
    const {
      graphtypeName: original_graphType,
      nodeTypeList,
      edgeTypeList,
      originalEdgeTypeList,
      originalNodeTypeList,
    } = schema;
    const curGraphTypeName = form.getValues('graphTypeName');
    const original = {
      graphTypeName: original_graphType,
      comment: schema.originalComment,
      nodeTypeList: originalNodeTypeList,
      edgeTypeList: originalEdgeTypeList,
      propertyDefinitions: schema.originalPropertyDefinitions,
    };
    if (isLegacyRename()) {
      return generateAlterGraphTypeSteps(original, { ...original, graphTypeName: curGraphTypeName });
    }
    return generateAlterGraphTypeSteps(
      original,
      { graphTypeName: curGraphTypeName, nodeTypeList, edgeTypeList, comment: schema.comment },
      { requirePropertyComments: !!catalog && catalog.commentSupport !== 'unsupported' }
    );
  };

  const prepareStatements = () => {
    if (mode !== GraphTypeBuildMode.Edit) return [{ gql: getCreateGraphTypeNgql(), saved: undefined }];
    try {
      return getAlterSteps();
    } catch (error) {
      if (error instanceof PropertyNameConflictError) {
        setSubmissionError(t('propertyNameConflict', { property: error.message }));
        return undefined;
      }
      setSubmissionError(
        error instanceof UnloadedPropertyCommentError
          ? t('propertyCommentUnavailable', { property: error.property })
          : getGraphTypeSubmissionError(error, t('graphTypeSubmitFailed'))
      );
      return undefined;
    }
  };

  const handleCreateGraphType = async () => {
    if (submittingRef.current || readonlyMode || !graphTypeReady || commentsPending) return;
    setSubmissionError('');
    if (!validateSchema()) return;
    if (mode === GraphTypeBuildMode.Edit && !isLegacyRename()) {
      const conflicts = detectNameConflicts();
      if (conflicts.length) {
        setSubmissionError(t('nameConflictError', { names: conflicts.join(', ') }));
        return;
      }
    }
    const current = prepareStatements();
    if (!current) return;
    // A version or metadata retry can change the plan while the preview is open.
    if (current.length !== previewSteps.length || current.some(({ gql }, i) => gql !== previewSteps[i].gql)) {
      setPreviewSteps(current);
      setSubmissionError(t(current.length ? 'previewChanged' : 'updateContentEmptyError'));
      return;
    }
    const steps = previewSteps;
    if (!steps.length) {
      setSubmissionError(t('updateContentEmptyError'));
      return;
    }

    const previousName = schema?.graphtypeName;
    const nextName = form.getValues('graphTypeName');
    const request = Symbol('graph-type-submission');
    submittingRef.current = request;
    setIsSubmitting(true);
    const fallback = t('graphTypeSubmitFailed', { ns: 'graphtype' });
    let completed = 0;
    const showFailure = (error: unknown) => {
      const detail = getGraphTypeSubmissionError(error, fallback);
      setSubmissionError(completed ? t('partialGraphTypeSave', { completed, total: steps.length, detail }) : detail);
      setPreviewSteps(steps.slice(completed));
    };
    try {
      for (const { gql, saved } of steps) {
        const res = await graphtypeStore.services.execute(gql, {
          errTip: false,
          ...(schema?.signal ? { signal: schema.signal } : {}),
        });
        if (submittingRef.current !== request || schema?.signal?.aborted) return;
        if (res?.code !== 0) {
          showFailure(res);
          return;
        }
        completed += 1;
        catalog?.invalidateGraphTypeMetadata(previousName ?? nextName);
        if (saved) schema?.acceptSavedGraphType(saved);
      }
      if (mode === GraphTypeBuildMode.Edit && previousName && nextName && previousName !== nextName) {
        // The detail page reads the new layout immediately. A failed migration must not undo a successful rename.
        const layout = graphtypeStore.canvasStore?.getCanvasLayout() ?? {};
        await graphtypeStore.services.layouts?.migrate?.(previousName, nextName, layout).catch(() => {});
        if (submittingRef.current !== request || schema?.signal?.aborted) return;
      }
      message.success(
        t(mode === GraphTypeBuildMode.Edit ? 'alterGraphTypeSuccess' : 'createGraphTypeSuccess', { ns: 'graphtype' })
      );
      onSaved?.(nextName);
    } catch (error) {
      if (submittingRef.current === request && !schema?.signal?.aborted) showFailure(error);
    } finally {
      if (submittingRef.current === request) {
        submittingRef.current = null;
        setIsSubmitting(false);
      }
    }
  };

  const generateThumbnail = (dataUrl: string) =>
    new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const ratio = Math.min(thumbnailMaxWidth / img.width, thumbnailMaxHeight / img.height);
        const scaleBy = 2;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(img.width * ratio * scaleBy, 1);
        canvas.height = Math.max(img.height * ratio * scaleBy, 1);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = dataUrl;
    });

  const filter = (node: Node) => {
    if (node instanceof SVGElement) {
      const classname = typeof node.className === 'string' ? node.className : node.className.baseVal;
      return (
        !classname?.includes('activeNode') &&
        !classname?.includes('ve-link-points') &&
        !classname?.includes('ve-shdow-path')
      );
    }
    return true;
  };

  const getReactFlowSnapshot = async () => {
    const instance = graphtypeStore.canvasStore?.instance;
    const flowElement = rootRef.current?.querySelector('.react-flow__viewport') as HTMLElement | null;
    if (!instance || !flowElement) return null;

    const nodes = instance.getNodes();
    const edges = instance.getEdges();
    if (!nodes.length && !edges.length) return null;

    const bounds = getNodesBounds(nodes);
    const exportWidth = Math.max(bounds.width, flowElement.clientWidth, 1);
    const exportHeight = Math.max(bounds.height, flowElement.clientHeight, 1);
    const viewport = getViewportForBounds(bounds, exportWidth, exportHeight, 0.1, 4, 0.2);

    try {
      const dataUrl = await domtoimage.toPng(flowElement, {
        width: exportWidth,
        height: exportHeight,
        bgcolor: 'transparent',
        filter,
        style: {
          width: `${exportWidth}px`,
          height: `${exportHeight}px`,
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
          transformOrigin: 'top left',
        },
      });

      return generateThumbnail(dataUrl);
    } catch (error) {
      console.error(error);
      return null;
    }
  };

  const handleSaveSketch = () => {
    form.handleSubmit(async (values) => {
      const nodeTypeList = graphtypeStore.schemaStore?.nodeTypeList || [];
      const edgeTypeList = graphtypeStore.schemaStore?.edgeTypeList || [];
      if (!nodeTypeList.length && !edgeTypeList.length) {
        message.error(t('sketchContentEmptyError', { ns: 'graphtype' }));
        return;
      }
      const baseUrl = await getReactFlowSnapshot();
      if (!baseUrl) {
        message.error(t('sketchContentEmptyError', { ns: 'graphtype' }));
        return;
      }
      const params = {
        name: values.graphTypeName,
        // ifNotExists: values.ifNotExists,
        schema: JSON.stringify({
          comment: schema?.comment,
          nodes: nodeTypeList,
          edges: edgeTypeList,
        }),
        snapshot: baseUrl,
      };
      const res = await graphtypeStore.services.sketches?.create(params);
      if (res?.code === 0) {
        message.success(t('sketchSaveSuccess', { ns: 'graphtype' }));
      }
    })();
  };

  const getBreadCrumbItems = () => [
    { title: t('graphtype', { ns: 'route' }) },
    ...(props.graphTypeName
      ? [
          {
            title: (
              <TitleEllipsis
                title={props.graphTypeName}
                description={commentsEnabled && existing ? schema?.comment : undefined}
              />
            ),
          },
        ]
      : []),
    ...(mode === GraphTypeBuildMode.Readonly
      ? []
      : [
          {
            title: t(
              mode === GraphTypeBuildMode.Edit ? 'manage' : mode === GraphTypeBuildMode.Sketch ? 'sketch' : 'create',
              { ns: 'route' }
            ),
          },
        ]),
  ];

  // Warn the user before rendering very large graphs that can degrade performance.
  const HEAVY_GRAPH_THRESHOLD = 5000;
  const [hasConfirmedHeavyRender, setHasConfirmedHeavyRender] = useState(false);
  const totalElements =
    (graphtypeStore.schemaStore?.nodeTypeList?.length || 0) + (graphtypeStore.schemaStore?.edgeTypeList?.length || 0);
  const shouldConfirmHeavyRender = !hasConfirmedHeavyRender && totalElements >= HEAVY_GRAPH_THRESHOLD;
  useEffect(() => {
    setHasConfirmedHeavyRender(false);
  }, [graphtypeStore.schemaStore?.graphtypeName]);

  useEffect(() => {
    if (
      !pendingInvalidItem ||
      curStep !== CreateGraphTypeStep.create ||
      curTab !== CreateFunction.VisualBuilder ||
      shouldConfirmHeavyRender
    ) {
      return;
    }
    // Builder initialization and StrictMode replay reset selection; select after both finish.
    const timeout = window.setTimeout(() => {
      graphtypeStore.canvasStore?.selectItem(pendingInvalidItem);
      setPendingInvalidItem(null);
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [pendingInvalidItem, curStep, curTab, shouldConfirmHeavyRender]);

  return (
    <ContentContainer ref={rootRef}>
      <Box display="flex" justifyContent="space-between">
        <Box display="flex" alignItems="center" gap={1} mb={2} minWidth={0} mr={1}>
          <BreadCrumbs onBack={onBack} items={getBreadCrumbItems()} />
        </Box>
        {readonlyMode && (
          <Box flexShrink={0}>
            <Button
              variant="outlined"
              startIcon={<EditFilled />}
              onClick={() => {
                const { graphTypeName } = params;
                if (!graphTypeName) return;
                onEdit?.(graphTypeName);
              }}
            >
              {t('editGraphType', { ns: 'graphtype' })}
            </Button>
          </Box>
        )}
        {mode === GraphTypeBuildMode.Edit && (
          <Button
            variant="outlined"
            startIcon={<CloseFilled color="error" />}
            color="error"
            onClick={() => {
              const { graphTypeName } = params;
              if (!graphTypeName) return;
              onView?.(graphTypeName);
            }}
          >
            {t('cancelEditGraphType', { ns: 'graphtype' })}
          </Button>
        )}
      </Box>
      {submissionError && (
        <Alert
          severity="error"
          sx={{ mb: 2, flexShrink: 0 }}
          action={
            !graphTypeReady &&
            !schema?.loadingGraphType && (
              <Button size="small" color="inherit" onClick={retryGraphType}>
                {t('common:retry')}
              </Button>
            )
          }
        >
          {submissionError}
        </Alert>
      )}
      {graphTypeReady && (schema?.commentReadError !== undefined || catalog?.commentSupport === 'unavailable') && (
        <Alert
          severity="warning"
          sx={{ mb: 2, flexShrink: 0 }}
          action={
            <Button size="small" color="inherit" disabled={commentsPending || isSubmitting} onClick={retryComments}>
              {t('common:retry')}
            </Button>
          }
        >
          {catalog?.commentSupport === 'unavailable'
            ? t('commentVersionUnavailable')
            : schema?.commentReadError || t('commentLoadFailed')}
        </Alert>
      )}
      {schema?.loadingGraphType && <CircularProgress size={24} sx={{ alignSelf: 'center', mt: 2 }} />}
      <StepContainer
        display={
          graphTypeReady && !schema?.loadingGraphType && curStep === CreateGraphTypeStep.create ? 'flex' : 'none'
        }
      >
        <Box display="flex" alignItems="center" flexWrap="wrap" gap={1}>
          {!readonlyMode && (
            <ActionContainer sx={{ gap: 1, maxWidth: '100%' }}>
              <FormContainer
                formContext={form}
                handleSubmit={(e) => {
                  e.preventDefault();
                  handeNextClick();
                }}
                FormProps={{
                  style: {
                    flexShrink: 0,
                  },
                }}
              >
                <TextFieldElement
                  label={t('graphTypeName', { ns: 'graphtype' })}
                  name="graphTypeName"
                  required
                  size="small"
                  fullWidth
                  sx={{ width: 220 }}
                  inputProps={{ disabled: curStep === CreateGraphTypeStep.preview }}
                />
              </FormContainer>
              {!existing && commentsEnabled && schema && (
                <Box width={200} minWidth={0}>
                  <CommentPopover value={schema.comment} onChange={schema.updateComment} />
                </Box>
              )}
            </ActionContainer>
          )}
          <Container maxWidth={false} sx={{ width: 'auto', flexGrow: 1, justifyContent: 'center', display: 'flex' }}>
            <ButtonGroup
              sx={{
                height: '36px',
              }}
            >
              {FunctionTabs.map((tab) => (
                <GroupButton active={curTab === tab.type} key={tab.type} onClick={() => setCurTab(tab.type)}>
                  {tab.name}
                </GroupButton>
              ))}
            </ButtonGroup>
          </Container>
        </Box>
        <CreateGraphContainer
          sx={{
            height: 'calc(100% - 48px)',
            display: curTab === CreateFunction.VisualBuilder ? 'block' : 'none',
            mt: 2,
          }}
        >
          {shouldConfirmHeavyRender ? (
            <MassiveGraphConfirmMask
              nodesCount={graphtypeStore.schemaStore?.nodeTypeList?.length || 0}
              edgesCount={graphtypeStore.schemaStore?.edgeTypeList?.length || 0}
              onConfirm={() => setHasConfirmedHeavyRender(true)}
            />
          ) : (
            <VisualBuilder key={params.graphTypeName} />
          )}
        </CreateGraphContainer>
        {curTab === CreateFunction.NodeType && (
          <TableContainer>
            <NodeTypeTable readonly={readonlyMode} />
          </TableContainer>
        )}
        {curTab === CreateFunction.EdgeType && (
          <TableContainer>
            <EdgeTypeTable readonly={readonlyMode} />
          </TableContainer>
        )}
        {curTab === CreateFunction.Label && (
          <TableContainer>
            <LabelTable />
          </TableContainer>
        )}
      </StepContainer>
      {curStep === CreateGraphTypeStep.preview && <Preview ngql={formatGraphTypePreview(previewSteps)} />}
      {!readonlyMode && (
        <FooterContainer sx={{ zIndex: theme.zIndex.drawer }}>
          {curStep === CreateGraphTypeStep.create &&
            curTab === CreateFunction.VisualBuilder &&
            graphtypeStore.services.sketches && (
              <Tooltip title={t('saveAsSketchHelp', { ns: 'graphtype' })} describeChild arrow>
                <Button variant="text" sx={{ mr: '10px' }} onClick={handleSaveSketch}>
                  {t('saveAsSketch', { ns: 'graphtype' })}
                </Button>
              </Tooltip>
            )}
          <Button
            disabled={curStep === CreateGraphTypeStep.create || isSubmitting}
            variant="outlined"
            onClick={handlePreviousClick}
            sx={{ width: '120px' }}
          >
            {t('previous', { ns: 'graphtype' })}
          </Button>
          {curStep === CreateGraphTypeStep.create && (
            <Button
              variant="contained"
              sx={{ ml: '10px', width: '120px' }}
              disabled={!graphTypeReady || schema?.loadingGraphType || commentsPending}
              onClick={handeNextClick}
            >
              {t('preview', { ns: 'graphtype' })}
            </Button>
          )}
          {curStep === CreateGraphTypeStep.preview && (
            <Button
              variant="contained"
              sx={{ ml: '10px', minWidth: '120px' }}
              onClick={handleCreateGraphType}
              disabled={commentsPending}
              loading={isSubmitting}
            >
              {(mode === GraphTypeBuildMode.Create || mode === GraphTypeBuildMode.Sketch) &&
                t('createGraphType', { ns: 'graphtype' })}
              {mode === 'edit' && t('commitEdit', { ns: 'graphtype' })}
            </Button>
          )}
        </FooterContainer>
      )}
    </ContentContainer>
  );
}

export default observer(GraphTypeBuilder);
