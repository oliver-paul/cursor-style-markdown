import powershell from 'highlight.js/lib/languages/powershell';
import { common, createLowlight } from 'lowlight';

let highlighter: ReturnType<typeof createLowlight> | undefined;

export function getHighlighter(): ReturnType<typeof createLowlight> {
  if (!highlighter) {
    highlighter = createLowlight({ ...common, powershell });
    // Keep unlabeled code and ASCII diagrams in plain text.
    highlighter.highlightAuto = (value) => ({ type: 'root', children: [{ type: 'text', value }] });
  }
  return highlighter;
}
