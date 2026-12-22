import { EdgeDirectionType, MultiEdgeKeyMode, PropertyDataType } from '@nebula-contrib/studio-core/contracts';
import {
  escapeStringLiteral,
  handleKeyword,
  resolveDecimalParameters,
  parsePropertyDataType as parseSharedPropertyDataType,
} from '@nebula-contrib/studio-core/graph';
import { cloneDeep } from 'lodash';
import { IEdgeTypeItem, INodeTypeItem, IProperty, type SavedPropertyDefinition } from '../../../schema/types';
import { RawEntityType } from '../../../graph/types/console';
import { commentClause } from '../../../schema/comments';
import { getNewNodeTypes } from '../validation';

interface GraphTypeInfo {
  graphTypeName: string;
  comment?: string;
  nodeTypeList: INodeTypeItem[];
  edgeTypeList: IEdgeTypeItem[];
  propertyDefinitions?: ReadonlyMap<string, SavedPropertyDefinition>;
}

export interface GraphTypeStep {
  gql: string;
  saved: GraphTypeInfo;
}

export class UnloadedPropertyCommentError extends Error {
  constructor(readonly property: string) {
    super(property);
  }
}

export class PropertyNameConflictError extends Error {}

const isSameEntity = (original: INodeTypeItem | IEdgeTypeItem, current: INodeTypeItem | IEdgeTypeItem) =>
  original.id === current.id || original.name === current.name;

const annotation = (comment: string | undefined) => (comment ? ` ${commentClause(comment)}` : '');

const commentChanged = (before?: string, after?: string) => after !== undefined && after !== (before ?? '');

const samePropertyType = (before: IProperty, after: IProperty) =>
  generatePropertyType(before, true) === generatePropertyType(after, true);

const sameDefinition = (before: IProperty, after: IProperty) =>
  samePropertyType(before, after) &&
  (before.nullable === false) === (after.nullable === false) &&
  (before.default ?? '') === (after.default ?? '');

const propertyModified = (before: IProperty, after: IProperty) =>
  commentChanged(before.comment, after.comment) || !sameDefinition(before, after);

const elements = (schema: GraphTypeInfo) => [...schema.nodeTypeList, ...schema.edgeTypeList];

/**
 * MODIFY and RENAME cannot target the same property in one ALTER. Apply structural edits
 * under existing names, then finish any deferred property and element renames.
 */
