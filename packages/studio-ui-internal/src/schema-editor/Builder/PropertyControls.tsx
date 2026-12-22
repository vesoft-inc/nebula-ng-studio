import { useId, useState, type ReactNode } from 'react';
import { Box, Checkbox, IconButton, Popover, TextField, Tooltip, Typography } from '@mui/material';
import { TextFieldElement, useController, useFormContext, type FieldPath } from 'react-hook-form-mui';
import { useTranslation } from 'react-i18next';
import { DECIMAL_MAX_PRECISION, DECIMAL_MAX_SCALE, getDecimalParameterError } from '@nebula-contrib/studio-core/graph';
import { PropertyDataType } from '@nebula-contrib/studio-core/contracts';
import { HelpCircleOutline, MoreVertFilled } from '@vesoft-inc/icons';
import { compactCommentInput } from '../../schema/CommentPopover';
import type { INodeTypeItem, IProperty } from '../../schema/types';
import { PropertyBodyCell, PropertyHeaderCell } from './styles';

// Disable the view, not RHF's controller: immutable values must remain in submissions.
export function PropertyCheckbox({
  name,
  disabled,
  label,
}: {
  name: FieldPath<INodeTypeItem>;
  disabled?: boolean;
  label?: string;
}) {
  const { field } = useController<INodeTypeItem>({ name });
  return (
    <Checkbox
      checked={!!field.value}
      onChange={(_, checked) => field.onChange(checked)}
      onBlur={field.onBlur}
      inputRef={field.ref}
      name={field.name}
      disabled={disabled}
      size="small"
      inputProps={{ 'aria-label': label }}
    />
  );
}

interface PropertySettingsProps {
  index: number;
  property: IProperty;
  commentsEnabled: boolean;
  originalProperties?: IProperty[];
  definitionLocked?: boolean;
}

export function PropertySettings({
  index,
  property,
  commentsEnabled,
  originalProperties,
  definitionLocked = false,
}: PropertySettingsProps) {
  const { t } = useTranslation('graphtype');
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const label = t('propertySettings', { property: property?.name || index + 1 });
  const decimal = property?.type === PropertyDataType.DECIMAL;
  const showComment =
    commentsEnabled &&
    (property?.comment !== undefined || !originalProperties?.some((item) => item.id === property?.id));
  const width = (showComment ? 520 : 340) + (decimal ? 240 : 0);
  return (
    <>
      <IconButton
        size="small"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-controls={anchor ? id : undefined}
        onClick={(event) => setAnchor(event.currentTarget)}
      >
        <MoreVertFilled />
      </IconButton>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        slotProps={{ paper: { id, role: 'dialog', 'aria-label': label } }}
      >
        <Box
          sx={{
            display: 'grid',
            p: 2,
            width,
            maxWidth: 'calc(100vw - 32px)',
            boxSizing: 'border-box',
            gridTemplateColumns: `${decimal ? '120px 120px' : ''} max-content minmax(0, 1fr) ${showComment ? 'minmax(0, 1.4fr)' : ''}`,
            [`@media (max-width: ${width + 32}px)`]: {
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              '& > :last-child': showComment ? { gridColumn: '1 / -1' } : undefined,
            },
          }}
        >
          {decimal && (
            <>
              <DecimalField index={index} parameter="decimalPrecision" disabled={definitionLocked} />
              <DecimalField index={index} parameter="decimalScale" disabled={definitionLocked} />
            </>
          )}
          <SettingsColumn label={t('nullable')}>
            <PropertyCheckbox name={`properties.${index}.nullable`} disabled={definitionLocked} label={t('nullable')} />
          </SettingsColumn>
          <SettingsColumn label={t('defaultValue')}>
            <TextFieldElement
              size="small"
              fullWidth
              name={`properties.${index}.default`}
              InputProps={{ disabled: definitionLocked }}
              inputProps={{ 'aria-label': t('defaultValue') }}
            />
          </SettingsColumn>
          {showComment && (
            <SettingsColumn label={t('comment')}>
              <TextFieldElement
                {...compactCommentInput}
                size="small"
                name={`properties.${index}.comment`}
                inputProps={{ ...compactCommentInput.inputProps, 'aria-label': t('comment') }}
              />
            </SettingsColumn>
          )}
        </Box>
      </Popover>
    </>
  );
}

function SettingsColumn({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <Box minWidth={0}>
      <PropertyHeaderCell>
        <Typography>{label}</Typography>
        {hint && (
          <Tooltip placement="top" arrow title={hint}>
            <HelpCircleOutline sx={{ ml: 0.5 }} fontSize="small" />
          </Tooltip>
        )}
      </PropertyHeaderCell>
      <PropertyBodyCell sx={{ alignItems: 'flex-start', pt: 1.5, minHeight: 0 }}>{children}</PropertyBodyCell>
    </Box>
  );
}

function DecimalField({
  index,
  parameter,
  disabled,
}: {
  index: number;
  parameter: 'decimalPrecision' | 'decimalScale';
  disabled: boolean;
}) {
  const { t } = useTranslation('graphtype');
  const form = useFormContext<INodeTypeItem>();
  const precision = parameter === 'decimalPrecision';
  const other = precision ? 'decimalScale' : 'decimalPrecision';
  const { field, fieldState } = useController<INodeTypeItem>({
    name: `properties.${index}.${parameter}`,
    rules: {
      deps: [`properties.${index}.${other}`],
      validate: (_, values) => {
        const property = values.properties[index];
        if (!property || property.type !== PropertyDataType.DECIMAL) return true;
        const error = getDecimalParameterError(property);
        return (
          error !== (precision ? 'precision' : 'scale') ||
          t(precision ? 'decimalPrecisionRange' : 'decimalScaleRange', {
            max: precision ? DECIMAL_MAX_PRECISION : DECIMAL_MAX_SCALE,
          })
        );
      },
    },
  });
  return (
    <SettingsColumn
      label={t(parameter)}
      hint={t(precision ? 'decimalPrecisionRange' : 'decimalScaleRange', {
        max: precision ? DECIMAL_MAX_PRECISION : DECIMAL_MAX_SCALE,
      })}
    >
      <TextField
        size="small"
        type="number"
        fullWidth
        disabled={disabled}
        value={field.value ?? ''}
        name={field.name}
        inputRef={field.ref}
        onBlur={field.onBlur}
        onChange={(event) => {
          field.onChange(event.target.value);
          void form.trigger([`properties.${index}.decimalPrecision`, `properties.${index}.decimalScale`]);
        }}
        inputProps={{
          'aria-label': t(parameter),
          min: precision ? 1 : 0,
          max: precision ? DECIMAL_MAX_PRECISION : DECIMAL_MAX_SCALE,
          step: 1,
        }}
        error={!!fieldState.error}
        helperText={fieldState.error?.message}
      />
    </SettingsColumn>
  );
}
