// @vitest-environment jsdom

import { expect, test, vi } from 'vitest';
import { previewLoaderScript } from '../src/previewLoader';
import type { EditorMode, PreviewBootstrap } from '../src/shared/messages';

function launch(mode: EditorMode, visible = true): void {
  document.body.innerHTML = `
    <div id="preview-loading" hidden></div>
    <article id="preview-snapshot" hidden><h1>Existing heading</h1></article>
    <main id="root" hidden></main>
    <div id="markdown-source-view" hidden>
      <textarea id="markdown-source" readonly></textarea>
    </div>
    <button id="preview-mode"></button><button id="source-mode"></button>
    <script type="application/json" id="preview-bootstrap"></script>`;
  const bootstrap: PreviewBootstrap = {
    update: { type: 'update', source: '# Existing heading', eol: '\n', documentBaseUri: '' },
    settings: { type: 'settings', contentWidth: 800, brightText: false, editable: true },
    visible,
  };
  document.getElementById('preview-bootstrap')!.textContent = JSON.stringify(bootstrap);
  const inlineScript = document.createElement('script');
  inlineScript.nonce = 'test-nonce';
  vi.spyOn(document, 'currentScript', 'get').mockReturnValue(inlineScript);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('acquireVsCodeApi', () => ({ getState: () => ({ mode, scrollY: 0 }), postMessage: vi.fn() }));
  new Function(previewLoaderScript('https://example.test/webview.js'))();
}

test('displays the formatted document before requesting the editable view and retains it if loading fails', () => {
  vi.useFakeTimers();
  try {
    launch('preview');
    const snapshot = document.getElementById('preview-snapshot');
    expect(snapshot?.hidden).toBe(false);
    expect(snapshot?.querySelector('h1')?.textContent).toBe('Existing heading');
    expect(document.getElementById('preview-loading')?.hidden).toBe(true);

    vi.advanceTimersByTime(120);
    document.querySelector('script[src]')?.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(350);
    const retry = document.querySelector<HTMLScriptElement>('script[src]');
    expect(retry?.src).toContain('retry=1');
    expect(retry?.nonce).toBe('test-nonce');
    retry?.dispatchEvent(new Event('error'));
    expect(snapshot?.hidden).toBe(false);
    expect(document.getElementById('preview-loading')?.hidden).toBe(false);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  }
});

test('keeps an inactive preview ready to show while deferring the editable bundle', () => {
  vi.useFakeTimers();
  try {
    launch('preview', false);
    vi.advanceTimersByTime(600);
    expect(document.querySelector('script[src]')).toBeNull();
    expect(document.getElementById('preview-snapshot')?.hidden).toBe(false);
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'visibility', visible: true } }));
    window.dispatchEvent(new Event('pointerdown'));
    expect(document.querySelector('script[src]')).not.toBeNull();
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  }
});

test('restores source instead of flashing the preview while the editor loads', () => {
  vi.useFakeTimers();
  try {
    launch('source');
    expect(document.getElementById('preview-snapshot')?.hidden).toBe(true);
    expect(document.getElementById('markdown-source-view')?.hidden).toBe(false);
    const source = document.querySelector<HTMLTextAreaElement>('#markdown-source');
    expect(source?.value).toBe('# Existing heading');
    expect(source?.readOnly).toBe(true);
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  }
});
