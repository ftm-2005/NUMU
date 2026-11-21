
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

// Use the production build if it exists.
// Otherwise, use the original files for local development.
const distRoot = path.join(projectRoot, 'dist');
const root = existsSync(path.join(distRoot, 'index.html'))
  ? distRoot
  : projectRoot;

const port = Number(process.env.PORT || 4173);

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg'
};

const server = http.createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const requested = decodeURIComponent(pathname);

    if (
      requested.includes('\0') ||
      !['GET', 'HEAD'].includes(req.method)
    ) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    const filename = requested === '/'
      ? '/index.html'
      : requested;

    const file = path.resolve(root, '.' + filename);

    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    const info = await stat(file);

    if (!info.isFile()) {
      throw new Error('Not a file');
    }

    const headers = {
      'Content-Type':
        mime[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes'
    };

    // Byte ranges let the browser seek inside lecture audio.
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      const size = info.size;
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start >= size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        res.end();
        return;
      }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
      res.end(req.method === 'HEAD' ? undefined : (await readFile(file)).subarray(start, end + 1));
      return;
    }

    res.writeHead(200, headers);

    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(await readFile(file));
    }

  } catch (error) {
    console.error('File serving error:', req.url, error.message);

    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8'
    });

    res.end('Not found');
  }
});

// Listen on all interfaces for Vercel.
server.listen(port, '0.0.0.0', () => {
  console.log(`NUMU ready on port ${port}`);
  console.log(`Serving files from: ${root}`);
});
