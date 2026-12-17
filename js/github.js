// GitHub API 를 부르는 얇은 층입니다. 브라우저와 node 양쪽에서 쓸 수 있습니다.
// create({ token, fetch }) 로 만들고, fetch 를 바꿔 넣어 시험합니다.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GitHubApi = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const API = 'https://api.github.com';
  // 사람에게 보일 글자를 고른 언어로 (js/i18n.js). 불러오지 않았으면(node 시험) 한국어.
  const say = (ko, en) => (globalThis.PortfolioI18n ? globalThis.PortfolioI18n.T(ko, en) : ko);

  class GitHubError extends Error {
    constructor(status, message, data) {
      super(message);
      this.name = 'GitHubError';
      this.status = status; // 0 은 연결 실패
      this.data = data || null;
    }
  }

  function base64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  // 한 번에 n 개씩만 동시에 실행합니다.
  async function pool(list, n, fn) {
    const out = new Array(list.length);
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const i = next++;
        out[i] = await fn(list[i], i);
      }
    };
    await Promise.all(Array.from({ length: Math.min(n, list.length) }, worker));
    return out;
  }

  function create(opts) {
    const token = opts.token;
    const doFetch = opts.fetch || ((...a) => fetch(...a));

    async function call(method, path, body, raw) {
      let res;
      try {
        res = await doFetch(API + path, {
          method,
          // GitHub 은 응답을 60초 동안 캐시해도 된다고 알려 줍니다. 그대로 두면 방금 올린 커밋이 보이지 않습니다.
          cache: 'no-store',
          headers: Object.assign(
            {
              Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
              Authorization: 'Bearer ' + token,
              'X-GitHub-Api-Version': '2022-11-28',
            },
            body ? { 'Content-Type': 'application/json' } : {}
          ),
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (e) {
        throw new GitHubError(0, say('GitHub 에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.', 'Could not reach GitHub. Check your internet connection.'));
      }
      if (!res.ok) {
        let data = null;
        try {
          data = await res.json();
        } catch (e) {
          /* 본문이 없는 오류 */
        }
        throw new GitHubError(res.status, (data && data.message) || say('GitHub 요청이 실패했습니다', 'The GitHub request failed') + ' (' + res.status + ')', data);
      }
      if (raw) return new Uint8Array(await res.arrayBuffer());
      return res.status === 204 ? null : res.json();
    }

    // 여러 쪽으로 나뉜 목록을 끝까지 읽습니다.
    async function pages(path, key) {
      const out = [];
      for (let page = 1; page <= 10; page++) {
        const data = await call('GET', path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page);
        const list = key ? data[key] : data;
        out.push(...list);
        if (list.length < 100) break;
      }
      return out;
    }

    const slim = (r) => ({
      id: String(r.id), // 이름을 바꿔도 그대로인 번호. 초안을 이 번호로 보관합니다.
      full: r.full_name,
      private: !!r.private,
      branch: r.default_branch,
      canPush: !r.permissions || !!r.permissions.push,
      pushedAt: r.pushed_at || '',
    });

    return {
      user: () => call('GET', '/user'),

      // 앱이 설치된 저장소 목록. 직접 발급한 토큰(개발용)에는 설치가 없으므로 내 저장소 목록으로 대신합니다.
      async repos() {
        let installs;
        try {
          installs = await pages('/user/installations', 'installations');
        } catch (e) {
          if (![403, 404].includes(e.status)) throw e;
          const mine = await pages('/user/repos?affiliation=owner&sort=pushed');
          return { viaApp: false, repos: mine.map(slim), wide: [] };
        }
        const lists = await pool(installs, 3, (i) => pages('/user/installations/' + i.id + '/repositories', 'repositories'));
        const repos = lists.flat().map(slim);
        repos.sort((a, b) => (a.pushedAt < b.pushedAt ? 1 : -1));
        // wide: 「All repositories」로 설치한 계정. 에디터가 그 계정의 모든 저장소를 고칠 수 있게 되어 있습니다.
        // url 은 그 설치의 설정 화면(포트폴리오 저장소만 고르도록 바꾸는 곳)입니다.
        const wide = installs
          .filter((i) => i.repository_selection === 'all')
          .map((i) => ({ account: (i.account && i.account.login) || '', url: /^https:\/\/github\.com\/[^\s"'<>]+$/.test(i.html_url || '') ? i.html_url : null }));
        return { viaApp: true, repos, wide };
      },

      repo: async (full) => slim(await call('GET', '/repos/' + full)),

      // 브랜치의 지금 상태: { head, treeSha, tree: { 경로: blob sha } }. 빈 저장소면 { empty: true }.
      async snapshot(full, branch) {
        let commit;
        try {
          commit = await call('GET', '/repos/' + full + '/commits/' + encodeURIComponent(branch));
        } catch (e) {
          if (e.status === 409 || (e.status === 404 && /empty/i.test(e.message))) return { empty: true, head: null, treeSha: null, tree: {}, sizes: {} };
          throw e;
        }
        const data = await call('GET', '/repos/' + full + '/git/trees/' + commit.commit.tree.sha + '?recursive=1');
        // 일부만 온 목록으로 저장하면 있는 파일을 없는 것으로 보고 덮어씁니다.
        if (data.truncated) throw new GitHubError(-1, say('저장소에 파일이 너무 많아 열 수 없습니다. node_modules 같은 폴더가 올라가 있으면 지워 주세요.', 'The repository has too many files to open. If a folder such as node_modules was uploaded, delete it.'));
        const tree = {};
        const sizes = {}; // 경로: 바이트 수. 받기 전에 크기를 보고, 너무 큰 파일은 받지 않습니다.
        for (const t of data.tree) if (t.type === 'blob') (tree[t.path] = t.sha), (sizes[t.path] = typeof t.size === 'number' ? t.size : null);
        return { empty: false, head: commit.sha, date: (commit.commit.committer && commit.commit.committer.date) || null, treeSha: commit.commit.tree.sha, tree, sizes };
      },

      blob: (full, sha) => call('GET', '/repos/' + full + '/git/blobs/' + sha, null, true),

      // 빈 저장소에는 커밋을 쌓을 바탕이 없어, 파일 하나로 첫 커밋을 만듭니다.
      bootstrap: (full, message, author) => call('PUT', '/repos/' + full + '/contents/README.md', Object.assign({ message, content: base64(new TextEncoder().encode('# Project\n')) }, author ? { author, committer: author } : {})),

      // changes: [{ path, bytes } | { path, sha } | { path, delete: true }] 를 커밋 하나로 올립니다.
      // author: 커밋에 남는 이름과 이메일. 넣지 않으면 GitHub 이 계정의 실제 이메일을 쓸 수 있습니다.
      async commit(full, { branch, parent, baseTree, changes, message, author, onProgress }) {
        const uploads = changes.filter((c) => c.bytes);
        let done = 0;
        const shas = await pool(uploads, 4, async (c) => {
          const b = await call('POST', '/repos/' + full + '/git/blobs', { content: base64(c.bytes), encoding: 'base64' });
          if (onProgress) onProgress(++done, uploads.length);
          return b.sha;
        });
        const uploaded = new Map(uploads.map((c, i) => [c.path, shas[i]]));
        const tree = await call('POST', '/repos/' + full + '/git/trees', {
          base_tree: baseTree,
          tree: changes.map((c) => ({ path: c.path, mode: '100644', type: 'blob', sha: c.delete ? null : uploaded.get(c.path) || c.sha })),
        });
        const commit = await call('POST', '/repos/' + full + '/git/commits', Object.assign({ message, tree: tree.sha, parents: [parent] }, author ? { author, committer: author } : {}));
        // force 를 쓰지 않습니다. 그 사이 다른 커밋이 올라왔으면 422 로 실패합니다.
        await call('PATCH', '/repos/' + full + '/git/refs/heads/' + branch.split('/').map(encodeURIComponent).join('/'), { sha: commit.sha, force: false });
        return { head: commit.sha, treeSha: tree.sha };
      },
    };
  }

  // 커밋에 남길 이름과 이메일. GitHub 이 계정마다 주는 비공개용 주소라 학생의 이메일이 드러나지 않습니다.
  const authorOf = (user) => ({ name: user.login, email: user.id + '+' + user.login + '@users.noreply.github.com' });

  return { create, authorOf, GitHubError, base64 };
});
