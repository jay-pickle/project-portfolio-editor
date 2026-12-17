// 로그인, 저장소 고르기, 초안 자동저장, GitHub 에 저장하는 화면.
// 로그인하고 저장소를 연 다음에만 편집 화면이 열립니다.
// app.js 보다 먼저 읽히고, app.js 가 준비를 마치면 init(api) 를 부릅니다.
(function () {
  'use strict';
  const LAST_KEY = 'portfolio-editor:last'; // 마지막으로 연 저장소 { id, login }. 탭마다 따로 기억하고, 새 탭은 마지막 것을 이어받습니다.
  const LOCK = 'portfolio-editor:repo:';
  const TEMPLATES = { software: 'https://github.com/jay-pickle/project-portfolio-software-template/generate', hardware: 'https://github.com/jay-pickle/project-portfolio-hardware-template/generate' };
  const SCHEMA = window.PORTFOLIO_SCHEMA;
  const Auth = window.PortfolioAuth;
  const Sync = window.PortfolioSync;
  const GH = window.GitHubApi;
  const Drafts = window.PortfolioDrafts;
  const Clean = window.PortfolioClean;
  const I18n = window.PortfolioI18n;
  const say = I18n.T; // say(한국어, 영어): 지금 고른 언어 쪽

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
  let redraw = null; // 편집하기 전의 화면을 지금 언어로 다시 그리는 함수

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
    if (e && e.status === 404) return say('저장소를 찾을 수 없습니다. 저장소가 지워졌거나, 앱이 이 저장소에 설치되어 있지 않습니다.', 'Repository not found. It was deleted, or the app is not installed on it.');
    if (e && e.status === 403) return say('GitHub 이 요청을 거절했습니다. 이 저장소에 쓸 권한이 있는지 확인하고, 잠시 뒤에 다시 해 주세요.', 'GitHub refused the request. Check that you can write to this repository, and try again in a moment.');
    if (e && e.status >= 500) return say('GitHub 에 문제가 있습니다. 잠시 뒤에 다시 해 주세요.', 'GitHub is having problems. Try again in a moment.');
    return (e && e.message) || say('알 수 없는 문제가 생겼습니다.', 'Something went wrong.');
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
        el('div', { class: 'modal-actions' }, (actions || [{ key: null, label: say('닫기', 'Close') }]).map((a) => el('button', { type: 'button', class: 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''), onclick: () => close(a.key) }, a.label)))
      );
      dlg.addEventListener('close', () => (dlg.remove(), resolve(result)));
      document.body.append(dlg);
      dlg.showModal();
    });
  }
  const fileList = (label, paths) => paths.length > 0 && el('details', { class: 'more' }, el('summary', {}, say(`${label} ${paths.length}개`, `${label} (${paths.length})`)), el('ul', { class: 'file-list' }, paths.map((p) => el('li', {}, p))));
  const images = (n) => n + (n === 1 ? ' image' : ' images'); // 영어 안내에 쓰는 그림 개수
  const outLink = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
  const when = (ms) => {
    const d = new Date(ms);
    const time = d.toLocaleTimeString(I18n.locale(), { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === new Date().toDateString()) return time;
    return say(d.getMonth() + 1 + '월 ' + d.getDate() + '일 ', d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ') + time;
  };

  // ---------- 편집하기 전의 화면 ----------
  function screen(title, ...nodes) {
    redraw = null;
    $('editor').hidden = true;
    $('type-switch').hidden = true;
    $('gate').hidden = false;
    $('gate').replaceChildren(el('h1', { tabindex: '-1' }, title), ...nodes.flat().filter(Boolean));
    renderBar();
    $('gate').querySelector('h1').focus();
  }
  const waitScreen = (text) => screen(text);
    // 언어를 바꾸면 다시 그릴 수 있게, 그리는 함수를 기억해 둡니다. 안내 글(text)은 그린 때의 언어 그대로입니다.
  const remember = (draw) => (draw(), (redraw = draw));
  const errorScreen = (text, retry) => remember(() => screen(say('열지 못했습니다', 'Could not open'), el('div', { class: 'notice' }, typeof text === 'function' ? text() : text), el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: retry }, say('다시 시도', 'Try again')), signedIn() && el('button', { type: 'button', class: 'btn', onclick: logoutFlow }, say('로그아웃', 'Sign out')))));

  // notice: 글자, 또는 지금 언어의 글자를 돌려주는 함수
  const loginScreen = (notice) => remember(() => drawLogin(typeof notice === 'function' ? notice() : notice));
  function drawLogin(notice) {
    const dev = Auth.mode() === 'dev';
    screen(
      say('GitHub 으로 로그인해 시작합니다', 'Sign in with GitHub to start'),
      notice && el('div', { class: 'notice' }, notice),
      el('p', {}, say('질문에 답하면 포트폴리오 파일을 만들어 내 GitHub 저장소에 올려 줍니다.', 'Answer the questions, and the editor makes your portfolio files and puts them in your GitHub repository.')),
      el(
        'ol',
        { class: 'steps' },
        el('li', {}, el('strong', {}, say('GitHub 으로 로그인합니다.', 'Sign in with GitHub.')), el('p', {}, say(['계정이 없으면 ', outLink('https://github.com/signup', 'GitHub 에서 먼저 만듭니다'), '.'], ['No account yet? ', outLink('https://github.com/signup', 'Create one on GitHub'), ' first.']))),
        el('li', {}, el('strong', {}, say('내 포트폴리오 저장소를 고릅니다.', 'Choose your portfolio repository.')), el('p', {}, say('저장소가 아직 없어도 다음 화면에서 만들 수 있습니다.', 'If you do not have one yet, you can create it on the next screen.'))),
        el('li', {}, el('strong', {}, say('질문에 답하고 「GitHub 에 저장」을 누릅니다.', 'Answer the questions and press "Save to GitHub".')), el('p', {}, say('쓴 내용은 이 컴퓨터와 내 저장소에만 저장됩니다. 이 사이트의 서버에는 남지 않습니다.', 'What you write is saved only on this computer and in your repository. Nothing is kept on this site\'s server.')))
      ),
      el(
        'div',
        { class: 'row' },
        dev
          ? el('button', { type: 'button', class: 'btn primary', onclick: async () => (await devToken()) && enter() }, say('개발용 토큰 넣기', 'Enter a development token'))
          : [el('button', { type: 'button', class: 'btn primary', onclick: () => Auth.login() }, say('GitHub 으로 로그인', 'Sign in with GitHub')), el('button', { type: 'button', class: 'btn', onclick: () => Auth.login({ pickAccount: true }) }, say('다른 계정으로 로그인', 'Sign in with another account'))]
      )
    );
  }

  // moving: 열 수 없게 된 저장소의 초안. 있으면, 고른 저장소로 그 초안을 옮깁니다.
  async function chooseScreen({ notice, moving } = {}) {
    const again = () => chooseScreen({ notice, moving });
    if (typeof notice === 'function') notice = notice();
    const list = repos.repos.filter((r) => r.canPush);
    const last = readLast();
    const stranded = moving ? [] : (await store.list().catch(() => [])).filter((d) => d.login === me.login && !list.some((r) => r.id === d.id));
    const install = Auth.installUrl();
    const steps = el(
      'ol',
      { class: 'steps' },
      el('li', {}, el('strong', {}, say('템플릿으로 저장소를 만듭니다.', 'Create a repository from a template.')), el('p', {}, say('이미 만들었으면 건너뜁니다. 새 탭이 열리면 이름을 쓰고 Create repository 를 누릅니다.', 'Skip this if you already have one. In the new tab, type a name and press Create repository.')), el('div', { class: 'row' }, Object.entries(TEMPLATES).map(([type, href]) => el('a', { class: 'btn', href, target: '_blank', rel: 'noopener noreferrer' }, type === 'software' ? say('소프트웨어 템플릿', 'Software template') : say('하드웨어 템플릿', 'Hardware template'))))),
      repos.viaApp &&
        install &&
        el('li', {}, el('strong', {}, say('그 저장소에 앱을 설치합니다.', 'Install the app on that repository.')), el('p', {}, say('처음에는 「All repositories」가 골라져 있습니다. 「Only select repositories」로 바꾸고, 포트폴리오 저장소 하나만 고릅니다.', '"All repositories" is selected at first. Change it to "Only select repositories" and pick just your portfolio repository.')), el('div', { class: 'row' }, el('a', { class: 'btn', href: install }, say('저장소에 앱 설치하기', 'Install the app')))),
      el('li', {}, el('strong', {}, say('목록을 다시 확인합니다.', 'Check the list again.')), el('p', {}, say('돌아와도 저장소가 보이지 않으면 누릅니다.', 'Press this if your repository does not show up when you come back.')), el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: () => enter({ choose: true }) }, say('다시 확인', 'Check again'))))
    );
    screen(
      moving ? say('초안을 옮길 저장소를 고릅니다', 'Choose where to move the draft') : say('포트폴리오 저장소를 고릅니다', 'Choose your portfolio repository'),
      notice && el('div', { class: 'notice' }, notice),
      wideNotice(),
      moving && el('p', {}, say([el('strong', {}, moving.repo), ' 에서 쓰던 초안을 고른 저장소로 옮깁니다. '], ['The draft from ', el('strong', {}, moving.repo), ' moves to the repository you choose. ']), el('button', { type: 'button', class: 'link-btn', onclick: () => chooseScreen() }, say('옮기지 않기', 'Do not move'))),
      list.length > 0 &&
        el(
          'ul',
          { class: 'repo-list' },
          list.map((r) =>
            el('li', {}, el('button', { type: 'button', onclick: () => (moving ? moveDraft(moving, r) : openRepo(r)) }, el('span', { class: 'repo-name' }, r.full), r.private && el('span', { class: 'to' }, say('비공개', 'Private')), last && last.id === r.id && last.login === me.login && el('span', { class: 'to' }, say('마지막으로 연 저장소', 'Last opened'))))
          )
        ),
      !list.length && el('p', {}, repos.viaApp ? say('아직 앱을 설치한 저장소가 없습니다. 아래 순서대로 한 번만 하면 됩니다.', 'The app is not installed on any repository yet. Follow these steps once.') : say('쓸 수 있는 저장소가 없습니다.', 'There is no repository you can use.')),
      stranded.map((d) =>
        el(
          'div',
          { class: 'cloud-box' },
          el('p', {}, say([el('strong', {}, d.repo), ' 을(를) 열 수 없지만, 이 컴퓨터에 초안이 남아 있습니다'], ['Cannot open ', el('strong', {}, d.repo), ', but a draft is still on this computer']), d.updatedAt ? ' (' + when(d.updatedAt) + ')' : '', '.'),
          el('div', { class: 'row' }, list.length > 0 && el('button', { type: 'button', class: 'btn', onclick: () => chooseScreen({ moving: d }) }, say('다른 저장소로 옮기기', 'Move to another repository')), el('button', { type: 'button', class: 'btn danger', onclick: () => dropDraft(d) }, say('초안 지우기', 'Delete draft')))
        )
      ),
      list.length ? el('details', { class: 'more' }, el('summary', {}, say('목록에 없는 저장소를 쓰려면', 'To use a repository that is not listed')), steps) : steps
    );
    redraw = again;
  }
  // 「All repositories」로 설치했으면, 포트폴리오 저장소만 고르도록 바꾸라고 알립니다.
  // 그대로 두면 로그인이 새어 나갔을 때 그 계정의 다른 저장소까지 고치거나 지울 수 있습니다.
  const wideNotice = () =>
    (repos.wide || []).map((w) =>
      el(
        'div',
        { class: 'notice' },
        el('p', {}, say([el('strong', {}, (w.account || '이 계정') + ' 의 모든 저장소'), '에 앱이 설치되어 있습니다. 에디터는 포트폴리오 저장소 하나만 있으면 됩니다.'], ['The app is installed on ', el('strong', {}, 'all repositories of ' + (w.account || 'this account')), '. The editor only needs your portfolio repository.'])),
        el('p', {}, say('설치 설정에서 「Only select repositories」를 고르고 포트폴리오 저장소만 남긴 뒤 Save 를 누릅니다. 돌아와서 「다시 확인」을 누릅니다.', 'In the installation settings, choose "Only select repositories", keep only your portfolio repository and press Save. Then come back and press "Check again".')),
        el('div', { class: 'row' }, w.url && el('a', { class: 'btn', href: w.url, target: '_blank', rel: 'noopener noreferrer' }, say('설치 설정 열기', 'Open installation settings')), el('button', { type: 'button', class: 'btn', onclick: () => enter({ choose: true }) }, say('다시 확인', 'Check again')))
      )
    );
  async function dropDraft(d) {
    const ok = await modal(say('초안을 지울까요?', 'Delete the draft?'), () => [el('p', {}, say([el('strong', {}, d.repo), ' 의 초안을 이 컴퓨터에서 지웁니다. 되돌릴 수 없습니다.'], ['The draft for ', el('strong', {}, d.repo), ' will be deleted from this computer. This cannot be undone.']))], [{ key: true, label: say('지우기', 'Delete'), danger: true }, { key: null, label: say('취소', 'Cancel') }]);
    if (ok) await store.remove(d.id).catch((e) => app.toast(explain(e)));
    chooseScreen();
  }
  const moveDraft = (from, repo) => during(() => doMove(from, repo));
  async function doMove(from, repo) {
    waitScreen(say('초안을 옮기는 중…', 'Moving the draft…'));
    const free = await takeLock(repo.id);
    if (!free) return chooseScreen({ moving: from, notice: repo.full + say(' 이(가) 다른 탭에서 열려 있습니다. 그 탭을 닫고 다시 고릅니다.', ' is open in another tab. Close that tab and choose again.') });
    try {
      const confirm = () => modal(say('이미 포트폴리오가 있는 저장소입니다', 'This repository already has a portfolio'), () => [el('p', {}, say([el('strong', {}, repo.full), ' 에 있는 포트폴리오와 초안 대신, 옮긴 초안으로 이어 씁니다. 다음에 저장하면 저장소의 내용도 바뀝니다.'], ['You will continue with the moved draft instead of the portfolio and draft for ', el('strong', {}, repo.full), '. The next save replaces what is in the repository.']))], [{ key: true, label: say('초안으로 바꾸기', 'Use the moved draft'), danger: true }, { key: null, label: say('취소', 'Cancel') }]);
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
    remember(() =>
      screen(
        say('다른 탭에서 열려 있습니다', 'Open in another tab'),
        el('p', {}, say([el('strong', {}, repo.full), ' 을(를) 이 브라우저의 다른 탭에서 고치고 있습니다. 두 곳에서 함께 고치면 내용이 섞이므로, 그 탭에서 이어 쓰거나 그 탭을 닫습니다.'], [el('strong', {}, repo.full), ' is being edited in another tab of this browser. Editing in two places mixes up the content, so continue in that tab or close it.'])),
        el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: () => openRepo(repo) }, say('다시 확인', 'Check again')), el('button', { type: 'button', class: 'btn', onclick: () => enter({ choose: true }) }, say('다른 저장소 고르기', 'Choose another repository')))
      )
    );
  function expired() {
    Auth.logout();
    me = null;
    loginScreen(() => say('로그인이 끝났습니다. 다시 로그인하면 이어서 쓸 수 있습니다.', 'Your sign-in has expired. Sign in again to continue.'));
  }

  // ---------- 시작 ----------
  async function start() {
    waitScreen(say('여는 중…', 'Opening…'));
    try {
      await store.ready();
    } catch (e) {
      return errorScreen(() => say('이 브라우저에는 글을 저장할 수 없습니다. 시크릿 창이면 일반 창에서 열고, 컴퓨터의 남은 공간도 확인해 주세요.', 'This browser cannot store your writing. If this is a private window, open the site in a normal window, and check the free space on your computer.'), start);
    }
    await Auth.init();
    if (Auth.mode() === 'none') return errorScreen(() => say('로그인 서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요. 쓰던 초안은 이 컴퓨터에 남아 있습니다.', 'Could not reach the sign-in server. Check your internet connection and try again. Your drafts are still on this computer.'), start);
    const back = await Auth.handleRedirect();
    if (!signedIn()) return loginScreen(back && (back.error || (back.installed && (() => say('이어서 로그인해 주세요.', 'Now sign in to continue.')))));
    const notice = back && (back.error || (back.requested ? () => say('조직 관리자에게 앱 설치를 요청했습니다. 승인되면 목록에 나옵니다.', 'You asked the organization admin to install the app. The repository appears in the list once it is approved.') : null));
    return enter({ choose: !!(back && (back.installed || back.error)), notice });
  }

  // 로그인한 뒤: 계정과 저장소 목록을 읽고, 마지막에 열었던 저장소를 엽니다.
  const enter = (opts) => during(() => doEnter(opts));
  async function doEnter({ choose, notice } = {}) {
    waitScreen(say('GitHub 에서 확인하는 중…', 'Checking GitHub…'));
    try {
      const user = await gh().user();
      me = { id: user.id, login: user.login };
      repos = await gh().repos();
    } catch (e) {
      return e.status === 401 ? expired() : errorScreen(() => explain(e), () => enter({ choose, notice }));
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
    waitScreen(say(repo.full + ' 여는 중…', 'Opening ' + repo.full + '…'));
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
      redraw = null;
      renderBar();
      app.render();
      // 공간이 모자랄 때 초안을 먼저 지우지 말아 달라고 브라우저에 부탁합니다. 거절될 수 있습니다.
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      if (save) setTimeout(saveFlow); // 여는 일을 마친 다음에
      else if (opened.broken) app.toast(say('GitHub 의 portfolio.json 을 읽을 수 없어, 이 컴퓨터의 초안으로 이어 씁니다.', 'Cannot read portfolio.json on GitHub, so you continue with the draft on this computer.'));
      else if (opened.lost) app.toast(say(`그림 ${opened.lost}장을 찾지 못했습니다. 다시 넣어 주세요.`, `${images(opened.lost)} could not be found. Please add ${opened.lost === 1 ? 'it' : 'them'} again.`));
      else if (opened.from === 'local' && work.dirty) app.toast(say('GitHub 에 저장하지 않은 내용이 있습니다. 이어서 씁니다.', 'You have changes not saved to GitHub. Continuing where you left off.'));
      else app.toast(opened.from === 'blank' ? say('아직 저장한 포트폴리오가 없는 저장소입니다. 새로 씁니다.', 'No portfolio has been saved in this repository yet. Starting fresh.') : say('이어서 씁니다.', 'Continuing where you left off.'));
    } catch (e) {
      await free();
      work = null;
      release = null;
      if (e.status === 401) return expired();
      return chooseScreen({ notice: () => say(repo.full + ' 을(를) 열지 못했습니다. ', 'Could not open ' + repo.full + '. ') + explain(e) });
    }
  }
  const askWhich = ({ draft, date }) =>
    modal(
      say('어느 쪽으로 이어 쓸까요?', 'Which one do you want to continue with?'),
      () => [
        el('p', {}, say('이 컴퓨터에 GitHub 에 저장하지 않은 초안이 있고, 그 사이에 GitHub 의 포트폴리오도 바뀌었습니다.', 'This computer has a draft that was not saved to GitHub, and the portfolio on GitHub has also changed since then.')),
        el('ul', {}, el('li', {}, say('이 컴퓨터의 초안: ', 'Draft on this computer: '), draft.updatedAt ? say(when(draft.updatedAt) + ' 에 고침', 'edited ' + when(draft.updatedAt)) : say('고친 시각을 모름', 'edit time unknown')), el('li', {}, 'GitHub: ', date ? say(when(Date.parse(date)) + ' 에 마지막 커밋', 'last commit ' + when(Date.parse(date))) : say('커밋 시각을 모름', 'commit time unknown'))),
        el('p', { class: 'hint' }, say('GitHub 의 내용을 고르면 이 컴퓨터의 초안은 사라집니다. 초안을 고르면 다음에 저장할 때 GitHub 의 내용을 덮어씁니다.', 'If you choose GitHub, the draft on this computer is lost. If you choose the draft, the next save replaces what is on GitHub.')),
      ],
      [
        { key: 'local', label: say('이 컴퓨터의 초안', 'Draft on this computer'), primary: true },
        { key: 'remote', label: say('GitHub 의 내용', 'Version on GitHub') },
        { key: null, label: say('취소', 'Cancel') },
      ]
    );

  // 연 저장소를 닫습니다. 이 컴퓨터에 쓰지 못한 변경이 있으면 닫지 않습니다.
  async function closeRepo(drop) {
    if (!work) return true;
    if (!drop && !(await saver.flush()) && work.dirty) {
      const sure = await modal(say('이 컴퓨터에 저장하지 못한 변경이 있습니다', 'Some changes could not be saved on this computer'), () => [el('p', {}, say('컴퓨터의 남은 공간이 부족할 수 있습니다. 취소하고 GitHub 에 먼저 저장하면 잃지 않습니다.', 'Your computer may be low on space. Cancel and save to GitHub first so you do not lose them.'))], [{ key: null, label: say('취소', 'Cancel'), primary: true }, { key: true, label: say('변경을 버리고 닫기', 'Discard changes and close'), danger: true }]);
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
  const localText = () => ({ saving: say('이 컴퓨터에 저장 중…', 'Saving on this computer…'), saved: say('이 컴퓨터에 저장됨', 'Saved on this computer'), error: say('이 컴퓨터에 저장하지 못함 · 바로 GitHub 에 저장해 주세요', 'Could not save on this computer · Save to GitHub now') })[local];
  function hubText() {
    if (busy) return busy;
    if (!signedIn()) return say('로그인이 끝남 · 저장할 때 다시 로그인합니다', 'Signed out · You will sign in again when you save');
    if (work.dirty) return say('GitHub 에 올리지 않은 변경 있음', 'Changes not yet on GitHub');
    if (work.savedAt) return say('GitHub 에 저장됨 · ', 'Saved to GitHub · ') + when(work.savedAt);
    return work.known['portfolio.json'] ? say('GitHub 과 같음', 'Same as GitHub') : say('아직 GitHub 에 저장하지 않음', 'Not saved to GitHub yet');
  }
  // 글자만 바뀔 때는 버튼을 다시 만들지 않습니다. 누르는 중인 버튼이 사라지면 클릭이 먹지 않습니다.
  function renderBar() {
    if (!app) return;
    const bar = $('cloud');
    const editing = !!work && !$('editor').hidden;
    // 언어 버튼은 여는 중이거나 저장하는 중에는 누를 수 없습니다. 그동안 보이는 글이 섞이지 않게 합니다.
    document.querySelectorAll('#lang-switch button').forEach((b) => ((b.disabled = working()), b.setAttribute('aria-pressed', String(b.dataset.lang === I18n.lang))));
    const shape = JSON.stringify([editing && work.repo, me && me.login, working(), I18n.lang]);
    if (bar.dataset.shape !== shape) {
      bar.dataset.shape = shape;
      const user = me && el('span', { class: 'cloud-user' }, '@' + me.login);
      const out = me && el('button', { type: 'button', class: 'btn', disabled: working(), onclick: logoutFlow }, say('로그아웃', 'Sign out'));
      const parts = editing
        ? [
            el('span', { class: 'cloud-status', id: 'local-status' }),
            el('span', { class: 'cloud-status', id: 'hub-status', role: 'status' }),
            user,
            el('button', { type: 'button', class: 'btn repo-chip', title: say('저장소 바꾸기', 'Change repository'), disabled: working(), onclick: switchRepo }, work.repo),
            el('button', { type: 'button', class: 'btn primary', disabled: working(), onclick: saveFlow }, say('GitHub 에 저장', 'Save to GitHub')),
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
      el('p', {}, say('연 저장소: ', 'Repository: '), outLink('https://github.com/' + work.repo, work.repo)),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: saveFlow }, say('GitHub 에 저장', 'Save to GitHub')), el('button', { type: 'button', class: 'btn', onclick: switchRepo }, say('저장소 바꾸기', 'Change repository')), el('button', { type: 'button', class: 'btn', onclick: discardFlow }, say('GitHub 의 내용으로 되돌리기', 'Revert to the version on GitHub'))),
      el('p', { class: 'hint' }, say('저장할 때마다 커밋 하나가 올라갑니다. 커밋에는 이메일 대신 GitHub 의 비공개용 주소가 남습니다.', 'Each save adds one commit. Commits show your private GitHub address, not your email.'))
    );

  // 이 컴퓨터에서 고친 것을 버리고, GitHub 에 마지막으로 저장한 내용을 다시 불러옵니다.
  async function discardFlow() {
    if (working() || !work) return false;
    if (!signedIn()) return app.toast(say('로그인이 끝났습니다. 「GitHub 에 저장」을 눌러 다시 로그인해 주세요.', 'Your sign-in has expired. Press "Save to GitHub" to sign in again.')), false;
    const repo = repos.repos.find((r) => r.id === work.id);
    const sure = await modal(say('이 컴퓨터의 초안을 버릴까요?', 'Discard the draft on this computer?'), () => [el('p', {}, say('GitHub 의 내용을 불러옵니다. GitHub 에 저장하지 않은 변경은 사라집니다. 저장한 포트폴리오가 없으면 빈 상태가 됩니다.', 'The version on GitHub is loaded. Changes not saved to GitHub are lost. If no portfolio was saved, the editor starts empty.'))], [{ key: true, label: say('버리고 불러오기', 'Discard and load'), danger: true }, { key: null, label: say('취소', 'Cancel') }]);
    if (sure && repo && work && (await closeRepo())) await openRepo(repo, { discard: true });
    return false;
  }

  // ---------- 로그인 · 로그아웃 ----------
  async function devToken() {
    let input;
    const ok = await modal(
      say('개발용 토큰 넣기', 'Enter a development token'),
      () => [
        el('p', {}, say('로그인 서버 없이 내 컴퓨터에서 시험할 때 씁니다. 시험용 저장소 하나에만 Contents 읽기·쓰기 권한을 준 fine-grained 토큰을 넣습니다.', 'For testing on your own computer without the sign-in server. Enter a fine-grained token with Contents read and write access to one test repository only.')),
        (input = el('input', { type: 'password', 'aria-label': say('토큰', 'Token'), autocomplete: 'off', placeholder: 'github_pat_…' })),
      ],
      [{ key: true, label: say('넣기', 'Use token'), primary: true }, { key: null, label: say('취소', 'Cancel') }]
    );
    if (!ok || !input.value.trim()) return false;
    Auth.setDevToken(input.value);
    return true;
  }

  // 쓰는 중에 로그인이 끝났을 때. 초안은 이 컴퓨터에 있으므로, 로그인하고 돌아오면 저장 창을 다시 엽니다.
  async function relogin() {
    Auth.logout();
    renderBar();
    const ok = await modal(say('다시 로그인해 주세요', 'Please sign in again'), () => [el('p', {}, say('로그인이 끝났습니다. 쓴 내용은 이 컴퓨터에 저장되어 있습니다. 다시 로그인하면 저장 창이 열립니다.', 'Your sign-in has expired. What you wrote is saved on this computer. After you sign in again, the save window opens.'))], [{ key: true, label: say('다시 로그인', 'Sign in again'), primary: true }, { key: null, label: say('나중에', 'Later') }]);
    if (!ok) return false;
    if (!(await saver.flush())) return app.toast(say('이 컴퓨터에 저장하지 못한 변경이 있어 화면을 옮길 수 없습니다. 잠시 뒤에 다시 해 주세요.', 'Some changes are not saved on this computer yet, so the page cannot move. Try again in a moment.')), false;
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
      say('로그아웃', 'Sign out'),
      () => [
        dirty && el('div', { class: 'notice' }, say('GitHub 에 저장하지 않은 변경이 있습니다.', 'You have changes not saved to GitHub.')),
        el('p', {}, say('초안은 이 컴퓨터에 남고, 다시 로그인하면 이어서 쓸 수 있습니다.', 'Your drafts stay on this computer, and you can continue after you sign in again.')),
        el('div', { class: 'sub check' }, (wipe = el('input', { id: 'wipe-drafts', type: 'checkbox' })), el('label', { for: 'wipe-drafts' }, say('이 컴퓨터에 있는 내 초안도 모두 지우기', 'Also delete all my drafts on this computer'))),
        el('p', { class: 'hint' }, say(['학원이나 가족과 함께 쓰는 컴퓨터라면 초안도 지우고, ', outLink('https://github.com/logout', 'github.com 에서도 로그아웃'), '합니다. GitHub 에 저장하지 않은 초안은 되돌릴 수 없습니다.'], ['On a computer you share at school or at home, delete your drafts too and ', outLink('https://github.com/logout', 'sign out of github.com'), ' as well. Drafts not saved to GitHub cannot be recovered.'])),
      ],
      [{ key: 'out', label: say('로그아웃', 'Sign out'), primary: !dirty }, dirty && { key: 'save', label: say('먼저 GitHub 에 저장', 'Save to GitHub first'), primary: true }, { key: null, label: say('취소', 'Cancel') }].filter(Boolean)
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
    loginScreen(left && (() => say('로그아웃했지만 이 컴퓨터의 초안을 지우지 못했습니다. 브라우저 설정에서 이 사이트의 데이터를 지워 주세요.', 'You are signed out, but the drafts on this computer could not be deleted. Clear this site\'s data in your browser settings.')));
    if (!left) app.toast(drop ? say('로그아웃했습니다. 이 컴퓨터의 초안도 지웠습니다.', 'Signed out. The drafts on this computer were deleted too.') : say('로그아웃했습니다.', 'Signed out.'));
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
    loginScreen(() => say('다른 탭에서 로그아웃했습니다.', 'You signed out in another tab.'));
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
      app.toast(explain(e) + say(' 쓴 내용은 이 컴퓨터에 남아 있습니다.', ' What you wrote is still on this computer.'));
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
    setBusy(say('바뀐 내용을 확인하는 중…', 'Checking what changed…'));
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
      app.toast(lost ? say(`그림 ${lost}장을 찾지 못해 올리지 못했습니다. 그림을 다시 넣어 주세요.`, `${images(lost)} could not be found, so nothing was uploaded. Please add ${lost === 1 ? 'it' : 'them'} again.`) : say('저장소와 같은 내용입니다. 올릴 것이 없습니다.', 'Same as the repository. Nothing to upload.'));
      return true;
    }
    setBusy(null);

    // 기본 커밋 메시지는 화면 언어를 따릅니다. 학생이 고쳐 쓸 수 있습니다.
    const fallback = prep.first ? say('docs: 포트폴리오 작성', 'docs: write portfolio') : say('docs: 포트폴리오 수정', 'docs: update portfolio');
    const conflict = prep.conflicts.length > 0;
    const replaces = conflict || prep.overwrites.length > 0;
    const canReload = prep.conflicts.includes('portfolio.json') && !!prep.snap.tree['portfolio.json'];
    let message;
    let tidy;
    const answer = await modal(
      say('GitHub 에 저장', 'Save to GitHub'),
      () => [
        el('p', {}, say([el('strong', {}, target.repo), ' 저장소의 ', el('code', {}, target.branch), ' 브랜치에 커밋 하나를 올립니다.'], ['Adds one commit to the ', el('code', {}, target.branch), ' branch of ', el('strong', {}, target.repo), '.'])),
        conflict && el('div', { class: 'notice' }, say('마지막으로 불러온 뒤에 GitHub 에서 바뀐 파일이 있습니다: ', 'Some files changed on GitHub since you last loaded them: ') + prep.conflicts.join(', ') + say('. 저장하면 이 에디터의 내용으로 덮어씁니다.', '. Saving replaces them with what is in this editor.')),
        prep.overwrites.length > 0 && el('div', { class: 'notice' }, say('이 에디터로 만들지 않은 파일을 덮어씁니다: ', 'This replaces files that were not made with this editor: ') + prep.overwrites.join(', ') + say('. 남겨 둘 내용이 있으면 취소하고 에디터에 옮겨 적습니다.', '. If you want to keep anything in them, cancel and copy it into the editor.')),
        !String(state.name || '').trim() && el('div', { class: 'notice' }, say('프로젝트 이름이 비어 있습니다.', 'The project name is empty.')),
        lost > 0 && el('div', { class: 'notice' }, say(`그림 ${lost}장을 이 컴퓨터와 저장소에서 찾지 못해 올리지 못합니다. 취소하고 그림을 다시 넣거나 지워 주세요.`, `${images(lost)} could not be found on this computer or in the repository, so ${lost === 1 ? 'it' : 'they'} cannot be uploaded. Cancel, then add ${lost === 1 ? 'it' : 'them'} again or remove ${lost === 1 ? 'it' : 'them'}.`)),
        el('label', { for: 'commit-msg', class: 'label' }, say('커밋 메시지', 'Commit message')),
        el('p', { class: 'hint' }, say('이번에 무엇을 했는지 한 줄로 씁니다. 예: docs: 3주차 기록 추가', 'One line about what you did this time. e.g. docs: add week 3 log')),
        (message = el('input', { id: 'commit-msg', type: 'text', value: fallback, maxlength: '120' })),
        fileList(say('새 파일', 'New files'), s.added),
        fileList(say('바뀌는 파일', 'Changed files'), s.changed),
        fileList(say('지우는 파일', 'Deleted files'), s.deleted),
        prep.leftovers.length > 0 && el('div', { class: 'sub check' }, (tidy = el('input', { id: 'clean-template', type: 'checkbox', checked: true })), el('label', { for: 'clean-template' }, say(`템플릿에 들어 있던 자리 표시 파일 ${prep.leftovers.length}개도 지웁니다`, `Also delete ${prep.leftovers.length} placeholder file${prep.leftovers.length === 1 ? '' : 's'} from the template`))),
        fileList(say('자리 표시 파일', 'Placeholder files'), prep.leftovers),
      ],
      [{ key: 'save', label: replaces ? say('덮어쓰고 저장', 'Replace and save') : say('저장', 'Save'), primary: true }, canReload && { key: 'reload', label: say('GitHub 의 내용으로 바꾸기', 'Use the version on GitHub') }, { key: null, label: say('취소', 'Cancel') }].filter(Boolean)
    );
    if (work !== target) return false;
    if (answer === 'reload') return discardFlow();
    if (answer !== 'save') return false;

    setBusy(say('올리는 중…', 'Uploading…'));
    try {
      const done = await Sync.commit(gh(), prep, {
        message: message.value.trim() || fallback,
        removeLeftovers: !!(tidy && tidy.checked),
        author: GH.authorOf(me),
        onProgress: (n, total) => setBusy(say('올리는 중… ', 'Uploading… ') + `${n}/${total}`),
      });
      settle(done.known, Date.now());
      setBusy(null);
      app.toast(done.unchanged ? say('저장소와 같은 내용입니다. 올릴 것이 없습니다.', 'Same as the repository. Nothing to upload.') : say('저장했습니다. 저장소에 커밋이 올라갔습니다.', 'Saved. A commit was added to your repository.'));
      return true;
    } catch (e) {
      if (!(e instanceof Sync.ConflictError)) return fail(e);
      setBusy(null);
      app.toast(say('확인하는 사이에 저장소가 바뀌었습니다. 다시 저장해 주세요.', 'The repository changed while checking. Please save again.'));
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

  // 언어를 바꿨을 때: 위쪽 막대와, 편집하기 전의 화면을 다시 그립니다. 편집 화면은 app.js 가 다시 그립니다.
  function relang() {
    renderBar();
    const again = redraw;
    if (!again || $('gate').hidden) return;
    again();
    if (!redraw) redraw = again; // 그리면서 screen() 이 비운 것을 되돌려, 다음에 바꿀 때도 다시 그립니다
  }

  window.PortfolioCloud = {
    init,
    exportSection,
    relang,
    working: () => working() || saving,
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
