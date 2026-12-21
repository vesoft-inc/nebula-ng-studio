type Token = {
  kind: 'word' | 'identifier' | 'string' | 'symbol' | 'group';
  text: string;
  start: number;
  end: number;
  children?: Token[];
};

interface PropertyMetadata {
  comment: string;
  /** Type and options as emitted by SHOW CREATE, excluding name, key and COMMENT. */
  definition: string;
  notNull: boolean;
}

interface ElementComments {
  comment: string;
  properties: Map<string, PropertyMetadata>;
}

const invalidDDL = () => new Error('Invalid SHOW CREATE statement');
const delimiters = new Map([
  ['(', ')'],
  ['[', ']'],
  ['{', '}'],
]);

function tokenize(ddl: string) {
  const root: Token[] = [];
  const groups: Token[] = [];
  const lexeme =
    /\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|--[ \t][^\r\n]*|`(?:\\[\s\S]|``|[^`\\])*`|'(?:\\[\s\S]|''|[^'\\])*'|"(?:\\[\s\S]|""|[^"\\])*"|[#\p{L}_][\p{L}\p{N}_]*|\S/gu;
  for (const match of ddl.matchAll(lexeme)) {
    const [text] = match;
    if (/^(?:\/[/*]|--[ \t])/.test(text)) continue;
    const start = match.index!;
    const end = start + text.length;
    const group = groups[groups.length - 1];
    if (delimiters.get(group?.text ?? '') === text) {
      group!.end = end;
      groups.pop();
    } else if (delimiters.has(text)) {
      const token: Token = { kind: 'group', text, start, end, children: [] };
      (group?.children ?? root).push(token);
      groups.push(token);
    } else {
      if (/^[)\]}]$/.test(text) || /^['"`]$/.test(text)) throw invalidDDL();
      let kind: Token['kind'] = 'symbol';
      if (text.startsWith('`')) kind = 'identifier';
      else if (/^['"]/.test(text)) kind = 'string';
      else if (/^[#\p{L}_]/u.test(text)) kind = 'word';
      (group?.children ?? root).push({ kind, text, start, end });
    }
  }
  if (groups.length) throw invalidDDL();
  if (root[root.length - 1]?.text === ';') root.pop();
  return root;
}

const isWord = (token: Token | undefined, word: string) => token?.kind === 'word' && token.text.toUpperCase() === word;

function decodeQuoted(text: string) {
  const delimiter = text[0];
  const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '0': '\0', '\\': '\\' };
  return text.slice(1, -1).replace(/\\(?:u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|x[0-9a-fA-F]{2}|[\s\S])|['"`]{2}/g, (code) => {
    if (code === delimiter.repeat(2)) return delimiter;
    if (code[0] !== '\\') return code;
    if (code.length > 2) return String.fromCodePoint(parseInt(code.slice(2), 16));
    if (/^['"`]$/.test(code[1])) return code[1];
    if (code[1] in escapes) return escapes[code[1]];
    throw invalidDDL();
  });
}

function readIdentifier(token: Token | undefined) {
  if (token?.kind === 'word') return token.text;
  if (token?.kind === 'identifier') return decodeQuoted(token.text);
  throw invalidDDL();
}

function readComment(tokens: Token[]) {
  const index = tokens.findIndex((token) => isWord(token, 'COMMENT'));
  if (index < 0) return '';
  const literal = tokens[index + 1];
  if (literal?.kind !== 'string') throw invalidDDL();
  return decodeQuoted(literal.text);
}

function readProperties(ddl: string, tokens: Token[]) {
  const properties = new Map<string, PropertyMetadata>();
  let start = 0;
  let typeDepth = 0;
  let inDefault = false;
  let notNull = false;
  for (let i = 0; i <= tokens.length; i++) {
    const token = tokens[i];
    if (isWord(token, 'DEFAULT')) inDefault = true;
    // Only type arguments have angle brackets. Comparisons in defaults may contain < or >.
    if (!inDefault && token?.text === '<') typeDepth++;
    if (!inDefault && token?.text === '>') typeDepth--;
    if (!inDefault && typeDepth === 0 && isWord(token, 'NOT') && isWord(tokens[i + 1], 'NULL')) notNull = true;
    if (token && (token.text !== ',' || typeDepth > 0)) continue;
    if (typeDepth !== 0) throw invalidDDL();
    const [name, ...options] = tokens.slice(start, i);
    const explicitNotNull = notNull;
    start = i + 1;
    inDefault = false;
    notNull = false;
    if (!name && tokens.length === 0) break;
    if ((isWord(name, 'PRIMARY') || isWord(name, 'MULTIEDGE')) && isWord(options[0], 'KEY')) continue;
    const property = readIdentifier(name);
    if (!options.length) throw invalidDDL();
    const comment = readComment(options);
    // Slice at token boundaries so defaults keep their original spelling and escaping.
    const parts: string[] = [];
    let offset = name.end;
    for (let j = 0; j < options.length; j++) {
      const option = options[j];
      if (
        isWord(option, 'COMMENT') ||
        ((isWord(option, 'PRIMARY') || isWord(option, 'MULTIEDGE')) && isWord(options[j + 1], 'KEY'))
      ) {
        parts.push(ddl.slice(offset, option.start).trim());
        offset = options[++j].end;
      }
    }
    parts.push(ddl.slice(offset, options[options.length - 1].end).trim());
    const definition = parts.filter(Boolean).join(' ');
    if (!definition || properties.has(property)) throw invalidDDL();
    properties.set(property, { comment, definition, notNull: explicitNotNull });
  }
  return properties;
}

/** Reads annotations from the kernel's canonical CREATE GRAPH TYPE statement. */
export function readGraphTypeComments(ddl: string) {
  const tokens = tokenize(ddl);
  let index = isWord(tokens[1], 'PROPERTY') ? 2 : 1;
  if (!isWord(tokens[0], 'CREATE') || !isWord(tokens[index++], 'GRAPH') || !isWord(tokens[index++], 'TYPE'))
    throw invalidDDL();
  const bodyIndex = tokens.findIndex((token, i) => i > index && token.kind === 'group' && token.text === '{');
  if (bodyIndex < 0) throw invalidDDL();
  const body = tokens[bodyIndex].children!;
  const nodes = new Map<string, ElementComments>();
  const edges = new Map<string, ElementComments>();
  let start = 0;
  for (let i = 0; i <= body.length && body.length > 0; i++) {
    if (i < body.length && body[i].text !== ',') continue;
    const [kind, ...element] = body.slice(start, i);
    start = i + 1;
    const isNode = isWord(kind, 'NODE') || isWord(kind, 'VERTEX');
    if (!isNode && !isWord(kind, 'EDGE') && !isWord(kind, 'RELATIONSHIP')) throw invalidDDL();
    const name = readIdentifier(element[isWord(element[0], 'TYPE') ? 1 : 0]);
    const filler = element.find((token) => token.kind === 'group' && token.text === (isNode ? '(' : '['));
    const properties = filler?.children?.find((token) => token.kind === 'group' && token.text === '{');
    if (!properties) throw invalidDDL();
    let lastGroup = element.length - 1;
    while (lastGroup >= 0 && element[lastGroup].kind !== 'group') lastGroup--;
    (isNode ? nodes : edges).set(name, {
      comment: readComment(element.slice(lastGroup + 1)),
      properties: readProperties(ddl, properties.children!),
    });
  }
  return { comment: readComment(tokens.slice(bodyIndex + 1)), nodes, edges };
}

/** Reads a graph-level annotation from SHOW CREATE GRAPH, including temporary graphs. */
export function readGraphComment(ddl: string) {
  const tokens = tokenize(ddl);
  let index = 1;
  if (isWord(tokens[index], 'TEMPORARY')) index++;
  if (isWord(tokens[index], 'PROPERTY')) index++;
  if (!isWord(tokens[0], 'CREATE') || !isWord(tokens[index], 'GRAPH') || isWord(tokens[index + 1], 'TYPE'))
    throw invalidDDL();
  // Only the final top-level clause annotates the graph. A projection can contain comments in its type definition.
  if (isWord(tokens[tokens.length - 2], 'COMMENT')) return readComment(tokens.slice(-2));
  if (isWord(tokens[tokens.length - 1], 'COMMENT') || !tokens[index + 1]) throw invalidDDL();
  return '';
}
