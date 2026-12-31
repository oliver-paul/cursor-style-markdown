# Changelog

## 0.5.8

- Display formatted Markdown as soon as the preview opens or restores. The
  editable view takes over once its script is ready.

## 0.5.7

- Highlight headings, Markdown syntax and labeled code fences in the Markdown
  source editor.
- Restore Markdown mode without constructing the rich preview first. Show
  readable source while the editor bundle is delayed, and retry a failed load.

## 0.5.6

- Load preview styling with the webview so the mode buttons are styled from the
  first paint.
- Start the editor with the Markdown document already available, removing the
  empty-editor flash and the initial file-content round trip.

## 0.5.5

- Add **Prepare to Disable** to reopen Markdown preview tabs in the native text
  editor before disabling the extension. Confirm saving pending edits or cancel
  to keep the tabs open.

## 0.5.4

- Use VS Code's interface typography and theme colors for the mode controls.
- Make the controls slightly smaller and move them closer to the top right of
  the document area.

## 0.5.3

- Keep the Preview and Markdown buttons aligned while switching views on long
  documents that require a preview scrollbar.

## 0.5.2

- Keep Preview and Markdown source in the same editor tab, including while the
  document has unsaved edits. Switching modes no longer closes editor tabs.
- Place the mode buttons at the top right of the document area.

## 0.5.1

### Fixed

- Task lists rendered with the checkbox stacked above its label and a stray
  bullet marker. The stylesheet still targeted the old markdown-it DOM rather
  than the rich editor's `<li><label>…</label><div>…</div></li>` structure.
- The formatting toolbar stayed visible at the foot of every document. It was
  correctly marked `hidden`, but an author-level `display: flex` overrides the
  browser's `[hidden] { display: none }` regardless of specificity.

### Added

- Screenshot and changelog for the Marketplace listing.

## 0.5.0

First public release.

- `.md`, `.markdown` and `.mdown` open as a rendered document you edit directly,
  built on TipTap/ProseMirror over a Markdown serializer.
- Edits are ordinary `TextDocument` edits, so undo, dirty state, auto-save,
  split views and Git behave normally.
- **Preview | Markdown** toggle in the editor title bar.
- Formatting shortcuts and a selection toolbar; Markdown input rules.
- GitHub-flavoured Markdown: editable tables with column resizing, task lists,
  strikethrough, autolinks, highlighted code fences, heading anchors, and front
  matter that stays hidden and intact.
- Typography matched to Cursor's Markdown editor, including `#F0F0F0` document
  text on dark themes.
- Hides VS Code's competing Markdown chrome so only the two mode buttons remain.
