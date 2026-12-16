// 실행: node test/drafts.test.js
// 초안 보관, 자동저장, 저장소 열기(기기 두 대, 사라진 그림), 옮기기를 확인합니다.
// 브라우저의 보관함 대신 메모리 보관함을 씁니다. 실제 보관함(IndexedDB)은 test/flow 가 브라우저에서 시험합니다.
const assert = require('assert');
const Drafts = require('../js/drafts.js');
const Sync = require('../js/sync.js');
const GitHubApi = require('../js/github.js');
const { clean, compact } = require('../js/clean.js');
const { fakeGitHub } = require('./fake-github.js');
global.window = {};
require('../js/schema.js');
const schema = window.PORTFOLIO_SCHEMA;

let checks = 0;
const ok = (cond, msg) => (assert.ok(cond, msg), checks++);
const eq = (a, b, msg) => (assert.deepStrictEqual(a, b, msg), checks++);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const png = (n) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);
const last = async (blob) => new Uint8Array(await blob.arrayBuffer())[8];

function memoryStore() {
  const drafts = new Map();
  const images = new Map(); // 저장소 번호 → Map
  const s = {
    broken: false,
    writes: 0,
    get: async (id) => (drafts.has(id) ? structuredClone(drafts.get(id)) : null),
    list: async () => [...drafts.values()].map((d) => structuredClone(d)),
    images: async (id) => new Map(images.get(id) || []),
    async write(draft, changed, reset) {
      const copy = structuredClone(draft);
      await wait(1);
      if (s.broken) throw new Error('quota');
      s.writes++;
      const m = new Map(reset ? [] : images.get(draft.id) || []);
      for (const [k, b] of changed || []) b ? m.set(k, b) : m.delete(k);
      images.set(draft.id, m);
      drafts.set(draft.id, copy);
    },
    remove: async (id) => (drafts.delete(id), images.delete(id)),
  };
  return s;
}

const repo = { id: '1', full: 'me/proj', branch: 'main' };
const never = () => assert.fail('물어보지 않아야 함');
const setup = () => {
  const hub = fakeGitHub();
  return { hub, gh: GitHubApi.create({ token: 'T', fetch: hub.fetch }) };
};
const openOn = (store, gh, more) => Drafts.open({ gh, store, repo, login: 'kim', schema, ask: never, ...more });
// cloud.js 의 저장과 같은 순서
async function saveToHub(gh, store, o) {
  const prep = await Sync.prepare(gh, { full: repo.full, branch: 'main', state: compact(clean(o.draft.state, schema)), known: o.draft.known, getImage: async (id) => (o.blobs.get(id) ? new Uint8Array(await o.blobs.get(id).arrayBuffer()) : null) });
  const done = await Sync.commit(gh, prep, { message: 'save' });
  Object.assign(o.draft, { known: done.known, dirty: false });
  await store.write(o.draft, o.blobs, true);
  return prep;
}
const edit = async (store, o, name) => ((o.draft.state.name = name), (o.draft.dirty = true), await store.write(o.draft, null, false));

