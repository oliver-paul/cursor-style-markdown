/** viewType of the custom editor declared in package.json `contributes.customEditors`. */
export const PREVIEW_VIEW_TYPE = 'cursorStyleMarkdown.preview';

export const COMMAND_SHOW_PREVIEW = 'cursorStyleMarkdown.showPreview';
export const COMMAND_SHOW_SOURCE = 'cursorStyleMarkdown.showSource';
export const COMMAND_PREPARE_TO_DISABLE = 'cursorStyleMarkdown.prepareToDisable';

/** Wait this long after the last keystroke before re-rendering the preview. */
export const UPDATE_DEBOUNCE_MS = 120;

/** Context key VS Code's built-in markdown extension consults (`!hasCustomMarkdownPreview`) before showing its preview buttons. */
export const CONTEXT_HAS_CUSTOM_MARKDOWN_PREVIEW = 'hasCustomMarkdownPreview';
export const SETTING_HIDE_BUILT_IN_BUTTONS = 'cursorStyleMarkdown.hideBuiltInPreviewButtons';
export const SETTING_HIDE_EDITOR_TYPE_PICKER = 'cursorStyleMarkdown.hideEditorTypePicker';
export const SETTING_HIDE_BUILT_IN_EDITORS = 'cursorStyleMarkdown.hideBuiltInMarkdownEditors';

/** VS Code settings this extension adjusts on the user's behalf. */
export const SETTING_BREADCRUMBS_EDITOR_TYPE = 'breadcrumbs.showEditorType';
export const SETTING_HIDDEN_EDITOR_TYPES = 'workbench.editor.hiddenEditorTypes';

/** The Markdown editors VS Code 1.136 ships; hidden so only "Preview" is offered. */
export const BUILT_IN_MARKDOWN_VIEW_TYPES = ['vscode.markdown.preview.editor', 'vscode.markdown.editor'];
export const SETTING_CONTENT_WIDTH = 'cursorStyleMarkdown.contentWidth';
export const SETTING_BRIGHT_TEXT = 'cursorStyleMarkdown.brightText';
export const SETTING_FONT_SIZE = 'cursorStyleMarkdown.fontSize';
export const DEFAULT_CONTENT_WIDTH = 800;
