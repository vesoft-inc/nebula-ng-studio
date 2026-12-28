import type { GQLResult } from '@nebula-contrib/studio-core/contracts';
import { transformNebulaResult } from '../../shared/utilities';
import type { ConsoleResult } from '../types';

export type ResultDataProps<T extends object> = { data: GQLResult<T> } | { result: ConsoleResult<T> };

// GQL column names are literal, including dots and names inherited from Object.prototype.
export function resultCell<T extends object>(row: T, header: string) {
  return Object.prototype.hasOwnProperty.call(row, header) ? transformNebulaResult(row[header as keyof T]) : undefined;
}
