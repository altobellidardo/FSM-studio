/*
 * Build three single-file versions from editor/ sources:
 * - MooreStudio.html          readable, inlined CSS/JS (debug/friendly)
 * - MooreStudio.min.html      minified production build
 * - MooreStudio.offline.html  minified + vendored Tailwind/Lucide/jsPDF
 * External CDN libraries stay external in the first two by design.
 *
 * The JS comes from one esbuild-compatible graph: js/main.js plus whatever it
 * imports. Bun.build turns it into a single IIFE so the dist files keep working
 * from file://, where ES modules are blocked by CORS.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';

const root = join(import.meta.dir, '..');
const indexPath = join(root, 'index.html');
const entry = 'js/main.js';
const outputDir = join(root, 'dist');
const outputFullPath = join(outputDir, 'MooreStudio.html');
const outputMinPath = join(outputDir, 'MooreStudio.min.html');
const outputOfflinePath = join(outputDir, 'MooreStudio.offline.html');

const html = readFileSync(indexPath, 'utf8');
const css = readFileSync(join(root, 'css', 'styles.css'), 'utf8');

const ENTRY_TAG = /<script[^>]+src="\.\/js\/main\.js"[^>]*><\/script>/;

if (!ENTRY_TAG.test(html)) {
  throw new Error(`index.html must load the app with <script type="module" src="./${entry}">`);
}

// The import graph is the source of truth. A module that nothing imports is
// dead weight, and a missing import is caught here before the browser sees it.
function assertModuleGraphIsClosed() {
  const reachable = new Set();
  const stack = [entry];

  while (stack.length) {
    const file = stack.pop();
    if (reachable.has(file)) continue;
    reachable.add(file);

    const path = join(root, file);
    if (!existsSync(path)) throw new Error(`Missing module: ${file}`);
    const source = readFileSync(path, 'utf8');

    for (const match of source.matchAll(/^(?:import|export)(?:[^'\n]*?\bfrom\s*)?\s+'([^']+)';/gm)) {
      stack.push(posix.normalize(posix.join(posix.dirname(file), match[1])));
    }
  }

  const allModules = readdirSync(join(root, 'js'), { recursive: true })
    .map(entryName => String(entryName).replace(/\\/g, '/'))
    .filter(entryName => entryName.endsWith('.js'))
    .map(entryName => `js/${entryName}`);

  const orphans = allModules.filter(module => !reachable.has(module));
  if (orphans.length) {
    throw new Error(`Modules not reachable from ${entry}: ${orphans.join(', ')}`);
  }
}

async function bundle({ minify }) {
  const result = await Bun.build({
    entrypoints: [join(root, entry)],
    format: 'iife',
    target: 'browser',
    minify,
    write: false
  });

  if (!result.success) {
    for (const log of result.logs) console.error(log);
    throw new Error('Bundle failed');
  }

  return result.outputs[0].text();
}

const localAssets = [
  ...html.matchAll(/<link[^>]+href="\.\/([^"]+)"[^>]*>/g),
  ...html.matchAll(/<script[^>]+src="\.\/([^"]+)"[^>]*><\/script>/g)
].map(match => match[1]);

for (const asset of localAssets) {
  if (!existsSync(join(root, asset))) {
    throw new Error(`Missing local asset: ${asset}`);
  }
}

const vendorDir = join(root, 'vendor');
const vendorFiles = {
  tailwind: 'tailwind-3.4.17.js',
  lucide: 'lucide-0.469.0.min.js',
  jspdf: 'jspdf-2.5.1.umd.min.js'
};

function readVendor(key) {
  const path = join(vendorDir, vendorFiles[key]);
  if (!existsSync(path)) {
    throw new Error(`Missing offline dependency: vendor/${vendorFiles[key]}`);
  }
  return readFileSync(path, 'utf8');
}

function inlineOfflineDependencies(source) {
  const dependencies = [
    {
      name: 'Tailwind CSS',
      pattern: /<script[^>]+src="https:\/\/cdn\.tailwindcss\.com\/3\.4\.17"[^>]*><\/script>/,
      content: readVendor('tailwind')
    },
    {
      name: 'Lucide',
      pattern: /<script[^>]+src="https:\/\/unpkg\.com\/lucide@0\.469\.0\/dist\/umd\/lucide\.min\.js"[^>]*><\/script>/,
      content: readVendor('lucide')
    },
    {
      name: 'jsPDF',
      pattern: /<script[^>]+src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/jspdf\/2\.5\.1\/jspdf\.umd\.min\.js"[^>]*><\/script>/,
      content: readVendor('jspdf')
    }
  ];

  let output = source;
  for (const dependency of dependencies) {
    if (!dependency.pattern.test(output)) {
      throw new Error(`Could not find ${dependency.name} CDN tag for the offline build`);
    }
    output = output.replace(dependency.pattern, () => `<script>\n${dependency.content}\n</script>`);
  }

  const googleFonts = /<link[^>]+href="https:\/\/fonts\.googleapis\.com[^"]*"[^>]*>/;
  if (!googleFonts.test(output)) {
    throw new Error('Could not find the Google Fonts tag for the offline build');
  }
  return output.replace(googleFonts, '');
}

function assertNoExternalReferences(source, label) {
  const unresolved = source.match(/<(?:script|link)[^>]+(?:src|href)="https?:\/\//g);
  if (unresolved) {
    throw new Error(`${label} still contains external references: ${unresolved.join(', ')}`);
  }
}

function inlineCss(source, style) {
  const pattern = /<link[^>]+href="\.\/css\/styles\.css"[^>]*>/;
  if (!pattern.test(source)) throw new Error('Could not find the local stylesheet tag');
  return source.replace(pattern, () => `<style>\n${style}\n</style>`);
}

function inlineBundle(source, js) {
  if (!ENTRY_TAG.test(source)) throw new Error('Could not find the entry script tag');
  return source.replace(ENTRY_TAG, () => `<script>\n${js}\n</script>`);
}

function assertNoLocalReferences(source, label) {
  const unresolved = source.match(/(?:src|href)="\.\/(?:js|css)\//g);
  if (unresolved) {
    throw new Error(`${label} still contains local references: ${unresolved.join(', ')}`);
  }
}

function addBanner(source, label) {
  return source.replace('</head>', `  <!-- ${label} generated by bun run build. -->\n</head>`);
}

function buildFull(js) {
  const output = inlineBundle(inlineCss(html, css), js);
  assertNoLocalReferences(output, 'Full build');
  return addBanner(output, 'Readable build');
}

/**
 * String-aware CSS minifier: comments, redundant whitespace and the last
 * semicolon in a block are removed without touching quoted content or calc().
 */