export function generateAlterGraphTypeSteps(
  original: GraphTypeInfo,
  current: GraphTypeInfo,
  { requirePropertyComments = false } = {}
): GraphTypeStep[] {
  const steps: GraphTypeStep[] = [];
  const before = new Map(elements(original).map((entity) => [entity.id, entity]));
  const originalProperties = new Map(
    elements(original).flatMap((entity) => entity.properties.map((property) => [property.id, property] as const))
  );
  const propertyRenames = new Map<string, string>();
  const deferredAdditions = new Map<INodeTypeItem | IEdgeTypeItem, IProperty[]>();
  let hasElementRenames = false;
  const structural = cloneDeep(current);
  for (const entity of elements(structural)) {
    const originalEntity = before.get(entity.id);
    if (!originalEntity) continue;
    if (originalEntity.name !== entity.name) {
      hasElementRenames = true;
      entity.name = originalEntity.name;
    }
    // A new property can claim an old name only after its previous owner has been renamed.
    // Keep the replacement out of both the DDL and the saved state until then.
    const owners = new Map(originalEntity.properties.map((property) => [property.name, property.id]));
    const names = new Map(entity.properties.map((property) => [property.id, property.name]));
    const properties = entity.properties;
    entity.properties = properties.filter((property) => {
      const owner = owners.get(property.name);
      if (!owner || owner === property.id) return true;
      if (!names.has(owner) || names.get(owner) === property.name || originalProperties.has(property.id)) {
        throw new PropertyNameConflictError(`${entity.name}.${property.name}`);
      }
      deferredAdditions.set(entity, properties);
      return false;
    });
    for (const property of entity.properties) {
      const originalProperty = originalProperties.get(property.id);
      if (originalProperty && originalProperty.name !== property.name && propertyModified(originalProperty, property)) {
        propertyRenames.set(property.id, property.name);
        property.name = originalProperty.name;
      }
    }
  }
  if (hasElementRenames) {
    const nodesById = new Map(structural.nodeTypeList.map((node) => [node.id, node]));
    for (const edge of structural.edgeTypeList) {
      edge.srcNode = nodesById.get(edge.srcNode.id) ?? edge.srcNode;
      edge.dstNode = nodesById.get(edge.dstNode.id) ?? edge.dstNode;
    }
  }

  let checkpoint = original;
  const addStructure = ({ nodeTypeList, edgeTypeList }: GraphTypeInfo) => {
    const next = { ...checkpoint, nodeTypeList, edgeTypeList };
    const gql = generateStructuralAlter(checkpoint, next, requirePropertyComments);
    if (!gql) return;
    const definitions = new Map<string, SavedPropertyDefinition>();
    const saved = cloneDeep(next);
    for (const entity of elements(saved)) {
      // Only a newly created object has a known empty comment when no clause was sent.
      const originalEntity = before.get(entity.id);
      entity.comment ??= originalEntity ? originalEntity.comment : '';
      for (const property of entity.properties) {
        const originalProperty = originalProperties.get(property.id);
        const previous = original.propertyDefinitions?.get(property.id);
        definitions.set(property.id, generatePropertyDefinition(property, originalProperty, previous));
        property.comment ??= originalProperty ? originalProperty.comment : '';
      }
    }
    checkpoint = { ...saved, propertyDefinitions: definitions };
    steps.push({ gql, saved: checkpoint });
  };
  addStructure(structural);
  if (propertyRenames.size) {
    for (const entity of elements(structural)) {
      for (const property of entity.properties) property.name = propertyRenames.get(property.id) ?? property.name;
    }
    addStructure(structural);
  }
  if (deferredAdditions.size) {
    for (const [entity, properties] of deferredAdditions) entity.properties = properties;
    addStructure(structural);
  }
  if (hasElementRenames) addStructure(current);

  const graphType = handleKeyword(original.graphTypeName);
  if (current.comment !== undefined && commentChanged(original.comment, current.comment)) {
    checkpoint = { ...checkpoint, comment: current.comment };
    steps.push({ gql: `ALTER GRAPH TYPE ${graphType} ${commentClause(current.comment)}`, saved: checkpoint });
  }
  if (original.graphTypeName !== current.graphTypeName) {
    steps.push({
      gql: `RENAME GRAPH TYPE ${graphType} TO ${handleKeyword(current.graphTypeName)}\n`,
      saved: { ...checkpoint, graphTypeName: current.graphTypeName },
    });
  }
  return steps;
}

export function formatGraphTypePreview(steps: { gql: string }[]) {
  return steps.map(({ gql }) => gql.trimEnd()).join(';\n\n');
}

export function generateAlterGraphTypeGQL(original: GraphTypeInfo, current: GraphTypeInfo) {
  const steps = generateAlterGraphTypeSteps(original, current);
  return steps.length === 1 ? steps[0].gql : formatGraphTypePreview(steps);
}

function generateStructuralAlter(original: GraphTypeInfo, current: GraphTypeInfo, requirePropertyComments: boolean) {
  const createNodeTypeList = getNewNodeTypes(original.nodeTypeList, current.nodeTypeList);
  const dropNodeTypeList = original.nodeTypeList.filter(
    (node) => !current.nodeTypeList.some((candidate) => isSameEntity(candidate, node))
  );
  const createEdgeTypeList = current.edgeTypeList.filter(
    (edge) => !original.edgeTypeList.some((candidate) => isSameEntity(candidate, edge))
  );
  const dropEdgeTypeList = original.edgeTypeList.filter(
    (edge) => !current.edgeTypeList.some((candidate) => isSameEntity(candidate, edge))
  );
  const alterEdges = current.edgeTypeList.map((edge) =>
    generateAlterEntityTypeGQL(
      edge,
      original.edgeTypeList,
      RawEntityType.EDGE,
      original.propertyDefinitions,
      requirePropertyComments
    )
  );
  const alterNodes = current.nodeTypeList.map((node) =>
    generateAlterEntityTypeGQL(
      node,
      original.nodeTypeList,
      RawEntityType.NODE,
      original.propertyDefinitions,
      requirePropertyComments
    )
  );
  const alterContent = [
    ...alterEdges,
    ...createNodeTypeList.map((node) => 'ADD ' + generateNodeTypeSubGQL(node)),
    ...dropNodeTypeList.map((node) => 'DROP ' + generateNodeTypeSubGQL(node, false)),
    ...createEdgeTypeList.map((edge) => 'ADD ' + generateEdgeTypeSubGQL(edge)),
    ...dropEdgeTypeList.map((edge) => 'DROP ' + generateEdgeTypeSubGQL(edge, false)),
    ...alterNodes,
  ]
    .filter(Boolean)
    .map((gql) => '  ' + gql)
    .join(',\n');
  return alterContent ? `ALTER GRAPH TYPE ${handleKeyword(original.graphTypeName)} {\n${alterContent}\n}` : '';
}

