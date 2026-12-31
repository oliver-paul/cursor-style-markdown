// @vitest-environment jsdom

import { expect, test, vi } from 'vitest';
import { createEditor, getMarkdown } from '../src/webview/editor';

test('renders initial Markdown without reporting construction as an edit', () => {
  const root = document.createElement('div');
  document.body.append(root);
  const onChange = vi.fn();
  const markdown = '# Initial preview\n\n- First item\n- Second item';
  const editor = createEditor(root, { onChange, onSaveRequested: vi.fn() }, { markdown, editable: false });

  try {
    expect(root.querySelector('h1')?.textContent).toBe('Initial preview');
    expect(root.querySelectorAll('li')).toHaveLength(2);
    expect(root.querySelector('.md-content')?.getAttribute('contenteditable')).toBe('false');
    expect(getMarkdown(editor)).toBe(markdown);
    expect(onChange).not.toHaveBeenCalled();
  } finally {
    editor.destroy();
    root.remove();
  }
});
