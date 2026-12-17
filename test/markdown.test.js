// 실행: node test/markdown.test.js
// 미리보기 HTML 이 문법대로 나오는지, 글이 태그나 속성으로 끼어들지 않는지 확인합니다.
const assert = require('assert');
const { toHtml } = require('../js/markdown.js');
const { generate } = require('../js/generate.js');
const fixtures = require('./fixtures.js');

let checks = 0;
const ok = (cond, msg) => (assert.ok(cond, msg), checks++);
const eq = (a, b, msg) => (assert.deepStrictEqual(a, b, msg), checks++);
const html = (md) => toHtml(md, (src) => (src === 'a.png' ? 'blob:a' : undefined));

// 1. 문법
eq(html('# 제목'), '<h1>제목</h1>');
eq(html('#### 제목'), '<h4>제목</h4>');
eq(html('a **b** `c`'), '<p>a <strong>b</strong> <code>c</code></p>');
eq(html('![그림](a.png)'), '<p><img alt="그림" src="blob:a"></p>');
eq(html('![그림](없음.png)'), '<p><img alt="그림" src=""></p>');
const A = '<a href="https://x.test/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">';
eq(html('[글](https://x.test/?a=1&b=2)'), `<p>${A}글</a></p>`);
eq(html('[**굵게**](https://x.test/?a=1&b=2)'), `<p>${A}<strong>굵게</strong></a></p>`);
eq(html('**[글](https://x.test/?a=1&b=2)**'), `<p><strong>${A}글</a></strong></p>`);
eq(html('[![그림](a.png)](https://x.test/?a=1&b=2)'), `<p>${A}<img alt="그림" src="blob:a"></a></p>`);
eq(html('[글](docs/devlog.md)'), '<p><a>글</a></p>', '저장소 안의 주소는 누를 수 없는 글로 둔다');
const linked = (md) => toHtml(md, () => undefined, (href) => (href === 'a.md' || href === '"x' ? href : ''));
eq(linked('- **[글](a.md)**\n\n| [b](a.md) |\n|---|'), '<ul><li><strong><a href="#" data-file="a.md">글</a></strong></li></ul>\n<table><thead><tr><th><a href="#" data-file="a.md">b</a></th></tr></thead><tbody></tbody></table>', '미리보기에 있는 파일은 누를 수 있다');
eq(linked('[글](b.md) [글]("x)'), '<p><a>글</a> <a href="#" data-file="&quot;x">글</a></p>');
eq(html('[글](javascript:alert)'), '<p><a>글</a></p>');
eq(html('`**그대로** [a](https://x.test)`'), '<p><code>**그대로** [a](https://x.test)</code></p>', '코드 안의 문법은 바꾸지 않는다');
eq(html('| a | b |\n|---|---|\n| 1\\|2 | x<br>y |'), '<table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1|2</td><td>x<br>y</td></tr></tbody></table>');
eq(html('&lt;b> &amp;'), '<p>&lt;b&gt; &amp;amp;</p>', '글자로 바꾼 태그는 글자로 보인다');
eq(html('<b>"\'&'), '<p>&lt;b&gt;&quot;&#39;&amp;</p>');
eq(html('| 표가 아닌 줄'), '<p>| 표가 아닌 줄</p>', '표가 아닌데 | 로 시작하면 멈춤');
ok(html(generate({ type: 'software', learned: '| a | b |\n|---|---|\n| 1 | 2 |' }).files['README.md']).includes('| a | b |'), '여러 줄 칸에 표를 붙여 넣으면 멈춤');

// 2. HTML 을 태그와 속성으로 나눕니다. 우리가 만들지 않는 태그나 속성이 하나라도 있으면 실패합니다.
const ALLOWED = { a: ['href', 'target', 'rel'], img: ['alt', 'src'] };
const PLAIN = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'code', 'pre', 'strong', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'ul', 'ol', 'li'];
function problem(out) {
  const rest = out.replace(/<(\/?)([a-z0-9]+)((?: [a-z]+="[^"<>]*")*)>/g, (all, close, tag, attrs) => {
    const names = [...attrs.matchAll(/ ([a-z]+)="/g)].map((m) => m[1]);
    const fine = (ALLOWED[tag] || PLAIN.includes(tag)) && names.every((n) => (ALLOWED[tag] || []).includes(n)) && new Set(names).size === names.length && !(close && names.length);
    return fine ? '' : '<' + all;
  });
  return /[<>"]/.test(rest) ? rest : null;
}
ok(problem('<img alt="<a href="https://e/onerror=x//" target="_blank">y" src="">'), '검사가 끼어든 속성을 잡지 못함');
ok(problem('<p onclick="x">a</p>'), '검사가 허용하지 않은 속성을 잡지 못함');

// 3. 끼어들기를 노린 글
const ATTACKS = [
  "![[y](p)foo](https://e/src='x'onerror=MARK//)",
  '![[y](a.png)foo](https://e/onerror=MARK//)',
  '[![y](p)](https://e/"onmouseover=MARK)',
  '![`a](p)`[b](https://e/onerror=MARK)',
  '![**a](p)**[b](https://e/onerror=MARK)',
  '[a](https://e/`"onclick=MARK`)',
  '<img src=x onerror=MARK>',
  '![x" onerror="MARK](a.png)',
  '[<br>](https://e/<br>onclick=MARK)',
  '**![a](https://e/**onerror=MARK**)**',
];
for (const x of ATTACKS) {
  for (const md of [x, '# ' + x, '> ' + x, '- ' + x, '1. ' + x, `| ${x} |\n|---|\n| ${x} |`]) eq(problem(html(md)), null, '글이 끼어듦: ' + md);
  for (const type of ['software', 'hardware']) {
    const state = JSON.parse(JSON.stringify(fixtures[type]), (k, v) => (typeof v === 'string' && !['type', 'ext'].includes(k) && !fixtures[type].images[v] ? v + ' ' + x : v));
    for (const [file, text] of Object.entries(generate(state).files)) eq(problem(html(text)), null, `${type}: ${file} 에 글이 끼어듦: ${x}`);
  }
}

// 4. 문법 조각을 마구 섞어도 끼어들지 않습니다. 같은 순서로 되풀이되는 난수를 씁니다.
const PIECES = ['![', '[', ']', '(', ')', '](', '`', '**', '<br>', '"', "'", '<', '>', '&', '|', ' ', 'a', 'https://e/', 'onerror=x', 'a.png', '\\', '\n', '- ', '# '];
let seed = 7;
const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
let broken = null;
for (let i = 0; i < 50000 && !broken; i++) {
  const md = Array.from({ length: 3 + next(18) }, () => PIECES[next(PIECES.length)]).join('');
  if (problem(html(md))) broken = md;
}
eq(broken, null, '섞은 글이 끼어듦');

// 5. 예시 포트폴리오 전체
for (const type of ['software', 'hardware']) for (const [file, text] of Object.entries(generate(fixtures[type]).files)) eq(problem(html(text)), null, `${type}: ${file}`);

console.log(`통과: 확인 ${checks}개`);
