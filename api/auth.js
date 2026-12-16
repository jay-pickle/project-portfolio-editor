// Vercel 함수. GitHub 로그인에서 서버가 맡는 단 하나의 일: 승인 코드를 토큰으로 바꿉니다.
//   GET  /api/auth → { clientId, appSlug }   (공개해도 되는 값)
//   POST /api/auth { code, codeVerifier, redirectUri } → { token, expiresIn }
// client_secret 은 여기 환경 변수에만 있습니다. 포트폴리오 내용은 이 함수를 거치지 않습니다.
// 환경 변수: GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_APP_SLUG

function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string') return Promise.resolve(JSON.parse(req.body || '{}'));
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (chunk) => {
      text += chunk;
      if (text.length > 10000) reject(new Error('too large'));
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(text || '{}'));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(data));
  };
  const clientId = process.env.GITHUB_CLIENT_ID;
  const secret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !secret) return send(500, { error: 'not_configured' });

  if (req.method === 'GET') return send(200, { clientId, appSlug: process.env.GITHUB_APP_SLUG || '' });
  if (req.method !== 'POST') return send(405, { error: 'method_not_allowed' });

  // 이 사이트의 화면에서 보낸 요청만 받습니다.
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  let originHost = null;
  try {
    originHost = new URL(req.headers.origin).host;
  } catch (e) {
    /* Origin 이 없거나 주소가 아님 */
  }
  if (!originHost || originHost !== host) return send(403, { error: 'bad_origin' });

  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return send(400, { error: 'bad_request' });
  }
  const str = (v) => (typeof v === 'string' && v.length > 0 && v.length < 600 ? v : null);
  const code = str(body.code);
  const codeVerifier = str(body.codeVerifier);
  const redirectUri = str(body.redirectUri);
  if (!code || !codeVerifier || !redirectUri) return send(400, { error: 'bad_request' });

  let data;
  try {
    const r = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: secret, code, code_verifier: codeVerifier, redirect_uri: redirectUri }),
    });
    data = await r.json();
  } catch (e) {
    return send(502, { error: 'github_unreachable' });
  }
  if (!data || data.error || !data.access_token) return send(400, { error: (data && data.error) || 'exchange_failed' });

  // 갱신 토큰(6개월)은 브라우저에 주지 않습니다. 만료되면 다시 로그인합니다.
  return send(200, { token: data.access_token, expiresIn: data.expires_in || null });
};
