import { escapeStringLiteral, handleKeyword } from '@vesoft-inc/studio-core/graph';

export const commentClause = (comment: string) => `COMMENT "${escapeStringLiteral(comment)}"`;

export const isTemporaryGraph = (name: string) => name.startsWith('#');

export const graphReference = (name: string) => (/^#[\p{L}\p{N}_]+$/u.test(name) ? name : handleKeyword(name));
