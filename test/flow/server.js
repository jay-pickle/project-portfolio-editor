// 실행: node test/flow/server.js  →  브라우저로 http://localhost:3099/flow.html 을 엽니다.
// 에디터를 가짜 GitHub 에 붙여 띄웁니다. 실제 GitHub 에는 접속하지 않습니다.
// 로그인은 진짜 서버 함수(api/auth.js)를 거치고, GitHub 이 토큰을 주는 부분만 흉내 냅니다.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { fakeGitHub } = require('../fake-github.js');

const root = path.resolve(__dirname, '../..');
const port = Number(process.argv[2]) || 3099;
Object.assign(process.env, { GITHUB_CLIENT_ID: 'flow', GITHUB_CLIENT_SECRET: 'flow', GITHUB_APP_SLUG: 'flow' });
const auth = require('../../api/auth.js');

let world;
async function reset() {
  world = { account: 'alice', down: false, slow: 0, noLogin: false, tokens: new Map(), prompts: [], users: { alice: 11, bob: 22 }, repos: {}, n: 0 };
  let id = 100;
  for (const full of ['alice/p1', 'alice/p2', 'bob/b1']) {
    world.repos[full] = { id: ++id, hub: fakeGitHub() };
    await world.repos[full].hub.push({ 'README.md': full === 'alice/p2' ? '# 손으로 쓴 글\n' : '', 'src/main.js': 'code' });
  }
}
// api/auth.js 가 GitHub 에 코드를 보내는 부분
global.fetch = async (url, init) => {
  const { code } = JSON.parse(init.body);
  const token = 'T-' + code + '-' + ++world.n;
  world.tokens.set(token, code);
  return { json: async () => ({ access_token: token, expires_in: 28800, refresh_token: 'never' }) };
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const read = (req) => new Promise((r) => { const a = []; req.on('data', (c) => a.push(c)).on('end', () => r(Buffer.concat(a).toString())); });

async function api(req, res, p) {
  const json = (status, data) => (res.writeHead(status, { 'Content-Type': 'application/json' }), res.end(JSON.stringify(data)));
  if (world.slow) await new Promise((r) => setTimeout(r, world.slow));
  if (world.down) return req.socket.destroy();
  const me = world.tokens.get((req.headers.authorization || '').replace('Bearer ', ''));
  if (!me) return json(401, { message: 'Bad credentials' });
  const show = (full) => ({ id: world.repos[full].id, full_name: full, private: true, default_branch: 'main', permissions: { push: true }, pushed_at: '2026' });
  const mine = Object.keys(world.repos).filter((f) => f.startsWith(me + '/'));
  if (p === '/user') return json(200, { id: world.users[me], login: me, email: me + '@private.test' });
  if (p === '/user/installations') return json(200, { installations: [world.wide ? { id: 1, repository_selection: 'all', account: { login: me }, html_url: 'https://github.com/settings/installations/1' } : { id: 1, repository_selection: 'selected' }] });
  if (p.startsWith('/user/installations/')) return json(200, { repositories: mine.map(show) });
  const m = /^\/repos\/([^/]+\/[^/]+)(.*)$/.exec(p);
  if (!m || !mine.includes(m[1])) return json(404, { message: 'Not Found' });
  if (!m[2]) return json(200, show(m[1]));
  const body = await read(req);
  const r = await world.repos[m[1]].hub.fetch('https://fake/repos/me/proj' + m[2], { method: req.method, body: body || undefined, cache: 'no-store', headers: { Authorization: 'Bearer T' } });
  const bytes = Buffer.from(await r.arrayBuffer());
  return bytes.length || !r.json ? (res.writeHead(r.status), res.end(bytes)) : json(r.status, await r.json());
}

async function control(req, res) {
  const c = JSON.parse((await read(req)) || '{}');
  if (c.reset) await reset();
  for (const k of ['account', 'down', 'slow', 'noLogin', 'wide']) if (k in c) world[k] = c[k];
  if (c.expire) world.tokens.clear();
  if (c.push && !world.repos[c.push.repo]) world.repos[c.push.repo] = { id: 200 + ++world.n, hub: fakeGitHub() };
  if (c.push) await world.repos[c.push.repo].hub.push(c.push.files);
  if (c.remove) delete world.repos[c.remove];
  const repos = Object.fromEntries(
    Object.entries(world.repos).map(([f, r]) => [f, { commits: r.hub.count(), message: r.hub.message(), author: r.hub.commit().author, files: Object.fromEntries(Object.keys(r.hub.files()).map((p) => [p, /\.(md|json)$/.test(p) ? new TextDecoder().decode(r.hub.read(p)) : r.hub.read(p).length])) }])
  );
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ repos, prompts: world.prompts }));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (p === '/api/auth') return world.noLogin ? (res.writeHead(500), res.end('{}')) : await auth(req, res);
    if (p === '/fake/control') return await control(req, res);
    if (p.startsWith('/fake/api/')) return await api(req, res, p.slice('/fake/api'.length));
    if (p === '/fake/authorize') {
      world.prompts.push(url.searchParams.get('prompt'));
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.search = new URLSearchParams({ code: world.account, state: url.searchParams.get('state') });
      return res.writeHead(302, { Location: String(back) }), res.end();
    }
    const file = p === '/flow.html' ? path.join(__dirname, 'flow.html') : path.join(root, p === '/' ? 'index.html' : path.normalize(p));
    if (!/^\/(flow\.html|css\/[\w.]+|js\/[\w.]+)?$/.test(p) || !fs.existsSync(file)) return res.writeHead(404), res.end();
    let body = fs.readFileSync(file);
    // GitHub 주소 두 개만 가짜로 바꿔 내보냅니다.
    if (p === '/js/github.js') body = String(body).replace("'https://api.github.com'", "location.origin + '/fake/api'");
    if (p === '/js/auth.js') body = String(body).replace("'https://github.com/login/oauth/authorize?'", "'/fake/authorize?'");
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-store' });
    res.end(body);
  } catch (e) {
    console.error(e);
    res.writeHead(500), res.end();
  }
});
reset().then(() => server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/flow.html`)));
