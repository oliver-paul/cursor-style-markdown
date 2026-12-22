import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import {
  DEFAULT_CONTENT_WIDTH,
  PREVIEW_VIEW_TYPE,
  SETTING_BRIGHT_TEXT,
  SETTING_CONTENT_WIDTH,
  UPDATE_DEBOUNCE_MS,
} from './constants';
import { openLink } from './linkOpener';
import { computeMinimalEdit } from './shared/textEdit';
import type { SettingsMessage, UpdateMessage, WebviewToExtensionMessage } from './shared/messages';

/**
 * A rich-text editor for a Markdown TextDocument. Because this is a
 * CustomTextEditorProvider the document model is shared with the plain text
 * editor: edits made in the rendered view become ordinary document edits, so
 * undo, dirty state, auto-save and split views all keep working.
 */
export class MarkdownPreviewProvider implements vscode.CustomTextEditorProvider {
  static register(context: vscode.ExtensionContext): vscode.Disposable {
    const provider = new MarkdownPreviewProvider(context.extensionUri);
    return vscode.window.registerCustomEditorProvider(PREVIEW_VIEW_TYPE, provider, {
      webviewOptions: { retainContextWhenHidden: true, enableFindWidget: true },
      supportsMultipleEditorsPerDocument: true,
    });
  }

  constructor(private readonly extensionUri: vscode.Uri) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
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
    webview.html = buildWebviewHtml(webview, this.extensionUri);

    /** Text this webview last sent us, so its own edits are not echoed back. */
    let webviewText: string | undefined;
    /** Serializes applyEdit calls; overlapping edits would fight over ranges. */
    let pendingWrite: Promise<unknown> = Promise.resolve();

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
          event.affectsConfiguration('markdown.preview') ||
          event.affectsConfiguration(SETTING_CONTENT_WIDTH) ||
          event.affectsConfiguration(SETTING_BRIGHT_TEXT)
        ) {
          postSettings();
        }
      }),
      webview.onDidReceiveMessage((message: WebviewToExtensionMessage) => {
        switch (message.type) {
          case 'ready':
            postSettings();
            postUpdate();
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
      scheduleUpdate.cancel();
      for (const subscription of subscriptions) {
        subscription.dispose();
      }
    });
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
    fontSize: explicitValue<number>(config, 'fontSize'),
    lineHeight: explicitValue<number>(config, 'lineHeight'),
    contentWidth: own.get<number>(SETTING_CONTENT_WIDTH) ?? DEFAULT_CONTENT_WIDTH,
    brightText: own.get<boolean>(SETTING_BRIGHT_TEXT, true),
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

function buildWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview.js'));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'dist', 'webview.css'));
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
  <link rel="stylesheet" href="${styleUri}">
  <title>Markdown</title>
</head>
<body>
  <main id="root" class="md-root"></main>
  <script nonce="${nonce}" src="${scriptUri}"></script>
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
