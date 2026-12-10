import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = Number(process.env.UPDATE_PORT || 8787);
const RELEASE_DIR = path.resolve(process.cwd(), 'release');

const server = http.createServer((req, res) => {
  const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const safeName = path.basename(reqPath);
  const filePath = path.join(RELEASE_DIR, safeName);

  if (!safeName || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime =
    ext === '.yml'
      ? 'text/yaml; charset=utf-8'
      : ext === '.exe' || ext === '.dmg'
      ? 'application/octet-stream'
      : 'application/octet-stream';

  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[AutoReel Update Server] Serving ${RELEASE_DIR} on http://127.0.0.1:${PORT}`);
});
