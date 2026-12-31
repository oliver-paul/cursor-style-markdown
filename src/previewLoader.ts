/** Self-contained loader. The extension embeds it before fetching the editor bundle. */
function loadPreview(scriptUri: string): void {
  const loading = document.getElementById('preview-loading');
  const fallback = document.getElementById('preview-fallback');
  const data = document.getElementById('preview-bootstrap');
  const nonce = (document.currentScript as HTMLScriptElement | null)?.nonce;
  if (!loading || !fallback || !data || !nonce) {
    return;
  }

  const showSource = (): void => {
    fallback.textContent = JSON.parse(data.textContent ?? '').update.source;
    fallback.hidden = false;
  };
  const showFailure = (): void => {
    loading.textContent = 'Preview unavailable. Showing Markdown source.';
    showSource();
  };
  const sourceTimer = window.setTimeout(showSource, 600);
  const failureTimer = window.setTimeout(showFailure, 6000);

  window.addEventListener('markdown-preview-ready', () => {
    window.clearTimeout(sourceTimer);
    window.clearTimeout(failureTimer);
    fallback.remove();
  }, { once: true });

  const load = (retry: boolean): void => {
    const script = document.createElement('script');
    const url = new URL(scriptUri);
    if (retry) {
      url.searchParams.set('retry', '1');
    }
    script.nonce = nonce;
    script.src = url.href;
    script.addEventListener('error', () => {
      script.remove();
      if (!retry) {
        window.setTimeout(() => load(true), 350);
      } else {
        window.clearTimeout(sourceTimer);
        window.clearTimeout(failureTimer);
        showFailure();
      }
    }, { once: true });
    document.body.append(script);
  };
  load(false);
}

export function previewLoaderScript(scriptUri: string): string {
  const uri = JSON.stringify(scriptUri).replace(/</g, '\\u003c');
  return `(${loadPreview.toString()})(${uri});`;
}
