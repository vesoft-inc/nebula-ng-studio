import { Alert, Box, Button, Grid, useTheme } from '@mui/material';
import { Modal } from '../../shared/index';

import { useTranslation } from 'react-i18next';
import { FormContainer, SelectElement, TextFieldElement, useForm } from 'react-hook-form-mui';
import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useModal } from '../../shared/useModal';
import { GraphType } from '../types';
import type SchemaController from '../SchemaController';
import { commentInput } from '../CommentPopover';
import { getQueryError } from '../../shared/query';

export interface CreateGraphFormValues {
  graphType: string;
  graphName: string;
  comment?: string;
}

interface CreateGraphModalProps {
  open: boolean;
  graphTypes: GraphType[];
  catalog?: SchemaController;
  onCancel?: () => void;
  onOk?: () => void;
  onCreate: (values: CreateGraphFormValues) => Promise<{ code: number; message?: string }>;
}

const getDefaultValues = () => ({
  graphType: '',
  graphName: '',
  comment: '',
});

const CreateGraphModal = (props: CreateGraphModalProps) => {
  const { open, onCancel, graphTypes, catalog, onOk, onCreate } = props;
  const theme = useTheme();
  const form = useForm<CreateGraphFormValues>({
    defaultValues: getDefaultValues(),
  });

  const { message } = useModal();

  const { t } = useTranslation(['graphtype', 'common']);
  const [error, setError] = useState('');
  const active = useRef<symbol | undefined>(undefined);
  const pending = useRef(false);
  const canComment = catalog?.commentSupport === 'supported';
  const { isSubmitting } = form.formState;

  const onSubmit = async (values: CreateGraphFormValues) => {
    if (pending.current || !active.current) return;
    const request = active.current;
    pending.current = true;
    setError('');
    const { graphName, graphType, comment } = values;
    const fallback = t('createGraphFailed');
    try {
      const res = await onCreate({ graphName, graphType, ...(canComment && comment ? { comment } : {}) });
      if (request !== active.current) return;
      if (res.code === 0) {
        message.success(t('createGraphSuccess'));
        onOk?.();
      } else {
        setError(getQueryError(res, fallback));
      }
    } catch (failure) {
      if (request === active.current && !(failure instanceof Error && failure.name === 'AbortError'))
        setError(getQueryError(failure, fallback));
    } finally {
      if (request === active.current) pending.current = false;
    }
  };

  useEffect(() => {
    if (open) {
      active.current = Symbol('create-graph');
      pending.current = false;
      form.reset(getDefaultValues());
      setError('');
      void catalog?.loadCommentSupport();
    }
    return () => {
      active.current = undefined;
    };
  }, [open, catalog]);

  return (
    <Modal
      title={t('createGraph', { ns: 'graphtype' })}
      open={open}
      slotProps={{
        footer: {
          onOk: form.handleSubmit(onSubmit),
          okText: t('confirm', { ns: 'common' }),
          cancelText: t('cancel', { ns: 'common' }),
          slotProps: { okButton: { loading: isSubmitting }, cancelButton: { disabled: isSubmitting } },
        },
      }}
      onCancel={() => {
        if (!pending.current) onCancel?.();
      }}
    >
      <Box sx={{ padding: `${theme.spacing(2)} ${theme.spacing(3)}` }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        {catalog?.commentSupport === 'unavailable' && (
          <Alert
            severity="warning"
            sx={{ mb: 2 }}
            action={
              <Button size="small" color="inherit" onClick={catalog.loadCommentSupport}>
                {t('common:retry')}
              </Button>
            }
          >
            {t('commentVersionUnavailable')}
          </Alert>
        )}
        <FormContainer formContext={form}>
          <Grid container rowSpacing={2}>
            <Grid size={{ md: 12 }}>
              <SelectElement
                label={t('graphType', { ns: 'graphtype' })}
                name="graphType"
                required
                fullWidth
                size="small"
                options={graphTypes}
                onChange={(item) => {
                  form.setValue('graphType', item);
                }}
                labelKey="graph_type"
                valueKey="graph_type"
                SelectProps={{
                  MenuProps: {
                    slotProps: {
                      paper: {
                        sx: {
                          maxHeight: 300,
                          overflowY: 'auto',
                        },
                      },
                    },
                  },
                }}
              />
            </Grid>
            <Grid size={{ md: 12 }} rowSpacing={2}>
              <TextFieldElement
                size="small"
                label={t('graphName', { ns: 'graphtype' })}
                name="graphName"
                required
                fullWidth
              />
            </Grid>
            {canComment && (
              <Grid size={12}>
                <TextFieldElement {...commentInput} name="comment" label={t('comment')} size="small" />
              </Grid>
            )}
          </Grid>
        </FormContainer>
      </Box>
    </Modal>
  );
};

export default observer(CreateGraphModal);
