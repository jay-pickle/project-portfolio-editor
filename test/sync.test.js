// 실행: node test/sync.test.js [템플릿 폴더들이 있는 곳]
// 메모리에 만든 가짜 GitHub 저장소로 불러오기와 저장을 시험합니다. 실제 GitHub 에는 접속하지 않습니다.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const GitHubApi = require('../js/github.js');
const Sync = require('../js/sync.js');
const fixtures = require('./fixtures.js');

const base = process.argv[2] || path.resolve(__dirname, '../..');
const enc = new TextEncoder();
let checks = 0;
const ok = (cond, msg) => (assert.ok(cond, msg), checks++);
const eq = (a, b, msg) => (assert.deepStrictEqual(a, b, msg), checks++);

// ---------- 가짜 GitHub ----------
function fakeGitHub() {
  const blobs = new Map(); // sha → bytes
  const trees = new Map(); // sha → { 경로: blob sha }
  const commits = new Map(); // sha → { tree, parents, message }
  let head = null;
  let n = 0;
  const log = [];
  const id = (p) => (p + (++n).toString(16)).padEnd(40, '0');
  const json = (status, data) => ({ ok: status < 300, status, json: async () => data, arrayBuffer: async () => new ArrayBuffer(0) });
  const putBlob = async (bytes) => {
    const sha = await Sync.gitSha(bytes);
    blobs.set(sha, bytes);
    return sha;
  };
  const addCommit = (tree, message) => {
    const t = id('7');
    trees.set(t, tree);
    const c = id('c');
    commits.set(c, { tree: t, parents: head ? [head] : [], message });
    head = c;
    return c;
  };
  // 시험에서 저장소를 직접 고칠 때 씁니다 (학생이 push 하거나 GitHub 화면에서 고친 경우).
  const push = async (files, message) => {
    const tree = head ? { ...trees.get(commits.get(head).tree) } : {};
    for (const [p, bytes] of Object.entries(files)) bytes === null ? delete tree[p] : (tree[p] = await putBlob(typeof bytes === 'string' ? enc.encode(bytes) : bytes));
    return addCommit(tree, message || 'push');
  };
  const fetch = async (url, init) => {
    const u = new URL(url);
    const m = init.method;
    const p = u.pathname.replace('/repos/me/proj', '');
    const body = init.body ? JSON.parse(init.body) : null;
    log.push(m + ' ' + p);
    assert.strictEqual(init.headers.Authorization, 'Bearer T');
    assert.strictEqual(init.cache, 'no-store', '브라우저 캐시를 쓰면 방금 올린 커밋이 보이지 않음');
    if (m === 'GET' && p === '/commits/main') return head ? json(200, { sha: head, commit: { tree: { sha: commits.get(head).tree } } }) : json(409, { message: 'Git Repository is empty.' });
    if (m === 'GET' && p.startsWith('/git/trees/')) return json(200, { tree: Object.entries(trees.get(p.split('/')[3])).map(([path, sha]) => ({ path, sha, type: 'blob' })), truncated: false });
    if (m === 'GET' && p.startsWith('/git/blobs/')) {
      const bytes = blobs.get(p.split('/')[3]);
      return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    }
    if (m === 'POST' && p === '/git/blobs') return json(201, { sha: await putBlob(new Uint8Array(Buffer.from(body.content, 'base64'))) });
    if (m === 'POST' && p === '/git/trees') {
      const tree = { ...trees.get(body.base_tree) };
      for (const t of body.tree) {
        if (t.sha === null) delete tree[t.path];
        else {
          assert.ok(blobs.has(t.sha), '없는 blob 을 가리킴: ' + t.path);
          tree[t.path] = t.sha;
        }
      }
      const sha = id('7');
      trees.set(sha, tree);
      return json(201, { sha });
    }
    if (m === 'POST' && p === '/git/commits') {
      const sha = id('c');
      commits.set(sha, { tree: body.tree, parents: body.parents, message: body.message });
      return json(201, { sha });
    }
    if (m === 'PATCH' && p === '/git/refs/heads/main') {
      assert.strictEqual(body.force, false);
      if (commits.get(body.sha).parents[0] !== head) return json(422, { message: 'Update is not a fast forward' });
      head = body.sha;
      return json(200, {});
    }
    if (m === 'PUT' && p === '/contents/README.md') {
      await push({ 'README.md': new Uint8Array(Buffer.from(body.content, 'base64')) }, body.message);
      return json(201, {});
    }
    return json(404, { message: 'Not Found' });
  };
  return {
    fetch,
    push,
    log,
    files: () => ({ ...trees.get(commits.get(head).tree) }),
    read: (p) => blobs.get(trees.get(commits.get(head).tree)[p]),
    count: () => commits.size,
    message: () => commits.get(head).message,
  };
}

