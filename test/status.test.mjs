// The status convention: the tags at the end of a label, their markers, and the export's colours.
//
//   npm test

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeMarker, encodeMarker, markStatuses, MARKER_RE, MARKER_RE_G, parseStatusWord, statusCss,
  statusGroup, statusWord, styleExportSvg,
} from '../lib/status.mjs';
import { parseProject } from '../lib/manifest.mjs';

/** The label text with each marker shown as [STATUS] or [STATUS+TBC]. */
const show = (text) => text.replace(MARKER_RE_G, (...m) => {
  const { status, tbc } = decodeMarker(m);
  return '[' + [status, tbc && 'TBC'].filter(Boolean).join('+') + ']';
});

describe('markStatuses', () => {
  test('reads a tag at the end of a flowchart link, quoted or between pipes', () => {
    assert.equal(show(markStatuses('  bc -.->|"I-01 · sends paid orders<br/>webhook · DONE"| mw')),
      '  bc -.->|"I-01 · sends paid orders<br/>webhook[DONE]"| mw');
    assert.equal(show(markStatuses('  a -->|I-02 · creates · TODO| b')), '  a -->|I-02 · creates[TODO]| b');
    assert.equal(show(markStatuses('  a -- "Kill · TBC" --> b')), '  a -- "Kill[TBC]" --> b');
    assert.equal(show(markStatuses('  a -- Kill · TODO --> b')), '  a -- Kill[TODO] --> b');
  });
  test('reads a status with "to confirm", and keeps a qualifier in the label', () => {
    assert.equal(show(markStatuses('  a->>b: I-05 · Release · TODO · TBC')), '  a->>b: I-05 · Release[TODO+TBC]');
    assert.equal(show(markStatuses('  a -->|"I-16 · webhook · RETIRING (replaced by I-01)"| b')),
      '  a -->|"I-16 · webhook · (replaced by I-01)[RETIRING]"| b');
    assert.equal(show(markStatuses('  a -->|"I-16 · webhook · RETIRED"| b')), '  a -->|"I-16 · webhook[RETIRED]"| b');
    assert.equal(show(markStatuses('  a -->|"I-08 · REST · TODO Q1"| b')), '  a -->|"I-08 · REST · Q1[TODO]"| b');
  });
  test('reads messages, transitions, notes and boxes', () => {
    assert.equal(show(markStatuses('  af --> ca: Every line rejected · TBC')), '  af --> ca: Every line rejected[TBC]');
    assert.equal(show(markStatuses('  Note over mw: Held for the gate · TODO')), '  Note over mw: Held for the gate[TODO]');
    assert.equal(show(markStatuses('  m_split1["Split point 1 · TBC"]')), '  m_split1["Split point 1[TBC]"]');
  });
  test('reads the older words as DONE or TODO', () => {
    assert.equal(show(markStatuses('  a->>b: x · IN TEST\n  a->>b: y · LIVE\n  a->>b: z · IN BUILD\n  a->>b: w · PROPOSED')),
      '  a->>b: x[DONE]\n  a->>b: y[DONE]\n  a->>b: z[TODO]\n  a->>b: w[TODO]');
    assert.equal(show(markStatuses('  a->>b: p · PLANNED\n  a->>b: o · OPEN · TBC\n  a -->|"I-08 · REST · PLANNED Q1"| b')),
      '  a->>b: p[TODO]\n  a->>b: o[TODO+TBC]\n  a -->|"I-08 · REST · Q1[TODO]"| b');
  });
  test('a link with no words takes a label of the tag alone', () => {
    assert.equal(show(markStatuses('  w_kill -->|"· TBC"| m_refund')), '  w_kill -->|"[TBC]"| m_refund');
  });
  test('leaves words that are not a tag: lower case, inside a label, the front matter and %% lines', () => {
    const text = [
      '---', 'title: Order · OPEN', '---',
      '%% note G1 a: The order · OPEN',
      '  cs_app["Customer service app<br/>Agency 51 · planned"]',
      '  a->>b: OPEN the order · then ship',
      '  a->>b: Picked [webhook]',
    ].join('\n');
    assert.equal(markStatuses(text), text);
  });
});

describe('markers', () => {
  test('a marker holds the status and the "to confirm" flag, and takes no visible room', () => {
    for (const [status, tbc] of [['DONE', false], ['RETIRING', true], [null, true]]) {
      const m = encodeMarker(status, tbc).match(MARKER_RE);
      assert.deepEqual(decodeMarker(m), { status, tbc });
    }
    assert.match(encodeMarker('TODO', true), /^[⁣​‌]+$/);
  });
  test('the status words and their groups: retiring is work to do, retired is done', () => {
    assert.equal(statusGroup('DONE'), 'done');
    assert.equal(statusGroup('TODO'), 'todo');
    assert.equal(statusGroup('TODO Q1'), 'todo');
    assert.equal(statusGroup('IN BUILD'), 'todo');
    assert.equal(statusGroup('PLANNED Q1'), 'todo');
    assert.equal(statusGroup('OPEN'), 'todo');
    assert.equal(statusGroup('PROPOSED'), 'todo');
    assert.equal(statusGroup('RETIRING (replaced by I-01)'), 'todo');
    assert.equal(statusGroup('RETIRED'), 'done');
    assert.equal(statusGroup('Approved'), 'other');
    assert.equal(statusWord('RETIRING (replaced by I-01)'), 'RETIRING');
    assert.equal(parseStatusWord(' in test '), 'DONE');
    assert.equal(parseStatusWord('built'), null);
  });
});

