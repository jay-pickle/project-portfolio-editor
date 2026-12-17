// 에디터의 내용과 GitHub 저장소를 맞춥니다: 불러오기(load), 저장 준비(prepare), 커밋(commit).
// 화면을 모르는 코드입니다. 브라우저와 node 양쪽에서 쓸 수 있습니다.
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./generate.js') : root.PortfolioGen);
  if (node) module.exports = api;
  else root.PortfolioSync = api;
})(typeof self !== 'undefined' ? self : this, function (Gen) {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  // 사람에게 보일 글자를 고른 언어로 (js/i18n.js). 불러오지 않았으면(node 시험) 한국어.
  const say = (ko, en) => (globalThis.PortfolioI18n ? globalThis.PortfolioI18n.T(ko, en) : ko);

  // 에디터가 다루는 영역. 이 밖의 파일(코드, 설정)은 읽지도 고치지도 않습니다.
  const AREA = /^(README\.md$|portfolio\.json$|cad\/README\.md$|docs\/|hardware\/)/;
  // 에디터가 만들 수 있는 파일의 전부. 이 밖의 이름은 올리지도 지우지도 않습니다.
  const IMAGE = /^(docs\/images\/(demo|architecture|system|(feature|build|week|run)-\d+)|hardware\/circuit)\.(png|jpg|gif)$/;
  const RECORD = /^docs\/measurements\/week-\d{2,3}\.md$/;
  const OURS = (p) => IMAGE.test(p) || RECORD.test(p) || ['README.md', 'portfolio.json', 'cad/README.md', 'docs/devlog.md', 'docs/troubleshooting.md', 'docs/test-log.md', 'hardware/BOM.md', 'hardware/wiring.md'].includes(p);
  const MAX_PORTFOLIO = 2 * 1024 * 1024; // 보통 수십 KB 입니다. 이보다 크면 화면이 멈출 수 있어 받지 않습니다.
  // 에디터가 올리는 그림은 GIF 10MB, 사진은 긴 쪽 1600픽셀이라 이보다 작습니다.
  // 누군가 그림 이름으로 큰 파일을 올려 두면 받다가 화면이 멈추므로, 받기 전에 크기를 봅니다.
  const MAX_IMAGE = 15 * 1024 * 1024;
  // 저장소 목록에 적힌 크기가 한도를 넘는지. 크기를 모르면(옛 응답) 받아 본 뒤에 다시 봅니다.
  const tooBig = (snap, path, max) => !!(snap.sizes && snap.sizes[path] > max);
  const inArea = (tree) => Object.fromEntries(Object.entries(tree).filter(([p]) => AREA.test(p)));

  // 템플릿 저장소에 들어 있는 자리 표시 파일의 blob 해시(템플릿의 모든 커밋에서 모음).
  // 저장소의 파일이 이 해시와 같으면 학생이 손대지 않은 것이므로 지워도 됩니다.
  const TEMPLATE_FILES = {
    'README.md': ['0200c10596e2dabb346210921f716b136e030542', '2173e13f19c79b2279bd2c9be6cd2be1a205f35a', '4ea8a074ef7e3758b2153bc257f4ec70aea77488', '870b300dfd57f26d79bc7a30d0e90f9349ec0dbc', 'a68f8102f91fd7bdc05e245ce80775fafb4ea235', 'bd40a8dcabde3137bea1afa3b886da695652d545', 'eb3448d90f4730a093bdac901d7f9ebf12ea1664', 'ffc10642a808f0d702ae86c41a5f3b7c5bc00d4e'],
    'cad/README.md': ['32a34868ce183e361d3ebbd745194a3e96c00c76'],
    'docs/devlog.md': ['6957d47b7a2680f1c973fb6cd28a2450c3e09f21', '89471d203e8a4d53d38ec2599f7fb6074711c48f'],
    'docs/images/README.md': ['403b692abd65f3747b0ffb03ecd8887af29ae9b0', '926c6c88d9915c1f804e17987ea56c3b63573100', 'd86c57bee20c910b039b00729e725fa8fad3ae0a'],
    'docs/images/architecture.png': ['a5a25d990ace329006fe4095f889261e2f852f51'],
    'docs/images/build-1.png': ['ae46a64b4e8f465946bf2b727dfd09d478ee0789'],
    'docs/images/build-2.png': ['6dc9f721d054e22e4a277621dc3b4481c290036e'],
    'docs/images/build-3.png': ['ab68ff1fd4b859a4f9eecb7604ccecc72de66763'],
    'docs/images/demo.png': ['6ed335b65d605f68f9ae6439cc70ae17c7350881', '8eb454488125e68c0fafe480c7bb8b7318ee50e0'],
    'docs/images/feature-1.png': ['3de2acbd4c3a2c3051668aecfd0f7948c8353c6e', 'ea9b58fe63ca57571186339bfa6a14163a56ef7e'],
    'docs/images/feature-2.png': ['301a40030ee0664f9985d7bb6aa426aff141ea76', 'f0e5143c96328bfb16e8cac380526841218eb984'],
    'docs/images/system.png': ['f692e87aba3c1660f2425a9906f5d6a66f2f7db4'],
    'docs/test-log.md': ['237a05760b7d1addc6c518b6f050281256f6c5f2'],
    'docs/troubleshooting.md': ['54602f6645497ce5d14fa369b10f0470c1e571e4', 'c9f495ff4e21db43900de71e1e9fa5492f89f21c'],
    'hardware/BOM.md': ['a56545f29dda6d0e34bf15b1b53cd591898229a6', 'e53658e322593c08e8046db7db14c5438940dd95', 'f6256990fdb4b9678a07f0e85efdeefe832c837f'],
    'hardware/circuit.png': ['b3611e66e17a00e9619e64806955869181dbb6f8', 'd934cbd6dfaa56e6dd6c621c392a60ff90b05d27'],
    'hardware/wiring.md': ['2088b07c4480a1e0a6861b4e19877cb27b6beb26'],
  };

  class ConflictError extends Error {
    constructor(paths) {
      super(say('저장소가 그 사이에 바뀌었습니다.', 'The repository changed in the meantime.'));
      this.name = 'ConflictError';
      this.paths = paths || [];
    }
  }

  // git 이 파일에 붙이는 해시. 저장소의 파일과 같은 내용인지 올리지 않고 알 수 있습니다.
  async function gitSha(bytes) {
    const head = enc.encode('blob ' + bytes.length + '\0');
    const all = new Uint8Array(head.length + bytes.length);
    all.set(head);
    all.set(bytes, head.length);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
    return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  // state → 저장소에 놓일 파일 전부. getImage(id) 는 그림의 Uint8Array(없으면 null)를 돌려줍니다.
  async function buildFiles(state, getImage) {
    const out = Gen.generate(state);
    const files = {};
    for (const [path, text] of Object.entries(out.files)) files[path] = enc.encode(text);
    const missing = [];
    for (const im of out.images) {
      const bytes = await getImage(im.id);
      if (bytes) files[im.path] = bytes;
      else missing.push(im.path);
    }
    const odd = Object.keys(files).find((p) => !OURS(p));
    if (odd) throw new Error(say('올릴 수 없는 파일 이름입니다: ', 'This file name cannot be uploaded: ') + odd);
    // managed: 에디터가 만든 파일 목록. 다음 저장 때, 여기 있었는데 더는 만들지 않는 파일만 지웁니다.
    const managed = [...Object.keys(files), 'portfolio.json'].sort();
    files['portfolio.json'] = enc.encode(JSON.stringify(Object.assign({}, state, { managed }), null, 2) + '\n');
    if (files['portfolio.json'].length > MAX_PORTFOLIO) throw new Error(say('쓴 내용이 너무 깁니다. 긴 글이나 표를 줄여 주세요.', 'What you wrote is too long. Shorten long text or tables.'));
    const shas = {};
    for (const [path, bytes] of Object.entries(files)) shas[path] = await gitSha(bytes);
    return { files, shas, managed, missing };
  }

  // 무엇을 올리고 무엇을 지울지 정합니다. 순수 함수입니다.
  // remote: 저장소의 { 경로: sha }, prevManaged: 지난번에 에디터가 만든 경로, extraDeletes: 함께 지울 경로
  function planChanges({ files, shas, remote, prevManaged, extraDeletes }) {
    const have = new Map(Object.entries(remote).map(([p, s]) => [s, p]));
    const changes = [];
    const added = [];
    const changed = [];
    for (const path of Object.keys(files).sort()) {
      if (remote[path] === shas[path]) continue;
      (remote[path] ? changed : added).push(path);
      // 같은 내용이 저장소에 이미 있으면(이름만 바뀐 그림) 다시 올리지 않습니다.
      changes.push(have.has(shas[path]) ? { path, sha: shas[path] } : { path, bytes: files[path] });
    }
    const mine = (prevManaged || []).filter(OURS);
    const deleted = [...new Set([...mine, ...(extraDeletes || [])])].filter((p) => AREA.test(p) && !files[p] && remote[p]).sort();
    for (const path of deleted) changes.push({ path, delete: true });
    return { changes, added, changed, deleted };
  }

  // 템플릿에서 온 뒤로 그대로인 파일 가운데, 이번에 만들지 않는 것
  const templateLeftovers = (remote, files) =>
    Object.keys(TEMPLATE_FILES)
      .filter((p) => !files[p] && TEMPLATE_FILES[p].includes(remote[p]))
      .sort();

  // 건드리려는 파일 가운데, 마지막으로 본 뒤에 저장소에서 바뀐 것
  const findConflicts = (paths, remote, known) => paths.filter((p) => (remote[p] || null) !== ((known || {})[p] || null));

  function parsePortfolio(bytes) {
    let data = null;
    try {
      data = JSON.parse(dec.decode(bytes));
    } catch (e) {
      /* 아래에서 함께 알립니다 */
    }
    if (!data || typeof data !== 'object' || !['software', 'hardware'].includes(data.type)) throw new Error(say('저장소의 portfolio.json 을 읽을 수 없습니다. GitHub 에서 이 파일을 이전 커밋의 내용으로 되돌려 주세요.', 'Cannot read portfolio.json in the repository. On GitHub, restore this file from an earlier commit.'));
    const managed = Array.isArray(data.managed) ? data.managed.filter((p) => typeof p === 'string') : [];
    delete data.managed;
    return { state: data, managed };
  }

  // 에디터가 만든 적이 없는데 덮어쓰게 되는 파일. 템플릿 그대로이거나 빈 파일은 잃을 것이 없어 뺍니다.
  const EMPTY = 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391';
  const findOverwrites = (changed, remote, prevManaged) => changed.filter((p) => !prevManaged.includes(p) && remote[p] !== EMPTY && !(TEMPLATE_FILES[p] || []).includes(remote[p]));

  // 저장소에서 읽어 옵니다. portfolio.json 이 없으면 state 는 null 입니다.
  // check: 읽은 내용을 검사해 지금 형식으로 바꾸는 함수, imageType: 그림의 실제 종류를 알아내는 함수 (js/clean.js)
  async function load(gh, full, branch, { snap: given, check, imageType } = {}) {
    const snap = given || (await gh.snapshot(full, branch));
    const known = inArea(snap.tree);
    const result = { head: snap.head, known, state: null, images: [], lost: 0 };
    const sha = snap.tree['portfolio.json'];
    if (!sha) return result;
    if (tooBig(snap, 'portfolio.json', MAX_PORTFOLIO)) throw new Error(say('저장소의 portfolio.json 이 너무 커서 열 수 없습니다.', 'portfolio.json in the repository is too large to open.'));
    const raw = await gh.blob(full, sha);
    if (raw.length > MAX_PORTFOLIO) throw new Error(say('저장소의 portfolio.json 이 너무 커서 열 수 없습니다.', 'portfolio.json in the repository is too large to open.'));
    let { state } = parsePortfolio(raw);
    if (check) state = check(state);
    result.state = state;
    const placed = Gen.planImages(state).placed;
    for (const im of placed) {
      const blobSha = snap.tree[im.path];
      // 너무 큰 파일은 받지 않고 없는 그림으로 봅니다.
      if (!blobSha || tooBig(snap, im.path, MAX_IMAGE)) {
        result.lost++;
        continue;
      }
      const bytes = await gh.blob(full, blobSha);
      // 그림이 아닌 파일이 그림 이름으로 들어 있으면 쓰지 않습니다.
      if (bytes.length > MAX_IMAGE || (imageType && imageType(bytes) !== state.images[im.id].ext)) {
        result.lost++;
        continue;
      }
      result.images.push({ id: im.id, bytes });
    }
    return result;
  }

  // 저장하기 전에 무엇이 바뀌는지 계산합니다. 아직 아무것도 올리지 않습니다.
  // imageType: 그림의 실제 종류를 알아내는 함수 (js/clean.js)
  async function prepare(gh, { full, branch, state, getImage, known, imageType }) {
    let snap = await gh.snapshot(full, branch);
    let prevManaged = [];
    const inRepo = {};
    if (snap.tree['portfolio.json']) {
      // 너무 크면 열 때처럼 멈춥니다. 무엇을 지울지 모르는 채로 저장하지 않습니다.
      if (tooBig(snap, 'portfolio.json', MAX_PORTFOLIO)) throw new Error(say('저장소의 portfolio.json 이 너무 커서 열 수 없습니다.', 'portfolio.json in the repository is too large to open.'));
      try {
        const prev = parsePortfolio(await gh.blob(full, snap.tree['portfolio.json']));
        prevManaged = prev.managed;
        for (const im of Gen.planImages(prev.state).placed) if (snap.tree[im.path] && !tooBig(snap, im.path, MAX_IMAGE)) inRepo[im.id] = snap.tree[im.path];
      } catch (e) {
        if ('status' in e) throw e; // 연결 문제. 모르는 채로 저장하지 않습니다
        /* 내용이 망가져 읽을 수 없으면 지울 파일이 없는 것으로 봅니다 */
      }
    }
    const built = await buildFiles(state, async (id) => {
      const bytes = await getImage(id);
      if (bytes || !inRepo[id]) return bytes;
      // 이 컴퓨터에서 사라진 그림은 저장소의 것을 씁니다. 그림이 아닌 파일이면 쓰지 않습니다.
      const kept = await gh.blob(full, inRepo[id]);
      return kept.length <= MAX_IMAGE && (!imageType || imageType(kept) === state.images[id].ext) ? kept : null;
    });
    const leftovers = templateLeftovers(snap.tree, built.files).filter((p) => !built.missing.includes(p));
    const plan = (withLeftovers) => planChanges({ files: built.files, shas: built.shas, remote: snap.tree, prevManaged, extraDeletes: withLeftovers ? leftovers : [] });
    const basic = plan(false);
    const conflicts = findConflicts([...basic.added, ...basic.changed, ...basic.deleted], snap.tree, known);
    const overwrites = findOverwrites(basic.changed, snap.tree, prevManaged).filter((p) => !conflicts.includes(p));
    return { full, branch, snap, built, leftovers, plan, summary: basic, conflicts, overwrites, first: !snap.tree['portfolio.json'] };
  }

  // prepare 의 결과를 커밋 하나로 올립니다. 돌려주는 known 을 다음 저장의 기준으로 씁니다.
  async function commit(gh, prepared, { message, removeLeftovers, author, onProgress }) {
    const { full, branch, built } = prepared;
    let snap = prepared.snap;
    const plan = prepared.plan(!!removeLeftovers);
    const after = () => {
      const tree = Object.assign({}, snap.tree);
      for (const c of plan.changes) c.delete ? delete tree[c.path] : (tree[c.path] = built.shas[c.path]);
      return inArea(tree);
    };
    if (!plan.changes.length) return { unchanged: true, head: snap.head, known: after() };
    if (snap.empty) {
      await gh.bootstrap(full, 'chore: start repository', author);
      snap = await gh.snapshot(full, branch);
    }
    try {
      const done = await gh.commit(full, { branch, parent: snap.head, baseTree: snap.treeSha, changes: plan.changes, message, author, onProgress });
      return { unchanged: false, head: done.head, known: after(), plan };
    } catch (e) {
      if (e.status === 422 && /fast.forward|update is not/i.test(e.message)) throw new ConflictError([]);
      throw e;
    }
  }

  return { AREA, OURS, MAX_IMAGE, MAX_PORTFOLIO, TEMPLATE_FILES, ConflictError, gitSha, buildFiles, planChanges, templateLeftovers, findConflicts, parsePortfolio, load, prepare, commit, inArea };
});
