/**
 * Resolves image / media sources from Markdown into URLs the webview may load.
 * The editor keeps the ORIGINAL relative path in its model so serialization
 * writes back what the author typed; only rendering goes through here.
 */
export interface ResourceContext {
  /** Webview URI of the document's directory, no trailing slash. */
  documentBaseUri: string;
  /** Webview URI of the workspace root, no trailing slash. */
  workspaceBaseUri?: string;
}

const ABSOLUTE_PATTERN = /^([a-z][a-z0-9+.-]+):/i;

let current: ResourceContext = { documentBaseUri: '' };

export function setResourceContext({ documentBaseUri, workspaceBaseUri }: ResourceContext): void {
  current = { documentBaseUri, workspaceBaseUri };
}

export function resolveResourceUrl(src: string, context: ResourceContext = current): string {
  const value = src.trim();
  if (!value || value.startsWith('//') || ABSOLUTE_PATTERN.test(value) || !context.documentBaseUri) {
    return src;
  }
  if (value.startsWith('/')) {
    const base = context.workspaceBaseUri ?? context.documentBaseUri;
    return joinUrl(base, value.replace(/^\/+/, ''));
  }
  return joinUrl(context.documentBaseUri, value);
}

function joinUrl(base: string, relativePath: string): string {
  try {
    return new URL(relativePath, `${base.replace(/\/+$/, '')}/`).href;
  } catch {
    return relativePath;
  }
}
