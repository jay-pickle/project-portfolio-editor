// GitHub 연동 화면: 로그인, 저장소 고르기, 불러오기, 저장.
// app.js 보다 먼저 읽히고, app.js 가 준비를 마치면 init(api) 를 부릅니다.
(function () {
  'use strict';
  const LINK_KEY = 'portfolio-editor:link';
  const TEMPLATES = { 소프트웨어: 'https://github.com/Pickle-Inc/project-portfolio-software-template/generate', 하드웨어: 'https://github.com/Pickle-Inc/project-portfolio-hardware-template/generate' };
  const Auth = window.PortfolioAuth;
  const Sync = window.PortfolioSync;
  const GH = window.GitHubApi;

  let app = null; // app.js 가 넘겨 준 창구
  let el = null;
  let ready = false;
  let busy = null; // 진행 중이면 화면에 보일 글
  let login = null; // 로그인한 GitHub 아이디
  let edits = 0; // 고칠 때마다 늘어납니다. 저장하는 사이에 고쳤는지 알아냅니다.
  // 연결한 저장소: { repo, branch, known: { 경로: sha }, dirty, savedAt, login }
  let link = (() => {
    try {
      const v = JSON.parse(localStorage.getItem(LINK_KEY) || 'null');
      return v && typeof v.repo === 'string' && typeof v.branch === 'string' ? v : null;
    } catch (e) {
      return null;
    }
  })();
  const writeLink = () => {
    try {
      link ? localStorage.setItem(LINK_KEY, JSON.stringify(link)) : localStorage.removeItem(LINK_KEY);
    } catch (e) {
      /* 저장 공간이 없으면 다음에 저장소를 다시 고릅니다 */
    }
  };
  const gh = () => GH.create({ token: Auth.token() });
  const available = () => ready && Auth.mode() !== 'none';
  const signedIn = () => !!Auth.token();
  const setBusy = (text) => ((busy = text), renderBar());

  function fail(e) {
    if (e && e.status === 401) {
      Auth.logout();
      login = null;
      refresh();
      return app.toast('로그인이 끝났습니다. 다시 로그인해 주세요. 쓴 내용은 이 브라우저에 남아 있습니다.');
    }
    if (e && e.status === 404) return app.toast('저장소를 찾을 수 없습니다. 앱이 이 저장소에 설치되어 있는지 확인해 주세요.');
    if (e && e.status === 403) return app.toast('GitHub 이 요청을 거절했습니다. 이 저장소에 쓸 권한이 있는지 확인해 주세요.');
    app.toast((e && e.message) || '알 수 없는 문제가 생겼습니다.');
  }
  const refresh = () => (renderBar(), app.render());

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
        el('div', { class: 'modal-actions' }, (actions || [{ key: null, label: '닫기' }]).map((a) => el('button', { type: 'button', class: 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''), onclick: () => close(typeof a.key === 'function' ? a.key() : a.key) }, a.label)))
      );
      dlg.addEventListener('close', () => (dlg.remove(), resolve(result)));
      document.body.append(dlg);
      dlg.showModal();
    });
  }
  const fileList = (label, paths) => paths.length > 0 && el('details', { class: 'more' }, el('summary', {}, `${label} ${paths.length}개`), el('ul', { class: 'file-list' }, paths.map((p) => el('li', {}, p))));

  // ---------- 위쪽 막대 ----------
  function statusText() {
    if (busy) return busy;
    if (!link) return '';
    if (!signedIn()) return '로그인하면 이어서 저장할 수 있습니다';
    if (link.dirty) return '저장하지 않은 변경이 있습니다';
    if (link.savedAt) return '저장됨 ' + new Date(link.savedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    return '저장소와 같습니다';
  }
  const loginButton = () =>
    Auth.mode() === 'server'
      ? el('button', { type: 'button', class: 'btn primary', onclick: () => Auth.login() }, 'GitHub 으로 로그인')
      : el('button', { type: 'button', class: 'btn', onclick: devToken }, '개발용 토큰 넣기');
  const saveButton = () => el('button', { type: 'button', class: 'btn primary', disabled: !!busy, onclick: saveFlow }, 'GitHub 에 저장');
  const chooseButton = (primary) => el('button', { type: 'button', class: 'btn' + (primary ? ' primary' : ''), disabled: !!busy, onclick: openChooser }, '저장소 고르기');

  function renderBar() {
    const bar = document.getElementById('cloud');
    if (!bar || !app) return;
    bar.replaceChildren();
    if (!available()) return;
    const zip = document.getElementById('zip-btn');
    if (zip) zip.classList.remove('primary');
    const status = el('span', { class: 'cloud-status' + (link && link.dirty && !busy ? ' dirty' : ''), role: 'status' }, statusText());
    if (!signedIn()) return bar.append(link ? status : '', loginButton());
    if (!link) return bar.append(status, chooseButton(true), el('button', { type: 'button', class: 'btn', onclick: logoutFlow }, '로그아웃'));
    bar.append(
      status,
      el('button', { type: 'button', class: 'btn repo-chip', title: '저장소 바꾸기', disabled: !!busy, onclick: openChooser }, link.repo),
      saveButton(),
      el('button', { type: 'button', class: 'btn', disabled: !!busy, onclick: logoutFlow }, '로그아웃')
    );
  }

  // 「저장하기」 화면에 들어가는 부분
  function exportSection() {
    if (!signedIn()) return el('div', { class: 'cloud-box' }, el('p', {}, 'GitHub 으로 로그인하면 내 저장소에 바로 저장할 수 있습니다.'), el('div', { class: 'row' }, loginButton()));
    if (!link) return el('div', { class: 'cloud-box' }, el('p', {}, '포트폴리오를 올릴 저장소를 고릅니다.'), el('div', { class: 'row' }, chooseButton(true)));
    return el(
      'div',
      { class: 'cloud-box' },
      el('p', {}, '연결된 저장소: ', el('a', { href: 'https://github.com/' + link.repo, target: '_blank', rel: 'noopener noreferrer' }, link.repo), ' · ', statusText()),
      el('div', { class: 'row' }, saveButton(), chooseButton(false)),
      el('p', { class: 'hint' }, '저장할 때마다 커밋 하나가 올라갑니다. 저장하기 전까지 쓴 내용은 이 브라우저에만 있습니다.')
    );
  }

  // ---------- 로그인 · 로그아웃 ----------
  async function devToken() {
    let input;
    const ok = await modal(
      '개발용 토큰 넣기',
      () => [
        el('p', {}, '로그인 서버 없이 내 컴퓨터에서 시험할 때 씁니다. 시험용 저장소 하나에만 Contents 읽기·쓰기 권한을 준 fine-grained 토큰을 넣습니다.'),
        (input = el('input', { type: 'password', 'aria-label': '토큰', autocomplete: 'off', placeholder: 'github_pat_…' })),
        el('p', { class: 'hint' }, '토큰은 이 탭에만 두고, 탭을 닫으면 사라집니다.'),
      ],
      [{ key: true, label: '넣기', primary: true }, { key: null, label: '취소' }]
    );
    if (!ok || !input.value.trim()) return;
    Auth.setDevToken(input.value);
    refresh();
    resume(null);
  }

  async function logoutFlow() {
    if (link && link.dirty) {
      const a = await modal('저장하지 않은 내용이 있습니다', () => [el('p', {}, '로그아웃하면 이 브라우저에 남은 내용을 지웁니다. 저장하지 않은 내용은 사라집니다.')], [
        { key: 'save', label: 'GitHub 에 저장', primary: true },
        { key: 'drop', label: '저장하지 않고 로그아웃', danger: true },
        { key: null, label: '취소' },
      ]);
      if (a === 'save') return saveFlow();
      if (a !== 'drop') return;
    }
    const linked = !!link;
    Auth.logout();
    login = null;
    link = null;
    writeLink();
    if (linked) await app.clearAll();
    refresh();
    app.toast(linked ? '로그아웃했습니다. 이 브라우저에 남은 내용도 지웠습니다.' : '로그아웃했습니다.');
  }

  // 로그인한 뒤(또는 로그인한 채로 화면을 다시 열었을 때) 이어 가기
  async function resume(back) {
    if (!signedIn()) return;
    setBusy('GitHub 에서 확인하는 중…');
    try {
      login = (await gh().user()).login;
      if (link && link.login && link.login !== login) {
        // 다른 사람이 쓰다 남긴 내용입니다.
        link = null;
        writeLink();
        await app.clearAll();
      }
      if (link && !(back && back.returned)) {
        const snap = await gh().snapshot(link.repo, link.branch);
        const remote = snap.tree['portfolio.json'] || null;
        if (remote !== (link.known['portfolio.json'] || null) && !link.dirty && remote) {
          setBusy(null);
          return await linkRepo(link.repo);
        }
        link.login = login;
        writeLink();
      }
    } catch (e) {
      setBusy(null);
      if (e.status === 404 && link) {
        link = null;
        writeLink();
        app.toast('연결했던 저장소를 열 수 없습니다. 저장소를 다시 골라 주세요.');
        return openChooser();
      }
      return fail(e);
    }
    setBusy(null);
    app.render();
    if (!link || (back && back.returned)) openChooser();
  }

  // ---------- 저장소 고르기 ----------
  async function openChooser() {
    if (!signedIn()) return;
    setBusy('저장소 목록을 읽는 중…');
    let data;
    try {
      data = await gh().repos();
    } catch (e) {
      setBusy(null);
      return fail(e);
    }
    setBusy(null);
    const list = data.repos.filter((r) => r.canPush);
    const install = Auth.installUrl();
    let manual;
    const picked = await modal('저장소 고르기', (close) => [
      list.length
        ? el(
            'ul',
            { class: 'repo-list' },
            list.map((r) => el('li', {}, el('button', { type: 'button', onclick: () => close(r.full) }, el('span', { class: 'repo-name' }, r.full), r.private && el('span', { class: 'to' }, '비공개'), link && link.repo === r.full && el('span', { class: 'to' }, '지금 연결됨'))))
          )
        : el('p', {}, data.viaApp ? '아직 앱을 설치한 저장소가 없습니다. 아래에서 포트폴리오 저장소에 앱을 설치합니다.' : '쓸 수 있는 저장소가 없습니다.'),
      data.viaApp &&
        install &&
        el(
          'div',
          { class: 'cloud-box' },
          el('p', { class: 'hint' }, list.length ? '목록에 없는 저장소는 앱을 그 저장소에 설치하면 나옵니다.' : '설치 화면에서 「Only select repositories」를 고르고 포트폴리오 저장소 하나만 선택합니다.'),
          el('a', { class: 'btn', href: install }, '저장소에 앱 설치하기')
        ),
      !data.viaApp &&
        el(
          'div',
          { class: 'cloud-box' },
          el('label', { for: 'manual-repo', class: 'hint' }, '목록에 없으면 직접 적습니다 (아이디/저장소)'),
          el('div', { class: 'row' }, (manual = el('input', { id: 'manual-repo', type: 'text', placeholder: 'my-id/my-project' })), el('button', { type: 'button', class: 'btn', onclick: () => /^[\w.-]+\/[\w.-]+$/.test(manual.value.trim()) && close(manual.value.trim()) }, '열기'))
        ),
      el(
        'p',
        { class: 'hint' },
        '아직 저장소가 없으면 템플릿으로 먼저 만듭니다: ',
        Object.entries(TEMPLATES).flatMap(([name, href], i) => [i ? ' · ' : '', el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, name + ' 템플릿')])
      ),
    ]);
    if (picked) await linkRepo(picked);
  }

  async function linkRepo(full) {
    setBusy('저장소를 읽는 중…');
    try {
      const repo = await gh().repo(full);
      if (!repo.canPush) return app.toast('이 저장소에 쓸 권한이 없습니다.');
      const loaded = await Sync.load(gh(), full, repo.branch);
      // 이 브라우저의 내용이 지켜야 할 것인지: 로그인 전에 쓴 초안이거나, 아직 저장하지 않은 변경
      const other = !!link && link.repo !== full;
      const localWork = app.hasAny() && (!link || link.dirty);
      let useRemote = !!loaded.state;
      let startBlank = false;
      if (!loaded.state && other && app.hasAny()) {
        // 다른 저장소의 포트폴리오가 열려 있습니다. 그대로 두면 다음 저장 때 이 저장소에 올라갑니다.
        if (!link.dirty) startBlank = true;
        else {
          const a = await modal(
            '다른 저장소에서 쓰던 내용이 있습니다',
            () => [el('p', {}, el('strong', {}, link.repo), ' 에 저장하지 않은 내용이 이 브라우저에 남아 있습니다. ', el('strong', {}, full), ' 에는 아직 저장한 포트폴리오가 없습니다.')],
            [
              { key: 'blank', label: '빈 상태로 시작', primary: true },
              { key: 'carry', label: '쓰던 내용을 이 저장소로 가져오기' },
              { key: null, label: '취소' },
            ]
          );
          if (!a) return;
          startBlank = a === 'blank';
        }
      }
      if (loaded.state && localWork) {
        const a = await modal(
          '저장소에 저장된 포트폴리오가 있습니다',
          () => [
            el('p', {}, '이 브라우저에도 쓰던 내용이 있습니다. 어느 쪽으로 이어서 쓸지 고릅니다.'),
            el('p', { class: 'hint' }, '「저장소 내용 불러오기」를 고르면 이 브라우저에서 쓰던 내용은 사라집니다. 「지금 쓰던 내용 유지」를 고르면 다음에 저장할 때 저장소의 내용을 덮어씁니다.'),
          ],
          [
            { key: 'remote', label: '저장소 내용 불러오기', primary: true },
            { key: 'local', label: '지금 쓰던 내용 유지' },
            { key: null, label: '취소' },
          ]
        );
        if (!a) return;
        useRemote = a === 'remote';
      }
      if (useRemote) await app.applyState(loaded.state, loaded.images);
      else if (startBlank) await app.clearAll();
      link = { repo: full, branch: repo.branch, known: loaded.known, dirty: !useRemote && app.hasAny(), savedAt: null, login };
      writeLink();
      if (useRemote) app.toast(loaded.lost ? `저장소에서 불러왔습니다. 그림 ${loaded.lost}장은 저장소에 없어 다시 넣어야 합니다.` : '저장소에서 불러왔습니다.');
      else if (!loaded.state) app.toast('연결했습니다. 이 저장소에는 아직 저장한 포트폴리오가 없습니다.');
      else app.toast('연결했습니다.');
    } catch (e) {
      fail(e);
    } finally {
      busy = null;
      refresh();
    }
  }

  // ---------- 저장 ----------
  async function saveFlow() {
    if (busy || !link) return;
    if (!signedIn()) return fail({ status: 401 });
    const state = app.getState();
    const startedAt = edits;
    setBusy('바뀐 내용을 확인하는 중…');
    let prep;
    try {
      prep = await Sync.prepare(gh(), { full: link.repo, branch: link.branch, state, getImage: app.imageBytes, known: link.known });
    } catch (e) {
      setBusy(null);
      return fail(e);
    }
    setBusy(null);
    const s = prep.summary;
    if (!s.added.length && !s.changed.length && !s.deleted.length && !prep.leftovers.length) {
      link.known = Sync.inArea(prep.snap.tree);
      link.dirty = edits !== startedAt;
      writeLink();
      refresh();
      return app.toast('저장소와 같은 내용입니다. 올릴 것이 없습니다.');
    }

    const fallback = prep.first ? 'docs: 포트폴리오 작성' : 'docs: 포트폴리오 수정';
    let message;
    let clean;
    const conflict = prep.conflicts.length > 0;
    const answer = await modal(
      'GitHub 에 저장',
      () => [
        el('p', {}, el('strong', {}, link.repo), ' 저장소의 ', el('code', {}, link.branch), ' 브랜치에 커밋 하나를 올립니다.'),
        conflict && el('div', { class: 'notice' }, '마지막으로 불러온 뒤에 GitHub 에서 바뀐 파일이 있습니다: ' + prep.conflicts.join(', ') + '. 저장하면 이 에디터의 내용으로 덮어씁니다.'),
        !String(state.name || '').trim() && el('div', { class: 'notice' }, '프로젝트 이름이 비어 있습니다.'),
        prep.built.missing.length > 0 && el('div', { class: 'notice' }, `그림 ${prep.built.missing.length}장을 이 브라우저에서 찾지 못해 올리지 못합니다. 그림을 다시 넣어 주세요.`),
        el('label', { for: 'commit-msg', class: 'label' }, '커밋 메시지'),
        el('p', { class: 'hint' }, '이번에 무엇을 했는지 한 줄로 씁니다. 예: docs: 3주차 기록 추가'),
        (message = el('input', { id: 'commit-msg', type: 'text', value: fallback, maxlength: '120' })),
        fileList('새 파일', s.added),
        fileList('바뀌는 파일', s.changed),
        fileList('지우는 파일', s.deleted),
        prep.leftovers.length > 0 &&
          el('div', { class: 'sub check' }, (clean = el('input', { id: 'clean-template', type: 'checkbox', checked: true })), el('label', { for: 'clean-template' }, `템플릿에 들어 있던 자리 표시 파일 ${prep.leftovers.length}개도 지웁니다`)),
        fileList('자리 표시 파일', prep.leftovers),
      ],
      conflict
        ? [
            { key: 'save', label: '덮어쓰고 저장', primary: true },
            { key: 'reload', label: '저장소 내용 불러오기' },
            { key: null, label: '취소' },
          ]
        : [
            { key: 'save', label: '저장', primary: true },
            { key: null, label: '취소' },
          ]
    );
    if (answer === 'reload') {
      link.dirty = false;
      return linkRepo(link.repo);
    }
    if (answer !== 'save') return;

    setBusy('올리는 중…');
    try {
      const done = await Sync.commit(gh(), prep, {
        message: message.value.trim() || fallback,
        removeLeftovers: !!(clean && clean.checked),
        onProgress: (n, total) => setBusy(`올리는 중… ${n}/${total}`),
      });
      link.known = done.known;
      link.dirty = edits !== startedAt;
      link.savedAt = Date.now();
      writeLink();
      app.toast(done.unchanged ? '저장소와 같은 내용입니다. 올릴 것이 없습니다.' : '저장했습니다. 저장소에 커밋이 올라갔습니다.');
    } catch (e) {
      if (e instanceof Sync.ConflictError) app.toast('확인하는 사이에 저장소가 바뀌었습니다. 다시 저장해 주세요.');
      else fail(e);
    } finally {
      busy = null;
      refresh();
    }
  }

  // ---------- app.js 와 주고받는 것 ----------
  async function init(api) {
    app = api;
    el = api.el;
    app.onChange(() => {
      edits++;
      if (link && !link.dirty) {
        link.dirty = true;
        writeLink();
        renderBar();
      }
    });
    await Auth.init();
    ready = true;
    const back = await Auth.handleRedirect();
    refresh();
    if (back && back.error) app.toast(back.error);
    if (back && back.needLogin) app.toast('앱을 설치했습니다. 이어서 「GitHub 으로 로그인」을 눌러 주세요.');
    await resume(back);
  }

  window.PortfolioCloud = {
    init,
    available,
    exportSection,
    // ZIP 을 불러와 내용이 통째로 바뀌었을 때
    contentReplaced: () => {
      edits++;
      if (link) ((link.dirty = true), writeLink(), renderBar());
    },
    // 「새로 시작」: 로그인과 연결도 함께 지웁니다.
    forget: () => {
      if (Auth) Auth.logout();
      login = null;
      link = null;
      writeLink();
      renderBar();
    },
  };
})();
