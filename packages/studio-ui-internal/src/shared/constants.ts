export {
  DecimalTypePattern,
  ListTypePattern,
  ForwardEdgePattern,
  BackwardEdgePattern,
  UndirectedEdgePattern,
} from '@nebula-contrib/studio-core/graph';
export enum VisualEditorType {
  Tag = 'tag',
  Edge = 'edge',
}

export enum GraphTypeAction {
  Delete = 'delete',
  Add = 'add',
  Modify = 'modify',
}

export enum SchemaItemType {
  GraphType = 'GraphType',
  Graph = 'Graph',
  GraphTypeDescItem = 'GraphTypeDescItem',
  GraphDescItem = 'GraphDescItem',
  EntityTypeDescItem = 'EntityTypeDescItem',
  PropertyDescItem = 'PropertyDescItem',
}

export const EmptyResultId = 'empty-result';

export const DEFAULT_SCHEMA_PATH = '/default_schema';

export const GREY_SCALE_ALPHA = 0.2;

export const NODE_SIZE = 18;

export const DateTimeFormat = 'YYYY-MM-DD HH:mm:ss';

export const DateTimeFormat2 = 'YYYY-MM-DD';

export const DateTimeFormat3 = 'YYYY-MM-DD HH:mm';

export const DateTimeFormat4 = 'HH:mm';

export const DateTimeFormat5 = 'MM/DD HH:mm';

export const DateTimeFormat6 = 'HH:mm:ss';

export const DateTimeFormat7 = 'MM/DD';
