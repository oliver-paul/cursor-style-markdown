/**
 * Webview entry point. Hosts the rich-text Markdown editor, keeps it in sync
 * with the TextDocument on the extension-host side, and routes link clicks.
 */
import './styles.css';
import type { Editor } from '@tiptap/core';
import type {
  EditorMode,
  ExtensionToWebviewMessage,
  PreviewBootstrap,
  SettingsMessage,
  UpdateMessage,
  WebviewToExtensionMessage,
} from '../shared/messages';
import { joinFrontMatter, splitFrontMatter } from '../shared/frontMatter';
import { createEditor, getMarkdown, setMarkdown } from './editor';
import { setResourceContext } from './resources';
import { createSourceHighlight } from './sourceHighlight';
import { createSelectionToolbar } from './toolbar';

interface PersistedState {
  mode?: EditorMode;
  scrollY: number;
}

const SCROLL_PERSIST_DELAY_MS = 150;

const vscode = acquireVsCodeApi<PersistedState>();
const root = document.getElementById('root');
const sourceView = document.getElementById('markdown-source-view');
const source = document.querySelector<HTMLTextAreaElement>('#markdown-source');
const sourceHighlight = document.getElementById('markdown-source-highlight');
const previewButton = document.querySelector<HTMLButtonElement>('#preview-mode');
const sourceButton = document.querySelector<HTMLButtonElement>('#source-mode');
const bootstrapNode = document.getElementById('preview-bootstrap');
if (!root || !sourceView || !source || !sourceHighlight || !previewButton || !sourceButton || !bootstrapNode?.textContent) {
  throw new Error('Cursor Style Markdown webview: editor controls or initial document missing');
}
const view = { root, sourceView, source, previewButton, sourceButton };
const refreshSourceHighlight = createSourceHighlight(sourceView, source, sourceHighlight);
const bootstrap: PreviewBootstrap = JSON.parse(bootstrapNode.textContent);
bootstrapNode.remove();
setResourceContext(bootstrap.update);

const restored = vscode.getState();
let mode: EditorMode = restored?.mode ?? 'preview';
let previewScrollY = restored?.scrollY ?? 0;
/** The latest whole document, including local edits the host is still applying. */
let sourceText = bootstrap.update.source;
let editor: Editor | undefined;
let renderedBody: string | undefined;
let eol = bootstrap.update.eol;
let editable = bootstrap.settings.editable;
let initialized = false;
let scrollPersistTimer: ReturnType<typeof setTimeout> | undefined;

function post(message: WebviewToExtensionMessage): void {
  vscode.postMessage(message);
}

function showPreview(body: string): void {
  if (!editor) {
    renderedBody = body;
    editor = createEditor(view.root, {
      onChange: (updatedBody) => {
        // ProseMirror setup transactions do not represent user edits.
        if (!editor || !initialized || mode !== 'preview' || !editable || updatedBody === renderedBody) {
          return;
        }
        renderedBody = updatedBody;
        const { frontMatter } = splitFrontMatter(sourceText);
        postEdit(joinFrontMatter(frontMatter, updatedBody));
      },
      onSaveRequested: () => post({ type: 'save' }),
    }, { markdown: body, editable });
    createSelectionToolbar(editor, view.root);
  } else if (body !== renderedBody) {
    renderedBody = body;
    setMarkdown(editor, body);
  }
}

function postEdit(text: string): void {
  const normalized = text.replace(/\r?\n/g, eol);
  if (normalized !== sourceText) {
    sourceText = normalized;
    post({ type: 'edit', source: normalized });
  }
}

function syncActiveView(): void {
  if (mode === 'source') {
    // The textarea uses LF even for CRLF documents. Avoid resetting its caret
    // and native typing history when the host echoes the current text.
    const normalized = sourceText.replace(/\r\n/g, '\n');
    if (view.source.value !== normalized) {
      const { selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft } = view.source;
      view.source.value = normalized;
      view.source.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      view.source.scrollTop = scrollTop;
      view.source.scrollLeft = scrollLeft;
    }
    refreshSourceHighlight();
    return;
  }
  showPreview(splitFrontMatter(sourceText).body);
}