(async () => {
  // 1. 처음 열기: 빈 초안 → 쓰고 → 다시 열면 이어진다
  {
    const { hub, gh } = setup();
    await hub.push({ 'README.md': '# x\n' });
    const store = memoryStore();
    let o = await openOn(store, gh);
    eq([o.from, o.draft.dirty, o.draft.state.type], ['blank', false, 'software']);
    await edit(store, o, 'ONE');
    o = await openOn(store, gh);
    eq([o.from, o.draft.state.name, o.draft.dirty], ['local', 'ONE', true]);
  }

  // 2. 기기 두 대
  {
    const { hub, gh } = setup();
    await hub.push({ 'README.md': '# x\n' });
    const laptop = memoryStore();
    const desktop = memoryStore();
    let a = await openOn(laptop, gh);
    Object.assign(a.draft.state, { name: 'V1', heroImage: 'img1', images: { img1: { ext: 'png' } } });
    a.blobs.set('img1', new Blob([png(1)]));
    await saveToHub(gh, laptop, a);

    // 2-1. 다른 컴퓨터에서 열면 저장소의 내용과 그림이 온다
    let b = await openOn(desktop, gh);
    eq([b.from, b.draft.state.name, b.draft.dirty, await last(b.blobs.get('img1'))], ['remote', 'V1', false, 1]);
    await edit(desktop, b, 'V2');
    await saveToHub(gh, desktop, b);

    // 2-2. 처음 컴퓨터에 고친 것이 없으면 묻지 않고 새 내용을 가져온다
    a = await openOn(laptop, gh);
    eq([a.from, a.draft.state.name], ['remote', 'V2']);

    // 2-3. 둘 다 고쳤으면 묻는다. 취소하면 아무것도 바뀌지 않는다
    await edit(laptop, a, 'LAPTOP');
    b = await openOn(desktop, gh);
    await edit(desktop, b, 'V3');
    await saveToHub(gh, desktop, b);
    let asked = 0;
    eq(await openOn(laptop, gh, { ask: async () => (asked++, null) }), null);
    eq([asked, (await laptop.get('1')).state.name, (await laptop.get('1')).dirty], [1, 'LAPTOP', true]);

    // 2-4. 초안을 고르면, 저장할 때 충돌로 알린다
    a = await openOn(laptop, gh, { ask: async () => 'local' });
    eq([a.from, a.draft.state.name], ['local', 'LAPTOP']);
    const prep = await Sync.prepare(gh, { full: repo.full, branch: 'main', state: a.draft.state, known: a.draft.known, getImage: async () => png(1) });
    ok(prep.conflicts.includes('portfolio.json'), '다른 기기에서 저장한 것을 알리지 않고 덮어씀');

    // 2-5. 저장소의 내용을 고르면 초안을 바꾼다
    a = await openOn(laptop, gh, { ask: async () => 'remote' });
    eq([a.from, a.draft.state.name, a.draft.dirty, (await laptop.get('1')).state.name], ['remote', 'V3', false, 'V3']);

    // 2-6. 초안을 버리기로 했는데 저장소를 읽지 못하면, 초안은 그대로 남는다
    await edit(laptop, a, 'KEEP ME');
    const off = GitHubApi.create({ token: 'T', fetch: async () => Promise.reject(new TypeError('network')) });
    await assert.rejects(openOn(laptop, off, { discard: true }), (e) => e.status === 0);
    eq((await laptop.get('1')).state.name, 'KEEP ME');
    a = await openOn(laptop, gh, { discard: true });
    eq(a.draft.state.name, 'V3');
  }

  // 3. 이 컴퓨터에서 그림만 사라졌으면 저장소에서 다시 가져온다. 어디에도 없으면 세어서 알린다
  {
    const { hub, gh } = setup();
    await hub.push({ 'README.md': '# x\n' });
    const store = memoryStore();
    let o = await openOn(store, gh);
    Object.assign(o.draft.state, { name: 'P', heroImage: 'img1', archImage: 'img2', images: { img1: { ext: 'png' }, img2: { ext: 'png' } } });
    o.blobs.set('img1', new Blob([png(1)])).set('img2', new Blob([png(2)]));
    await saveToHub(gh, store, o);
    await edit(store, o, 'P2');
    await store.write(o.draft, new Map([['img1', null], ['img2', null]]), false);
    o = await openOn(store, gh);
    eq([o.from, o.draft.state.name, o.lost, await last(o.blobs.get('img1')), await last(o.blobs.get('img2'))], ['local', 'P2', 0, 1, 2]);
    // 그림을 가져오다 연결이 끊기면, 그림을 잃은 채로 열지 않는다
    await store.write(o.draft, new Map([['img1', null]]), false);
    const flaky = GitHubApi.create({ token: 'T', fetch: (url, init) => (/\/git\/blobs\//.test(url) ? Promise.reject(new TypeError('network')) : hub.fetch(url, init)) });
    await assert.rejects(openOn(store, flaky), (e) => e.status === 0);
    await hub.push({ 'docs/images/demo.png': new TextEncoder().encode('<script>') });
    await store.write(o.draft, new Map([['img1', null]]), false);
    o = await openOn(store, gh);
    eq([o.lost, o.blobs.has('img1'), o.draft.state.heroImage], [1, false, 'img1'], '그림이 아닌 파일을 그림으로 받음');
  }

  // 4. 저장소의 portfolio.json 이 사라졌거나 망가졌어도 초안은 열린다
  {
    const { hub, gh } = setup();
    await hub.push({ 'README.md': '# x\n' });
    const store = memoryStore();
    let o = await openOn(store, gh);
    o.draft.state.name = 'SAFE';
    await saveToHub(gh, store, o);
    await hub.push({ 'portfolio.json': null });
    o = await openOn(store, gh);
    eq([o.from, o.draft.state.name, o.draft.dirty], ['local', 'SAFE', true]);
    await hub.push({ 'portfolio.json': '{broken' });
    o = await openOn(store, gh, { ask: async () => 'local' });
    eq(o.draft.state.name, 'SAFE');
    await assert.rejects(openOn(memoryStore(), gh), /읽을 수 없습니다/);
    // 고치지 않은 초안이어도 마찬가지다
    await hub.push({ 'portfolio.json': null });
    o = await openOn(store, gh);
    await saveToHub(gh, store, o);
    await hub.push({ 'portfolio.json': '<<<<<<< HEAD' });
    o = await openOn(store, gh);
    eq([o.from, o.broken, o.draft.state.name, o.draft.dirty], ['local', true, 'SAFE', true], '저장소의 파일이 망가지면 멀쩡한 초안까지 열 수 없음');
  }

  // 5. 옮기기: 글과 그림이 함께 가고, 옛 초안은 지워진다
  {
    const { hub, gh } = setup();
    await hub.push({ 'README.md': '# x\n' });
    const store = memoryStore();
    const from = { id: '9', repo: 'me/gone', branch: 'main', login: 'kim', state: { version: 1, type: 'software', name: 'MOVE', heroImage: 'img1', images: { img1: { ext: 'png' } } }, known: { 'README.md': 'old' }, dirty: false };
    await store.write(from, new Map([['img1', new Blob([png(5)])]]), true);
    const args = { gh, store, from, repo, login: 'kim' };
    ok(await Drafts.move({ ...args, confirm: never }));
    eq(await store.get('9'), null);
    const o = await openOn(store, gh);
    eq([o.draft.state.name, o.draft.dirty, await last(o.blobs.get('img1'))], ['MOVE', true, 5]);
    // 이미 초안이 있는 저장소로 옮길 때는 묻고, 취소하면 둘 다 그대로 둔다
    await store.write({ ...from, state: { ...from.state, name: 'SECOND' } }, null, true);
    eq(await Drafts.move({ ...args, confirm: async () => false }), false);
    eq([(await store.get('9')).state.name, (await store.get('1')).state.name], ['SECOND', 'MOVE']);
  }

  // 6. 자동저장
  {
    const store = memoryStore();
    const log = [];
    const saver = Drafts.autosaver({ store, delay: 20, retry: 30, onStatus: (s) => log.push(s) });
    const draft = { id: '1', state: { name: '' } };
    saver.attach(draft);
    for (const c of 'abc') (draft.state.name += c), saver.mark();
    await wait(50);
    eq([store.writes, (await store.get('1')).state.name, log.at(-1)], [1, 'abc', 'saved'], '이어서 쓴 글은 한 번에 저장한다');

    // 실패하면 알리고 다시 해 본다. 그림도 잃지 않는다
    store.broken = true;
    draft.state.name = 'retry';
    saver.image('img1', new Blob(['x']));
    saver.mark();
    eq(await saver.flush(), false);
    eq([log.at(-1), saver.pending()], ['error', true]);
    store.broken = false;
    await wait(80);
    eq([(await store.get('1')).state.name, (await store.images('1')).has('img1'), log.at(-1)], ['retry', true, 'saved']);

    // 쓰는 중에 또 고치면 그것도 저장한다
    draft.state.name = 'first';
    saver.mark();
    const first = saver.flush();
    draft.state.name = 'second';
    saver.mark();
    await first;
    await saver.flush();
    eq((await store.get('1')).state.name, 'second');

    // 저장소를 닫을 때: 남은 변경은 쓰고, 버리기로 했으면 쓰지 않는다. 다음 저장소와 섞이지 않는다
    draft.state.name = 'closing';
    saver.mark();
    ok(await saver.detach());
    eq((await store.get('1')).state.name, 'closing');
    draft.state.name = 'after close';
    saver.mark();
    await wait(40);
    eq((await store.get('1')).state.name, 'closing');
    saver.attach(draft);
    draft.state.name = 'dropped';
    saver.mark();
    await saver.detach(true);
    await wait(40);
    eq((await store.get('1')).state.name, 'closing');
    const other = { id: '2', state: { name: 'other' } };
    saver.attach(other);
    saver.mark();
    await saver.flush();
    eq([(await store.get('1')).state.name, (await store.get('2')).state.name, (await store.images('2')).size], ['closing', 'other', 0]);
  }

  console.log(`통과: 확인 ${checks}개`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