export function generateCreateGraphTypeGQL(graphTypeInfo: GraphTypeInfo, includeComments = true) {
  const { graphTypeName, nodeTypeList, edgeTypeList, comment } = graphTypeInfo;
  return `CREATE GRAPH TYPE ${handleKeyword(graphTypeName)} AS {
${nodeTypeList
  .map((node) => '  ' + generateNodeTypeSubGQL(node, true, includeComments))
  .concat(edgeTypeList.map((edge) => '  ' + generateEdgeTypeSubGQL(edge, true, includeComments)))
  .join(',\n')}
}${includeComments ? annotation(comment) : ''}`;
}

function generateDefaultValue(property: IProperty, original?: IProperty, saved?: SavedPropertyDefinition) {
  const value = property.default;
  if (!value) return '';
  // DESCRIBE returns expressions, whereas a partial save retains the unquoted form value.
  if (original?.default === value && samePropertyType(original, property)) return saved?.defaultExpression ?? value;
  if (property.type.includes('STRING')) {
    return `'${escapeStringLiteral(value).replace(/'/g, "\\'")}'`;
  }
  return value;
}

function generateNodeTypeSubGQL(nodeType: INodeTypeItem, showDetail = true, includeComments = true) {
  const name = handleKeyword(nodeType.name);
  if (!showDetail) return `NODE ${name}`;
  const labels = nodeType.labels;
  const label = labels.length ? `${labels.length > 1 ? 'LABELS' : 'LABEL'} ${labels.map(handleKeyword).join('&')}` : '';
  let property = '';
  if (nodeType.properties.length > 0) {
    const primaryKeys = nodeType.properties.filter((p) => p.isPrimaryKey).map((p) => handleKeyword(p.name));
    const primaryKey = primaryKeys.length > 0 ? `, PRIMARY KEY(${primaryKeys.join(',')})` : '';
    property = `{${nodeType.properties.map((p) => generatePropertyGQL(p, includeComments)).join(',')}${primaryKey}}`;
  }
  return `NODE ${name} (${label} ${property})${includeComments ? annotation(nodeType.comment) : ''}`;
}

export function generatePropertyType(property: IProperty, useEffectiveDefaults = false): string {
  const type = property.type;
  if (type === PropertyDataType.DECIMAL) {
    // Cleared number inputs can be empty strings; an explicit zero scale is not empty.
    const precision = property.decimalPrecision?.toString().trim();
    const scale = property.decimalScale?.toString().trim();
    if (!precision && !scale && !useEffectiveDefaults) return type;
    const parameters = resolveDecimalParameters(property);
    return `DECIMAL(${parameters.decimalPrecision}, ${parameters.decimalScale})`;
  }
  if (type === PropertyDataType.LIST || type === PropertyDataType.SET) {
    return `${type}<${property.itemType || PropertyDataType.STRING}>`;
  }
  if (type === PropertyDataType.MAP) {
    return `MAP<${property.keyType || PropertyDataType.STRING}, ${property.valueType || PropertyDataType.STRING}>`;
  }
  if (type === PropertyDataType.VECTOR) return `VECTOR<${property.dimensionCount ?? 1}, FLOAT>`;
  return type;
}

function generatePropertyDefinition(
  property: IProperty,
  original?: IProperty,
  saved?: SavedPropertyDefinition
): SavedPropertyDefinition {
  if (original && saved && sameDefinition(original, property)) return saved;
  const defaultExpression = generateDefaultValue(property, original, saved);
  const items = [generatePropertyType(property)];
  if (property.nullable === false) items.push('NOT NULL');
  if (defaultExpression) items.push(`DEFAULT ${defaultExpression}`);
  return { definition: items.join(' '), defaultExpression };
}

function generatePropertyGQL(property: IProperty, includeComments = true) {
  return `${handleKeyword(property.name)} ${generatePropertyDefinition(property).definition}${includeComments ? annotation(property.comment) : ''}`;
}

