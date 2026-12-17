// GitHub 로그인. 토큰은 이 탭의 sessionStorage 에만 둡니다. 탭을 닫으면 다시 로그인해야 하고, 길어도 8시간이면 끝납니다.
(function () {
  'use strict';
  const TOKEN_KEY = 'portfolio-editor:token';
  const PENDING_KEY = 'portfolio-editor:oauth';
  const AFTER_KEY = 'portfolio-editor:after'; // 로그인하고 돌아와서 저장 창을 열 저장소의 번호
  let config = null; // { clientId, appSlug } — 서버 함수가 있을 때만
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const say = window.PortfolioI18n.T;

  const b64url = (bytes) => btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));
  const read = (key) => {
    try {
      return JSON.parse(sessionStorage.getItem(key) || 'null');
    } catch (e) {
      return null;
    }
  };

  async function init() {
    try {
      const res = await fetch('/api/auth', { headers: { Accept: 'application/json' } });
      const data = res.ok ? await res.json() : null;
      if (data && data.clientId) config = { clientId: data.clientId, appSlug: data.appSlug || '' };
    } catch (e) {
      /* 로그인 서버에 닿지 않으면 mode() 가 none 입니다 */
    }
    return mode();
  }

  // 'server': 로그인 가능, 'dev': 내 컴퓨터에서 토큰을 붙여 넣어 시험, 'none': 로그인 서버를 쓸 수 없음
  const mode = () => (config ? 'server' : local ? 'dev' : 'none');

  function token() {
    const t = read(TOKEN_KEY);
    if (!t || !t.token) return null;
    if (t.expiresAt && Date.now() > t.expiresAt - 60000) {
      sessionStorage.removeItem(TOKEN_KEY);
      return null;
    }
    return t.token;
  }
  const store = (value, expiresIn) => sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: value, expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : null }));
  const logout = () => (sessionStorage.removeItem(TOKEN_KEY), sessionStorage.removeItem(PENDING_KEY));
  const redirectUri = () => location.origin + '/';

  // saveTo: 돌아와서 저장 창을 열 저장소의 번호, pickAccount: GitHub 의 계정 고르기 화면을 띄울지
  async function login({ saveTo, pickAccount } = {}) {
    const state = random(16);
    const verifier = random(32);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ state, verifier }));
    const q = new URLSearchParams({ client_id: config.clientId, redirect_uri: redirectUri(), state, code_challenge: b64url(digest), code_challenge_method: 'S256' });
    if (pickAccount) q.set('prompt', 'select_account');
    saveTo ? sessionStorage.setItem(AFTER_KEY, saveTo) : sessionStorage.removeItem(AFTER_KEY);
    location.assign('https://github.com/login/oauth/authorize?' + q);
  }

  // GitHub 에서 돌아온 주소(?code=…&state=…)를 처리합니다.
  // 돌려주는 값: null(돌아온 것이 아님) · { ok } · { installed, requested }(앱 설치 화면에서 돌아옴) · { error }
  async function handleRedirect() {
    const q = new URLSearchParams(location.search);
    if (!['code', 'error', 'setup_action', 'installation_id'].some((k) => q.has(k))) return null;
    history.replaceState(null, '', location.pathname);
    const pending = read(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    if (q.has('error')) return { error: q.get('error') === 'access_denied' ? say('로그인을 취소했습니다.', 'You cancelled the sign-in.') : say('로그인하지 못했습니다.', 'Could not sign in.') };
    const code = q.get('code');
    // 우리가 시작한 로그인의 응답일 때만 코드를 씁니다.
    if (code && pending && pending.state && pending.state === q.get('state')) {
      try {
        const res = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, codeVerifier: pending.verifier, redirectUri: redirectUri() }) });
        const data = await res.json();
        if (!res.ok || !data.token) return { error: say('로그인하지 못했습니다. 다시 시도해 주세요.', 'Could not sign in. Please try again.') };
        store(data.token, data.expiresIn);
        return { ok: true };
      } catch (e) {
        return { error: say('로그인하지 못했습니다. 인터넷 연결을 확인해 주세요.', 'Could not sign in. Check your internet connection.') };
      }
    }
    // 앱 설치 화면에서 돌아온 경우: 이미 로그인되어 있으면 저장소 목록만 다시 읽으면 됩니다.
    // 조직 저장소는 관리자가 승인해야 설치됩니다(setup_action=request).
    if (q.has('setup_action') || q.has('installation_id')) return { installed: true, requested: q.get('setup_action') === 'request' };
    return { error: say('로그인을 마치지 못했습니다. 다시 로그인해 주세요.', 'Sign-in did not finish. Please sign in again.') };
  }

  window.PortfolioAuth = {
    init,
    mode,
    token,
    login,
    logout,
    handleRedirect,
    // 로그인하기 전에 저장하려던 저장소의 번호를 한 번만 꺼냅니다.
    takeSaveTo: () => {
      const v = sessionStorage.getItem(AFTER_KEY);
      sessionStorage.removeItem(AFTER_KEY);
      return v;
    },
    setDevToken: (value) => store(String(value).trim(), null),
    installUrl: () => (config && config.appSlug ? 'https://github.com/apps/' + config.appSlug + '/installations/new' : null),
  };
})();
