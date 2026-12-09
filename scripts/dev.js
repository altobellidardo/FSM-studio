/*
 * Minimal development server for the project root (no dependencies).
 * Usage: bun run dev
 */
import { join, normalize, sep } from 'node:path';

const root = join(import.meta.dir, '..');
const port = Number(process.env.PORT || 4173);

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function safePath(pathname) {
  const decoded = decodeURIComponent(pathname);
  const target = normalize(join(root, decoded === '/' ? 'index.html' : decoded));
  if (target !== root && !target.startsWith(root + sep)) return null;
  return target;
}

const server = Bun.serve({
  port,
  development: true,
  async fetch(request) {
    const url = new URL(request.url);
    const filePath = safePath(url.pathname);
    if (!filePath) return new Response('Forbidden', { status: 403 });

    const file = Bun.file(filePath);
    if (!(await file.exists())) return new Response('Not found', { status: 404 });

    const extension = filePath.slice(filePath.lastIndexOf('.')).toLowerCase();
    return new Response(file, {
      headers: { 'content-type': mime[extension] || 'application/octet-stream' }
    });
  }
});

console.log(`MooreStudio dev server: http://localhost:${server.port}`);
console.log('Press Ctrl+C to stop.');
