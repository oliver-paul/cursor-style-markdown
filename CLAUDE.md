# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A VS Code extension ("Cursor Style Markdown", viewType `cursorStyleMarkdown.preview`) that opens `.md` files as a rendered preview by default. The **Preview | Markdown** toggle sits at the top right of the custom editor's document area.

## Commands

```bash
npm install
npm run build        # production bundles -> dist/extension.js, dist/webview.js, dist/webview.css
npm run watch        # rebuild on change (also the preLaunchTask for F5)
npm run typecheck    # tsc --noEmit; esbuild does NOT type-check, so run this
npm test             # vitest, all unit tests
npx vitest run test/renderer.test.ts     # one test file
npx vitest run -t "task lists"           # tests whose name matches
npm run check        # typecheck + test + build
npm run package      # runs check, then vsce -> cursor-style-markdown-<version>.vsix
code --install-extension cursor-style-markdown-<version>.vsix --force
```

Manual testing: press F5 ("Run Extension") in VS Code/Cursor to get an Extension Development Host, open any `.md` file. There are no extension-host automated tests; anything touching the `vscode` API is verified this way.

## Architecture

Two separately bundled runtimes (see `esbuild.mjs`) that only talk via `postMessage`. Message shapes live in `src/shared/messages.ts`; both sides import them.

The rendered view IS the editor: the webview hosts a TipTap/ProseMirror rich-text editor over a Markdown serializer (the same approach Cursor uses), and every keystroke is written back into the `TextDocument`. There is no separate read-only render path.

**Extension host** (Node, `src/*.ts` -> `dist/extension.js`)
- `extension.ts` registers the custom editor, the two toggle commands, and sets the `hasCustomMarkdownPreview` context key.
- `previewProvider.ts` is a `CustomTextEditorProvider`, so the document model is shared with the plain text editor and edits from the webview are ordinary document edits (undo, dirty state, auto-save and split views keep working). It pushes `update`/`settings` to the webview and applies incoming `edit` messages with `computeMinimalEdit` through a `WorkspaceEdit`.
- `editorSwitcher.ts` handles reopening a Markdown file in the custom editor from VS Code's native text editor. `linkOpener.ts` opens classified links.

**Webview** (browser, `src/webview/*` -> `dist/webview.js` + `dist/webview.css`)
- `main.ts` switches views locally and handles document sync, links, and scrolling. It retains the latest complete Markdown, including front matter, and updates only the visible editing surface.
- `editor.ts` builds the TipTap editor: StarterKit, tables, task lists, images, lowlight code blocks, plus four local fixes described under gotchas.
- `toolbar.ts` is the selection formatting toolbar (bold/italic/strike/code).
- `resources.ts` maps relative image paths onto webview URIs at render time only, so the author's original path is what gets serialized back.

**Shared** (`src/shared/`): `messages.ts`, `links.ts` (href classification), `textEdit.ts` (single-range minimal diff), `frontMatter.ts` (split/rejoin). Nothing under `shared/` or `webview/` may import `vscode`; that is what keeps them unit-testable in Node.

### Two-way sync, and why each guard exists

1. Host sends `update` with the full source. In Preview mode the webview splits off front matter and calls `setContent(..., { emitUpdate: false })` only when the rendered body differs. In Markdown mode the webview updates the textarea only when its text changes.
2. On a user edit, the editor serializes to Markdown, re-joins the front matter and posts `edit`.
3. The host diffs against `document.getText()` and applies the smallest single-range replacement, so unrelated regions and the undo stack stay intact. Writes are chained on one promise; overlapping edits would otherwise fight over stale ranges.
4. `onDidChangeTextDocument` compares against the text the webview last sent and skips its own echo.

**Round-trip is lossy by nature.** Serializing normalizes formatting: soft-wrapped paragraphs are re-joined onto one line and table delimiter rows become `| --- |`. Measured on `docs/LoadBalancer/00-architecture.md` (144 lines), a single keystroke rewrites 4 lines, all cosmetic. Before changing anything in `editor.ts`, re-measure with the harness described below.

## What Cursor and VS Code actually do (verified against the installed app bundles, Sept 2026)