describe('styleExportSvg', () => {
  const m = (s, t) => encodeMarker(s, t);
  test('colours a link and its label by the marker in the label', () => {
    const svg = `<svg id="my-svg" viewBox="0 0 10 10"><g class="edgePaths"><path d="M0" id="my-svg-L_a_b_0" data-et="edge" data-id="L_a_b_0"/></g>` +
      `<g class="edgeLabels"><g class="edgeLabel"><g class="label" data-id="L_a_b_0"><foreignObject><div><p>I-01 · x${m('TODO', true)}</p></div></foreignObject></g></g></g></svg>`;
    const out = styleExportSvg(svg);
    assert.match(out, /<path data-st="todo" data-tbc="1" d="M0"/);
    assert.match(out, /<g data-st="todo" data-tbc="1" class="label" data-id="L_a_b_0"/);
    assert.doesNotMatch(out, /⁣/);
    assert.match(out, /<style>#my-svg path\[data-st="done"\]/);
  });
  test('colours a message on two lines, and gives untagged messages the default', () => {
    const svg = `<svg id="s"><text class="messageText">I-05 · one</text><text class="messageText">two${m('TODO', false)}</text>` +
      `<line class="messageLine0" data-et="message" data-id="i1"/><text class="messageText">reply</text>` +
      `<line class="messageLine1" data-et="message" data-id="i2"/></svg>`;
    const out = styleExportSvg(svg, { statusDefault: 'DONE' });
    assert.equal((out.match(/<text data-st="todo"/g) || []).length, 2);
    assert.match(out, /<line data-st="todo" class="messageLine0"/);
    assert.match(out, /<line data-st="done" class="messageLine1"/);
  });
  test('colours a box and a sequence note', () => {
    const svg = `<svg id="s"><g class="node default" id="s-flowchart-a-0"><rect/><p>Box${m(null, true)}</p></g>` +
      `<g data-et="note"><rect x="0" class="note"/><text class="noteText">Held${m('TODO', false)}</text></g></svg>`;
    const out = styleExportSvg(svg);
    assert.match(out, /<g data-tbc="1" class="node default"/);
    assert.match(out, /<rect data-st="todo" x="0" class="note"/);
  });
  test('a struck message "to confirm" (RETIRING · TBC) gets its yellow halo from a copy under the text', () => {
    // SVG draws a line-through with the stroke of its text. With the halo on the text itself, the
    // 8px yellow stroke made a thick yellow strike across the words.
    const svg = `<svg id="s"><text x="5" class="messageText" style="font-size: 16px;">I-16 · Create order${m('RETIRING', true)}</text>` +
      `<line class="messageLine0" data-et="message" data-id="i1"/></svg>`;
    const out = styleExportSvg(svg);
    assert.ok(out.includes('<text class="tbc-halo" aria-hidden="true" x="5" style="font-size: 16px;">I-16 · Create order</text>' +
      '<text data-st="retiring" data-tbc="1" x="5" class="messageText"'), out);
    const css = statusCss('#s');
    assert.match(css, /#s text\.tbc-halo\{[^}]*stroke-width:8px[^}]*text-decoration:none/);
    assert.match(css, /#s text\[data-st="retiring"\][^{]*\{text-decoration:line-through/);
    assert.doesNotMatch(css, /text\[data-tbc\][^{]*\{[^}]*stroke-width/, 'no halo stroke on the struck text itself');
    assert.equal(styleExportSvg(svg.replace(m('RETIRING', true), m('RETIRING', false))).includes('tbc-halo"'), false);
  });
  test('the CSS takes the theme colours', () => {
    assert.match(statusCss('#x', (c) => (c === '#1F6FA8' ? '#186267' : c)), /data-st="done"\]\{stroke:#186267/);
    assert.match(statusCss('#x'), /\[data-st="retiring"\] p[^{]*\{text-decoration:line-through/);
  });
});

describe('note codes in the project file', () => {
  test('the first paragraph under "Note codes" is the key for the circled codes', () => {
    const md = '# P\n\n## Note codes\n\nCodes from the [maps](https://example.com/maps).\nOr our own.\n\nNot this.\n';
    assert.equal(parseProject(md).noteCodes,
      'Codes from the <a href="https://example.com/maps" target="_blank" rel="noopener">maps</a>. Or our own.');
    assert.equal(parseProject('# P\n').noteCodes, null);
  });
});
