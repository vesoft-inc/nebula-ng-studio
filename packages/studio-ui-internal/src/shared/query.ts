import type { ServerResponse } from '@nebula-contrib/studio-core/contracts';

/** Query timeout is expressed in milliseconds. Transport headers belong to the host adapter. */
export interface QueryOptions {
  signal?: AbortSignal;
  queryTimeout?: number;
  errTip?: boolean;
  /** Optional host error presentation policy; returning null suppresses the message. */
  errMsgInterceptor?: (message?: string) => string | null | void;
}

export type QueryExecutor = <T extends object>(gql: string, options?: QueryOptions) => Promise<ServerResponse<T>>;

/** Accept API envelopes and transport errors without displaying request details. */
export function getQueryError(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;
  const result = error as { code?: unknown; message?: unknown; response?: { data?: unknown } };
  if (result.response?.data) return getQueryError(result.response.data, fallback);
  const message = typeof result.message === 'string' ? result.message.replace(/^\w+::/, '').trim() : '';
  const code = typeof result.code === 'number' || typeof result.code === 'string' ? `${result.code}` : '';
  return `${code ? `[${code}] ` : ''}${message || fallback}`;
}

export interface ConsoleServices {
  execute: QueryExecutor;
  query: QueryExecutor;
  /** Omit when the host cannot cancel server-side queries. */
  cancelQuery?: (sessionId: string) => Promise<void>;
  getSessionId?: (options?: QueryOptions) => Promise<string | undefined>;
}
