export const removeNullCharacters = (data: string) => {
  return data.replace(/\u0000+$/, '');
};

export const handleEscape = (name: string) => name.replace(/\\/gm, '\\\\').replace(/`/gm, '\\`');

export const handleKeyword = (name: string) => {
  return `\`${handleEscape(name || '')}\``;
};

/** Escapes the contents of a double-quoted GQL string literal. */
export const escapeStringLiteral = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t');
