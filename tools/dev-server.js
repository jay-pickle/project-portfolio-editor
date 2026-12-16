// 내 컴퓨터에서 여는 개발 서버. 정적 파일과 api/auth.js 를 함께 띄웁니다. 다른 컴퓨터에서는 열 수 없습니다.
// 실행: node tools/dev-server.js [포트]   (기본 3000)
// .env.local 이 있으면 읽습니다. 없으면 /api/auth 가 500 을 돌려주고, 화면은 개발용 토큰 입력으로 바뀝니다.
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const port = Number(process.argv[2]) || 3000;

try {
  for (const line of fs.readFileSync(path.join(root, '.env.local'), 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch (e) {
  /* .env.local 없음 */
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const auth = require('../api/auth.js');
let headers = {};
try {
  for (const rule of JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')).headers || []) for (const h of rule.headers) headers[h.key] = h.value;
} catch (e) {
  headers = {};
}

http
  .createServer((req, res) => {
    const fail = (status) => ((res.statusCode = status), res.end('Error'));
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch (e) {
      return fail(400);
    }
    if (url.pathname === '/api/auth') return auth(req, res).catch((e) => (console.error(e), fail(500)));
    const file = path.join(root, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname));
    const open = ['/index.html', '/css/', '/js/'].some((p) => ('/' + path.relative(root, file)).startsWith(p));
    if (!file.startsWith(root) || !open || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.statusCode = 404;
      return res.end('Not found');
    }
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, '127.0.0.1', () => console.log('http://localhost:' + port));
