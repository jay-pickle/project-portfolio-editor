// 시험에 쓰는 가짜 GitHub. 저장소 하나를 메모리에 두고 js/github.js 가 부르는 주소에 답합니다.
const assert = require('assert');
const Sync = require('../js/sync.js');
const enc = new TextEncoder();

function fakeGitHub() {
  const blobs = new Map(); // sha → bytes
  const trees = new Map(); // sha → { 경로: blob sha }
  const commits = new Map(); // sha → { tree, parents, message, author }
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
    if (m === 'GET' && p === '/commits/main') return head ? json(200, { sha: head, commit: { tree: { sha: commits.get(head).tree }, committer: { date: '2026-12-16T00:00:00Z' } } }) : json(409, { message: 'Git Repository is empty.' });
    if (m === 'GET' && p.startsWith('/git/trees/')) return json(200, { tree: Object.entries(trees.get(p.split('/')[3])).map(([path, sha]) => ({ path, sha, type: 'blob', size: blobs.get(sha).length })), truncated: !!hub.truncated });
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
      commits.set(sha, { tree: body.tree, parents: body.parents, message: body.message, author: body.author, committer: body.committer });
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
  const hub = {
    fetch,
    push,
    log,
    files: () => ({ ...trees.get(commits.get(head).tree) }),
    read: (p) => blobs.get(trees.get(commits.get(head).tree)[p]),
    count: () => commits.size,
    message: () => commits.get(head).message,
    commit: () => commits.get(head),
    truncated: false, // true 면 GitHub 이 파일 목록을 일부만 준 것처럼 합니다
  };
  return hub;
}

module.exports = { fakeGitHub };
