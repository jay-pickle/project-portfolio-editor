// 실행: node test/sync.test.js [템플릿 폴더들이 있는 곳]
// 메모리에 만든 가짜 GitHub 저장소로 불러오기와 저장을 시험합니다. 실제 GitHub 에는 접속하지 않습니다.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const GitHubApi = require('../js/github.js');
const Sync = require('../js/sync.js');
const fixtures = require('./fixtures.js');
const { fakeGitHub } = require('./fake-github.js');

const base = process.argv[2] || path.resolve(__dirname, '../..');
const enc = new TextEncoder();
let checks = 0;
const ok = (cond, msg) => (assert.ok(cond, msg), checks++);
const eq = (a, b, msg) => (assert.deepStrictEqual(a, b, msg), checks++);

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

    // 10-1. 이 컴퓨터에 없는 그림은 저장소의 것을 쓴다. 순서가 바뀌어도 그림이 서로 바뀌거나 사라지지 않는다
    const hub = fakeGitHub();
    const gh = GitHubApi.create({ token: 'T', fetch: hub.fetch });
    await hub.push({ 'README.md': '# x\n' });
    const opts = (state, get, known) => ({ full: 'me/proj', branch: 'main', state, getImage: get, known });
    const st = JSON.parse(JSON.stringify(fixtures.software));
    let done = await Sync.commit(gh, await Sync.prepare(gh, opts(st, getImage, {})), { message: 'a' });
    st.features.reverse();
    const prep = await Sync.prepare(gh, opts(st, async (i) => (i === 'f1' ? null : imageBytes(i)), done.known));
    eq(prep.built.missing, [], '저장소에 있는 그림을 없다고 함');
    done = await Sync.commit(gh, prep, { message: 'b' });
    const again = await Sync.load(gh, 'me/proj', 'main');
    eq(again.lost, 0);
    for (const im of again.images) eq([...im.bytes], [...imageBytes(im.id)], `그림 ${im.id} 이 다른 그림으로 바뀜`);
    ok(again.images.some((im) => im.id === 'f1'), '이 컴퓨터에 없던 그림이 사라짐');

    // 저장소의 그림 자리에 그림이 아닌 파일이 있으면, 다른 이름으로 옮겨 올리지 않는다
    const { imageType } = require('../js/clean.js');
    const swapped = JSON.parse(JSON.stringify(st));
    swapped.features.reverse();
    const bad = await Sync.prepare(gh, { ...opts(swapped, async () => null, done.known), imageType });
    ok(bad.built.missing.length > 0 && !Object.keys(bad.built.files).some((p) => /\.(png|jpg)$/.test(p)), '그림이 아닌 파일을 그림 이름으로 올림');

    // 저장 준비 중에 연결이 끊기면, 저장소에 무엇이 있는지 모르는 채로 저장하지 않는다
    let calls = 0;
    const flaky = GitHubApi.create({ token: 'T', fetch: (url, init) => (/\/git\/blobs\//.test(url) && ++calls === 1 ? Promise.reject(new TypeError('network')) : hub.fetch(url, init)) });
    await assert.rejects(Sync.prepare(flaky, opts(st, getImage, done.known)), (e) => e.status === 0);

    // 너무 큰 portfolio.json 은 받지도 올리지도 않는다
    await assert.rejects(Sync.buildFiles({ type: 'software', images: {}, learned: 'a'.repeat(3e6) }, getImage), /너무 깁니다/);
    await hub.push({ 'portfolio.json': JSON.stringify({ type: 'software', learned: 'a'.repeat(3e6) }) });
    await assert.rejects(Sync.load(gh, 'me/proj', 'main'), /너무 커서/);
    checks += 3;
  }

  // 10-2. 에디터가 만들 수 없는 이름은 올리지도 지우지도 않는다
  {
    await assert.rejects(Sync.buildFiles({ type: 'software', heroImage: 'i', images: { i: { ext: 'html' } } }, getImage), /올릴 수 없는/);
    await assert.rejects(Sync.buildFiles({ type: 'software', heroImage: 'i', images: { i: { ext: 'png/../../../src/a.png' } } }, getImage), /올릴 수 없는/);
    const remote = { 'docs/my-report.pdf': '1', 'docs/images/mine.png': '2', 'README.md.bak': '3', 'src/a.js': '4', 'docs/devlog.md': '5' };
    const plan = Sync.planChanges({ files: {}, shas: {}, remote, prevManaged: Object.keys(remote) });
    eq(plan.deleted, ['docs/devlog.md'], '에디터의 것이 아닌 파일을 지우려 함');
    checks += 2;
  }

  // 10-2-1. 측정 기록을 지우면 그 파일만 지우고, 같은 폴더에 학생이 둔 파일은 건드리지 않는다
  {
    const hub = fakeGitHub();
    await hub.push({ 'docs/measurements/mine.md': 'student', 'docs/measurements/week-09.md': 'student' });
    const gh = GitHubApi.create({ token: 'T', fetch: hub.fetch });
    const state = { version: 1, type: 'hardware', images: {}, devlog: [{ done: 'a', record: '1' }, { done: 'b', record: '2' }] };
    const save = async () => {
      const known = (await Sync.load(gh, 'me/proj', 'main')).known;
      const prep = await Sync.prepare(gh, { full: 'me/proj', branch: 'main', state, getImage, known });
      await Sync.commit(gh, prep, { message: 'm' });
      return Object.keys(hub.files()).filter((p) => p.startsWith('docs/measurements/')).sort();
    };
    eq(await save(), ['docs/measurements/mine.md', 'docs/measurements/week-01.md', 'docs/measurements/week-02.md', 'docs/measurements/week-09.md']);
    eq((await Sync.load(gh, 'me/proj', 'main')).state, state, '측정 기록이 그대로 돌아오지 않음');
    delete state.devlog[0].record;
    eq(await save(), ['docs/measurements/mine.md', 'docs/measurements/week-02.md', 'docs/measurements/week-09.md'], '지운 기록의 파일만 지워야 함');
    ok(!['docs/measurements/mine.md', 'docs/measurements/week-1.md', 'docs/measurements/week-01.md.x', 'docs/measurements/../week-01.md'].some(Sync.OURS), '측정 파일이 아닌 이름을 에디터의 것으로 봄');
  }

  // 10-3. 학생이 직접 쓴 파일을 처음 덮어쓸 때 알린다. 템플릿 그대로인 파일은 알리지 않는다
  {
    const hub = fakeGitHub();
    const gh = GitHubApi.create({ token: 'T', fetch: hub.fetch });
    const template = new Uint8Array(fs.readFileSync(path.join(base, 'project-portfolio-software-template', 'docs/devlog.md')));
    await hub.push({ 'README.md': '# 내가 쓴 글\n', 'docs/devlog.md': template });
    const first = await Sync.load(gh, 'me/proj', 'main');
    const prep = await Sync.prepare(gh, { full: 'me/proj', branch: 'main', state: fixtures.software, getImage, known: first.known });
    eq([prep.overwrites, prep.conflicts], [['README.md'], []], '직접 쓴 README 를 덮어쓴다고 알리지 않음');
  }

  // 10-4. 커밋에는 비공개용 주소가 남는다
  {
    const hub = fakeGitHub();
    const gh = GitHubApi.create({ token: 'T', fetch: hub.fetch });
    const author = GitHubApi.authorOf({ id: 12, login: 'kim' });
    eq(author, { name: 'kim', email: '12+kim@users.noreply.github.com' });
    await hub.push({ 'README.md': '# x\n' });
    await Sync.commit(gh, await Sync.prepare(gh, { full: 'me/proj', branch: 'main', state: fixtures.software, getImage, known: {} }), { message: 'a', author });
    eq([hub.commit().author, hub.commit().committer], [author, author], '커밋에 이메일이 그대로 남을 수 있음');
  }

  // 10-5. 파일 목록이 잘려서 오면 열지 않는다
  {
    const hub = fakeGitHub();
    const gh = GitHubApi.create({ token: 'T', fetch: hub.fetch });
    await hub.push({ 'README.md': '# x\n' });
    hub.truncated = true;
    await assert.rejects(Sync.load(gh, 'me/proj', 'main'), /파일이 너무 많아/);
    checks++;
  }

  // 10-6. 너무 큰 파일은 받지 않는다: 그림은 없는 것으로 보고, portfolio.json 은 열지 않는다
  {
    const hub = fakeGitHub();
    const gh = GitHubApi.create({ token: 'T', fetch: hub.fetch });
    await hub.push({ 'README.md': '# x\n' });
    const done = await Sync.commit(gh, await Sync.prepare(gh, { full: 'me/proj', branch: 'main', state: fixtures.software, getImage, known: {} }), { message: 'a' });
    const hero = { id: fixtures.software.heroImage };
    const heroPath = Object.keys(hub.files()).find((p) => p.startsWith('docs/images/demo.'));
    await hub.push({ [heroPath]: new Uint8Array(Sync.MAX_IMAGE + 1) });
    const huge = hub.files()[heroPath];
    const at = hub.log.length;
    const big = await Sync.load(gh, 'me/proj', 'main');
    eq(big.lost, 1, '큰 그림을 없는 그림으로 보지 않음');
    ok(!big.images.some((im) => im.id === hero.id), '큰 그림을 씀');
    ok(!hub.log.slice(at).includes('GET /git/blobs/' + huge), '큰 그림을 받음');
    // 이 컴퓨터에 그림이 없어도 저장소의 큰 파일을 받아 쓰지 않는다
    const at2 = hub.log.length;
    const prep = await Sync.prepare(gh, { full: 'me/proj', branch: 'main', state: fixtures.software, getImage: async (id) => (id === hero.id ? null : getImage(id)), known: done.known });
    ok(prep.built.missing.includes(heroPath), '큰 그림을 저장할 그림으로 씀');
    ok(!hub.log.slice(at2).includes('GET /git/blobs/' + huge), '저장 준비에서 큰 그림을 받음');
    await hub.push({ 'portfolio.json': new Uint8Array(Sync.MAX_PORTFOLIO + 1) });
    const at3 = hub.log.length;
    await assert.rejects(Sync.load(gh, 'me/proj', 'main'), /너무 커서/);
    await assert.rejects(Sync.prepare(gh, { full: 'me/proj', branch: 'main', state: fixtures.software, getImage, known: done.known }), /너무 커서/);
    ok(!hub.log.slice(at3).some((l) => l.startsWith('GET /git/blobs/')), '큰 portfolio.json 을 받음');
    checks += 2;
  }

  // 11. 토큰이 끝났으면 401 이 그대로 올라온다
  {
    const gh = GitHubApi.create({ token: 'T', fetch: async () => ({ ok: false, status: 401, json: async () => ({ message: 'Bad credentials' }) }) });
    await assert.rejects(Sync.load(gh, 'me/proj', 'main'), (e) => e.status === 401);
    const off = GitHubApi.create({ token: 'T', fetch: async () => Promise.reject(new TypeError('network')) });
    await assert.rejects(off.user(), (e) => e.status === 0);
    checks += 2;
  }

  // 11-2. 「All repositories」로 설치한 계정을 알려 준다
  {
    const installs = [
      { id: 1, repository_selection: 'all', account: { login: 'kim' }, html_url: 'https://github.com/settings/installations/1' },
      { id: 2, repository_selection: 'selected', account: { login: 'club' }, html_url: 'https://github.com/organizations/club/settings/installations/2' },
      { id: 3, repository_selection: 'all', account: { login: 'odd' }, html_url: 'javascript:alert(1)' },
    ];
    const fetch = async (url) => {
      const p = new URL(url).pathname;
      const data = p === '/user/installations' ? { installations: installs } : { repositories: [{ id: Number(p.split('/')[3]), full_name: 'x/r' + p.split('/')[3], private: true, default_branch: 'main', permissions: { push: true } }] };
      return { ok: true, status: 200, json: async () => data };
    };
    const got = await GitHubApi.create({ token: 'T', fetch }).repos();
    eq(got.wide, [{ account: 'kim', url: 'https://github.com/settings/installations/1' }, { account: 'odd', url: null }], '모든 저장소에 설치한 계정을 알려 주지 않음');
    eq(got.repos.length, 3);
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
    const from = { host: 'x.test', origin: 'https://x.test', 'content-type': 'application/json' };
    const post = { method: 'POST', body: { code: '0123456789abcdef0123', codeVerifier: 'v'.repeat(43), redirectUri: 'https://x.test/' } };
    eq((await run({ ...post, headers: { host: 'x.test', origin: 'https://evil.test', 'content-type': 'application/json' } })).status, 403, '다른 사이트의 요청을 받음');
    eq((await run({ ...post, headers: { host: 'x.test', 'content-type': 'application/json' } })).status, 403, 'Origin 없는 요청을 받음');
    eq((await run({ method: 'POST', body: { code: '0123456789abcdef0123' }, headers: from })).status, 400);
    eq((await run({ ...post, body: { ...post.body, redirectUri: 'https://evil.test/' }, headers: from })).status, 400, '다른 사이트로 돌아오는 로그인을 받음');
    // 객체가 아닌 본문: 오류로 죽거나 멈추지 않는다. Vercel 처럼 본문을 이미 읽은 경우도 확인한다.
    const { Readable } = require('stream');
    for (const body of [null, 0, 'null', '[]', '"a"', '{', '']) eq((await run({ ...post, body, headers: from })).status, 400, '잘못된 본문: ' + body);
    for (const text of ['null', '[1]', '{', 'x'.repeat(20000)]) eq((await run(Object.assign(Readable.from([text]), { method: 'POST', headers: from }))).status, 400, '잘못된 본문(스트림)');
    const spent = Readable.from([]);
    spent.resume();
    await new Promise((r) => spent.on('end', r));
    eq((await run(Object.assign(spent, { method: 'POST', headers: from }))).status, 400, '이미 읽은 본문을 기다리며 멈춤');
    const realFetch = global.fetch;
    // 모양이 틀린 값과 JSON 이 아닌 요청은 GitHub 에 묻지 않고 돌려보낸다
    let asked = 0;
    global.fetch = async () => (asked++, { json: async () => ({}) });
    eq((await run({ ...post, headers: { ...from, 'content-type': 'text/plain' } })).status, 415, 'JSON 이 아닌 요청을 받음');
    eq((await run({ ...post, headers: { host: 'x.test', origin: 'https://x.test' } })).status, 415, '형식 없는 요청을 받음');
    for (const bad of [{ code: 'a b' }, { code: 'x'.repeat(65) }, { code: 'ab<c' }, { codeVerifier: 'v'.repeat(42) }, { codeVerifier: 'v'.repeat(129) }, { codeVerifier: 'v'.repeat(42) + '!' }, { redirectUri: 'javascript:alert(1)' }])
      eq((await run({ ...post, body: { ...post.body, ...bad }, headers: from })).status, 400, '모양이 틀린 값: ' + JSON.stringify(bad));
    eq(asked, 0, '모양이 틀린 값으로 GitHub 에 물음');
    let sent;
    global.fetch = async (url, init) => ((sent = { url, body: JSON.parse(init.body) }), { json: async () => ({ access_token: 'ghu_1', expires_in: 28800, refresh_token: 'ghr_secret' }) });
    const good = await run({ ...post, headers: from });
    eq(good, { status: 200, body: { token: 'ghu_1', expiresIn: 28800 } }, '갱신 토큰이 브라우저로 나가면 안 됨');
    eq(sent, { url: 'https://github.com/login/oauth/access_token', body: { client_id: 'Iv1.test', client_secret: 'shh', code: '0123456789abcdef0123', code_verifier: 'v'.repeat(43), redirect_uri: 'https://x.test/' } });
    global.fetch = async () => ({ json: async () => ({ error: 'bad_verification_code' }) });
    eq(await run({ ...post, headers: from }), { status: 400, body: { error: 'bad_verification_code' } });
    global.fetch = realFetch;
  }

  console.log(`sync: ${checks} checks passed`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
