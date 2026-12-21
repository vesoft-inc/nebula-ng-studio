import { useId, useState, type MouseEvent } from 'react';
import { Box, Button, Popover, Stack, SvgIcon, TextField, Tooltip, Typography, type SvgIconProps } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { EditFilled } from '@vesoft-inc/icons';

const multilineStyle = {
  '& .MuiOutlinedInput-root': { height: 'auto', p: '6px 12px' },
  '& textarea.MuiInputBase-input': { p: 0 },
};

export const commentInput = {
  multiline: true,
  minRows: 2,
  maxRows: 4,
  fullWidth: true,
  sx: multilineStyle,
} as const;

// Keep the field one line high without stripping line breaks from a stored or pasted comment.
export const compactCommentInput = {
  multiline: true,
  rows: 1,
  fullWidth: true,
  inputProps: { wrap: 'off' },
  sx: multilineStyle,
} as const;

export function CommentIcon(props: SvgIconProps) {
  return (
    <SvgIcon {...props}>
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 3.5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7.5L5 21v-3.67a3 3 0 0 1-2-2.83v-8a3 3 0 0 1 3-3Z" />
        <path d="M7.5 8.5h9m-9 4h5.75" />
      </g>
    </SvgIcon>
  );
}

export function ReadonlyCommentField({ value }: { value?: string }) {
  const { t } = useTranslation('graphtype');
  return (
    <TextField
      fullWidth
      multiline
      sx={multilineStyle}
      size="small"
      label={t('comment')}
      value={value}
      slotProps={{ input: { readOnly: true } }}
    />
  );
}

export function CommentText({ value }: { value?: string }) {
  return (
    <Typography component="div" variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      {value}
    </Typography>
  );
}

export function CommentPreview({ value, label }: { value: string; label: string }) {
  return (
    <Typography
      component="div"
      variant="body2"
      color="text.secondary"
      role="note"
      aria-label={label}
      sx={{
        display: '-webkit-box',
        WebkitBoxOrient: 'vertical',
        WebkitLineClamp: 2,
        overflow: 'hidden',
        overflowWrap: 'anywhere',
        whiteSpace: 'pre-wrap',
      }}
    >
      {value}
    </Typography>
  );
}

export function CommentSummary({ value }: { value?: string }) {
  if (!value) return null;
  return (
    <Tooltip title={<CommentText value={value} />} describeChild arrow>
      <Typography component="div" variant="body2" noWrap sx={{ maxWidth: 240 }}>
        {value}
      </Typography>
    </Tooltip>
  );
}

export function CommentPopover({ value, onChange }: { value?: string; onChange: (value: string) => void }) {
  const { t } = useTranslation(['graphtype', 'common']);
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState('');
  const open = (event: MouseEvent<HTMLElement>) => {
    setDraft(value ?? '');
    setAnchor(event.currentTarget);
  };
  const actionLabel = t('comment');
  return (
    <>
      <Button
        type="button"
        size="small"
        aria-label={actionLabel}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-controls={anchor ? id : undefined}
        onClick={open}
        startIcon={<CommentIcon />}
        endIcon={value ? <EditFilled /> : undefined}
        sx={{
          minWidth: 0,
          maxWidth: '100%',
          textTransform: 'none',
          textDecoration: 'none',
          color: 'text.secondary',
          '& .MuiButton-startIcon': { mr: 0.75 },
          '& .MuiButton-endIcon': { ml: 0.75, '& > svg': { fontSize: 14 } },
          '&:hover': { textDecoration: 'none', bgcolor: 'action.hover' },
        }}
      >
        <Typography component="span" variant="body2" noWrap>
          {value || t('addComment')}
        </Typography>
      </Button>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { id, role: 'dialog', 'aria-label': actionLabel } }}
      >
        <Box width={320} maxWidth="calc(100vw - 40px)" p={2}>
          <TextField
            {...commentInput}
            autoFocus
            size="small"
            label={t('comment')}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Stack direction="row" gap={1} justifyContent="flex-end" mt={2}>
            <Button
              type="button"
              size="small"
              sx={{ '&, &:hover': { textDecoration: 'none' } }}
              onClick={() => setAnchor(null)}
            >
              {t('common:cancel')}
            </Button>
            <Button
              type="button"
              size="small"
              variant="contained"
              onClick={() => {
                onChange(draft);
                setAnchor(null);
              }}
            >
              {t('common:confirm')}
            </Button>
          </Stack>
        </Box>
      </Popover>
    </>
  );
}
