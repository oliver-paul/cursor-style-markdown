// @vitest-environment jsdom

import { expect, test, vi } from 'vitest';
import { createEditor, getMarkdown, setMarkdown } from '../src/webview/editor';

test('highlights PowerShell fences and preserves their original labels', () => {
  const element = document.createElement('div');
  document.body.append(element);
  const onChange = vi.fn();
  const editor = createEditor(element, { onChange, onSaveRequested: vi.fn() });
  const command = '.\\scripts\\setup-windows.ps1 -Python "C:\\Python\\python.exe"';
  const fence = (language: string) => ['```' + language, command, '```'].join('\n');
  const markdown = ['powershell', 'ps1', '', 'unknown'].map(fence).join('\n\n');

  try {
    setMarkdown(editor, markdown);
    const blocks = element.querySelectorAll('pre code');
    expect(blocks).toHaveLength(4);
    expect(blocks[0]?.querySelector('.hljs-string')?.textContent).toBe('"C:\\Python\\python.exe"');
    expect(blocks[1]?.querySelector('.hljs-string')).not.toBeNull();
    expect(blocks[2]?.querySelector('span')).toBeNull();
    expect(blocks[3]?.querySelector('span')).toBeNull();
    expect(getMarkdown(editor)).toBe(markdown);
    expect(onChange).not.toHaveBeenCalled();
  } finally {
    editor.destroy();
    element.remove();
  }
});
