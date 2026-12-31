// @vitest-environment jsdom

import { expect, test } from 'vitest';
import { renderSourceHighlight } from '../src/webview/sourceHighlight';

test('colors headings and fenced languages without changing the source', () => {
  const text = [
    '# First', '## Second', '', 'An `inline` example.', '',
    '````powershell', '# A code comment', 'Write-Output "hello"', '````', '',
    '~~~unknown', '<script>literal</script>', '~~~', '',
    '| `Cell` |', '| --- |', '', '## After the table', '',
    '```', 'A -> B', '```', '',
  ].join('\n');
  const surface = document.createElement('pre');

  renderSourceHighlight(surface, text);

  expect(surface.textContent).toBe(text + '\n');
  expect(surface.querySelector('.md-source-heading-1')?.textContent).toBe('# First');
  expect(surface.querySelector('.md-source-heading-2')?.textContent).toBe('## Second');
  expect([...surface.querySelectorAll('.hljs-section')].map((heading) => heading.textContent))
    .toEqual(['# First', '## Second', '## After the table']);
  expect(surface.querySelector('.hljs-code')?.textContent).toBe('`inline`');
  expect(surface.querySelector('.language-powershell .hljs-string')?.textContent).toBe('"hello"');
  expect(surface.querySelectorAll('.md-source-fence')).toHaveLength(6);
  expect(surface.querySelector('.language-unknown')).toBeNull();
  expect(surface.querySelector('script')).toBeNull();
});
