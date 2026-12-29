// 로컬 테스트용 정적 서버 (CORS 허용). GitHub Pages도 CORS 허용(Access-Control-Allow-Origin: *)이라 같은 조건
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  // 과제 사이트(project/) 로컬 서버
  if (req.method === 'POST' && req.url === '/local-project') {
    const buf = []; req.on('data', d => buf.push(d)).on('end', async () => {
      let r; try { r = await require('./project-local.js')(JSON.parse(Buffer.concat(buf).toString('utf8'))); } catch (e) { console.error(e); r = { ok: false, error: '서버 오류', busy: true }; }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(r));
    });
    return;
  }
  const p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.stat(p, (err, st) => {
    const file = !err && st.isDirectory() ? path.join(p, 'index.html') : p;
    fs.readFile(file, (e, buf) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      if (e) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
      res.end(buf);
    });
  });
}).listen(8080, () => console.log('http://localhost:8080'));