- **Cursor 3.18** uses a native Markdown workbench pane and stores its mode per file. Its toggle is integrated with the breadcrumb bar. This extension places the controls inside the custom editor, directly below the workbench chrome.
- **VS Code 1.136** ships two built-in custom editors for `*.md` in `markdown-language-features`: `vscode.markdown.preview.editor` ("Markdown Preview") and `vscode.markdown.editor`, both priority `option`, so the text editor stays the default. Ours is `default` (rank 4) and wins silently; the "multiple default editors" toast only appears if another *third-party* `default` editor for `*.md` is installed. The breadcrumb bar's editor-type picker (`breadcrumbs.showEditorType`, default on) shows the active editor's `displayName` with a chevron, which is why the custom editor is named just "Cursor Style Markdown". The built-in "Open Preview to the Side" / "Open as Preview" buttons are guarded by `!hasCustomMarkdownPreview`, a context key VS Code never sets itself; `extension.ts` sets it (setting `cursorStyleMarkdown.hideBuiltInPreviewButtons`, default on).
- **Installing this extension in Cursor is not recommended**: Cursor's native editor is also rank `default`; the tie breaks on the longer glob (Cursor wins) and VS Code raises the conflicting-defaults prompt.
- **Text colour and fonts are Cursor's, not VS Code's.** Cursor draws document text at `--cursor-base: #F0F0F0` on dark themes, while VS Code's `--vscode-editor-foreground` is `#CCCCCC`; the `md-bright-text` class supplies the former (setting `cursorStyleMarkdown.brightText`). Colour tokens are declared on `body`, not `:root`, because VS Code puts the theme class (`vscode-dark` / `vscode-light` / `vscode-high-contrast`) there, and every derived token must resolve against the winning `--md-fg` on that same element. The UI font already matches: both apps set `.monaco-workbench.mac { font-family: -apple-system, BlinkMacSystemFont, sans-serif }`, which is what `--vscode-font-family` carries into the webview. The monospace stack did not: Cursor uses the workbench `--monaco-monospace-font` (`'SF Mono', Monaco, Menlo, Courier, monospace`), not VS Code's editor font, so it is hardcoded. Cursor also applies `-webkit-font-smoothing: antialiased` only to icons, never to the editor, so the stylesheet must not set it — antialiasing renders text thinner and dimmer on macOS and was a large part of the perceived difference.
- **Styling source of truth** (Cursor values reproduced in `styles.css`): content column `max-width: 800px; margin: 0 auto; padding: 32px 16px 64px`; body 14px / 1.4, workbench font (`--vscode-font-family`); headings weight 590, line-height 1.25, margin-bottom .5em, no borders, h1 1.75em (mt 1.5em), h2 1.5em (mt 1.25em), h3 1.25em, h4 1.1em; paragraphs `margin: 0 0 .75em`; inline code .9em on `color-mix(fg 8%)` radius 4px padding .1em .3em; `pre` same surface, radius 6px, padding 12px, margin 8px 0, .9em / 1.5; blockquote 3px left bar at 12% fg, text at 74% fg; hr 1px at 12% fg, 16px margins; tables `border-collapse: separate`, `table-layout: fixed`, 1px 8% fg frame with 6px radius, cell padding 8px. Code colours differ (Cursor uses shiki; we map highlight.js classes to theme variables).

## Installing while testing

`code --install-extension` targets the **default profile only**. If the workspace under
test is bound to a profile (see `profileAssociations` and `userDataProfiles` in
`~/Library/Application Support/Code/User/globalStorage/storage.json`), the extension is
installed but never scanned there: it will be missing from the editor picker with **no
error in any log**. Install per profile with `code --profile "<name>" --install-extension <vsix> --force`,
and confirm with the profile's `~/Library/Application Support/Code/User/profiles/<location>/extensions.json`.
A profile whose `useDefaultFlags.extensions` is true inherits the default profile instead.

Reloading the window cannot be automated from here: macOS refuses keystroke injection
(`osascript is not allowed to send keystrokes`) without Accessibility permission, and VS
Code has no reload CLI. Ask the user to run `Developer: Reload Window`.

## Design decisions and gotchas

