import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as vscode from 'vscode';
import {
  DEFAULT_CONTENT_WIDTH,
  PREVIEW_VIEW_TYPE,
  SETTING_BRIGHT_TEXT,
  SETTING_CONTENT_WIDTH,
  SETTING_FONT_SIZE,
  UPDATE_DEBOUNCE_MS,
} from './constants';
import { openLink } from './linkOpener';
import { previewLoaderScript } from './previewLoader';
import { renderStartupMarkdown } from './startupMarkdown';
import { computeMinimalEdit } from './shared/textEdit';
import type {
  EditorMode,
  PreviewBootstrap,
  SettingsMessage,
  UpdateMessage,
  WebviewToExtensionMessage,
} from './shared/messages';

interface PreviewPanel {
  showMode(mode: EditorMode): void;
  pendingEdits(): Promise<unknown>;
}

const MAX_CACHED_PREVIEWS = 8;
const MAX_CACHED_SOURCE_LENGTH = 96 * 1024;

/**
 * A rich-text editor for a Markdown TextDocument. Because this is a
 * CustomTextEditorProvider the document model is shared with the plain text
 * editor: edits made in the rendered view become ordinary document edits, so
 * undo, dirty state, auto-save and split views all keep working.
 */
export class MarkdownPreviewProvider implements vscode.CustomTextEditorProvider {
  private readonly panels = new Map<vscode.WebviewPanel, PreviewPanel>();
  private readonly snapshots = new Map<string, { source: string; html: string }>();
  private webviewStyles?: string;

  register(): vscode.Disposable {
    return vscode.window.registerCustomEditorProvider(PREVIEW_VIEW_TYPE, this, {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: true,
    });
  }

  constructor(private readonly extensionUri: vscode.Uri) {}

  showMode(mode: EditorMode): boolean {
    for (const [panel, controls] of this.panels) {
      if (panel.active) {
        controls.showMode(mode);
        return true;
      }
    }
    return false;
  }

  async waitForPendingEdits(): Promise<void> {
    await Promise.all([...this.panels.values()].map((panel) => panel.pendingEdits()));
  }

  private loadWebviewStyles(): string {
    const uri = vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.css');
    return this.webviewStyles ??= readFileSync(uri.fsPath, 'utf8').replace(/<\/style/gi, '<\\/style');
  }

  private startupPreview(uri: vscode.Uri, update: UpdateMessage): string {
    const key = JSON.stringify([uri.toString(), update.documentBaseUri, update.workspaceBaseUri]);
    const cached = this.snapshots.get(key);
    if (cached?.source === update.source) {
      this.snapshots.delete(key);
      this.snapshots.set(key, cached);
      return cached.html;
    }

    const html = renderStartupMarkdown(update.source, update);
    this.snapshots.delete(key);
    if (update.source.length <= MAX_CACHED_SOURCE_LENGTH) {
      this.snapshots.set(key, { source: update.source, html });
      const oldest = this.snapshots.keys().next().value;
      if (this.snapshots.size > MAX_CACHED_PREVIEWS && oldest !== undefined) {
        this.snapshots.delete(oldest);
      }
    }
    return html;
  }

  resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    token: vscode.CancellationToken,
  ): void {
    if (token.isCancellationRequested) {
      return;
    }
    const stylesheet = this.loadWebviewStyles();

    const { webview } = webviewPanel;
    const documentDir = vscode.Uri.joinPath(document.uri, '..');
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);

    webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extensionUri, 'dist'),
        documentDir,
        ...(vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri),
      ],
    };
    const initialVersion = document.version;
    const bootstrap = {
      update: createUpdateMessage(document, webview, documentDir, workspaceFolder?.uri),
      settings: readPreviewSettings(document),
      visible: webviewPanel.visible,
    } satisfies PreviewBootstrap;

    /** Text this webview last sent us, so its own edits are not echoed back. */
    let webviewText: string | undefined;
    /** Serializes applyEdit calls; overlapping edits would fight over ranges. */
    let pendingWrite: Promise<unknown> = Promise.resolve();
    let ready = false;
    let requestedMode: EditorMode | undefined;
    this.panels.set(webviewPanel, {
      showMode(mode) {
        if (ready) {
          void webview.postMessage({ type: 'mode', mode });
        } else {
          requestedMode = mode;
        }
      },
      pendingEdits: () => pendingWrite,
    });

    const postUpdate = (): void => {
      void webview.postMessage(createUpdateMessage(document, webview, documentDir, workspaceFolder?.uri));
    };
    const postSettings = (): void => {
      void webview.postMessage(readPreviewSettings(document));
    };
    const scheduleUpdate = debounce(postUpdate, UPDATE_DEBOUNCE_MS);

    const applyWebviewEdit = (source: string): void => {
      webviewText = source;
      pendingWrite = pendingWrite.then(async () => {
        const edit = computeMinimalEdit(document.getText(), source);
        if (!edit) {
          return;
        }
        const range = new vscode.Range(document.positionAt(edit.start), document.positionAt(edit.end));
        const workspaceEdit = new vscode.WorkspaceEdit();
        workspaceEdit.replace(document.uri, range, edit.text);
        const applied = await vscode.workspace.applyEdit(workspaceEdit);
        if (!applied) {
          // The document moved on underneath us; re-render from the source of truth.
          webviewText = undefined;
          postUpdate();
        }
      });
    };

    const subscriptions: vscode.Disposable[] = [
      webviewPanel.onDidChangeViewState(() => {
        void webview.postMessage({ type: 'visibility', visible: webviewPanel.visible });
      }),
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.document.uri.toString() !== document.uri.toString()) {
          return;
        }
        if (event.document.getText() === webviewText) {
          return; // This change is the webview's own edit coming back.
        }
        webviewText = undefined;
        scheduleUpdate();
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (
          event.affectsConfiguration('markdown.preview', document.uri) ||
          event.affectsConfiguration(SETTING_FONT_SIZE, document.uri) ||
          event.affectsConfiguration(SETTING_CONTENT_WIDTH) ||
          event.affectsConfiguration(SETTING_BRIGHT_TEXT)
        ) {
          postSettings();
        }
      }),
      webview.onDidReceiveMessage((message: WebviewToExtensionMessage) => {
        switch (message.type) {
          case 'firstPaint':
            void webview.postMessage({ type: 'visibility', visible: webviewPanel.visible });
            break;
          case 'ready':
            ready = true;
            postSettings();
            if (document.version !== initialVersion) {
              postUpdate();
            }
            if (requestedMode) {
              void webview.postMessage({ type: 'mode', mode: requestedMode });
              requestedMode = undefined;
            }
            break;
          case 'openLink':
            void openLink(message.href, document.uri);
            break;
          case 'edit':
            applyWebviewEdit(message.source);
            break;
          case 'save':
            void pendingWrite.then(() => document.save());
            break;
        }
      }),
    ];

    webviewPanel.onDidDispose(() => {
      this.panels.delete(webviewPanel);
      scheduleUpdate.cancel();
      for (const subscription of subscriptions) {
        subscription.dispose();
      }
    });
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js'));
    webview.html = buildWebviewHtml(webview, scriptUri, stylesheet, bootstrap, this.startupPreview(document.uri, bootstrap.update));
  }
}

