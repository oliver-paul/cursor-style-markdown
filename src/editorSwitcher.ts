import * as vscode from 'vscode';
import { PREVIEW_VIEW_TYPE } from './constants';

const REOPEN_ACTIVE_EDITOR_WITH = 'reopenActiveEditorWith';
const REOPEN_WITH_PICKER = 'workbench.action.reopenWithEditor';
const TEXT_EDITOR_VIEW_TYPE = 'default';
const SAVE_AND_REOPEN = 'Save and Reopen';

interface MarkdownTabLocation {
  uri: vscode.Uri;
  viewColumn: vscode.ViewColumn;
  active: boolean;
}

/** Enter the extension's editor from a file explicitly opened in VS Code's text editor. */
export async function openMarkdownPreview(): Promise<void> {
  const group = vscode.window.tabGroups.activeTabGroup;
  const input = group.activeTab?.input;
  if (!(input instanceof vscode.TabInputText) || vscode.window.activeTextEditor?.document.languageId !== 'markdown') {
    return;
  }
  if (input.uri.scheme === 'untitled') {
    void vscode.window.showInformationMessage('Cursor Style Markdown: save the file before opening the preview.');
    return;
  }

  const commands = await vscode.commands.getCommands();
  const activeGroup = vscode.window.tabGroups.activeTabGroup;
  const activeInput = activeGroup.activeTab?.input;
  if (
    activeGroup.viewColumn !== group.viewColumn ||
    !(activeInput instanceof vscode.TabInputText) ||
    activeInput.uri.toString() !== input.uri.toString()
  ) {
    return;
  }

  // The workbench replaces the editor and handles dirty files itself. Older
  // hosts offer the same replacement through the editor picker.
  if (commands.includes(REOPEN_ACTIVE_EDITOR_WITH)) {
    await vscode.commands.executeCommand(REOPEN_ACTIVE_EDITOR_WITH, PREVIEW_VIEW_TYPE);
  } else {
    await vscode.commands.executeCommand(REOPEN_WITH_PICKER);
  }
}

/** Hand off all open preview tabs before VS Code stops this extension. */
export async function prepareToDisable(waitForPendingEdits: () => Promise<void>): Promise<boolean> {
  const activeGroup = vscode.window.tabGroups.activeTabGroup;
  const targets = vscode.window.tabGroups.all.flatMap((group) => group.tabs.flatMap((tab) => {
    const { input } = tab;
    if (!(input instanceof vscode.TabInputCustom) || input.viewType !== PREVIEW_VIEW_TYPE) {
      return [];
    }
    return [{
      uri: input.uri,
      viewColumn: group.viewColumn,
      active: group.viewColumn === activeGroup.viewColumn && tab.isActive,
    }];
  }));
  if (!targets.length) {
    return true;
  }

  // Convert the active tab last so the current Markdown file stays in view.
  targets.sort((a, b) => Number(a.active) - Number(b.active));
  const documents = new Map<string, vscode.TextDocument>();
  for (const { uri } of targets) {
    if (!documents.has(uri.toString())) {
      documents.set(uri.toString(), await vscode.workspace.openTextDocument(uri));
    }
  }

  await waitForPendingEdits();
  const dirty = [...documents.values()].filter((document) => document.isDirty);
  if (dirty.length) {
    const choice = await vscode.window.showWarningMessage(
      'Save unsaved Markdown changes before reopening the tabs as text?',
      { modal: true, detail: 'Cancel to keep the preview tabs and their current edits open.' },
      SAVE_AND_REOPEN,
    );
    if (choice !== SAVE_AND_REOPEN) {
      return false;
    }
    await waitForPendingEdits();
    for (const document of dirty) {
      if (document.isDirty && !(await document.save())) {
        throw new Error(`Could not save ${document.uri.path}.`);
      }
    }
  }

  const supportsReplacement = (await vscode.commands.getCommands()).includes(REOPEN_ACTIVE_EDITOR_WITH);
  for (const target of targets) {
    const document = documents.get(target.uri.toString());
    await waitForPendingEdits();
    if (document?.isDirty) {
      throw new Error(`Save the new edits to ${target.uri.path} before retrying.`);
    }
    await reopenAsText(target, supportsReplacement);
  }

  if (vscode.window.tabGroups.all.some((group) => group.tabs.some((tab) =>
    tab.input instanceof vscode.TabInputCustom && tab.input.viewType === PREVIEW_VIEW_TYPE,
  ))) {
    throw new Error('Some Markdown preview tabs are still open. Run this command again before disabling the extension.');
  }
  return true;
}

async function reopenAsText(target: MarkdownTabLocation, supportsReplacement: boolean): Promise<void> {
  const findGroup = () => vscode.window.tabGroups.all.find((group) => group.viewColumn === target.viewColumn);
  const isPreview = (tab: vscode.Tab) => tab.input instanceof vscode.TabInputCustom &&
    tab.input.viewType === PREVIEW_VIEW_TYPE && tab.input.uri.toString() === target.uri.toString();
  const hasTextTab = () => findGroup()?.tabs.some((tab) => tab.input instanceof vscode.TabInputText &&
    tab.input.uri.toString() === target.uri.toString());
  if (!findGroup()?.tabs.some(isPreview)) {
    return;
  }

  const options = { viewColumn: target.viewColumn, preview: false } satisfies vscode.TextDocumentShowOptions;
  if (supportsReplacement) {
    const active = findGroup()?.activeTab;
    if (!active || !isPreview(active) || vscode.window.tabGroups.activeTabGroup.viewColumn !== target.viewColumn) {
      await vscode.commands.executeCommand('vscode.openWith', target.uri, PREVIEW_VIEW_TYPE, options);
    }
    const group = vscode.window.tabGroups.activeTabGroup;
    if (group.viewColumn !== target.viewColumn || !group.activeTab || !isPreview(group.activeTab)) {
      throw new Error(`Could not select the preview for ${target.uri.path}.`);
    }
    if (group.activeTab.isDirty) {
      throw new Error(`Save the new edits to ${target.uri.path} before retrying.`);
    }
    await vscode.commands.executeCommand(REOPEN_ACTIVE_EDITOR_WITH, TEXT_EDITOR_VIEW_TYPE);
  } else {
    await vscode.commands.executeCommand('vscode.openWith', target.uri, TEXT_EDITOR_VIEW_TYPE, options);
    const preview = findGroup()?.tabs.find(isPreview);
    if (preview && hasTextTab() && !preview.isDirty) {
      await vscode.window.tabGroups.close(preview, true);
    }
  }

  if (!hasTextTab() || findGroup()?.tabs.some(isPreview)) {
    throw new Error(`Could not reopen ${target.uri.path} as a text editor.`);
  }
}
