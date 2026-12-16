import { useState } from 'react';
import { Box, Checkbox, IconButton, Popover, Typography } from '@mui/material';
import { MoreVertFilled } from '@vesoft-inc/icons';
import { useTranslation } from 'react-i18next';
import { CommentPreview, CommentText } from '../../schema/CommentPopover';
import type { IProperty } from '../../schema/types';
import { generatePropertyType } from './VisualBuilder/util';
import { TypeInfoContainer } from './styles';

interface ReadonlyPropertiesProps {
  properties: IProperty[];
  keyKind?: 'primaryKey' | 'multiEdgeKey';
  commentsEnabled: boolean;
}

export function ReadonlyProperties({ properties, keyKind, commentsEnabled }: ReadonlyPropertiesProps) {
  const { t } = useTranslation('graphtype');
  const [details, setDetails] = useState<{ anchor: HTMLElement; property: IProperty }>();
  const keyColumn = keyKind === 'primaryKey' ? '80px' : keyKind ? '100px' : '';
  const columns = {
    display: 'grid',
    gridTemplateColumns: commentsEnabled
      ? `minmax(0, 1fr) minmax(0, 1.25fr) ${keyColumn} minmax(0, 1.6fr) 32px`
      : `minmax(0, 2fr) minmax(0, 3fr) ${keyColumn} 32px`,
    alignItems: 'center',
    overflowWrap: 'anywhere',
    columnGap: 1,
    px: 1.5,
  };
  return (
    <TypeInfoContainer>
      <Typography mb={2}>{t('properties')}</Typography>
      {properties.length === 0 ? (
        <Typography variant="body2" color="text.secondary" align="center" py={2}>
          {t('noProperties')}
        </Typography>
      ) : (
        <Box sx={{ ...columns, bgcolor: (theme) => theme.palette.vesoft.bgColor2, py: 1, minHeight: 38 }}>
          <span>{t('propName')}</span>
          <span>{t('propType')}</span>
          {keyKind && <Box textAlign="center">{t(keyKind)}</Box>}
          {commentsEnabled && <span>{t('comment')}</span>}
        </Box>
      )}
      {properties.map((property) => (
        <Box key={property.id} sx={{ ...columns, py: 0.75, borderBottom: 1, borderColor: 'divider' }}>
          <Typography fontWeight={500}>{property.name}</Typography>
          <Typography>{generatePropertyType(property)}</Typography>
          {keyKind && (
            <Checkbox
              size="small"
              disabled
              checked={!!(keyKind === 'primaryKey' ? property.isPrimaryKey : property.multiEdgeKey)}
              sx={{ justifySelf: 'center', p: 0.5 }}
              inputProps={{ 'aria-label': `${t(keyKind)}: ${property.name}` }}
            />
          )}
          {commentsEnabled && (
            <Box minWidth={0}>
              {property.comment?.trim() && (
                <CommentPreview value={property.comment} label={t('propertyComment', { property: property.name })} />
              )}
            </Box>
          )}
          <IconButton
            size="small"
            aria-label={t('propertySettings', { property: property.name })}
            onClick={(event) => setDetails({ anchor: event.currentTarget, property })}
          >
            <MoreVertFilled />
          </IconButton>
        </Box>
      ))}
      {details && (
        <Popover
          open
          anchorEl={details.anchor}
          onClose={() => setDetails(undefined)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'auto minmax(0, 1fr)',
              gap: 1.5,
              p: 2,
              maxWidth: 'min(420px, calc(100vw - 32px))',
            }}
          >
            <Typography color="text.secondary">{t('nullable')}</Typography>
            <Checkbox
              size="small"
              sx={{ justifySelf: 'start', p: 0 }}
              disabled
              checked={!!details.property.nullable}
              inputProps={{ 'aria-label': t('nullable') }}
            />
            <Typography color="text.secondary">{t('defaultValue')}</Typography>
            <Typography sx={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
              {details.property.default}
            </Typography>
            {commentsEnabled && details.property.comment?.trim() && (
              <>
                <Typography color="text.secondary">{t('comment')}</Typography>
                <CommentText value={details.property.comment} />
              </>
            )}
          </Box>
        </Popover>
      )}
    </TypeInfoContainer>
  );
}
