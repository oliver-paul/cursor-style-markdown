import * as vscode from 'vscode';
import { affectsEditorChrome, applyEditorChrome } from './chrome';
import { COMMAND_PREPARE_TO_DISABLE, COMMAND_SHOW_PREVIEW, COMMAND_SHOW_SOURCE } from './constants';
import { openMarkdownPreview, prepareToDisable } from './editorSwitcher';
import { MarkdownPreviewProvider } from './previewProvider';

export function activate(context: vscode.ExtensionContext): void {
  const provider = new MarkdownPreviewProvider(context.extensionUri);
  let handoff: Promise<void> | undefined;
  context.subscriptions.push(
    provider.register(),
    vscode.commands.registerCommand(COMMAND_SHOW_PREVIEW, async () => {
      if (provider.showMode('preview')) {
        return;
      }
      try {
        await openMarkdownPreview();
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Cursor Style Markdown: could not open preview: ${reason}`);
      }
    }),
    vscode.commands.registerCommand(COMMAND_SHOW_SOURCE, () => {
      provider.showMode('source');
    }),
    vscode.commands.registerCommand(COMMAND_PREPARE_TO_DISABLE, () => {
      handoff ??= prepareToDisable(() => provider.waitForPendingEdits()).then((ready) => {
        if (ready) {
          void vscode.window.showInformationMessage('Markdown preview tabs are ready. You can disable Cursor Style Markdown in Extensions.');
        }
      }).catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Cursor Style Markdown: ${reason}`);
      }).finally(() => {
        handoff = undefined;
      });
      return handoff;
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (affectsEditorChrome(event)) {
        void applyEditorChrome();
      }
    }),
  );
  void applyEditorChrome();
}

export function deactivate(): void {
  // Nothing to clean up beyond context.subscriptions.
}
