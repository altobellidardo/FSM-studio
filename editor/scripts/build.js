/*
 * Build a single, portable HTML file from editor/ sources.
 * External CDN libraries stay external by design; all project CSS and JS is inlined.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

const root = join(import.meta.dir, '..');
const indexPath = join(root, 'index.html');
const outputDir = join(root, 'dist');
const outputPath = join(outputDir, 'MooreStudio.html');

const html = readFileSync(indexPath, 'utf8');
let built = html;

const localAssets = [
  ...html.matchAll(/<link[^>]+href="\.\/([^"]+)"[^>]*>/g),
  ...html.matchAll(/<script[^>]+src="\.\/([^"]+)"[^>]*><\/script>/g)
].map(match => match[1]);

for (const asset of localAssets) {
  const assetPath = join(root, asset);
  if (!existsSync(assetPath)) {
    throw new Error(`Missing local asset: ${asset}`);
  }
}

const css = readFileSync(join(root, 'css', 'styles.css'), 'utf8');
built = built.replace(
  /<link[^>]+href="\.\/css\/styles\.css"[^>]*>/,
  () => `<style>\n${css}\n</style>`
);

const scriptOrder = [
  'js/core/sanitize.js',
  'js/core/import.js',
  'js/core/validator.js',
  'js/core/simulator.js',
  'js/app.js',
  'js/features.js'
];

for (const script of scriptOrder) {
  const source = readFileSync(join(root, script), 'utf8');
  const pattern = new RegExp(`<script[^>]+src="\\./${script.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*><\\/script>`);
  if (!pattern.test(built)) {
    throw new Error(`Could not find script tag for ${script}`);
  }
  built = built.replace(pattern, () => `<script>\n${source}\n</script>`);
}

const unresolved = built.match(/(?:src|href)="\.\/(?:js|css)\//g);
if (unresolved) {
  throw new Error(`Build still contains local references: ${unresolved.join(', ')}`);
}

built = built.replace('</head>', '  <!-- Built from editor/ sources by `bun run build`. -->\n</head>');

mkdirSync(outputDir, { recursive: true });
writeFileSync(outputPath, built, 'utf8');

const sizeKb = (Buffer.byteLength(built, 'utf8') / 1024).toFixed(1);
console.log(`Built ${outputPath} (${sizeKb} KB)`);
