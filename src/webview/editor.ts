/**
 * The rich-text Markdown editor. Content is edited as formatted text and
 * serialized straight back to Markdown, so the preview IS the editor -- the
 * same model Cursor uses (TipTap/ProseMirror over a Markdown serializer).
 */
import { Editor, Extension, Mark, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Code from '@tiptap/extension-code';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import { Markdown } from 'tiptap-markdown';
import bashLanguage from 'highlight.js/lib/languages/bash';
import { common, createLowlight } from 'lowlight';
import { resolveResourceUrl } from './resources';

/**
 * Displays relative image paths through the webview resource URI while keeping
 * the author's original path in the model, so serialization writes it back
 * unchanged.
 */
const ResolvedImage = Image.extend({
  renderHTML({ HTMLAttributes }) {
    const attributes = { ...HTMLAttributes };
    if (typeof attributes.src === 'string') {
      attributes.src = resolveResourceUrl(attributes.src);
    }
    return ['img', mergeAttributes(this.options.HTMLAttributes, attributes)];
  },
});

/**
 * tiptap-markdown deletes a newline that starts a text node following an inline
 * element, so a soft-wrapped line after inline code loses its separating space
 * and joins two words together. Its parse hook runs before that cleanup, so
 * turning soft-break newlines into spaces here keeps the words apart.
 */
const SoftBreakWhitespace = Extension.create({
  name: 'cursorStyleMarkdownSoftBreakWhitespace',
  addStorage() {
    return {
      markdown: {
        parse: {
          updateDOM(element: HTMLElement) {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            const textNodes: Text[] = [];
            while (walker.nextNode()) {
              textNodes.push(walker.currentNode as Text);
            }
            for (const textNode of textNodes) {
              if (textNode.data.includes('\n') && !textNode.parentElement?.closest('pre')) {
                textNode.data = textNode.data.replace(/\n/g, ' ');
              }
            }
          },
        },
      },
    };
  },
});

/**
 * Inline HTML tags that Markdown authors use but CommonMark has no syntax for.
 * Without a schema node they would be parsed away and the tags silently lost on
 * the first edit; as a mark they survive and are written back as HTML.
 * `u`, `s`, `del` and `ins` are excluded because Underline and Strike own them.
 */
const INLINE_HTML_TAGS = ['kbd', 'sub', 'sup', 'mark', 'abbr', 'small', 'var', 'samp', 'cite'] as const;

const InlineHtml = Mark.create({
  name: 'inlineHtml',
  addAttributes() {
    return { tag: { default: 'kbd', renderHTML: () => ({}) } };
  },
  parseHTML() {
    return INLINE_HTML_TAGS.map((tag) => ({ tag, getAttrs: () => ({ tag }) }));
  },
  renderHTML({ mark }) {
    const tag = INLINE_HTML_TAGS.includes(mark.attrs.tag) ? mark.attrs.tag : 'kbd';
    return [tag, 0];
  },
});

/**
 * A lowlight instance that never guesses. A fence with no language keeps
 * `language: null` (so it is written back as a bare ```), and the plugin's
 * auto-detection path returns the text untouched instead of painting ASCII
 * diagrams in random token colours.
 */
function createHighlighter(): ReturnType<typeof createLowlight> {
  const lowlight = createLowlight({
    ...common,
    bash(hljs) {
      const bash = bashLanguage(hljs);
      // Preserve Bash keywords/builtins inside the command decoration.
      bash.contains.push(
        {
          scope: 'shell-command',
          match: /^[ \t]*[\w./-]+(?=[ \t]|$)/,
          keywords: bash.keywords,
          relevance: 0,
        },
        { scope: 'shell-option', match: /(?<!\S)(?:--?[a-zA-Z][\w-]*|--(?=\s|$))/, relevance: 0 },
      );
      return bash;
    },
  });
  const passthrough = (value: string) => ({ type: 'root', children: [{ type: 'text', value }] });
  return Object.assign(Object.create(lowlight), { highlightAuto: passthrough });
}

export interface EditorCallbacks {
  onChange: (markdown: string) => void;
  onSaveRequested: () => void;
}

const PLACEHOLDER = 'Start writing…';

export function createEditor(element: HTMLElement, callbacks: EditorCallbacks): Editor {
  return new Editor({
    element,
    extensions: [
      StarterKit.configure({
        // Replaced by CodeBlockLowlight so fenced code keeps syntax highlighting.
        codeBlock: false,
        // Replaced below so a link may wrap inline code.
        code: false,
        link: { openOnClick: false, autolink: true },
      }),
      // By default the code mark excludes every other mark, which silently drops
      // the link in `[`file.md`](file.md)` on the first edit.
      Code.extend({ excludes: '' }),
      CodeBlockLowlight.configure({ lowlight: createHighlighter() }),
      ResolvedImage,
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: true } }),
      Placeholder.configure({ placeholder: PLACEHOLDER }),
      SoftBreakWhitespace,
      InlineHtml,
      Markdown.configure({
        html: true,
        tightLists: true,
        bulletListMarker: '-',
        linkify: false,
        breaks: false,
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    editorProps: {
      attributes: { class: 'md-content' },
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
          event.preventDefault();
          callbacks.onSaveRequested();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor }) => callbacks.onChange(getMarkdown(editor)),
  });
}

/** tiptap-markdown attaches this at runtime but ships no type for it. */
interface MarkdownStorage {
  markdown: { getMarkdown(): string };
}

export function getMarkdown(editor: Editor): string {
  return (editor.storage as unknown as MarkdownStorage).markdown.getMarkdown();
}

/** Replace the document without touching the undo stack or emitting a change. */
export function setMarkdown(editor: Editor, markdown: string): void {
  editor.commands.setContent(markdown, { emitUpdate: false });
}
