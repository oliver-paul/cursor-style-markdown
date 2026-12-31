// Two bundles: the extension host (Node/CJS) and the webview (browser/IIFE + CSS).
import { build, context } from 'esbuild';

const isWatch = process.argv.includes('--watch');
const isProduction = process.argv.includes('--production');

/** @type {import('esbuild').BuildOptions} */
const extensionConfig = {
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  external: ['vscode'],
  sourcemap: !isProduction,
  minify: isProduction,
  logLevel: 'info',
};

/** @type {import('esbuild').BuildOptions} */
const webviewConfig = {
  // `webview` entry name -> dist/webview.js + dist/webview.css (CSS imported from main.ts)
  entryPoints: { webview: 'src/webview/main.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  globalName: 'CursorStyleMarkdown',
  target: 'es2020',
  sourcemap: !isProduction,
  minify: isProduction,
  logLevel: 'info',
};

if (isWatch) {
  const [extensionCtx, webviewCtx] = await Promise.all([context(extensionConfig), context(webviewConfig)]);
  await Promise.all([extensionCtx.watch(), webviewCtx.watch()]);
  console.log('[esbuild] watching src/ ...');
} else {
  await Promise.all([build(extensionConfig), build(webviewConfig)]);
}
