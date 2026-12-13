import { execFileSync } from 'child_process';
import path from 'path';
import { expect } from 'chai';
import fc from 'fast-check';
import { proseWithoutCitations } from '../../../src/libs/repositories/conversation/record-redaction';

/**
 * The block structure of an answer is read as CommonMark 0.31.2 with GFM (micromark, through mdast-util-from-markdown),
 * never by hand: a removed unit takes its markers, its container goes when nothing real is left, and everything kept
 * keeps its bytes.
 */
const gone = new Set([1]);
const without = (text: string): string | null =>
  proseWithoutCitations(text, gone);

describe('record redaction reads Markdown structure as CommonMark', () => {
  it('loads the ESM-only parser with a plain require, as the compiled CommonJS build does', () => {
    const script = [
      "const { fromMarkdown } = require('mdast-util-from-markdown')",
      "const { gfm } = require('micromark-extension-gfm')",
      "const { gfmFromMarkdown } = require('mdast-util-gfm')",
      "const tree = fromMarkdown('| a |\\n| - |\\n| b |', { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })",
      'process.stdout.write(tree.children[0].type)',
    ].join(';');
    // a bare node, without ts-node or the test loaders, resolving from the app root as `node dist/index.js` does
    const env = { ...process.env, NODE_OPTIONS: '' };
    const out = execFileSync(process.execPath, ['-e', script], {
      cwd: path.resolve(__dirname, '../../..'),
      env,
      encoding: 'utf8',
    });
    expect(out).to.equal('table');
  });

  it("a rule or setext underline indented into a list item is the item's, so the item goes whole", () => {
    for (const rule of ['  ---', '   ---', '  * * *']) {
      expect(
        without(`- Pay is 185k [1]\n${rule}\n  185000 base\n- Kept [2]`),
        rule,
      ).to.equal('- Kept [2]');
    }
    // indented past the item's content by four, a list marker is the item's text, not a list of its own
    expect(without('- Parent [1]\n      - 185000 base\n- Kept [2]')).to.equal(
      '- Kept [2]',
    );
  });

  it('a line after a heading, rule or fence inside an item is not a lazy continuation: it outlives the item', () => {
    for (const block of ['    # detail', '    ---', '  ```\n  secret\n  ```']) {
      expect(
        without(`- Pay is 185k [1]\n${block}\nQ3 grew 12% [2].\n- Kept [2]`),
        block,
      ).to.equal('Q3 grew 12% [2].\n- Kept [2]');
    }
    // after a quote's paragraph, an unindented line is that paragraph's lazy continuation, so it goes with the item
    expect(
      without('- Pay is 185k [1]\n    > quote\nQ3 grew 12% [2].\n- Kept [2]'),
    ).to.equal('- Kept [2]');
    // an unindented line after the item's own paragraph is its lazy continuation
    expect(without('- Pay is 185k\nper year [1]\n- Kept [2]')).to.equal(
      '- Kept [2]',
    );
  });

  it('an empty list marker starts an item only when no paragraph is open', () => {
    // after a heading the paragraph is closed: the bare marker is an empty item, and the sentence after it is outside
    for (const marker of ['-', '*', '+', '1.', '1)']) {
      expect(
        without(
          `- Pay is 185k [1]\n    # detail\n  ${marker}\nQ3 grew 12% [2].\n- Kept [2]`,
        ),
        marker,
      ).to.equal('Q3 grew 12% [2].\n- Kept [2]');
    }
    // on an open paragraph an empty marker cannot interrupt it: it and the line after it are the item's text
    for (const marker of ['1. ', '* ', '+ ']) {
      expect(
        without(`- Pay is 185k [1]\n  ${marker}\nsalary is 185000\n- Kept [2]`),
        marker,
      ).to.equal('- Kept [2]');
    }
  });

  it('a fence in an item closes only on its own run, and has no lazy continuation', () => {
    for (const f of ['```', '~~~']) {
      // a run four or more columns into the item is no closer: the fence goes on, and the unindented line ends it
      expect(
        without(
          `- Pay is 185k [1]\n  ${f}\n  secret salary\n      ${f}\n  still secret\nQ3 grew 12% [2].\n- Kept [2]`,
        ),
        f,
      ).to.equal('Q3 grew 12% [2].\n- Kept [2]');
      // three columns in, it closes
      expect(
        without(
          `- Pay is 185k [1]\n  ${f}\n  secret salary\n     ${f}\nQ3 grew 12% [2].\n- Kept [2]`,
        ),
        f,
      ).to.equal('Q3 grew 12% [2].\n- Kept [2]');
      // an open fence ends with its item at the first unindented line
      expect(
        without(
          `- Pay is 185k [1]\n  ${f}\n  secret salary\nQ3 grew 12% [2].\n- Kept [2]`,
        ),
        f,
      ).to.equal('Q3 grew 12% [2].\n- Kept [2]');
    }
    // four columns in, a fence cannot interrupt the item's open paragraph: it and the next line are that paragraph
    expect(
      without('- Pay is 185k [1]\n      ```\nQ3 grew 12% [2].\n- Kept [2]'),
    ).to.equal('- Kept [2]');
  });

  it("a plain line after a quote in an item continues the quote's paragraph, so it goes with the item", () => {
    expect(
      without(
        '- Pay is 185k [1]\n    > Carol earns 185000\nand the bonus is 20000\n- Kept [2]',
      ),
    ).to.equal('- Kept [2]');
  });

  it('reads list items, setext headings and indented code in an item as CommonMark does', () => {
    // `- Bar` / `  ---` / `  baz` is one item whose text is a setext heading
    expect(without('- Bar [1]\n  ---\n  baz\n\nKept [2].')).to.equal(
      'Kept [2].',
    );
    // a setext heading that cites the record goes, its underline with it
    expect(without('Kept [2].\n\nFoo [1]\n---\n\nTail [2].')).to.equal(
      'Kept [2].\n\nTail [2].',
    );
    // indented code inside an item keeps its uncited lines
    expect(
      without('- Pay\n\n      code [1]\n      kept code\n- Kept [2]'),
    ).to.equal('- Pay\n\n      kept code\n- Kept [2]');
    // a nested item is its own unit
    expect(without('- Pay\n  - Carol [1]\n  - Dana [2]\n- Kept')).to.equal(
      '- Pay\n  - Dana [2]\n- Kept',
    );
    // a quote keeps its prefix on what is kept
    expect(without('> A [1]. B [2].\n> C.')).to.equal('> B [2].\n> C.');
  });

  describe('for any answer built from lists, quotes, fences, tables, rules, headings and paragraphs', () => {
    /** A unit of text with a unique word, the marker it cites if any, and whether it must survive the removal. */
    interface Piece {
      word: string;
      text: string;
      cites1: boolean;
      survives: boolean;
    }
    type Spec =
      | { kind: 'paragraph'; marks: number[] }
      | { kind: 'heading'; mark: number }
      | { kind: 'rule' }
      | { kind: 'fence'; marks: number[] }
      | { kind: 'table'; marks: number[] }
      | { kind: 'quote'; marks: number[] }
      | { kind: 'list'; items: Array<{ mark: number; nested: number[] }> };

    const mark = fc.constantFrom(0, 1, 2, 3);
    const marks = fc.array(mark, { minLength: 1, maxLength: 3 });
    const spec: fc.Arbitrary<Spec> = fc.oneof(
      marks.map((m) => ({ kind: 'paragraph', marks: m }) as Spec),
      mark.map((m) => ({ kind: 'heading', mark: m }) as Spec),
      fc.constant({ kind: 'rule' } as Spec),
      marks.map((m) => ({ kind: 'fence', marks: m }) as Spec),
      marks.map((m) => ({ kind: 'table', marks: m }) as Spec),
      marks.map((m) => ({ kind: 'quote', marks: m }) as Spec),
      fc
        .array(fc.record({ mark, nested: fc.array(mark, { maxLength: 2 }) }), {
          minLength: 1,
          maxLength: 3,
        })
        .map((items) => ({ kind: 'list', items }) as Spec),
    );

    /** The document a list of specs makes, and its pieces. */
    function build(specs: Spec[]): { text: string; pieces: Piece[] } {
      let n = 0;
      const pieces: Piece[] = [];
      const piece = (
        m: number,
        survives: boolean,
        shape: (word: string, ref: string) => string,
      ): string => {
        n += 1;
        const word = `W${String(n)}X`;
        const ref = m === 0 ? '' : ` [${String(m)}]`;
        const text = shape(word, ref);
        pieces.push({
          word,
          text,
          cites1: m === 1,
          survives: survives && m !== 1,
        });
        return text;
      };
      const blocks = specs.map((s): string => {
        switch (s.kind) {
          case 'paragraph':
            return s.marks
              .map((m) => piece(m, true, (w, r) => `${w} grew${r}.`))
              .join(' ');
          case 'heading':
            // A heading may go with its section: never required to survive.
            return piece(s.mark, false, (w, r) => `## ${w} title${r}`);
          case 'rule':
            return '---';
          case 'fence':
            return [
              '```',
              ...s.marks.map((m) => piece(m, true, (w, r) => `${w} code${r}`)),
              '```',
            ].join('\n');
          case 'table': {
            const rows = s.marks.map((m) =>
              piece(m, true, (w, r) => `| ${w} | v${r} |`),
            );
            return ['| Name | Value |', '| --- | --- |', ...rows].join('\n');
          }
          case 'quote':
            return `> ${s.marks.map((m) => piece(m, true, (w, r) => `${w} said${r}.`)).join(' ')}`;
          case 'list':
            return s.items
              .map((item) => {
                const head = piece(
                  item.mark,
                  true,
                  (w, r) => `- ${w} item${r}`,
                );
                // Under an item whose own text goes, its nested items go too.
                const nested = item.nested.map((m) =>
                  piece(m, item.mark !== 1, (w, r) => `  - ${w} sub${r}`),
                );
                return [head, ...nested].join('\n');
              })
              .join('\n');
        }
      });
      return { text: blocks.join('\n\n'), pieces };
    }

    it('no text that cites the deleted record survives, and every kept leaf survives byte-identical', () => {
      fc.assert(
        fc.property(fc.array(spec, { minLength: 1, maxLength: 8 }), (specs) => {
          const { text, pieces } = build(specs);
          const out = without(text) ?? text;
          expect(out, text).to.not.match(/\[1\]/);
          for (const p of pieces) {
            if (p.cites1)
              expect(out, `${text}\n--- went: ${p.word}`).to.not.include(
                p.word,
              );
            if (p.survives)
              expect(out, `${text}\n--- kept: ${p.text}`).to.include(p.text);
          }
        }),
        { numRuns: 400 },
      );
    });
  });
});
