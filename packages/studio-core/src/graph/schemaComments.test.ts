import { describe, expect, it } from 'vitest';
import { readGraphComment, readGraphTypeComments } from './schemaComments.js';
import { escapeStringLiteral } from './syntax.js';

describe('SHOW CREATE comment metadata', () => {
  it('keeps graph type, element and property comments separate from names and defaults', () => {
    const metadata = readGraphTypeComments(`CREATE GRAPH TYPE IF NOT EXISTS \`museum\` AS {
      NODE TYPE \`Exhibit\` (LABEL \`COMMENT\` {
        \`id\` INT64 PRIMARY KEY COMMENT '藏品编号',
        \`details\` MAP<STRING, LIST<DECIMAL(10, 2)>> DEFAULT {"COMMENT": [1.20, 2.50]} COMMENT "Size, in cm",
        \`empty\` STRING DEFAULT '' COMMENT '',
        \`COMMENT\` STRING DEFAULT 'COMMENT "quoted"'
      }) COMMENT 'Exhibit, including } and )',
      NODE Gallery ({id INT64, PRIMARY KEY (id)}),
      EDGE TYPE \`Exhibit\` (\`Exhibit\`)<-[LABEL \`Link\` {
        \`date\` DATE DEFAULT DATE('2025-01-01') COMMENT 'Opened on',
        MULTIEDGE KEY (\`date\`)
      }]-(\`Gallery\`) COMMENT "同名边"
    } COMMENT "Museum graph";`);

    expect(metadata.comment).toBe('Museum graph');
    expect(metadata.nodes.get('Exhibit')?.comment).toBe('Exhibit, including } and )');
    expect(metadata.nodes.get('Exhibit')?.properties.get('id')).toEqual({
      comment: '藏品编号',
      definition: 'INT64',
      notNull: false,
    });
    expect(metadata.nodes.get('Exhibit')?.properties.get('details')?.comment).toBe('Size, in cm');
    expect(metadata.nodes.get('Exhibit')?.properties.get('empty')).toEqual({
      comment: '',
      definition: "STRING DEFAULT ''",
      notNull: false,
    });
    expect(metadata.nodes.get('Exhibit')?.properties.get('COMMENT')).toEqual({
      comment: '',
      definition: `STRING DEFAULT 'COMMENT "quoted"'`,
      notNull: false,
    });
    expect(metadata.nodes.get('Gallery')?.comment).toBe('');
    expect(metadata.edges.get('Exhibit')?.comment).toBe('同名边');
    expect(metadata.edges.get('Exhibit')?.properties.get('date')?.definition).toBe("DATE DEFAULT DATE('2025-01-01')");
  });

  it('round-trips whitespace, quotes, backslashes and Unicode', () => {
    const comment = '  策展人的 \'note\': "Gallery B"\\Wing\n第二行\t  ';
    const ddl = `CREATE GRAPH \`museum\` TYPED \`type\` COMMENT "${escapeStringLiteral(comment)}"`;
    expect(readGraphComment(ddl)).toBe(comment);
    expect(readGraphComment("CREATE GRAPH g TYPED t COMMENT 'It\\'s open'")).toBe("It's open");
    expect(readGraphComment("CREATE GRAPH g TYPED t COMMENT ''")).toBe('');
    expect(readGraphComment('CREATE GRAPH g TYPED t')).toBe('');
  });

  it('does not read a graph type annotation as the temporary graph annotation', () => {
    expect(readGraphComment("CREATE TEMPORARY GRAPH #temp TYPED {NODE n ({id INT64}) COMMENT 'Node'} AS {}")).toBe('');
  });

  it('rejects truncated DDL instead of reporting an empty comment', () => {
    expect(() => readGraphTypeComments('CREATE GRAPH TYPE g AS { NODE n ({id INT64})')).toThrow();
    expect(() => readGraphTypeComments('CREATE GRAPH TYPE g AS {} COMMENT')).toThrow();
    expect(() => readGraphComment('CREATE GRAPH g TYPED t COMMENT "open')).toThrow();
  });
});
