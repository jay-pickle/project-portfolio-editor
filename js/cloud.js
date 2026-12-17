// 로그인, 저장소 고르기, 초안 자동저장, GitHub 에 저장하는 화면.
// 로그인하고 저장소를 연 다음에만 편집 화면이 열립니다.
// app.js 보다 먼저 읽히고, app.js 가 준비를 마치면 init(api) 를 부릅니다.
(function () {
  'use strict';
  const LAST_KEY = 'portfolio-editor:last'; // 마지막으로 연 저장소 { id, login }. 탭마다 따로 기억하고, 새 탭은 마지막 것을 이어받습니다.
  const LOCK = 'portfolio-editor:repo:';
  const TEMPLATES = { 소프트웨어: 'https://github.com/jay-pickle/project-portfolio-software-template/generate', 하드웨어: 'https://github.com/jay-pickle/project-portfolio-hardware-template/generate' };
  const SCHEMA = window.PORTFOLIO_SCHEMA;
  const Auth = window.PortfolioAuth;
  const Sync = window.PortfolioSync;
  const GH = window.GitHubApi;
  const Drafts = window.PortfolioDrafts;
  const Clean = window.PortfolioClean;

  let app = null; // app.js 가 넘겨 준 창구
  let el = null;
  let me = null; // 로그인한 계정 { id, login }
  let repos = { viaApp: true, repos: [], wide: [] };
  let work = null; // 지금 연 초안 (js/drafts.js 의 초안 한 건)
  let release = null; // 연 저장소의 잠금을 푸는 함수
  let busy = null; // GitHub 에 저장하는 중이면 화면에 보일 글
  let opening = 0; // 저장소를 여는 중이면 1 이상
  let saving = false; // 저장 창을 띄운 때부터 저장을 마칠 때까지
  let laterLogout = null; // 열거나 저장하는 사이에 다른 탭에서 로그아웃했으면, 마친 뒤에 따릅니다
  let local = 'saved'; // 이 컴퓨터에 저장된 상태: saving · saved · error
  let edits = 0; // 고칠 때마다 늘어납니다. 저장하는 사이에 고쳤는지 알아냅니다.

  const $ = (id) => document.getElementById(id);
  const store = Drafts.openStore(window.indexedDB);
  const saver = Drafts.autosaver({ store, onStatus: (s) => ((local = s), renderBar()) });
  const channel = window.BroadcastChannel ? new BroadcastChannel('portfolio-editor') : null;
  const gh = () => GH.create({ token: Auth.token() });
  const signedIn = () => !!Auth.token();
  const readLast = () => {
    try {
      return JSON.parse(sessionStorage.getItem(LAST_KEY) || localStorage.getItem(LAST_KEY) || 'null');
    } catch (e) {
      return null;
    }
  };
  const writeLast = (v) => {
    try {
      for (const s of [sessionStorage, localStorage]) v ? s.setItem(LAST_KEY, JSON.stringify(v)) : s.removeItem(LAST_KEY);
    } catch (e) {
      /* 다음에 저장소를 다시 고르면 됩니다 */
    }
  };

  // 같은 저장소를 두 탭에서 함께 고치지 못하게 잠급니다. 탭을 닫으면 브라우저가 풉니다.
  // 돌려주는 함수를 부르면 풀리고, 다 풀릴 때까지 기다릴 수 있습니다. 이미 잠겨 있으면 null.
  function takeLock(id) {
    if (!navigator.locks) return Promise.resolve(async () => {});
    return new Promise((resolve) => {
      const done = navigator.locks.request(LOCK + id, { ifAvailable: true }, (lock) => (lock ? new Promise((free) => resolve(() => (free(), done))) : resolve(null)));
      done.catch(() => resolve(async () => {}));
    });
  }

  // 열거나 저장하는 도중에는 로그아웃하지 않습니다. 중간에 끊으면 지운 초안이 되살아나거나 내용이 섞입니다.
  const working = () => !!busy || opening > 0;
  const setBusy = (text) => ((busy = text), renderBar());
  async function during(fn) {
    opening++;
    renderBar();
    try {
      return await fn();
    } finally {
      opening--;
      renderBar();
      settleLogout();
    }
  }
  function settleLogout() {
    if (working() || saving || !laterLogout) return;
    const m = laterLogout;
    laterLogout = null;
    followLogout(m);
  }

  function explain(e) {
    if (e && e.status === 404) return '저장소를 찾을 수 없습니다. 저장소가 지워졌거나, 앱이 이 저장소에 설치되어 있지 않습니다.';
    if (e && e.status === 403) return 'GitHub 이 요청을 거절했습니다. 이 저장소에 쓸 권한이 있는지 확인하고, 잠시 뒤에 다시 해 주세요.';
    if (e && e.status >= 500) return 'GitHub 에 문제가 있습니다. 잠시 뒤에 다시 해 주세요.';
    return (e && e.message) || '알 수 없는 문제가 생겼습니다.';
  }

  // ---------- 대화 상자 ----------
  // build(close) 가 내용을 만들고, 버튼이나 close(값) 으로 닫습니다. Esc 로 닫으면 null.
  function modal(title, build, actions) {
    return new Promise((resolve) => {
      let result = null;
      const dlg = el('dialog', { class: 'modal' });
      const close = (value) => ((result = value), dlg.close());
      dlg.append(
        el('h2', {}, title),
        el('div', { class: 'modal-body' }, build(close)),
        el('div', { class: 'modal-actions' }, (actions || [{ key: null, label: '닫기' }]).map((a) => el('button', { type: 'button', class: 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''), onclick: () => close(a.key) }, a.label)))
      );
      dlg.addEventListener('close', () => (dlg.remove(), resolve(result)));
      document.body.append(dlg);
      dlg.showModal();
    });
  }
  const fileList = (label, paths) => paths.length > 0 && el('details', { class: 'more' }, el('summary', {}, `${label} ${paths.length}개`), el('ul', { class: 'file-list' }, paths.map((p) => el('li', {}, p))));
  const outLink = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
  const when = (ms) => {
    const d = new Date(ms);
    const time = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? time : d.getMonth() + 1 + '월 ' + d.getDate() + '일 ' + time;
  };

  // ---------- 편집하기 전의 화면 ----------
  function screen(title, ...nodes) {
    $('editor').hidden = true;
    $('type-switch').hidden = true;
    $('gate').hidden = false;
    $('gate').replaceChildren(el('h1', { tabindex: '-1' }, title), ...nodes.flat().filter(Boolean));
    renderBar();
    $('gate').querySelector('h1').focus();
  }
  const waitScreen = (text) => screen(text);
  const errorScreen = (text, retry) => screen('열지 못했습니다', el('div', { class: 'notice' }, text), el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: retry }, '다시 시도'), signedIn() && el('button', { type: 'button', class: 'btn', onclick: logoutFlow }, '로그아웃')));

  function loginScreen(notice) {
    const dev = Auth.mode() === 'dev';
    screen(
      'GitHub 으로 로그인해 시작합니다',
      notice && el('div', { class: 'notice' }, notice),
      el('p', {}, '한국어 질문에 답하면 포트폴리오 파일을 만들어 내 GitHub 저장소에 올려 줍니다.'),
      el(
        'ol',
        { class: 'steps' },
        el('li', {}, el('strong', {}, 'GitHub 으로 로그인합니다.'), el('p', {}, '계정이 없으면 ', outLink('https://github.com/signup', 'GitHub 에서 먼저 만듭니다'), '.')),
        el('li', {}, el('strong', {}, '내 포트폴리오 저장소를 고릅니다.'), el('p', {}, '저장소가 아직 없어도 다음 화면에서 만들 수 있습니다.')),
        el('li', {}, el('strong', {}, '질문에 답하고 「GitHub 에 저장」을 누릅니다.'), el('p', {}, '쓴 내용은 이 컴퓨터와 내 저장소에만 저장됩니다. 이 사이트의 서버에는 남지 않습니다.'))
      ),
      el(
        'div',
        { class: 'row' },
        dev
          ? el('button', { type: 'button', class: 'btn primary', onclick: async () => (await devToken()) && enter() }, '개발용 토큰 넣기')
          : [el('button', { type: 'button', class: 'btn primary', onclick: () => Auth.login() }, 'GitHub 으로 로그인'), el('button', { type: 'button', class: 'btn', onclick: () => Auth.login({ pickAccount: true }) }, '다른 계정으로 로그인')]
      )
    );
  }

  // moving: 열 수 없게 된 저장소의 초안. 있으면, 고른 저장소로 그 초안을 옮깁니다.
  async function chooseScreen({ notice, moving } = {}) {
    const list = repos.repos.filter((r) => r.canPush);
    const last = readLast();
    const stranded = moving ? [] : (await store.list().catch(() => [])).filter((d) => d.login === me.login && !list.some((r) => r.id === d.id));
    const install = Auth.installUrl();
    const steps = el(
      'ol',
      { class: 'steps' },
      el('li', {}, el('strong', {}, '템플릿으로 저장소를 만듭니다.'), el('p', {}, '이미 만들었으면 건너뜁니다. 새 탭이 열리면 이름을 쓰고 Create repository 를 누릅니다.'), el('div', { class: 'row' }, Object.entries(TEMPLATES).map(([name, href]) => el('a', { class: 'btn', href, target: '_blank', rel: 'noopener noreferrer' }, name + ' 템플릿')))),
      repos.viaApp &&
        install &&
        el('li', {}, el('strong', {}, '그 저장소에 앱을 설치합니다.'), el('p', {}, '처음에는 「All repositories」가 골라져 있습니다. 「Only select repositories」로 바꾸고, 포트폴리오 저장소 하나만 고릅니다.'), el('div', { class: 'row' }, el('a', { class: 'btn', href: install }, '저장소에 앱 설치하기'))),
      el('li', {}, el('strong', {}, '목록을 다시 확인합니다.'), el('p', {}, '돌아와도 저장소가 보이지 않으면 누릅니다.'), el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => enter({ choose: true }) }, '다시 확인')))
    );
    screen(
      moving ? '초안을 옮길 저장소를 고릅니다' : '포트폴리오 저장소를 고릅니다',
      notice && el('div', { class: 'notice' }, notice),
      wideNotice(),
      moving && el('p', {}, el('strong', {}, moving.repo), ' 에서 쓰던 초안을 고른 저장소로 옮깁니다. ', el('button', { type: 'button', class: 'link-btn', onclick: () => chooseScreen() }, '옮기지 않기')),
      list.length > 0 &&
        el(
          'ul',
          { class: 'repo-list' },
          list.map((r) =>
            el('li', {}, el('button', { type: 'button', onclick: () => (moving ? moveDraft(moving, r) : openRepo(r)) }, el('span', { class: 'repo-name' }, r.full), r.private && el('span', { class: 'to' }, '비공개'), last && last.id === r.id && last.login === me.login && el('span', { class: 'to' }, '마지막으로 연 저장소')))
          )
        ),
      !list.length && el('p', {}, repos.viaApp ? '아직 앱을 설치한 저장소가 없습니다. 아래 순서대로 한 번만 하면 됩니다.' : '쓸 수 있는 저장소가 없습니다.'),
      stranded.map((d) =>
        el(
          'div',
          { class: 'cloud-box' },
          el('p', {}, el('strong', {}, d.repo), ' 을(를) 열 수 없지만, 이 컴퓨터에 초안이 남아 있습니다', d.updatedAt ? ' (' + when(d.updatedAt) + ')' : '', '.'),
          el('div', { class: 'row' }, list.length > 0 && el('button', { type: 'button', class: 'btn', onclick: () => chooseScreen({ moving: d }) }, '다른 저장소로 옮기기'), el('button', { type: 'button', class: 'btn danger', onclick: () => dropDraft(d) }, '초안 지우기'))
        )
      ),
      list.length ? el('details', { class: 'more' }, el('summary', {}, '목록에 없는 저장소를 쓰려면'), steps) : steps
    );
  }
  // 「All repositories」로 설치했으면, 포트폴리오 저장소만 고르도록 바꾸라고 알립니다.
  // 그대로 두면 로그인이 새어 나갔을 때 그 계정의 다른 저장소까지 고치거나 지울 수 있습니다.
  const wideNotice = () =>
    (repos.wide || []).map((w) =>
      el(
        'div',
        { class: 'notice' },
        el('p', {}, el('strong', {}, (w.account || '이 계정') + ' 의 모든 저장소'), '에 앱이 설치되어 있습니다. 에디터는 포트폴리오 저장소 하나만 있으면 됩니다.'),
        el('p', {}, '설치 설정에서 「Only select repositories」를 고르고 포트폴리오 저장소만 남긴 뒤 Save 를 누릅니다. 돌아와서 「다시 확인」을 누릅니다.'),
        el('div', { class: 'row' }, w.url && el('a', { class: 'btn', href: w.url, target: '_blank', rel: 'noopener noreferrer' }, '설치 설정 열기'), el('button', { type: 'button', class: 'btn', onclick: () => enter({ choose: true }) }, '다시 확인'))
      )
    );
  async function dropDraft(d) {
    const ok = await modal('초안을 지울까요?', () => [el('p', {}, el('strong', {}, d.repo), ' 의 초안을 이 컴퓨터에서 지웁니다. 되돌릴 수 없습니다.')], [{ key: true, label: '지우기', danger: true }, { key: null, label: '취소' }]);
    if (ok) await store.remove(d.id).catch((e) => app.toast(explain(e)));
    chooseScreen();
  }
  const moveDraft = (from, repo) => during(() => doMove(from, repo));
  async function doMove(from, repo) {
    waitScreen('초안을 옮기는 중…');
    const free = await takeLock(repo.id);
    if (!free) return chooseScreen({ moving: from, notice: repo.full + ' 이(가) 다른 탭에서 열려 있습니다. 그 탭을 닫고 다시 고릅니다.' });
    try {
      const confirm = () => modal('이미 포트폴리오가 있는 저장소입니다', () => [el('p', {}, el('strong', {}, repo.full), ' 에 있는 포트폴리오와 초안 대신, 옮긴 초안으로 이어 씁니다. 다음에 저장하면 저장소의 내용도 바뀝니다.')], [{ key: true, label: '초안으로 바꾸기', danger: true }, { key: null, label: '취소' }]);
      const moved = await Drafts.move({ gh: gh(), store, from, repo, login: me.login, confirm });
      await free();
      return moved ? openRepo(repo) : chooseScreen({ moving: from });
    } catch (e) {
      await free();
      if (e.status === 401) return expired();
      return chooseScreen({ moving: from, notice: explain(e) });
    }
  }
  const lockedScreen = (repo) =>
    screen(
      '다른 탭에서 열려 있습니다',
      el('p', {}, el('strong', {}, repo.full), ' 을(를) 이 브라우저의 다른 탭에서 고치고 있습니다. 두 곳에서 함께 고치면 내용이 섞이므로, 그 탭에서 이어 쓰거나 그 탭을 닫습니다.'),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: () => openRepo(repo) }, '다시 확인'), el('button', { type: 'button', class: 'btn', onclick: () => enter({ choose: true }) }, '다른 저장소 고르기'))
    );
  function expired() {
    Auth.logout();
    me = null;
    loginScreen('로그인이 끝났습니다. 다시 로그인하면 이어서 쓸 수 있습니다.');
  }

  // ---------- 시작 ----------
  async function start() {
    waitScreen('여는 중…');
    try {
      await store.ready();
    } catch (e) {
      return errorScreen('이 브라우저에는 글을 저장할 수 없습니다. 시크릿 창이면 일반 창에서 열고, 컴퓨터의 남은 공간도 확인해 주세요.', start);
    }
    await Auth.init();
    if (Auth.mode() === 'none') return errorScreen('로그인 서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요. 쓰던 초안은 이 컴퓨터에 남아 있습니다.', start);
    const back = await Auth.handleRedirect();
    if (!signedIn()) return loginScreen(back && (back.error || (back.installed && '이어서 로그인해 주세요.')));
    const notice = back && (back.error || (back.requested ? '조직 관리자에게 앱 설치를 요청했습니다. 승인되면 목록에 나옵니다.' : null));
    return enter({ choose: !!(back && (back.installed || back.error)), notice });
  }

  // 로그인한 뒤: 계정과 저장소 목록을 읽고, 마지막에 열었던 저장소를 엽니다.
  const enter = (opts) => during(() => doEnter(opts));
  async function doEnter({ choose, notice } = {}) {
    waitScreen('GitHub 에서 확인하는 중…');
    try {
      const user = await gh().user();
      me = { id: user.id, login: user.login };
      repos = await gh().repos();
    } catch (e) {
      return e.status === 401 ? expired() : errorScreen(explain(e), () => enter({ choose, notice }));
    }
    const usable = (id) => repos.repos.find((r) => r.id === id && r.canPush);
    const saveTo = Auth.takeSaveTo();
    if (saveTo && usable(saveTo)) return openRepo(usable(saveTo), { save: true });
    const last = readLast();
    // 모든 저장소에 설치되어 있으면 바로 열지 않고, 고르는 화면에서 설치 범위를 줄이라고 알립니다.
    const found = !choose && !(repos.wide || []).length && last && last.login === me.login && usable(last.id);
    return found ? openRepo(found) : chooseScreen({ notice });
  }

  // save: 열고 나서 저장 창을 띄울지, discard: 초안을 버리고 저장소의 내용을 쓸지
  const openRepo = (repo, opts) => during(() => doOpen(repo, opts));
  async function doOpen(repo, { save, discard } = {}) {
    waitScreen(repo.full + ' 여는 중…');
    const free = await takeLock(repo.id);
    if (!free) return lockedScreen(repo);
    try {
      const opened = await Drafts.open({ gh: gh(), store, repo, login: me.login, schema: SCHEMA, ask: askWhich, discard });
      if (!opened) return await free(), chooseScreen();
      app.replaceState(opened.draft.state, opened.blobs);
      work = opened.draft;
      release = free;
      local = 'saved';
      saver.attach(work);
      writeLast({ id: repo.id, login: me.login });
      $('gate').hidden = true;
      $('editor').hidden = false;
      $('type-switch').hidden = false;
      renderBar();
      app.render();
      // 공간이 모자랄 때 초안을 먼저 지우지 말아 달라고 브라우저에 부탁합니다. 거절될 수 있습니다.
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      if (save) setTimeout(saveFlow); // 여는 일을 마친 다음에
      else if (opened.broken) app.toast('GitHub 의 portfolio.json 을 읽을 수 없어, 이 컴퓨터의 초안으로 이어 씁니다.');
      else if (opened.lost) app.toast(`그림 ${opened.lost}장을 찾지 못했습니다. 다시 넣어 주세요.`);
      else if (opened.from === 'local' && work.dirty) app.toast('GitHub 에 저장하지 않은 내용이 있습니다. 이어서 씁니다.');
      else app.toast(opened.from === 'blank' ? '아직 저장한 포트폴리오가 없는 저장소입니다. 새로 씁니다.' : '이어서 씁니다.');
    } catch (e) {
      await free();
      work = null;
      release = null;
      if (e.status === 401) return expired();
      return chooseScreen({ notice: repo.full + ' 을(를) 열지 못했습니다. ' + explain(e) });
    }
  }
  const askWhich = ({ draft, date }) =>
    modal(
      '어느 쪽으로 이어 쓸까요?',
      () => [
        el('p', {}, '이 컴퓨터에 GitHub 에 저장하지 않은 초안이 있고, 그 사이에 GitHub 의 포트폴리오도 바뀌었습니다.'),
        el('ul', {}, el('li', {}, '이 컴퓨터의 초안: ', draft.updatedAt ? when(draft.updatedAt) + ' 에 고침' : '고친 시각을 모름'), el('li', {}, 'GitHub: ', date ? when(Date.parse(date)) + ' 에 마지막 커밋' : '커밋 시각을 모름')),
        el('p', { class: 'hint' }, 'GitHub 의 내용을 고르면 이 컴퓨터의 초안은 사라집니다. 초안을 고르면 다음에 저장할 때 GitHub 의 내용을 덮어씁니다.'),
      ],
      [
        { key: 'local', label: '이 컴퓨터의 초안', primary: true },
        { key: 'remote', label: 'GitHub 의 내용' },
        { key: null, label: '취소' },
      ]
    );

  // 연 저장소를 닫습니다. 이 컴퓨터에 쓰지 못한 변경이 있으면 닫지 않습니다.
  async function closeRepo(drop) {
    if (!work) return true;
    if (!drop && !(await saver.flush()) && work.dirty) {
      const sure = await modal('이 컴퓨터에 저장하지 못한 변경이 있습니다', () => [el('p', {}, '컴퓨터의 남은 공간이 부족할 수 있습니다. 취소하고 GitHub 에 먼저 저장하면 잃지 않습니다.')], [{ key: null, label: '취소', primary: true }, { key: true, label: '변경을 버리고 닫기', danger: true }]);
      if (!sure) return false;
      drop = true;
    }
    await saver.detach(drop);
    work = null;
    if (release) await release();
    release = null;
    app.replaceState(app.blank(), new Map());
    return true;
  }
  const switchRepo = async () => !working() && (await closeRepo()) && (signedIn() ? enter({ choose: true }) : loginScreen());

  // ---------- 위쪽 막대 ----------
  const localText = () => ({ saving: '이 컴퓨터에 저장 중…', saved: '이 컴퓨터에 저장됨', error: '이 컴퓨터에 저장하지 못함 · 바로 GitHub 에 저장해 주세요' })[local];
  function hubText() {
    if (busy) return busy;
    if (!signedIn()) return '로그인이 끝남 · 저장할 때 다시 로그인합니다';
    if (work.dirty) return 'GitHub 에 올리지 않은 변경 있음';
    if (work.savedAt) return 'GitHub 에 저장됨 · ' + when(work.savedAt);
    return work.known['portfolio.json'] ? 'GitHub 과 같음' : '아직 GitHub 에 저장하지 않음';
  }
  // 글자만 바뀔 때는 버튼을 다시 만들지 않습니다. 누르는 중인 버튼이 사라지면 클릭이 먹지 않습니다.
  function renderBar() {
    if (!app) return;
    const bar = $('cloud');
    const editing = !!work && !$('editor').hidden;
    const shape = JSON.stringify([editing && work.repo, me && me.login, working()]);
    if (bar.dataset.shape !== shape) {
      bar.dataset.shape = shape;
      const user = me && el('span', { class: 'cloud-user' }, '@' + me.login);
      const out = me && el('button', { type: 'button', class: 'btn', disabled: working(), onclick: logoutFlow }, '로그아웃');
      const parts = editing
        ? [
            el('span', { class: 'cloud-status', id: 'local-status' }),
            el('span', { class: 'cloud-status', id: 'hub-status', role: 'status' }),
            user,
            el('button', { type: 'button', class: 'btn repo-chip', title: '저장소 바꾸기', disabled: working(), onclick: switchRepo }, work.repo),
            el('button', { type: 'button', class: 'btn primary', disabled: working(), onclick: saveFlow }, 'GitHub 에 저장'),
            out,
          ]
        : [user, out];
      bar.replaceChildren(...parts.filter(Boolean));
    }
    if (!editing) return;
    const set = (node, text, cls) => {
      if (node.textContent !== text) node.textContent = text;
      node.className = 'cloud-status' + cls;
    };
    set($('local-status'), localText(), local === 'error' ? ' error' : '');
    set($('hub-status'), hubText(), !busy && (work.dirty || !signedIn()) ? ' dirty' : '');
  }

  // 「저장하기」 화면에 들어가는 부분
  const exportSection = () =>
    work &&
    el(
      'div',
      { class: 'cloud-box' },
      el('p', {}, '연 저장소: ', outLink('https://github.com/' + work.repo, work.repo)),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: saveFlow }, 'GitHub 에 저장'), el('button', { type: 'button', class: 'btn', onclick: switchRepo }, '저장소 바꾸기'), el('button', { type: 'button', class: 'btn', onclick: discardFlow }, 'GitHub 의 내용으로 되돌리기')),
      el('p', { class: 'hint' }, '저장할 때마다 커밋 하나가 올라갑니다. 커밋에는 이메일 대신 GitHub 의 비공개용 주소가 남습니다.')
    );

  // 이 컴퓨터에서 고친 것을 버리고, GitHub 에 마지막으로 저장한 내용을 다시 불러옵니다.
  async function discardFlow() {
    if (working() || !work) return false;
    if (!signedIn()) return app.toast('로그인이 끝났습니다. 「GitHub 에 저장」을 눌러 다시 로그인해 주세요.'), false;
    const repo = repos.repos.find((r) => r.id === work.id);
    const sure = await modal('이 컴퓨터의 초안을 버릴까요?', () => [el('p', {}, 'GitHub 의 내용을 불러옵니다. GitHub 에 저장하지 않은 변경은 사라집니다. 저장한 포트폴리오가 없으면 빈 상태가 됩니다.')], [{ key: true, label: '버리고 불러오기', danger: true }, { key: null, label: '취소' }]);
    if (sure && repo && work && (await closeRepo())) await openRepo(repo, { discard: true });
    return false;
  }

  // ---------- 로그인 · 로그아웃 ----------
  async function devToken() {
    let input;
    const ok = await modal(
      '개발용 토큰 넣기',
      () => [
        el('p', {}, '로그인 서버 없이 내 컴퓨터에서 시험할 때 씁니다. 시험용 저장소 하나에만 Contents 읽기·쓰기 권한을 준 fine-grained 토큰을 넣습니다.'),
        (input = el('input', { type: 'password', 'aria-label': '토큰', autocomplete: 'off', placeholder: 'github_pat_…' })),
      ],
      [{ key: true, label: '넣기', primary: true }, { key: null, label: '취소' }]
    );
    if (!ok || !input.value.trim()) return false;
    Auth.setDevToken(input.value);
    return true;
  }

  // 쓰는 중에 로그인이 끝났을 때. 초안은 이 컴퓨터에 있으므로, 로그인하고 돌아오면 저장 창을 다시 엽니다.
  async function relogin() {
    Auth.logout();
    renderBar();
    const ok = await modal('다시 로그인해 주세요', () => [el('p', {}, '로그인이 끝났습니다. 쓴 내용은 이 컴퓨터에 저장되어 있습니다. 다시 로그인하면 저장 창이 열립니다.')], [{ key: true, label: '다시 로그인', primary: true }, { key: null, label: '나중에' }]);
    if (!ok) return false;
    if (!(await saver.flush())) return app.toast('이 컴퓨터에 저장하지 못한 변경이 있어 화면을 옮길 수 없습니다. 잠시 뒤에 다시 해 주세요.'), false;
    if (Auth.mode() === 'dev') {
      if (!(await devToken())) return false;
      const user = await gh().user().catch(() => null);
      if (user) me = { id: user.id, login: user.login };
      renderBar();
      return user ? doSave() : false;
    }
    await Auth.login({ saveTo: work.id });
    return false;
  }

  async function logoutFlow() {
    if (working()) return;
    const dirty = !!work && work.dirty;
    let wipe;
    const answer = await modal(
      '로그아웃',
      () => [
        dirty && el('div', { class: 'notice' }, 'GitHub 에 저장하지 않은 변경이 있습니다.'),
        el('p', {}, '초안은 이 컴퓨터에 남고, 다시 로그인하면 이어서 쓸 수 있습니다.'),
        el('div', { class: 'sub check' }, (wipe = el('input', { id: 'wipe-drafts', type: 'checkbox' })), el('label', { for: 'wipe-drafts' }, '이 컴퓨터에 있는 내 초안도 모두 지우기')),
        el('p', { class: 'hint' }, '학원이나 가족과 함께 쓰는 컴퓨터라면 초안도 지우고, ', outLink('https://github.com/logout', 'github.com 에서도 로그아웃'), '합니다. GitHub 에 저장하지 않은 초안은 되돌릴 수 없습니다.'),
      ],
      [{ key: 'out', label: '로그아웃', primary: !dirty }, dirty && { key: 'save', label: '먼저 GitHub 에 저장', primary: true }, { key: null, label: '취소' }].filter(Boolean)
    );
    if (answer === 'save') return (await saveFlow()) && logoutFlow();
    if (answer !== 'out') return;
    const drop = wipe.checked;
    if (!(await closeRepo(drop))) return;
    const login = me && me.login;
    let left = false; // 지우기로 했는데 남은 초안이 있는지
    if (drop) await wipeDrafts(login).catch(() => (left = true));
    Auth.logout();
    me = null;
    if (channel) channel.postMessage({ type: 'logout', login, drop });
    loginScreen(left && '로그아웃했지만 이 컴퓨터의 초안을 지우지 못했습니다. 브라우저 설정에서 이 사이트의 데이터를 지워 주세요.');
    if (!left) app.toast(drop ? '로그아웃했습니다. 이 컴퓨터의 초안도 지웠습니다.' : '로그아웃했습니다.');
  }
  async function wipeDrafts(login) {
    for (const d of await store.list()) if (d.login === login) await store.remove(d.id);
    writeLast(null);
  }
  // 다른 탭에서 로그아웃하면 이 탭도 로그아웃합니다.
  async function followLogout({ login, drop }) {
    if (me ? me.login !== login : !opening) return;
    document.querySelectorAll('dialog').forEach((d) => d.close());
    if (working() || saving) return void (laterLogout = { login, drop });
    const id = work && work.id;
    if (!(await closeRepo(drop))) return;
    if (drop && id) await store.remove(id).catch(() => {});
    if (drop) writeLast(null);
    Auth.logout();
    me = null;
    loginScreen('다른 탭에서 로그아웃했습니다.');
  }

  // ---------- GitHub 에 저장 ----------
  // 저장했거나 올릴 것이 없으면 true.
  async function saveFlow() {
    if (working() || saving || !work) return false;
    saving = true;
    try {
      return await doSave();
    } finally {
      saving = false;
      settleLogout();
    }
  }
  async function doSave() {
    if (!signedIn()) return relogin();
    const target = work;
    const fail = (e) => {
      setBusy(null);
      if (e.status === 401) return relogin();
      app.toast(explain(e) + ' 쓴 내용은 이 컴퓨터에 남아 있습니다.');
      return false;
    };
    // 저장을 누른 순간의 내용을 올립니다. 올리는 사이에 고친 것은 다음에 올라갑니다.
    const state = Clean.compact(Clean.clean(app.getState(), SCHEMA));
    const startedAt = edits;
    const settle = (known, savedAt) => {
      target.known = known;
      target.dirty = edits !== startedAt;
      if (savedAt) target.savedAt = savedAt;
      saver.mark();
      saver.flush();
    };
    setBusy('바뀐 내용을 확인하는 중…');
    let prep;
    try {
      prep = await Sync.prepare(gh(), { full: target.repo, branch: target.branch, state, getImage: app.imageBytes, known: target.known, imageType: Clean.imageType });
    } catch (e) {
      return fail(e);
    }
    const s = prep.summary;
    const lost = prep.built.missing.length;
    if (!s.added.length && !s.changed.length && !s.deleted.length && !prep.leftovers.length) {
      settle(Sync.inArea(prep.snap.tree));
      setBusy(null);
      app.toast(lost ? `그림 ${lost}장을 찾지 못해 올리지 못했습니다. 그림을 다시 넣어 주세요.` : '저장소와 같은 내용입니다. 올릴 것이 없습니다.');
      return true;
    }
    setBusy(null);

    const fallback = prep.first ? 'docs: 포트폴리오 작성' : 'docs: 포트폴리오 수정';
    const conflict = prep.conflicts.length > 0;
    const replaces = conflict || prep.overwrites.length > 0;
    const canReload = prep.conflicts.includes('portfolio.json') && !!prep.snap.tree['portfolio.json'];
    let message;
    let tidy;
    const answer = await modal(
      'GitHub 에 저장',
      () => [
        el('p', {}, el('strong', {}, target.repo), ' 저장소의 ', el('code', {}, target.branch), ' 브랜치에 커밋 하나를 올립니다.'),
        conflict && el('div', { class: 'notice' }, '마지막으로 불러온 뒤에 GitHub 에서 바뀐 파일이 있습니다: ' + prep.conflicts.join(', ') + '. 저장하면 이 에디터의 내용으로 덮어씁니다.'),
        prep.overwrites.length > 0 && el('div', { class: 'notice' }, '이 에디터로 만들지 않은 파일을 덮어씁니다: ' + prep.overwrites.join(', ') + '. 남겨 둘 내용이 있으면 취소하고 에디터에 옮겨 적습니다.'),
        !String(state.name || '').trim() && el('div', { class: 'notice' }, '프로젝트 이름이 비어 있습니다.'),
        lost > 0 && el('div', { class: 'notice' }, `그림 ${lost}장을 이 컴퓨터와 저장소에서 찾지 못해 올리지 못합니다. 취소하고 그림을 다시 넣거나 지워 주세요.`),
        el('label', { for: 'commit-msg', class: 'label' }, '커밋 메시지'),
        el('p', { class: 'hint' }, '이번에 무엇을 했는지 한 줄로 씁니다. 예: docs: 3주차 기록 추가'),
        (message = el('input', { id: 'commit-msg', type: 'text', value: fallback, maxlength: '120' })),
        fileList('새 파일', s.added),
        fileList('바뀌는 파일', s.changed),
        fileList('지우는 파일', s.deleted),
        prep.leftovers.length > 0 && el('div', { class: 'sub check' }, (tidy = el('input', { id: 'clean-template', type: 'checkbox', checked: true })), el('label', { for: 'clean-template' }, `템플릿에 들어 있던 자리 표시 파일 ${prep.leftovers.length}개도 지웁니다`)),
        fileList('자리 표시 파일', prep.leftovers),
      ],
      [{ key: 'save', label: replaces ? '덮어쓰고 저장' : '저장', primary: true }, canReload && { key: 'reload', label: 'GitHub 의 내용으로 바꾸기' }, { key: null, label: '취소' }].filter(Boolean)
    );
    if (work !== target) return false;
    if (answer === 'reload') return discardFlow();
    if (answer !== 'save') return false;

    setBusy('올리는 중…');
    try {
      const done = await Sync.commit(gh(), prep, {
        message: message.value.trim() || fallback,
        removeLeftovers: !!(tidy && tidy.checked),
        author: GH.authorOf(me),
        onProgress: (n, total) => setBusy(`올리는 중… ${n}/${total}`),
      });
      settle(done.known, Date.now());
      setBusy(null);
      app.toast(done.unchanged ? '저장소와 같은 내용입니다. 올릴 것이 없습니다.' : '저장했습니다. 저장소에 커밋이 올라갔습니다.');
      return true;
    } catch (e) {
      if (!(e instanceof Sync.ConflictError)) return fail(e);
      setBusy(null);
      app.toast('확인하는 사이에 저장소가 바뀌었습니다. 다시 저장해 주세요.');
      return false;
    }
  }

  // ---------- app.js 와 주고받는 것 ----------
  function init(api) {
    app = api;
    el = api.el;
    if (channel) channel.onmessage = (e) => e.data && e.data.type === 'logout' && followLogout(e.data);
    // 탭을 닫거나 다른 탭으로 옮길 때 남은 변경을 바로 씁니다.
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saver.flush());
    window.addEventListener('pagehide', () => saver.flush());
    // 뒤로 가기로 옛 화면이 되살아나면, 로그인과 초안이 옛것일 수 있어 새로 엽니다.
    window.addEventListener('pageshow', (e) => e.persisted && location.reload());
    window.addEventListener('beforeunload', (e) => {
      if (busy || (work && local === 'error')) e.preventDefault();
    });
    return start();
  }

  window.PortfolioCloud = {
    init,
    exportSection,
    changed() {
      if (!work) return;
      edits++;
      work.dirty = true;
      work.updatedAt = Date.now();
      saver.mark();
      renderBar();
    },
    imageChanged: (id, blob) => work && saver.image(id, blob),
    // 시험 창구(PortfolioEditor.setState)가 내용을 통째로 바꿨을 때
    stateReplaced: (state) => work && (work.state = state),
  };
})();
