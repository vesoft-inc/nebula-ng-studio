import { Box, Grid, Tooltip, Typography } from '@mui/material';
import { GeographyTypePattern } from '@nebula-contrib/studio-core/graph';
import { GraphEntityType } from '@nebula-contrib/studio-core/contracts';
import { useTranslation } from 'react-i18next';
import {
  AutocompleteElement,
  FormContainer,
  SelectElement,
  TextFieldElement,
  UseFormReturn,
  useWatch,
} from 'react-hook-form-mui';
import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { CloseFilled, DotsHexagon, EdgeType, HelpCircle } from '@vesoft-inc/icons';
import type { GraphTypeElementOption } from './FormNormalIndex';
import { useTypesForNodesAndEdges } from './useTypesForNodesAndEdges';
import { GraphTypeElement } from '../types';

export interface CreateGraphSpatialIndexFormValues {
  ifExists: boolean;
  indexName: string;
  on: GraphTypeElement & {
    propName: string;
    s2_max_level: number;
    s2_max_cells: number;
  };
}

interface FormForSpatialIndexProps {
  form: UseFormReturn<CreateGraphSpatialIndexFormValues>;
  entities: GraphTypeElementOption[];
}

const FormForSpatialIndex = (props: FormForSpatialIndexProps) => {
  const { form, entities } = props;

  const { t } = useTranslation(['graph', 'common']);

  useEffect(() => {
    form.reset({
      ifExists: true,
      indexName: '',
      on: {},
    });
  }, [form]);

  const propertyOptions =
    useWatch({
      control: form.control,
      name: 'on.properties',
    }) || [];

  const fieldOn = useWatch({
    control: form.control,
    name: 'on',
  });
  useEffect(() => {
    form.setValue('on.propName', '');
  }, [fieldOn?.graph_type_name, fieldOn?.entity_type, fieldOn?.type_name, form]);

  const { items: commonPropertyItems } = useTypesForNodesAndEdges({
    graphTypeName: fieldOn?.graph_type_name,
    typeName: fieldOn?.type_name,
    entityType: fieldOn?.entity_type,
  });
  const spatialPropertyItems = commonPropertyItems.filter((item) => GeographyTypePattern.exec(item.data_type));

  return (
    <FormContainer formContext={form}>
      <Grid container rowSpacing={2} columnSpacing={1}>
        {/* Index Name */}
        <Grid size={{ md: 12 }}>
          <TextFieldElement
            size="small"
            label={t('indexName', { ns: 'graph' })}
            name="indexName"
            required
            fullWidth
            placeholder="Input"
          />
        </Grid>

        {/* ON Field */}
        <Grid container size={{ md: 6 }} columnSpacing={2}>
          <AutocompleteElement
            label="ON"
            name="on"
            required
            autocompleteProps={{
              fullWidth: true,
              autoSelect: true,
              size: 'small',
              handleHomeEndKeys: true,
              clearIcon: <CloseFilled fontSize="small" />,
              ChipProps: {
                size: 'small',
                sx: {
                  height: 22,
                  borderRadius: 2,
                },
              },
              renderOption: ({ key, ...props }, option: GraphTypeElementOption) => (
                <Box component="li" key={key} {...props}>
                  {option.entity_type === GraphEntityType.Edge ? (
                    <EdgeType fontSize="medium" />
                  ) : (
                    <DotsHexagon fontSize="medium" />
                  )}
                  <Tooltip title={option.type_name} placement="top">
                    <Typography ml={2} noWrap>
                      {option.type_name}
                    </Typography>
                  </Tooltip>
                </Box>
              ),
              getOptionKey: (option) =>
                typeof option === 'string'
                  ? option
                  : `${option.graph_type_name}:${option.entity_type}:${option.type_name}`,
              isOptionEqualToValue: (option: GraphTypeElementOption, value: GraphTypeElementOption | string | null) => {
                if (!option || !value || typeof value === 'string') {
                  return false;
                }
                return (
                  option.type_name === value.type_name &&
                  option.entity_type === value.entity_type &&
                  option.graph_type_name === value.graph_type_name
                );
              },
              getOptionLabel: (option) => {
                if (typeof option === 'string') {
                  return option;
                }
                return option?.type_name || '';
              },
            }}
            options={entities}
          />
        </Grid>

        {/* Prop Name Field */}
        <Grid size={{ md: 6 }}>
          <SelectElement
            label={t('propName')}
            name="on.propName"
            required
            fullWidth
            size="small"
            options={propertyOptions.map((property) => ({
              label: property,
              value: property,
              disabled: !spatialPropertyItems.some((item) => item.property_name === property),
            }))}
            labelKey="label"
            valueKey="value"
            disabled={propertyOptions.length === 0}
          />
        </Grid>

        {/* s2_max_level Field */}
        <Grid size={{ md: 6 }} display="flex" alignItems="center" gap="4px">
          <TextFieldElement
            label="s2_max_level"
            name="on.s2_max_level"
            fullWidth
            size="small"
            type="number"
            placeholder="Input"
          />
          <Tooltip title={t('spatialIndex.s2_max_level_description')}>
            <HelpCircle fontSize="small" color="action" />
          </Tooltip>
        </Grid>

        {/* s2_max_cells Field */}
        <Grid size={{ md: 6 }} display="flex" alignItems="center" gap="4px">
          <TextFieldElement
            label="s2_max_cells"
            name="on.s2_max_cells"
            fullWidth
            size="small"
            type="number"
            placeholder="Input"
          />
          <Tooltip title={t('spatialIndex.s2_max_cells_description')}>
            <HelpCircle fontSize="small" color="action" />
          </Tooltip>
        </Grid>
      </Grid>
    </FormContainer>
  );
};

export default observer(FormForSpatialIndex);
