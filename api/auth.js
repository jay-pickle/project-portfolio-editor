// Vercel 함수. GitHub 로그인에서 서버가 맡는 단 하나의 일: 승인 코드를 토큰으로 바꿉니다.
//   GET  /api/auth → { clientId, appSlug }   (공개해도 되는 값)
//   POST /api/auth { code, codeVerifier, redirectUri } → { token, expiresIn }
// client_secret 은 여기 환경 변수에만 있습니다. 포트폴리오 내용은 이 함수를 거치지 않습니다.
// 환경 변수: GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_APP_SLUG

const MAX_BODY = 10000;
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// 본문을 읽어 객체로 돌려줍니다. 객체가 아니면 오류입니다.
// Vercel 은 본문을 미리 읽어 req.body 에 넣어 줍니다. 그때는 스트림을 기다리지 않습니다(끝나지 않습니다).
async function readBody(req) {
  let body = req.body;
  if (body === undefined && !req.readableEnded && !req.complete) {
    body = await new Promise((resolve, reject) => {
      let text = '';
      const timer = setTimeout(() => reject(new Error('timeout')), 5000);
      const finish = (fn, v) => (clearTimeout(timer), fn(v));
      req.on('data', (chunk) => {
        text += chunk;
        if (text.length > MAX_BODY) finish(reject, new Error('too large')), (text = '');
      });
      req.on('end', () => finish(resolve, text));
      req.on('error', (e) => finish(reject, e));
    });
  }
  if (typeof body === 'string') body = JSON.parse(body);
  if (!isObject(body)) throw new Error('not an object');
  return body;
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

  // 화면은 늘 JSON 으로 보냅니다. 다른 형식(폼 등)은 받지 않습니다.
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(415, { error: 'unsupported_media_type' });

  let body;
  try {
    body = await readBody(req);
  } catch (e) {
    return send(400, { error: 'bad_request' });
  }
  // 정해진 모양이 아니면 GitHub 에 묻지 않고 바로 돌려보냅니다. 아무 값이나 보내 GitHub 을 대신 두드리게 하지 못합니다.
  //   code: GitHub 이 준 승인 코드(영문·숫자), codeVerifier: js/auth.js 가 만든 값(RFC 7636, 43~128자)
  const str = (v, re) => (typeof v === 'string' && re.test(v) ? v : null);
  const code = str(body.code, /^[A-Za-z0-9_-]{1,64}$/);
  const codeVerifier = str(body.codeVerifier, /^[A-Za-z0-9._~-]{43,128}$/);
  const redirectUri = str(body.redirectUri, /^https?:\/\/[^\s]{1,200}$/);
  if (!code || !codeVerifier || !redirectUri) return send(400, { error: 'bad_request' });
  // 이 사이트의 첫 화면으로 돌아오는 로그인만 바꿔 줍니다.
  if (redirectUri !== new URL(req.headers.origin).origin + '/') return send(400, { error: 'bad_redirect' });

  let data;
  try {
    const r = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: secret, code, code_verifier: codeVerifier, redirect_uri: redirectUri }),
      signal: AbortSignal.timeout(10000),
    });
    data = await r.json();
  } catch (e) {
    return send(502, { error: 'github_unreachable' });
  }
  if (!data || data.error || !data.access_token) return send(400, { error: (data && data.error) || 'exchange_failed' });

  // 갱신 토큰(6개월)은 브라우저에 주지 않습니다. 만료되면 다시 로그인합니다.
  return send(200, { token: data.access_token, expiresIn: data.expires_in || null });
};