- **Default editor**: `.md` opens rendered because the custom editor declares `"priority": "default"` in `package.json`. This cannot be toggled by an extension setting at runtime; users revert with `"workbench.editorAssociations": { "*.md": "default" }`.
- **Both modes use the same custom editor tab and `TextDocument`**. Mode changes only affect the webview and preserve dirty edits. The current mode is exposed through `aria-pressed` on the two buttons.
- **Open in the extension from the native text editor** through the Preview command. The workbench replaces the editor using `reopenActiveEditorWith` when available, or opens its **Reopen Editor With…** picker on older hosts.
- **Webview security**: CSP allows only the nonce'd script; images from `cspSource`, `https:`, `http:` and `data:`. `localResourceRoots` is `dist/` + the document's directory + all workspace folders, so images outside those will not load. `sanitize.ts` forbids `<style>` *and* the `style` attribute: with https images allowed by the CSP, `style="background:url(https://...)"` would fetch on open and act as a tracking beacon. It also whitelists `file:` hrefs (DOMPurify strips them by default) so absolute local links reach the click handler.
- **Never write back before the document arrives**: the editor emits start-up transactions while empty, so `main.ts` waits for the first complete text update before allowing writes.
- **Four local fixes in `editor.ts`**, each covering a real defect found by round-trip testing: `Code.extend({ excludes: '' })` because the code mark otherwise excludes every other mark and drops the link in ``[`file.md`](file.md)``; `SoftBreakWhitespace` because tiptap-markdown strips a newline that starts a text node after an inline element, joining two words together; `InlineHtml` so `<kbd>`, `<sub>`, `<sup>` and friends survive instead of decaying to plain text; and a lowlight instance whose `highlightAuto` is a passthrough, so a fence with no language keeps `language: null` (written back as a bare fence) and ASCII diagrams are not painted in guessed token colours. Setting `defaultLanguage` instead looks equivalent but leaks ```` ```plaintext ```` into the file.
- **Front matter never enters the editor.** It is split off in `main.ts` and re-joined on serialize; otherwise typing one character would delete the YAML block.
- **Security is the CSP plus the ProseMirror schema**, not a sanitizer. Raw HTML is parsed into schema nodes, so unknown tags, `<script>`, `<iframe>`, `style` attributes and event handlers are all dropped, and TipTap's link validation plus the `OPENABLE_SCHEMES` allowlist in `links.ts` keep `javascript:`/`data:` hrefs from ever reaching `openExternal`. Verified with `xss.md` in the harness.
- **VS Code's own Markdown chrome is switched off from `chrome.ts`**, because Cursor shows only two mode buttons: the built-in preview buttons via the `hasCustomMarkdownPreview` context key, the breadcrumb editor-type dropdown via `breadcrumbs.showEditorType`, and the two built-in Markdown editors via `workbench.editor.hiddenEditorTypes`. The latter two are writes to the active profile's user settings, so each is guarded (write only when the value differs) and reversible (turning the Cursor Style Markdown setting off removes exactly what we added and nothing else). `onStartupFinished` is in `activationEvents` so this runs before the first Markdown file opens.
- **The custom editor's `displayName` is "Preview"**, which is what the picker and breadcrumb label show. The picker appends the extension's own display name, so the full entry reads "Preview - Cursor Style Markdown"; that suffix cannot be suppressed.
- **Font settings**: `markdown.preview.fontFamily/fontSize/lineHeight` are forwarded only when the user explicitly set them (`config.inspect`), otherwise VS Code's defaults (line height 1.6) would override the Cursor-matched 1.4.
- **Table alignment**: markdown-it emits `style="text-align:..."` on cells, which the sanitizer strips; `renderer.ts` converts it to `md-align-*` classes.
- **Windows-authored links**: `links.ts` turns `C:\dir\file.md` into an `absolutePath` target and rewrites `\` to `/` in relative paths, because `Uri.joinPath` only splits on `/` and would otherwise percent-encode the whole thing as one segment.
- **Slug rules** match GitHub/VS Code: lowercase, strip punctuation except `-` and `_`, map *each* whitespace character to `-` (no collapsing), de-duplicate with `-1`, `-2`.
- **Bundle size**: `dist/webview.js` is ~340 KB, almost entirely highlight.js `lib/common`. Switch to per-language imports if this matters.

## Round-trip and visual check without launching an editor

Build, then load `dist/webview.css` and `dist/webview.js` in a plain HTML page that stubs `acquireVsCodeApi` (`postMessage`, `getState`, `setState`), defines the `--vscode-*` variables, and posts `{ type: 'settings', editable: true, contentWidth: 800 }` followed by `{ type: 'update', source, documentBaseUri, workspaceBaseUri }`.

Record posted messages in an array. To measure round-trip fidelity, focus `.md-content`, collapse the selection to the end, `document.execCommand('insertText', false, 'Z')`, then `document.execCommand('delete')`, and compare the last posted `edit` source against the original file line by line. Two things to assert on every change: no `edit` is posted before typing, and the changed-line count stays at the known baseline.
