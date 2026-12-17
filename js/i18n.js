// 화면 글자의 언어: 한국어(ko) · 영어(en). 다른 파일보다 먼저 읽힙니다.
// 언어는 화면 글자에만 쓰입니다. 저장소에 올라가는 파일(README, docs)과 portfolio.json 은 언어와 상관없이 같습니다.
//   T(한국어, 영어): 지금 언어에 맞는 쪽을 돌려줍니다. 글자뿐 아니라 글과 요소를 섞은 배열도 됩니다.
//   tr(한국어): 질문 목록(schema.js)의 글자를 js/schema.en.js 에서 찾아 바꿉니다. 없으면 그대로 둡니다.
// 고른 언어는 이 브라우저(localStorage)에 기억합니다. 고른 적이 없으면 브라우저의 언어 목록에 한국어가 있을 때 한국어입니다.
(function (root) {
  'use strict';
  const KEY = 'portfolio-editor:lang';
  const LANGS = ['ko', 'en'];
  const browser = typeof document !== 'undefined';

  function initial() {
    if (!browser) return 'ko'; // node 시험은 한국어로 돌립니다
    try {
      const saved = localStorage.getItem(KEY);
      if (LANGS.includes(saved)) return saved;
    } catch (e) {
      /* 저장소를 쓸 수 없으면 브라우저 언어를 따릅니다 */
    }
    const prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    return prefs.some((l) => String(l).toLowerCase().startsWith('ko')) ? 'ko' : 'en';
  }

  let lang = initial();
  const listeners = [];
  if (browser) document.documentElement.lang = lang;

  const api = {
    get lang() {
      return lang;
    },
    set(next) {
      if (!LANGS.includes(next) || next === lang) return;
      lang = next;
      if (browser) {
        try {
          localStorage.setItem(KEY, next);
        } catch (e) {
          /* 이번 화면에서만 바뀝니다 */
        }
        document.documentElement.lang = next;
      }
      listeners.forEach((fn) => fn(next));
    },
    onChange: (fn) => listeners.push(fn),
    T: (ko, en) => (lang === 'en' ? en : ko),
    // item: 목록 항목의 이름(예: 기능 1 → Feature 1)으로 쓸 때
    tr(text, item) {
      const dict = root.PORTFOLIO_SCHEMA_EN;
      if (lang !== 'en' || typeof text !== 'string' || !dict || !Object.prototype.hasOwnProperty.call(dict, text)) return text;
      const en = dict[text];
      return typeof en === 'string' ? en : item ? en.item : en.text;
    },
    locale: () => (lang === 'en' ? 'en-US' : 'ko-KR'),
  };

  root.PortfolioI18n = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