function minifyCss(input) {
  let output = '';
  let quote = null;

  for (let index = 0; index < input.length; index++) {
    const character = input[index];

    if (quote) {
      output += character;
      if (character === '\\') {
        output += input[++index] || '';
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      output += character;
      continue;
    }

    if (character === '/' && input[index + 1] === '*') {
      const end = input.indexOf('*/', index + 2);
      index = end === -1 ? input.length : end + 1;
      continue;
    }

    if (/\s/.test(character)) {
      let nextIndex = index;
      while (nextIndex < input.length && /\s/.test(input[nextIndex])) nextIndex++;
      const previous = output[output.length - 1] || '';
      const next = input[nextIndex] || '';
      const punctuation = '{}:;,';
      if (previous && next && !punctuation.includes(previous) && !punctuation.includes(next)) {
        output += ' ';
      }
      index = nextIndex - 1;
      continue;
    }

    if ('{}:;,'.includes(character)) {
      output = output.replace(/\s+$/, '');
      output += character;
      continue;
    }

    output += character;
  }

  return output.replace(/;}/g, '}').trim();
}

/**
 * Conservative HTML minifier: collapses whitespace between tags and before
 * self-closing slashes. Raw text containers are protected so script code,
 * CSS, preformatted text and textarea content stay byte-for-byte intact.
 */
function minifyHtml(input) {
  const protectedBlocks = [];
  const placeholder = index => `\u0000${index}\u0000`;

  let output = input.replace(
    /<(script|style|pre|textarea)\b[\s\S]*?<\/\1>/gi,
    match => {
      const index = protectedBlocks.push(match) - 1;
      return placeholder(index);
    }
  );

  output = output
    .replace(/>\s+</g, '><')
    .replace(/\s+\/>/g, '/>')
    .trim();

  // biome-ignore lint/suspicious/noControlCharactersInRegex: NUL is the placeholder marker the minifier restores
  return output.replace(/\u0000(\d+)\u0000/g, (_, index) => protectedBlocks[Number(index)]);
}

function buildMinified(js, options) {
  const offline = !!(options && options.offline);

  // Compile-only check: catches syntax errors without running browser code.
  new Function(js);

  const strippedHtml = html.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  let output = inlineCss(strippedHtml, minifyCss(css));
  if (offline) output = inlineOfflineDependencies(output);
  output = inlineBundle(output, js);

  assertNoLocalReferences(output, offline ? 'Offline build' : 'Minified build');
  if (offline) assertNoExternalReferences(output, 'Offline build');
  return addBanner(minifyHtml(output), offline ? 'Offline minified build' : 'Minified build');
}

assertModuleGraphIsClosed();

const fullJs = await bundle({ minify: false });
const minJs = await bundle({ minify: true });

mkdirSync(outputDir, { recursive: true });

const full = buildFull(fullJs);
const minified = buildMinified(minJs);
const offline = buildMinified(minJs, { offline: true });

writeFileSync(outputFullPath, full, 'utf8');
writeFileSync(outputMinPath, minified, 'utf8');
writeFileSync(outputOfflinePath, offline, 'utf8');

const fullKb = (Buffer.byteLength(full, 'utf8') / 1024).toFixed(1);
const minKb = (Buffer.byteLength(minified, 'utf8') / 1024).toFixed(1);
const offlineKb = (Buffer.byteLength(offline, 'utf8') / 1024).toFixed(1);
const reduction = (100 - (Buffer.byteLength(minified, 'utf8') / Buffer.byteLength(full, 'utf8')) * 100).toFixed(1);

console.log(`Built ${outputFullPath} (${fullKb} KB)`);
console.log(`Built ${outputMinPath} (${minKb} KB, -${reduction}%)`);
console.log(`Built ${outputOfflinePath} (${offlineKb} KB, self-contained)`);
