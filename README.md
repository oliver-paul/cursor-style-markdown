# Cursor Style Markdown

Cursor-style Markdown for VS Code. Every `.md` file opens as a rendered document
that you **edit directly** — the preview *is* the editor. A **Preview | Markdown**
control at the top right of the document switches that tab between the rendered
view and the editable raw source. Both views share the same document and keep
unsaved changes when switching.

![Cursor Style Markdown rendering a document](https://raw.githubusercontent.com/oliver-paul/cursor-style-markdown/master/media/screenshot.png)

## Why

Cursor renders Markdown in a native rich-text editor: a centred 800px column,
borderless headings, soft code surfaces, and you type straight into the rendered
page. VS Code's built-in preview is full-width, read-only, with underlined
headings and boxed code blocks. Cursor Style Markdown brings the Cursor experience to VS Code,
typography values included, while staying an ordinary extension.

## Features

**Edit in the rendered view.** No mode switch. The webview runs a
TipTap/ProseMirror rich-text editor over a Markdown serializer — the same
approach Cursor uses. Because it is a `CustomTextEditorProvider`, every keystroke
becomes an ordinary document edit, so undo, dirty state, auto-save, split views
and Git all behave exactly as they do in the text editor.

**Formatting as you type.** Markdown input rules (`# `, `- `, `1. `, `> `, and
fenced code) plus a formatting toolbar that appears on selection.

| Shortcut | Action |
| --- | --- |
| `⌘B` / `Ctrl+B` | Bold |
| `⌘I` / `Ctrl+I` | Italic |
| `⌘⇧S` / `Ctrl+Shift+S` | Strikethrough |
| `⌘E` / `Ctrl+E` | Inline code |
| `⌘⌥1`–`⌘⌥6` | Heading level 1–6 |
| `⌘⇧B` | Blockquote |
| `⌘⌥C` | Code block |
| `⌘S` | Save, from inside the rendered view |

**Full GitHub-flavoured Markdown.** Tables you can edit in place with
drag-to-resize columns, task lists you can tick, strikethrough, autolinks, fenced
code with syntax highlighting, heading anchors, and YAML front matter that stays
hidden and intact.

**Cursor-style preview.** Centred column, borderless weight-590 headings, and a
14px/1.4 workbench font by default. Document and syntax colours follow the active
theme. Code uses the configured editor font. Fences tagged `powershell` or
`ps1` highlight strings, variables, and other PowerShell tokens.

**Links and images behave.** Relative links open the target file, `#anchors`
scroll in place, external links open in the browser, and relative images resolve
against the document folder (or the workspace root for `/paths`).

**Only two buttons.** VS Code's own Markdown chrome — the "Open Preview" title-bar
buttons, the breadcrumb editor-type dropdown, and the two built-in Markdown
editors — is switched off so the Preview | Markdown pair is all you see. Each
piece is individually reversible; see [Settings](#settings).

## Requirements

VS Code 1.85 or later.

## Install

Not yet on the Marketplace. Build a `.vsix` and install it:

```bash
npm install
npm run package
code --install-extension cursor-style-markdown-0.5.7.vsix --force
```

Then reload the window (`⌘⇧P` → **Developer: Reload Window**).

### If you use VS Code profiles

A CLI install lands in the **default profile only**. In any other profile the
extension is installed but never scanned — it will be missing from the editor
picker with no error in any log. Install into each profile by name:

```bash
code --profile "Work" --install-extension cursor-style-markdown-0.5.7.vsix --force
```

Profile names come from `userDataProfiles` in
`~/Library/Application Support/Code/User/globalStorage/storage.json`. A profile
whose `useDefaultFlags.extensions` is true inherits the default profile instead.

### Not recommended inside Cursor

Cursor already ships a native Markdown editor that claims `.md` at the same
priority, so the two conflict and Cursor raises a "conflicting defaults" prompt.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `cursorStyleMarkdown.brightText` | `false` | Use `#F0F0F0` for document text on dark themes. The default follows the active theme's editor foreground. |
| `cursorStyleMarkdown.fontSize` | `14` | Base size in pixels for the rendered Preview. Headings and code scale with it. |
| `cursorStyleMarkdown.contentWidth` | `800` | Width in pixels of the centred content column. |
| `cursorStyleMarkdown.hideEditorTypePicker` | `true` | Hide the editor-type dropdown in the breadcrumb bar. Sets `breadcrumbs.showEditorType` to `false` for the active profile, which affects all file types. |
| `cursorStyleMarkdown.hideBuiltInMarkdownEditors` | `true` | Hide VS Code's built-in Markdown Preview and Markdown Editor from the picker, via `workbench.editor.hiddenEditorTypes`. |
| `cursorStyleMarkdown.hideBuiltInPreviewButtons` | `true` | Hide the built-in "Open Preview to the Side" / "Open as Preview" title-bar buttons. The commands remain in the Command Palette. |

The last three write to the active profile's user settings, which is what makes
the behaviour follow you between profiles. Every write is guarded and reversible:
turning a setting off removes exactly what Cursor Style Markdown added and leaves your other
values alone.

In VS Code Settings, search for `cursorStyleMarkdown.fontSize` to resize an
open Preview. An explicit `markdown.preview.fontSize` still applies when the
extension setting is unset. Use `markdown.preview.fontFamily` and
`markdown.preview.lineHeight` to adjust the rendered body font and line height.

To open `.md` files in VS Code's native text editor by default:

```json
"workbench.editorAssociations": { "*.md": "default" }
```

The **Markdown** view inside the extension highlights the raw source while
preserving the original Markdown syntax and editable text.
For VS Code's native text editor features, use **Reopen Editor With… → Text Editor**.
To return, use **Cursor Style Markdown: Preview** in the Command Palette.

### Disabling the extension

Run **Cursor Style Markdown: Prepare to Disable** from the Command Palette,
then disable the extension in the Extensions view. The command reopens the
extension's Markdown tabs in the native text editor. If there are unsaved edits,
choose **Save and Reopen** or cancel to keep the preview tabs and edits open.

If VS Code is already asking to restart extensions while a Markdown preview
is open, cancel the restart and run the command while the extension is active.
If the extension is already stopped, reopen the file with **Reopen Editor With…
→ Text Editor**. If VS Code asks about unsaved changes, choose **Save** to keep
them or **Cancel** to leave the editor open. VS Code owns this restart flow and
can leave an already-open custom tab without its preview provider.

## Editing normalizes formatting

Saving from the rendered view rewrites the file from the document model, so
formatting is normalized: soft-wrapped paragraphs are joined onto one line and
table delimiter rows become `| --- |`. Cursor behaves the same way.

Content is preserved — front matter, code fences, tables, task lists, links
wrapping inline code, and inline HTML such as `<kbd>`. Measured on a 144-line
document, a single keystroke rewrites 4 lines, all cosmetic. If you need
byte-exact control over the source, switch to **Markdown** and edit there.

## Development

```bash
npm install
npm run watch      # rebuild on change
npm run typecheck  # tsc --noEmit; esbuild does not type-check
npm test           # vitest unit tests
npm run check      # typecheck + test + build
```

Press **F5** ("Run Extension") to launch an Extension Development Host, then open
any `.md` file.

## Trademark

Not affiliated with, sponsored by, or endorsed by Anysphere, the makers of
Cursor. "Cursor" is used here only to describe the editing experience this
extension reproduces in VS Code.

## License

[MIT](LICENSE)
