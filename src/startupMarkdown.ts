import MarkdownIt from 'markdown-it';
import { splitFrontMatter } from './shared/frontMatter';
import { resolveResourceUrl, type ResourceContext } from './webview/resources';

// Keep first paint independent of the size of the complete editable document.
const MAX_STARTUP_LENGTH = 96 * 1024;
const markdown = new MarkdownIt({ html: false });
const renderImage = markdown.renderer.rules.image;
// The document stays readable before the extension's link handler is installed.
markdown.renderer.rules.link_open = () => '<a>';

markdown.renderer.rules.image = (tokens, index, options, context: ResourceContext, renderer) => {
  const token = tokens[index];
  const original = token?.attrGet('src');
  const localSource = original && resolveResourceUrl(original, context);
  // External media can wait for the editor. The first paint only loads local images.
  if (!token || !localSource || localSource === original || !renderImage) {
    return markdown.utils.escapeHtml(token?.content ?? '');
  }
  token.attrSet('src', localSource);
  token.attrSet('loading', 'lazy');
  return renderImage(tokens, index, options, context, renderer);
};

export function renderStartupMarkdown(source: string, context: ResourceContext): string {
  const { body } = splitFrontMatter(source);
  const start = body.slice(0, MAX_STARTUP_LENGTH);
  const boundary = body.length > start.length ? start.lastIndexOf('\n') : -1;
  return markdown.render(boundary > 0 ? start.slice(0, boundary) : start, context);
}
