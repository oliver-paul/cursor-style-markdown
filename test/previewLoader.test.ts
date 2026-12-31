// @vitest-environment jsdom

import { expect, test, vi } from 'vitest';
import { previewLoaderScript } from '../src/previewLoader';

test('shows the source while the viewer waits and retries a failed bundle', () => {
  const loading = document.createElement('div');
  loading.id = 'preview-loading';
  const fallback = document.createElement('pre');
  fallback.id = 'preview-fallback';
  fallback.hidden = true;
  const data = document.createElement('script');
  data.type = 'application/json';
  data.id = 'preview-bootstrap';
  data.textContent = JSON.stringify({ update: { source: '# Original Markdown' } });
  const inlineScript = document.createElement('script');
  inlineScript.nonce = 'test-nonce';
  document.body.append(loading, fallback, data);
  const script = vi.spyOn(document, 'currentScript', 'get').mockReturnValue(inlineScript);
  vi.useFakeTimers();

  try {
    new Function(previewLoaderScript('https://example.test/webview.js'))();
    vi.advanceTimersByTime(600);
    expect(fallback.hidden).toBe(false);
    expect(fallback.textContent).toBe('# Original Markdown');

    document.querySelector('script[src]')?.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(350);
    const retry = document.querySelector<HTMLScriptElement>('script[src]');
    expect(retry?.src).toContain('retry=1');
    expect(retry?.nonce).toBe('test-nonce');
    window.dispatchEvent(new Event('markdown-preview-ready'));
    expect(document.getElementById('preview-fallback')).toBeNull();
  } finally {
    vi.useRealTimers();
    script.mockRestore();
    document.body.replaceChildren();
  }
});
