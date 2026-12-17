// 초안: 쓰는 중인 글과 그림을 이 컴퓨터(브라우저)에 저장소마다 따로 보관합니다.
// 화면을 모르는 코드입니다. 브라우저와 node 양쪽에서 쓸 수 있습니다.
//   초안 한 건: { id, repo, branch, login, state, known, dirty, savedAt, updatedAt }
//   id 는 저장소 번호, known 은 마지막으로 본 저장소의 { 경로: sha }, dirty 는 GitHub 에 올리지 않은 변경이 있는지
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = node ? factory(require('./sync.js'), require('./generate.js'), require('./clean.js')) : factory(root.PortfolioSync, root.PortfolioGen, root.PortfolioClean);
  if (node) module.exports = api;
  else root.PortfolioDrafts = api;
})(typeof self !== 'undefined' ? self : this, function (Sync, Gen, Clean) {
  const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif' };
  // 사람에게 보일 글자를 고른 언어로 (js/i18n.js). 불러오지 않았으면(node 시험) 한국어.
  const say = (ko, en) => (globalThis.PortfolioI18n ? globalThis.PortfolioI18n.T(ko, en) : ko);

  // ---------- 보관함 (IndexedDB) ----------
  // 글과 그림을 한 번에(트랜잭션 하나로) 씁니다. 한쪽만 저장되는 일이 없습니다.
  function openStore(idb, name) {
    let opened = null;
    const open = () =>
      opened ||
      (opened = new Promise((resolve, reject) => {
        const req = idb.open(name || 'portfolio-editor-drafts', 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('drafts', { keyPath: 'id' });
          req.result.createObjectStore('images'); // 키: [저장소 번호, 그림 id]
        };
        req.onsuccess = () => {
          // 브라우저가 연결을 끊으면 다음에 다시 엽니다.
          req.result.onclose = () => (opened = null);
          req.result.onversionchange = () => (req.result.close(), (opened = null));
          resolve(req.result);
        };
        req.onerror = () => reject(req.error);
      }).catch((e) => ((opened = null), Promise.reject(e))));
    const imagesOf = (id) => IDBKeyRange.bound([id], [id, []]);
    const run = async (stores, mode, fn) => {
      const d = await open();
      return new Promise((resolve, reject) => {
        const tx = d.transaction(stores, mode);
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onerror = tx.onabort = () => reject(tx.error || new Error(say('이 컴퓨터에 저장하지 못했습니다.', 'Could not save on this computer.')));
        fn(tx, (v) => (result = v));
      });
    };
    return {
      ready: () => open().then(() => true),
      get: (id) => run(['drafts'], 'readonly', (tx, done) => (tx.objectStore('drafts').get(id).onsuccess = (e) => done(e.target.result || null))),
      list: () => run(['drafts'], 'readonly', (tx, done) => (tx.objectStore('drafts').getAll().onsuccess = (e) => done(e.target.result))),
      images: (id) =>
        run(['images'], 'readonly', (tx, done) => {
          const out = new Map();
          done(out);
          tx.objectStore('images').openCursor(imagesOf(id)).onsuccess = (e) => {
            const c = e.target.result;
            if (c) (out.set(c.key[1], c.value), c.continue());
          };
        }),
      // images: Map(그림 id → Blob, 지울 것은 null), reset 이면 전에 있던 그림을 모두 지우고 씁니다.
      write: (draft, images, reset) =>
        run(['drafts', 'images'], 'readwrite', (tx) => {
          const s = tx.objectStore('images');
          if (reset) s.delete(imagesOf(draft.id));
          for (const [k, blob] of images || []) blob ? s.put(blob, [draft.id, k]) : s.delete([draft.id, k]);
          tx.objectStore('drafts').put(draft);
        }),
      remove: (id) =>
        run(['drafts', 'images'], 'readwrite', (tx) => {
          tx.objectStore('images').delete(imagesOf(id));
          tx.objectStore('drafts').delete(id);
        }),
    };
  }

  // ---------- 자동저장 ----------
  // onStatus: 'saving' · 'saved' · 'error'. 실패하면 retry 마다 다시 해 봅니다.
  function autosaver({ store, onStatus, delay = 300, retry = 5000 }) {
    let draft = null;
    let images = new Map(); // 아직 쓰지 않은 그림 변경
    let waiting = false; // 아직 쓰지 않은 변경이 있는지
    let timer = null;
    let chain = Promise.resolve(true);
    const later = (ms) => (clearTimeout(timer), (timer = setTimeout(flush, ms)));
    function flush() {
      clearTimeout(timer);
      chain = chain.then(async () => {
        if (!draft || !waiting) return true;
        const target = draft;
        const batch = images;
        images = new Map();
        waiting = false;
        try {
          await store.write(target, batch, false);
          if (draft === target && !waiting) onStatus('saved');
          return true;
        } catch (e) {
          if (draft !== target) return false;
          images = new Map([...batch, ...images]);
          waiting = true;
          onStatus('error');
          later(retry);
          return false;
        }
      });
      return chain;
    }
    return {
      attach(next) {
        clearTimeout(timer);
        draft = next;
        images = new Map();
        waiting = false;
      },
      image: (id, blob) => void images.set(id, blob),
      mark() {
        if (!draft) return;
        waiting = true;
        onStatus('saving');
        later(delay);
      },
      flush,
      // 쓰고 있던 것을 마친 뒤 손을 뗍니다. drop 이면 남은 변경을 버립니다.
      async detach(drop) {
        if (drop) waiting = false;
        const ok = await flush();
        clearTimeout(timer);
        draft = null;
        return ok;
      },
      pending: () => waiting,
    };
  }

  // ---------- 저장소 열기 ----------
  const toBlobs = (state, images) => new Map(images.map((im) => [im.id, new Blob([im.bytes], { type: MIME[state.images[im.id].ext] })]));
  const placedIds = (state) => Gen.planImages(state).placed.map((im) => im.id);

  // 이 컴퓨터의 초안과 저장소 가운데 무엇으로 이어 쓸지 정하고, 연 초안을 돌려줍니다. 취소하면 null.
  // repo: { id, full, branch }, ask({ draft, date }) → 'local' · 'remote' · null: 둘 다 바뀌었을 때 물어봅니다.
  // discard 이면 초안을 버리고 저장소의 내용을 씁니다. 저장소를 다 읽은 뒤에 버립니다.
  async function open({ gh, store, repo, login, schema, ask, discard }) {
    const check = (raw) => Clean.clean(raw, schema);
    const draft = await store.get(repo.id);
    const snap = await gh.snapshot(repo.full, repo.branch);
    const now = snap.tree['portfolio.json'] || null;
    const load = () => Sync.load(gh, repo.full, repo.branch, { snap, check, imageType: Clean.imageType });
    const base = { id: repo.id, repo: repo.full, branch: repo.branch, login };

    if (draft && !discard) {
      const moved = now !== ((draft.known || {})['portfolio.json'] || null);
      let local = draft.dirty || !moved || !now;
      let broken = false; // 저장소의 portfolio.json 을 읽을 수 없는지
      if (draft.dirty && moved && now) {
        const answer = await ask({ draft, date: snap.date });
        if (!answer) return null;
        local = answer === 'local';
      }
      const tryLoad = () =>
        load().catch((e) => {
          if ('status' in e) throw e; // 연결 문제는 다시 해 보면 됩니다
          broken = true;
          return null;
        });
      if (!local) {
        const loaded = await tryLoad();
        if (loaded) return adopt(loaded);
      }
      // 이 컴퓨터의 초안으로 이어 씁니다. 저장소의 내용이 망가졌을 때도 초안은 열 수 있어야 합니다.
      const state = check(draft.state);
      const blobs = await store.images(repo.id);
      const changes = new Map();
      for (const id of [...blobs.keys()]) if (!state.images[id]) (blobs.delete(id), changes.set(id, null));
      // 이 컴퓨터에서 사라진 그림은 저장소에서 다시 가져옵니다.
      if (now && !broken && placedIds(state).some((id) => !blobs.has(id))) {
        const remote = await tryLoad();
        if (remote) for (const [id, blob] of toBlobs(remote.state, remote.images)) if (state.images[id] && state.images[id].ext === remote.state.images[id].ext && !blobs.has(id)) (blobs.set(id, blob), changes.set(id, blob));
      }
      const next = { ...draft, ...base, state, dirty: draft.dirty || (moved && (!now || broken)) };
      await store.write(next, changes, false);
      return { draft: next, blobs, from: 'local', broken, lost: placedIds(state).filter((id) => !blobs.has(id)).length };
    }
    return adopt(await load());

    // 저장소의 내용으로 초안을 새로 만듭니다.
    async function adopt(loaded) {
      const state = loaded.state || check({});
      const blobs = loaded.state ? toBlobs(state, loaded.images) : new Map();
      const next = { ...base, state, known: loaded.known, dirty: false, savedAt: null, updatedAt: null };
      await store.write(next, blobs, true);
      return { draft: next, blobs, from: loaded.state ? 'remote' : 'blank', lost: loaded.lost };
    }
  }

  // 열 수 없게 된 저장소의 초안을 다른 저장소로 옮깁니다. 옮긴 초안은 아직 GitHub 에 올리지 않은 상태입니다.
  // confirm() → 그 저장소에 이미 포트폴리오나 초안이 있을 때 물어봅니다.
  async function move({ gh, store, from, repo, login, confirm }) {
    const snap = await gh.snapshot(repo.full, repo.branch);
    if ((snap.tree['portfolio.json'] || (await store.get(repo.id))) && !(await confirm())) return false;
    const draft = { ...from, id: repo.id, repo: repo.full, branch: repo.branch, login, known: Sync.inArea(snap.tree), dirty: true, savedAt: null };
    await store.write(draft, await store.images(from.id), true);
    await store.remove(from.id);
    return true;
  }

  return { openStore, autosaver, open, move };
});
