/**
 * Message protocol between the extension host and the editor webview.
 * Both bundles import from here so the two sides cannot drift apart.
 */

export interface UpdateMessage {
  type: 'update';
  /** Full Markdown source of the document, including any front matter. */
  source: string;
  eol: '\n' | '\r\n';
  /** Webview-safe URI of the document's directory, without trailing slash. */
  documentBaseUri: string;
  /** Webview-safe URI of the workspace folder root, if the document is inside one. */
  workspaceBaseUri?: string;
}

export interface SettingsMessage {
  type: 'settings';
  fontFamily?: string;
  fontSize?: number;
  lineHeight?: number;
  /** Width of the centred content column, in pixels. */
  contentWidth: number;
  /** Override the theme's document text with a brighter foreground on dark themes. */
  brightText: boolean;
  editable: boolean;
}

export interface PreviewBootstrap {
  update: UpdateMessage;
  settings: SettingsMessage;
  visible: boolean;
}

export type EditorMode = 'preview' | 'source';

export interface PersistedState {
  mode?: EditorMode;
  scrollY: number;
}

export interface ModeMessage {
  type: 'mode';
  mode: EditorMode;
}

export interface VisibilityMessage {
  type: 'visibility';
  visible: boolean;
}

export type ExtensionToWebviewMessage = UpdateMessage | SettingsMessage | ModeMessage | VisibilityMessage;

export interface ReadyMessage {
  type: 'ready';
}

export interface FirstPaintMessage {
  type: 'firstPaint';
}

export interface OpenLinkMessage {
  type: 'openLink';
  href: string;
}

/** The rich-text editor changed; `source` is the whole document re-serialized. */
export interface EditMessage {
  type: 'edit';
  source: string;
}

export interface SaveMessage {
  type: 'save';
}

export type WebviewToExtensionMessage = ReadyMessage | FirstPaintMessage | OpenLinkMessage | EditMessage | SaveMessage;