function generateAlterEntityTypeGQL(
  currentEntity: IEdgeTypeItem | INodeTypeItem,
  originEntities: IEdgeTypeItem[] | INodeTypeItem[],
  type: RawEntityType,
  definitions: GraphTypeInfo['propertyDefinitions'],
  requirePropertyComments: boolean
) {
  const originEntity = originEntities.find((entity) => entity.id === currentEntity.id);
  if (!originEntity) return '';
  const name = handleKeyword(currentEntity.name);
  if (originEntity.name !== currentEntity.name) {
    return `RENAME ${type} ${handleKeyword(originEntity.name)} TO ${name}`;
  }
  const addLabels = currentEntity.labels.filter((label) => !originEntity.labels.includes(label));
  const dropLabels = originEntity.labels.filter((label) => !currentEntity.labels.includes(label));
  const originalById = new Map(originEntity.properties.map((property) => [property.id, property]));
  const currentIds = new Set(currentEntity.properties.map((property) => property.id));
  const addProperties = currentEntity.properties.filter((property) => !originalById.has(property.id));
  const dropProperties = originEntity.properties.filter((property) => !currentIds.has(property.id));
  const renameProperties: string[] = [];
  const modifyProperties: string[] = [];
  for (const property of currentEntity.properties) {
    const original = originalById.get(property.id);
    if (!original) continue;
    const propertyName = handleKeyword(property.name);
    if (original.name !== property.name) renameProperties.push(`${handleKeyword(original.name)} TO ${propertyName}`);
    if (!propertyModified(original, property)) continue;
    if (requirePropertyComments && original.comment === undefined)
      throw new UnloadedPropertyCommentError(property.name);
    const { definition } = generatePropertyDefinition(property, original, definitions?.get(original.id));
    const comment = property.comment ?? original.comment;
    const clause =
      comment !== undefined && (comment || commentChanged(original.comment, comment))
        ? ` ${commentClause(comment)}`
        : '';
    modifyProperties.push(`${propertyName} ${definition}${clause}`);
  }
  const alterContent = [
    addLabels.length ? `ADD LABELS ${addLabels.map(handleKeyword).join('&')}` : '',
    dropLabels.length ? `DROP LABELS ${dropLabels.map(handleKeyword).join('&')}` : '',
    addProperties.length ? `ADD PROPERTIES {${addProperties.map((p) => generatePropertyGQL(p)).join(',')}}` : '',
    dropProperties.length ? `DROP PROPERTIES {${dropProperties.map((p) => handleKeyword(p.name)).join(',')}}` : '',
    modifyProperties.length ? `MODIFY PROPERTIES {${modifyProperties.join(', ')}}` : '',
    renameProperties.length ? `RENAME PROPERTIES {${renameProperties.join(', ')}}` : '',
    currentEntity.comment !== undefined && commentChanged(originEntity.comment, currentEntity.comment)
      ? commentClause(currentEntity.comment)
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  return alterContent ? `ALTER ${type} ${name} ${alterContent}` : '';
}

function generateEdgeTypeSubGQL(edgeType: IEdgeTypeItem, showDetail = true, includeComments = true) {
  const name = handleKeyword(edgeType.name);
  if (!showDetail) return `EDGE ${name}`;
  const labels = edgeType.labels;
  const label = labels.length ? `${labels.length > 1 ? 'LABELS' : 'LABEL'} ${labels.map(handleKeyword).join('&')}` : '';
  const definitions = edgeType.properties.map((property) => generatePropertyGQL(property, includeComments));
  if (edgeType.multiEdgeKeyMode === MultiEdgeKeyMode.Auto) {
    definitions.push('MULTIEDGE KEY()');
  } else if (edgeType.multiEdgeKeyMode === MultiEdgeKeyMode.Customize) {
    const keys = edgeType.properties.filter((p) => p.multiEdgeKey).map((p) => handleKeyword(p.name));
    definitions.push(`MULTIEDGE KEY(${keys.join(',')})`);
  }

  let directions = ['-', '->'];
  if (edgeType.direction === EdgeDirectionType.Backward) {
    directions = ['<-', '-'];
  } else if (edgeType.direction === EdgeDirectionType.Undirected) {
    directions = ['~', '~'];
  }
  return `EDGE ${name} (${handleKeyword(edgeType.srcNode.name)})${directions[0]}[${label} {${definitions.join(',')}}]${directions[1]}(${handleKeyword(edgeType.dstNode.name)})${includeComments ? annotation(edgeType.comment) : ''}`;
}

export const parsePropertyDataType = (type: string): Partial<IProperty> =>
  parseSharedPropertyDataType(type) as Partial<IProperty>;
