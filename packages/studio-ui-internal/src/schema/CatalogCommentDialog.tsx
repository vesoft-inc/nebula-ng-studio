import { useEffect, useRef, useState } from 'react';
import { Alert, Button, CircularProgress, Stack, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Modal } from '../shared/Modal';
import { getQueryError } from '../shared/query';
import { commentInput } from './CommentPopover';
import { useCatalogComment } from './useCatalogComment';

interface CatalogCommentDialogProps {
  read: () => Promise<string>;
  onClose: () => void;
  save?: (comment: string) => Promise<{ code: number; message?: string }>;
}

export function CatalogCommentDialog({ read, onClose, save }: CatalogCommentDialogProps) {
  const { t } = useTranslation(['graphtype', 'common']);
  const { value, failed, error, retry } = useCatalogComment(read);
  const [draft, setDraft] = useState<string>();
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const active = useRef(false);
  const pending = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const submit = async () => {
    if (pending.current || value === undefined || !save) return;
    if (draft === undefined || draft === value) {
      onClose();
      return;
    }
    pending.current = true;
    setSaving(true);
    setSaveError('');
    const fallback = t('commentSaveFailed');
    try {
      const result = await save(draft);
      if (!active.current) return;
      if (result.code !== 0) {
        setSaveError(getQueryError(result, fallback));
        return;
      }
      onClose();
    } catch (failure) {
      if (active.current) setSaveError(getQueryError(failure, fallback));
    } finally {
      pending.current = false;
      if (active.current) setSaving(false);
    }
  };
  return (
    <Modal
      open
      title={save ? t('editComment') : t('viewComment')}
      onCancel={() => {
        if (!pending.current) onClose();
      }}
      onOk={save ? submit : undefined}
      footer={save ? undefined : false}
      slotProps={{
        content: {
          sx: {
            '&&': { width: 520, maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', overflowY: 'auto' },
          },
        },
        footer: {
          okText: t('common:confirm'),
          cancelText: t('common:cancel'),
          slotProps: {
            okButton: { loading: saving, disabled: saving || value === undefined },
            cancelButton: { disabled: saving },
          },
        },
      }}
    >
      <Stack spacing={2} pt={1.5} pb={save ? 0.5 : 3}>
        {failed ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" size="small" onClick={retry}>
                {t('common:retry')}
              </Button>
            }
          >
            {getQueryError(error, t('commentLoadFailed'))}
          </Alert>
        ) : value === undefined ? (
          <CircularProgress size={24} />
        ) : (
          <TextField
            {...commentInput}
            size="small"
            minRows={3}
            maxRows={8}
            label={t('comment')}
            value={draft ?? value}
            slotProps={{ input: { readOnly: !save }, inputLabel: { shrink: true } }}
            onChange={save ? (event) => setDraft(event.target.value) : undefined}
            disabled={saving}
          />
        )}
        {saveError && <Alert severity="error">{saveError}</Alert>}
      </Stack>
    </Modal>
  );
}
