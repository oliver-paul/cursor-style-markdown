import type { ExtensionToWebviewMessage, FirstPaintMessage, PersistedState, PreviewBootstrap } from './shared/messages';
import { applyPreviewTypography } from './webview/appearance';
import type { mountWebview } from './webview/main';

/** Runs inline, before the browser fetches or initializes the editable webview. */
function loadPreview(scriptUri: string, applyTypography: typeof applyPreviewTypography): void {
  const loading = document.getElementById('preview-loading');
  const snapshot = document.getElementById('preview-snapshot');
  const root = document.getElementById('root');
  const sourceView = document.getElementById('markdown-source-view');
  const source = document.querySelector<HTMLTextAreaElement>('#markdown-source');
  const data = document.getElementById('preview-bootstrap');
  const previewButton = document.querySelector<HTMLButtonElement>('#preview-mode');
  const sourceButton = document.querySelector<HTMLButtonElement>('#source-mode');
  const nonce = (document.currentScript as HTMLScriptElement | null)?.nonce;
  if (!loading || !snapshot || !root || !sourceView || !source || !data?.textContent || !previewButton || !sourceButton || !nonce) {
    return;
  }

  const vscode = acquireVsCodeApi<PersistedState>();
  const bootstrap: PreviewBootstrap = JSON.parse(data.textContent);
  data.remove();
  const restored = vscode.getState();
  const showPreview = restored?.mode !== 'source';
  let visible = bootstrap.visible;
  let started = false;
  let loadTimer: number | undefined;
  let failureTimer: number | undefined;
  let mount: (() => void) | undefined;
  applyTypography(bootstrap.settings);

  const showInitialContent = (): void => {
    root.hidden = true;
    snapshot.hidden = !showPreview;
    sourceView.hidden = showPreview;
    previewButton.disabled = true;
    sourceButton.disabled = true;
    previewButton.setAttribute('aria-pressed', String(showPreview));
    sourceButton.setAttribute('aria-pressed', String(!showPreview));
    if (showPreview) {
      window.scrollTo(0, restored?.scrollY ?? 0);
    } else {
      source.readOnly = true;
      source.value = bootstrap.update.source;
    }
  };

  showInitialContent();
  const startingScrollY = window.scrollY;
  const painted = new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
  const showFailure = (): void => {
    if (!snapshot.isConnected) {
      root.before(snapshot);
    }
    showInitialContent();
    if (!loading.isConnected) {
      snapshot.before(loading);
    }
    loading.textContent = 'Editing unavailable. Showing the document in read-only mode.';
    loading.hidden = false;
  };

  const mountWhenVisible = (): void => {
    void painted.then(() => {
      if (visible && mount) {
        const start = mount;
        mount = undefined;
        start();
      }
    });
  };

  const load = (retry: boolean): void => {
    const script = document.createElement('script');
    const url = new URL(scriptUri);
    if (retry) {
      url.searchParams.set('retry', '1');
    }
    script.nonce = nonce;
    script.src = url.href;
    script.addEventListener('load', () => {
      script.remove();
      window.clearTimeout(failureTimer);
      mount = () => {
        try {
          const runtime = window as Window & { CursorStyleMarkdown?: { mountWebview: typeof mountWebview } };
          if (!runtime.CursorStyleMarkdown) {
            showFailure();
            return;
          }
          const scrolled = window.scrollY !== startingScrollY ? window.scrollY : undefined;
          runtime.CursorStyleMarkdown.mountWebview(vscode, bootstrap, scrolled);
          window.removeEventListener('message', onVisibility);
          window.removeEventListener('pointerdown', startLoading, true);
          window.removeEventListener('keydown', startLoading, true);
        } catch (error) {
          console.error('Cursor Style Markdown could not start the editor', error);
          showFailure();
        }
      };
      mountWhenVisible();
    }, { once: true });
    script.addEventListener('error', () => {
      script.remove();
      if (!retry) {
        window.setTimeout(() => load(true), 350);
      } else {
        window.clearTimeout(failureTimer);
        showFailure();
      }
    }, { once: true });
    document.body.append(script);
  };

  const startLoading = (): void => {
    window.clearTimeout(loadTimer);
    loadTimer = undefined;
    if (!visible || started) {
      return;
    }
    started = true;
    failureTimer = window.setTimeout(showFailure, 6000);
    load(false);
  };

  const scheduleLoad = (): void => {
    if (visible && !started && loadTimer === undefined) {
      // Let fast tab navigation finish before initializing the editor behind the rendered preview.
      loadTimer = window.setTimeout(startLoading, showPreview ? 120 : 0);
    }
  };

  const onVisibility = (event: MessageEvent<ExtensionToWebviewMessage>): void => {
    if (event.data?.type !== 'visibility') {
      return;
    }
    visible = event.data.visible;
    if (visible) {
      scheduleLoad();
      mountWhenVisible();
    } else {
      window.clearTimeout(loadTimer);
      loadTimer = undefined;
    }
  };
  window.addEventListener('message', onVisibility);
  window.addEventListener('pointerdown', startLoading, { capture: true, once: true });
  window.addEventListener('keydown', startLoading, { capture: true, once: true });
  void painted.then(() => vscode.postMessage({ type: 'firstPaint' } satisfies FirstPaintMessage));
  scheduleLoad();
}

export function previewLoaderScript(scriptUri: string): string {
  const uri = JSON.stringify(scriptUri).replace(/</g, '\\u003c');
  return `(${loadPreview.toString()})(${uri}, ${applyPreviewTypography.toString()});`;
}
