import { expect, test } from 'vitest';
import { renderStartupMarkdown } from '../src/startupMarkdown';

const context = { documentBaseUri: 'https://file+.vscode-resource.vscode-cdn.net/docs' };

test('renders headings, tables and fenced code from the same Markdown without showing front matter', () => {
  const source = ['---', 'private: test', '---', '# Heading', '', '| Name |', '| --- |', '| One |', '',
    '```powershell', 'Write-Output test', '```'].join('\n');
  const preview = renderStartupMarkdown(source, context);
  expect(preview).toContain('<h1>Heading</h1>');
  expect(preview).toContain('<table>');
  expect(preview).toContain('<code class="language-powershell">Write-Output test');
  expect(preview).not.toContain('private: test');
});

test('escapes raw HTML and only requests local media in the initial view', () => {
  const preview = renderStartupMarkdown('<b>literal</b>\n\n![Local](img.png) ![Remote](https://example.test/img.png) [Link](https://example.test)', context);
  expect(preview).toContain('&lt;b&gt;literal&lt;/b&gt;');
  expect(preview).toContain('/docs/img.png');
  expect(preview).toContain('Remote');
  expect(preview).toContain('<a>Link</a>');
  expect(preview).not.toContain('example.test');
});