const walk = (dir, prefix = '') =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.name === '.git' ? [] : d.isDirectory() ? walk(path.join(dir, d.name), prefix + d.name + '/') : [prefix + d.name]));

(async () => {
  // 그림 id → 서로 다른 내용
  const imageBytes = (idText) => enc.encode('image:' + idText);
  const getImage = async (idText) => imageBytes(idText);

  for (const type of ['software', 'hardware']) {
    const templateDir = path.join(base, `project-portfolio-${type}-template`);
    const templateFiles = walk(templateDir);

    // 0. 적어 둔 템플릿 해시가 지금 템플릿과 맞는다
    for (const p of templateFiles.filter((f) => Sync.TEMPLATE_FILES[f])) {
      const sha = await Sync.gitSha(new Uint8Array(fs.readFileSync(path.join(templateDir, p))));
      ok(Sync.TEMPLATE_FILES[p].includes(sha), `${type}: js/sync.js 의 TEMPLATE_FILES 에 ${p} 의 지금 해시가 없음. 템플릿이 바뀌었으면 해시를 더합니다.`);
    }

    // 템플릿으로 막 만든 저장소
    const hub = fakeGitHub();
    const seed = {};
    for (const p of templateFiles) seed[p] = new Uint8Array(fs.readFileSync(path.join(templateDir, p)));
    seed['docs/report.pdf'] = enc.encode('student file');
    await hub.push(seed, 'Initial commit');
    const gh = GitHubApi.create({ token: 'T', fetch: hub.fetch });
    const opts = (state, known) => ({ full: 'me/proj', branch: 'main', state, getImage, known });
    const untouched = templateFiles.filter((p) => !Sync.AREA.test(p));
    const before = hub.files();

    // 1. 처음 연결: 저장된 포트폴리오가 없다
    const first = await Sync.load(gh, 'me/proj', 'main');
    eq(first.state, null, type + ': 템플릿 저장소에서 state 가 나옴');
    ok(first.known['README.md'] && !first.known['.gitignore'], type + ': known 에 에디터 영역만 들어가야 함');

    // 2. 첫 저장: 자리 표시 파일을 찾아내고, 코드와 학생 파일은 그대로 둔다
    const state = JSON.parse(JSON.stringify(fixtures[type]));
    let prep = await Sync.prepare(gh, opts(state, first.known));
    ok(prep.first, type + ': 첫 저장으로 보아야 함');
    eq(prep.conflicts, [], type + ': 첫 저장에 충돌이 없어야 함');
    ok(prep.leftovers.length > 0 && prep.leftovers.every((p) => Sync.TEMPLATE_FILES[p] && !prep.built.files[p]), type + ': 자리 표시 파일을 잘못 고름');
    ok(!prep.leftovers.includes('docs/report.pdf'), type + ': 학생 파일을 자리 표시로 봄');
    const commitsBefore = hub.count();
    let done = await Sync.commit(gh, prep, { message: 'docs: first', removeLeftovers: true });
    eq(hub.count(), commitsBefore + 1, type + ': 커밋이 하나만 올라가야 함');
    eq(hub.message(), 'docs: first');
    let now = hub.files();
    for (const p of untouched) eq(now[p], before[p], `${type}: 건드리면 안 되는 파일 ${p} 이 바뀜`);
    eq(now['docs/report.pdf'], before['docs/report.pdf'], type + ': 학생 파일이 바뀜');
    for (const p of prep.leftovers) ok(!now[p], `${type}: 자리 표시 파일 ${p} 이 남음`);
    for (const p of prep.built.managed) ok(now[p], `${type}: ${p} 이 올라가지 않음`);
    const saved = Sync.parsePortfolio(hub.read('portfolio.json'));
    eq(saved.managed, prep.built.managed, type + ': 파일 목록이 portfolio.json 에 없음');
    eq(saved.state, state, type + ': portfolio.json 의 내용이 다름');
    eq(done.known, Sync.inArea(now), type + ': 저장 뒤의 known 이 저장소와 다름');

    // 3. 바로 다시 저장: 올릴 것이 없다
    prep = await Sync.prepare(gh, opts(state, done.known));
    eq([prep.summary.added, prep.summary.changed, prep.summary.deleted, prep.leftovers, prep.conflicts], [[], [], [], [], []], type + ': 바뀐 것이 없어야 함');
    const same = await Sync.commit(gh, prep, { message: 'x' });
    ok(same.unchanged && hub.count() === commitsBefore + 1, type + ': 바뀐 것이 없는데 커밋이 올라감');

    // 4. 다른 브라우저에서 불러오기: 같은 내용과 그림이 돌아온다
    const loaded = await Sync.load(gh, 'me/proj', 'main');
    eq(loaded.state, state, type + ': 불러온 내용이 다름');
    eq(loaded.lost, 0);
    for (const im of loaded.images) eq([...im.bytes], [...imageBytes(im.id)], `${type}: 그림 ${im.id} 의 내용이 다름`);
    ok(loaded.images.length === prep.built.managed.filter((p) => /\.(png|jpg|gif)$/.test(p)).length, type + ': 불러온 그림 수가 다름');

    // 5. 기능 순서를 바꾸고 기록을 지움: 그림은 다시 올리지 않고, 쓰지 않는 파일만 지운다
    const edited = JSON.parse(JSON.stringify(state));
    edited.features.reverse();
    edited.devlog = [];
    prep = await Sync.prepare(gh, opts(edited, done.known));
    ok(prep.summary.deleted.includes('docs/devlog.md'), type + ': 비운 기록 파일을 지워야 함');
    ok(!prep.summary.deleted.includes('docs/report.pdf'), type + ': 학생 파일을 지우려 함');
    const at = hub.log.length;
    done = await Sync.commit(gh, prep, { message: 'docs: reorder' });
    const uploads = hub.log.slice(at).filter((l) => l === 'POST /git/blobs').length;
    const textChanges = [...prep.summary.added, ...prep.summary.changed].filter((p) => /\.(md|json)$/.test(p)).length;
    eq(uploads, textChanges, type + ': 이름만 바뀐 그림을 다시 올림');
    now = hub.files();
    ok(!now['docs/devlog.md'] && now['docs/report.pdf'] && untouched.every((p) => now[p] === before[p]), type + ': 지우기가 잘못됨');
    const reloaded = await Sync.load(gh, 'me/proj', 'main');
    eq(reloaded.lost, 0, type + ': 순서를 바꾼 뒤 그림을 잃음');
    for (const im of reloaded.images) eq([...im.bytes], [...imageBytes(im.id)], `${type}: 순서를 바꾼 뒤 그림 ${im.id} 이 다름`);

    // 6. 학생이 코드를 push 함: 충돌이 아니고, 그 코드는 그대로 남는다
    await hub.push({ 'src/new-code.txt': 'code' });
    edited.oneLine = 'Changed one line';
    prep = await Sync.prepare(gh, opts(edited, done.known));
    eq(prep.conflicts, [], type + ': 코드만 바뀌었는데 충돌로 봄');
    done = await Sync.commit(gh, prep, { message: 'docs: one line' });
    ok(hub.files()['src/new-code.txt'], type + ': push 한 코드가 사라짐');

    // 7. GitHub 에서 README 를 직접 고침: 충돌로 알린다
    await hub.push({ 'README.md': '# edited on github\n' });
    edited.oneLine = 'Changed again';
    prep = await Sync.prepare(gh, opts(edited, done.known));
    eq(prep.conflicts, ['README.md'], type + ': 직접 고친 README 를 알아채지 못함');

    // 8. 확인한 뒤 커밋하기 전에 저장소가 또 바뀜: 덮어쓰지 않고 멈춘다
    await hub.push({ 'src/later.txt': 'later' });
    await assert.rejects(Sync.commit(gh, prep, { message: 'x' }), Sync.ConflictError);
    checks++;
  }

  // 9. 빈 저장소에도 저장할 수 있다
  {
    const hub = fakeGitHub();
    const gh = GitHubApi.create({ token: 'T', fetch: hub.fetch });
    const first = await Sync.load(gh, 'me/proj', 'main');
    eq([first.state, first.head, first.known], [null, null, {}]);
    const prep = await Sync.prepare(gh, { full: 'me/proj', branch: 'main', state: fixtures.software, getImage, known: first.known });
    await Sync.commit(gh, prep, { message: 'docs: first' });
    ok(hub.files()['portfolio.json'] && new TextDecoder().decode(hub.read('README.md')).startsWith('# Book Buddy'), '빈 저장소에 저장하지 못함');
  }

  // 10. 이 브라우저에 그림이 없으면 건너뛰고 알려 준다
  {
    const built = await Sync.buildFiles(fixtures.software, async (idText) => (idText === 'hero' ? null : imageBytes(idText)));
    ok(built.missing.length === 1 && !built.files[built.missing[0]] && !built.managed.includes(built.missing[0]), '없는 그림 처리가 잘못됨');
  }

  // 11. 토큰이 끝났으면 401 이 그대로 올라온다
  {
    const gh = GitHubApi.create({ token: 'T', fetch: async () => ({ ok: false, status: 401, json: async () => ({ message: 'Bad credentials' }) }) });
    await assert.rejects(Sync.load(gh, 'me/proj', 'main'), (e) => e.status === 401);
    const off = GitHubApi.create({ token: 'T', fetch: async () => Promise.reject(new TypeError('network')) });
    await assert.rejects(off.user(), (e) => e.status === 0);
    checks += 2;
  }

  // 12. 토큰 교환 함수
  {
    const handler = require('../api/auth.js');
    const run = (req) =>
      new Promise((resolve) => {
        const res = { headers: {}, setHeader: (k, v) => (res.headers[k] = v), end: (text) => resolve({ status: res.statusCode, body: JSON.parse(text) }) };
        handler({ headers: {}, ...req }, res);
      });
    const env = { GITHUB_CLIENT_ID: 'Iv1.test', GITHUB_CLIENT_SECRET: 'shh', GITHUB_APP_SLUG: 'my-app' };
    eq((await run({ method: 'GET' })).status, 500, '설정이 없으면 500');
    Object.assign(process.env, env);
    eq(await run({ method: 'GET' }), { status: 200, body: { clientId: 'Iv1.test', appSlug: 'my-app' } });
    const post = { method: 'POST', body: { code: 'abc', codeVerifier: 'v'.repeat(43), redirectUri: 'https://x.test/' } };
    eq((await run({ ...post, headers: { host: 'x.test', origin: 'https://evil.test' } })).status, 403, '다른 사이트의 요청을 받음');
    eq((await run({ ...post, headers: { host: 'x.test' } })).status, 403, 'Origin 없는 요청을 받음');
    eq((await run({ method: 'POST', body: { code: 'abc' }, headers: { host: 'x.test', origin: 'https://x.test' } })).status, 400);
    const realFetch = global.fetch;
    let sent;
    global.fetch = async (url, init) => ((sent = { url, body: JSON.parse(init.body) }), { json: async () => ({ access_token: 'ghu_1', expires_in: 28800, refresh_token: 'ghr_secret' }) });
    const good = await run({ ...post, headers: { host: 'x.test', origin: 'https://x.test' } });
    eq(good, { status: 200, body: { token: 'ghu_1', expiresIn: 28800 } }, '갱신 토큰이 브라우저로 나가면 안 됨');
    eq(sent, { url: 'https://github.com/login/oauth/access_token', body: { client_id: 'Iv1.test', client_secret: 'shh', code: 'abc', code_verifier: 'v'.repeat(43), redirect_uri: 'https://x.test/' } });
    global.fetch = async () => ({ json: async () => ({ error: 'bad_verification_code' }) });
    eq(await run({ ...post, headers: { host: 'x.test', origin: 'https://x.test' } }), { status: 400, body: { error: 'bad_verification_code' } });
    global.fetch = realFetch;
  }

  console.log(`sync: ${checks} checks passed`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