function createUpdateMessage(
  document: vscode.TextDocument,
  webview: vscode.Webview,
  documentDir: vscode.Uri,
  workspaceRoot: vscode.Uri | undefined,
): UpdateMessage {
  return {
    type: 'update',
    source: document.getText(),
    eol: document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n',
    documentBaseUri: webview.asWebviewUri(documentDir).toString(),
    workspaceBaseUri: workspaceRoot ? webview.asWebviewUri(workspaceRoot).toString() : undefined,
  };
}

/**
 * Reuse VS Code's own markdown preview typography settings, but only values the
 * user explicitly set: VS Code's defaults (1.6 line height) would otherwise
 * override the Cursor-matched stylesheet defaults.
 */
function readPreviewSettings(document: vscode.TextDocument): SettingsMessage {
  const config = vscode.workspace.getConfiguration('markdown.preview', document.uri);
  const own = vscode.workspace.getConfiguration(undefined, document.uri);
  return {
    type: 'settings',
    fontFamily: explicitValue<string>(config, 'fontFamily'),
    fontSize:
      explicitValue<number>(own, SETTING_FONT_SIZE) ??
      explicitValue<number>(config, 'fontSize'),
    lineHeight: explicitValue<number>(config, 'lineHeight'),
    contentWidth: own.get<number>(SETTING_CONTENT_WIDTH) ?? DEFAULT_CONTENT_WIDTH,
    brightText: own.get<boolean>(SETTING_BRIGHT_TEXT, false),
    editable: !isReadOnly(document),
  };
}

function isReadOnly(document: vscode.TextDocument): boolean {
  return (
    document.uri.scheme === 'git' ||
    document.uri.scheme === 'vscode-scm' ||
    !vscode.workspace.fs.isWritableFileSystem(document.uri.scheme)
  );
}

function explicitValue<T>(config: vscode.WorkspaceConfiguration, key: string): T | undefined {
  const inspected = config.inspect<T>(key);
  return inspected?.workspaceFolderValue ?? inspected?.workspaceValue ?? inspected?.globalValue;
}

function buildWebviewHtml(
  webview: vscode.Webview,
  scriptUri: vscode.Uri,
  stylesheet: string,
  bootstrap: PreviewBootstrap,
  initialPreview: string,
): string {
  // Script elements use raw text. Escape '<' so Markdown cannot terminate the data block.
  const initialData = JSON.stringify(bootstrap).replace(/</g, '\\u003c');
  const nonce = randomBytes(16).toString('base64');
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} https: http: data:`,
    `media-src ${webview.cspSource} https: data:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `font-src ${webview.cspSource} data:`,
    `script-src 'nonce-${nonce}'`,
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>${stylesheet}</style>
  <title>Markdown</title>
</head>
<body>
  <div class="md-mode-bar" role="group" aria-label="Markdown view">
    <button id="preview-mode" type="button" aria-pressed="true" aria-controls="root" disabled>Preview</button>
    <button id="source-mode" type="button" aria-pressed="false" aria-controls="markdown-source-view" disabled>Markdown</button>
  </div>
  <div id="preview-loading" class="md-loading" role="status" hidden></div>
  <article id="preview-snapshot" class="md-content" aria-label="Markdown preview" hidden>${initialPreview}</article>
  <main id="root" class="md-root" hidden></main>
  <div id="markdown-source-view" class="md-source-view" hidden>
    <pre id="markdown-source-highlight" class="md-source-highlight" aria-hidden="true"></pre>
    <textarea id="markdown-source" class="md-source" aria-label="Markdown source" spellcheck="false" wrap="off" readonly></textarea>
  </div>
  <script id="preview-bootstrap" type="application/json">${initialData}</script>
  <script nonce="${nonce}">${previewLoaderScript(scriptUri.toString())}</script>
</body>
</html>`;
}

interface DebouncedFunction {
  (): void;
  cancel(): void;
}

function debounce(fn: () => void, delayMs: number): DebouncedFunction {
  let timer: NodeJS.Timeout | undefined;
  const debounced = (): void => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = undefined;
      fn();
    }, delayMs);
  };
  debounced.cancel = (): void => {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
  };
  return debounced;
}
