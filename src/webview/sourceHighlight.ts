import { getHighlighter } from './highlighter';

type HighlightNode = ReturnType<ReturnType<typeof getHighlighter>['highlight']>['children'][number];

export function renderSourceHighlight(surface: HTMLElement, source: string): void {
  const fragment = document.createDocumentFragment();
  let start = 0;
  let fence: { marker: string; language: string } | undefined;
  for (const match of source.matchAll(/[^\n]*\n|[^\n]+$/g)) {
    const line = match[0];
    const end = match.index + line.length;
    if (fence) {
      const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*(?:\n|$)/.exec(line)?.[1];
      if (closing?.startsWith(fence.marker)) {
        appendCode(fragment, source.slice(start, match.index), fence.language);
        fragment.append(fenceLabel(line));
        fence = undefined;
        start = end;
      }
      continue;
    }

    const opening = /^ {0,3}(`{3,}|~{3,})([^\n]*)/.exec(line);
    if (opening?.[1] && (!opening[1].startsWith('`') || !opening[2]?.includes('`'))) {
      appendMarkdown(fragment, source.slice(start, match.index));
      fragment.append(fenceLabel(line));
      fence = { marker: opening[1], language: opening[2]?.trim().split(/[ \t]/, 1)[0]?.toLowerCase() ?? '' };
      start = end;
      continue;
    }

    const heading = /^ {0,3}(#{1,6})(?:[ \t\n]|$)/.exec(line)?.[1];
    if (heading) {
      appendMarkdown(fragment, source.slice(start, match.index));
      const span = document.createElement('span');
      span.className = `hljs-section md-source-heading-${heading.length}`;
      span.textContent = line.endsWith('\n') ? line.slice(0, -1) : line;
      fragment.append(span);
      if (line.endsWith('\n')) {
        fragment.append('\n');
      }
      start = end;
    }
  }

  const tail = source.slice(start);
  if (fence) {
    appendCode(fragment, tail, fence.language);
  } else {
    appendMarkdown(fragment, tail);
  }
  // Keep the final blank row aligned with the textarea's last caret position.
  surface.replaceChildren(fragment, '\n');
}

function appendMarkdown(parent: DocumentFragment, source: string): void {
  if (source) {
    appendTokens(parent, getHighlighter().highlight('markdown', source).children);
  }
}

function appendTokens(parent: DocumentFragment | HTMLElement, nodes: HighlightNode[]): void {
  for (const node of nodes) {
    if (node.type === 'text') {
      parent.append(node.value);
      continue;
    }
    if (node.type !== 'element') {
      continue;
    }
    const names = Array.isArray(node.properties.className) ? node.properties.className : [];
    const span = document.createElement('span');
    span.className = names.join(' ');
    appendTokens(span, node.children);
    parent.append(span);
  }
}

function appendCode(parent: DocumentFragment, body: string, language: string): void {
  const highlighter = getHighlighter();
  if (language && highlighter.registered(language)) {
    const span = document.createElement('span');
    span.classList.add(`language-${language}`);
    appendTokens(span, highlighter.highlight(language, body).children);
    parent.append(span);
  } else {
    parent.append(body);
  }
}

function fenceLabel(text: string): HTMLElement {
  const span = document.createElement('span');
  span.className = 'md-source-fence';
  span.textContent = text;
  return span;
}

export function createSourceHighlight(
  container: HTMLElement,
  source: HTMLTextAreaElement,
  surface: HTMLElement,
): () => void {
  let scheduled = false;
  let highlightedText: string | undefined;
  const syncScroll = (): void => {
    surface.scrollTop = source.scrollTop;
    surface.scrollLeft = source.scrollLeft;
  };
  const syncSize = (): void => {
    surface.style.width = `${source.clientWidth}px`;
    surface.style.height = `${source.clientHeight}px`;
    syncScroll();
  };
  const refresh = (): void => {
    if (highlightedText !== source.value) {
      container.classList.remove('is-highlighted');
    }
    if (scheduled || container.hidden) {
      return;
    }
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (container.hidden) {
        return;
      }
      const text = source.value;
      if (text !== highlightedText) {
        renderSourceHighlight(surface, text);
        highlightedText = text;
      }
      syncSize();
      container.classList.add('is-highlighted');
    });
  };
  source.addEventListener('scroll', syncScroll, { passive: true });
  source.addEventListener('input', refresh);
  new ResizeObserver(syncSize).observe(source);
  return refresh;
}