function renderMode(): void {
  const preview = mode === 'preview';
  view.root.hidden = !preview;
  view.sourceView.hidden = preview;
  view.previewButton.setAttribute('aria-pressed', String(preview));
  view.sourceButton.setAttribute('aria-pressed', String(!preview));
  syncActiveView();
  if (preview) {
    window.scrollTo(0, previewScrollY);
  }
}

function setMode(nextMode: EditorMode): void {
  if (nextMode === mode) {
    return;
  }
  if (mode === 'preview') {
    previewScrollY = window.scrollY;
  }
  mode = nextMode;
  renderMode();
  vscode.setState({ mode, scrollY: previewScrollY });
}

function applyUpdate(message: UpdateMessage): void {
  setResourceContext(message);
  sourceText = message.source;
  eol = message.eol;
  syncActiveView();
}

function applySettings(message: SettingsMessage): void {
  const style = document.documentElement.style;
  setCssVariable(style, '--md-font-family', message.fontFamily);
  setCssVariable(style, '--md-font-size', message.fontSize ? `${message.fontSize}px` : undefined);
  setCssVariable(style, '--md-line-height', message.lineHeight ? String(message.lineHeight) : undefined);
  setCssVariable(style, '--md-content-max-width', `${message.contentWidth}px`);
  editable = message.editable;
  view.source.readOnly = !editable;
  // Settings changes must not serialize and write back the rendered document.
  if (editor && editor.isEditable !== editable) {
    editor.setEditable(editable, false);
  }
  document.body.classList.toggle('is-readonly', !message.editable);
  document.body.classList.toggle('md-bright-text', message.brightText);
}

function setCssVariable(style: CSSStyleDeclaration, name: string, value: string | undefined): void {
  if (value && value.trim() !== '') {
    style.setProperty(name, value);
  } else {
    style.removeProperty(name);
  }
}

function scrollToFragment(fragment: string): void {
  const decoded = safeDecode(fragment);
  const slug = decoded.toLowerCase();
  const headings = document.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6');
  for (const heading of headings) {
    if (slugify(heading.textContent ?? '') === slug) {
      heading.scrollIntoView({ block: 'start' });
      return;
    }
  }
}

/** Mirrors GitHub/VS Code heading anchors so in-document links still resolve. */
function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function handleClick(event: MouseEvent): void {
  const anchor = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href]');
  if (!anchor) {
    return;
  }
  event.preventDefault();
  const href = anchor.getAttribute('href') ?? '';
  if (href.startsWith('#')) {
    scrollToFragment(href.slice(1));
    return;
  }
  post({ type: 'openLink', href });
}

function persistScrollPosition(): void {
  if (mode !== 'preview') {
    return;
  }
  previewScrollY = window.scrollY;
  if (scrollPersistTimer !== undefined) {
    clearTimeout(scrollPersistTimer);
  }
  scrollPersistTimer = setTimeout(() => vscode.setState({ mode, scrollY: previewScrollY }), SCROLL_PERSIST_DELAY_MS);
}

window.addEventListener('message', (event: MessageEvent<ExtensionToWebviewMessage>) => {
  const message = event.data;
  switch (message.type) {
    case 'update':
      applyUpdate(message);
      break;
    case 'settings':
      applySettings(message);
      break;
    case 'mode':
      setMode(message.mode);
      break;
  }
});
previewButton.addEventListener('click', () => setMode('preview'));
sourceButton.addEventListener('click', () => setMode('source'));
source.addEventListener('input', () => {
  if (mode === 'source' && !source.readOnly) {
    postEdit(source.value);
  }
});
source.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
    event.preventDefault();
    post({ type: 'save' });
  }
});
document.addEventListener('click', handleClick);
window.addEventListener('scroll', persistScrollPosition, { passive: true });

applySettings(bootstrap.settings);
renderMode();
document.getElementById('preview-loading')?.remove();
previewButton.disabled = false;
sourceButton.disabled = false;
initialized = true;
window.dispatchEvent(new Event('markdown-preview-ready'));
post({ type: 'ready' });
