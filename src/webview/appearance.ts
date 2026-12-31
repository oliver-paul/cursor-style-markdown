import type { SettingsMessage } from '../shared/messages';

/** Shared by the initial view and the editable webview. */
export function applyPreviewTypography(settings: SettingsMessage): void {
  const style = document.documentElement.style;
  const values = {
    '--md-font-family': settings.fontFamily,
    '--md-font-size': settings.fontSize ? `${settings.fontSize}px` : undefined,
    '--md-line-height': settings.lineHeight ? String(settings.lineHeight) : undefined,
    '--md-content-max-width': `${settings.contentWidth}px`,
  };
  for (const [name, value] of Object.entries(values)) {
    if (value?.trim()) {
      style.setProperty(name, value);
    } else {
      style.removeProperty(name);
    }
  }
  document.body.classList.toggle('md-bright-text', settings.brightText);
}
