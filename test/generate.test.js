// 실행: node test/generate.test.js [템플릿 폴더들이 있는 곳]
// 생성 결과가 템플릿 저장소와 어긋나지 않는지 확인합니다.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { generate } = require('../js/generate.js');
const fixtures = require('./fixtures.js');

const base = process.argv[2] || path.resolve(__dirname, '../..');
const headings = (md) => md.split('\n').filter((l) => /^#{2,3} /.test(l) && !/^### \d+\. /.test(l)).map((l) => l.trim());
let checks = 0;
const ok = (cond, msg) => (assert.ok(cond, msg), checks++);
const eqKeys = (files, want) => (assert.deepStrictEqual(Object.keys(files), want), checks++);

for (const type of ['software', 'hardware']) {
  const out = generate(fixtures[type]);
  const readme = out.files['README.md'];
  const paths = new Set([...Object.keys(out.files), ...out.images.map((i) => i.path)]);

  // 1. 제목 순서가 템플릿 README 와 같다
  const templateDir = path.join(base, `project-portfolio-${type}-template`);
  const template = fs.readFileSync(path.join(templateDir, 'README.md'), 'utf8');
  assert.deepStrictEqual(headings(readme), headings(template), type + ': README 제목 순서가 템플릿과 다름');
  checks++;

  // 2. 모든 상대 링크와 그림 경로가 만든 파일(또는 폴더)을 가리킨다
  for (const [file, text] of Object.entries(out.files)) {
    const dir = path.posix.dirname(file);
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^https?:/.test(m[1])) continue;
      const target = path.posix.normalize(path.posix.join(dir, m[1])).replace(/\/$/, '');
      ok(paths.has(target) || [...paths].some((p) => p.startsWith(target + '/')), `${type}: ${file} 의 링크 ${m[1]} 가 가리키는 파일이 없음`);
    }
  }

  // 3. 표의 모든 줄이 같은 칸 수다 (| 와 줄바꿈이 표를 깨지 않는다)
  for (const [file, text] of Object.entries(out.files)) {
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (!/^\|[-|]+\|$/.test(line)) return;
      const cols = line.split('|').length;
      for (let k = i - 1; k < lines.length && lines[k].startsWith('|'); k++) {
        const n = lines[k].replace(/\\\|/g, '').split('|').length;
        ok(n === cols, `${type}: ${file} ${k + 1}번째 줄의 칸 수가 다름`);
      }
    });
  }

  // 4. 자리 표시 대괄호가 남지 않는다
  for (const [file, text] of Object.entries(out.files)) ok(!/\[(e\.g\.|Project Name|Feature \d|Short title)/.test(text), `${type}: ${file} 에 자리 표시가 남음`);

  // 5. 코드와 설정 파일은 만들지 않는다
  for (const p of paths) ok(!/^(src|include|lib)\/|^platformio\.ini$|^\.gitignore$|^TEMPLATE_GUIDE(_KO|_EN)?\.md$/.test(p), `${type}: 만들면 안 되는 파일 ${p}`);

  // 6. 그림 경로가 서로 겹치지 않는다
  ok(new Set(out.images.map((i) => i.path)).size === out.images.length, type + ': 그림 경로가 겹침');

  fs.mkdirSync(path.join(__dirname, 'out', type), { recursive: true });
  for (const [file, text] of Object.entries(out.files)) {
    const dest = path.join(__dirname, 'out', type, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, text);
  }
}

// 6-1. 질문 목록(schema)의 모든 칸이 어딘가에 출력된다
global.window = {};
require('../js/schema.js');
for (const type of ['software', 'hardware']) {
  const vis = (x) => !x.only || x.only === type;
  const state = { type, images: {} };
  const want = [];
  let n = 0;
  const fill = (def, target, where) => {
    if (def.kind === 'check') return (target[def.key] = true);
    if (def.kind === 'select') return (target[def.key] = def.options[1]);
    if (def.kind === 'choice') return (target[def.key] = def.options[1].value), want.push({ where, text: def.options[1].value });
    if (def.kind === 'date') {
      const v = '2031-03-' + String(10 + ++n).slice(-2);
      return (target[def.key] = v), want.push({ where, text: v });
    }
    if (def.kind === 'period') {
      state.periodStart = '2031-02-03';
      state.periodEnd = '2031-04-27';
      return want.push({ where, text: 'Feb 2031 – Apr 2031 (12 weeks)' });
    }
    if (def.kind === 'tags' || def.kind === 'bullets') {
      const a = `Zq${++n}x`;
      const b = `Zq${++n}x`;
      target[def.key] = [a, b];
      return want.push({ where, text: a }, { where, text: b });
    }
    if (def.kind === 'image') {
      const id = 'img' + ++n;
      state.images[id] = { ext: 'jpg' };
      target[def.key] = id;
      return want.push({ where, image: id });
    }
    const v = `Zq${++n}x`;
    target[def.key] = /^https?/.test(String(def.hint)) ? v : v;
    want.push({ where, text: v });
  };
  for (const sec of window.PORTFOLIO_SCHEMA.filter(vis)) {
    for (const f of sec.fields.filter(vis)) {
      if (f.kind !== 'list') fill(f, state, f.key);
      else {
        const item = {};
        f.cols.filter(vis).forEach((c) => fill(c, item, f.key + '.' + c.key));
        state[f.key] = [item];
      }
    }
  }
  const out = generate(state);
  const all = Object.values(out.files).join('\n');
  for (const w of want) {
    if (w.text) ok(all.includes(w.text), `${type}: 질문 ${w.where} 의 답이 어느 파일에도 나오지 않음`);
    else ok(out.images.some((i) => i.id === w.image), `${type}: 질문 ${w.where} 의 그림이 올라가지 않음`);
  }
}

// 6-2. 여러 줄로 쓴 글은 줄바꿈이 살아 있다 (줄 끝 공백 두 칸)
const readmeOf = (st) => generate({ type: 'software', ...st }).files['README.md'];
ok(readmeOf({ learned: 'first\nsecond\n\nthird' }).includes('first  \nsecond\n\nthird'), '줄바꿈 처리');

// 6-3. 만든 이유: 한 칸이면 줄글, 여러 칸이면 목록
ok(readmeOf({ why: ['only one', ''] }).includes('## Why\n\nonly one\n'), '만든 이유 한 칸');
ok(readmeOf({ why: ['one', 'two'] }).includes('## Why\n\n- one\n- two\n'), '만든 이유 여러 칸');

// 6-4. 돌아보기는 항목마다 목록, 사용 기술은 쉼표로 이어진 글
ok(readmeOf({ keep: ['a', 'b'], try: ['c'] }).includes('## Retrospective\n\n**Keep**\n\n- a\n- b\n\n**Try**\n\n- c\n'), '돌아보기 목록');
ok(readmeOf({ builtWith: ['HTML', 'CSS'] }).includes('| **Built with** | HTML, CSS |'), '사용 기술');

// 6-5. 만든 기간
const { formatPeriod } = require('../js/generate.js');
assert.strictEqual(formatPeriod('2026-06-06', '2026-08-22'), 'Jun 2026 – Aug 2026 (11 weeks)');
assert.strictEqual(formatPeriod('2026-06-06', '2026-06-12'), 'Jun 2026 (1 week)');
assert.strictEqual(formatPeriod('2026-06-06', ''), 'Jun 2026 – present');
assert.strictEqual(formatPeriod('', ''), '');
checks += 4;

// 6-6. 실행 단계의 코드 블록: 번호 아래에 들여 쓰고, 코드 안의 빈 줄과 백틱을 그대로 둔다
{
  const md = readmeOf({ runSteps: [{ text: 'A' }, { text: 'B', code: 'x\n\n\n  y ``` z\n' }, { code: 'only code' }, { text: 'D' }] });
  ok(md.includes('1. A\n\n2. B\n\n   ````\n   x\n\n\n     y ``` z\n   ````\n\n3. ```\n   only code\n   ```\n\n4. D\n'), '실행 단계 코드 블록');
  ok(readmeOf({ runSteps: [{ text: 'A' }, { text: 'B' }] }).includes('1. A\n2. B\n'), '코드가 없으면 붙여 쓴 목록');
}

// 6-7. 측정 기록: 수업자료에서 복사한 글(제목, 줄글, 열이 다른 표 여러 개)이 원래 모양대로 test-log 에 들어간다
{
  const pasted = ['## 엔코더 모터 연결과 첫 동작 (2026-12-16)', '', '### 바퀴 한 바퀴의 펄스 수', '', '| | 1회 | 2회 | 3회 | 평균 |', '|---|---|---|---|---|', '| 왼쪽 | 960 | 958 |   | 959 |', '', '바퀴 지름 65mm · 1m는 약 4701펄스', '', '### 바퀴가 돌기 시작하는 PWM', '', '왼쪽 60 · 오른쪽 64', '', '| 시험 | L | R |', '|:---|---|---:|', '| 바닥 1 | 10 | 12 |'].join('\n');
  const hw = (st) => generate({ type: 'hardware', ...st }).files;
  const log = hw({ tests: [{ what: 'Encoder calibration', measured: pasted, result: 'ok' }] })['docs/test-log.md'];
  ok(log.includes('## 1. Encoder calibration\n\n### 엔코더 모터 연결과 첫 동작 (2026-12-16)\n\n#### 바퀴 한 바퀴의 펄스 수\n\n| | 1회 | 2회 | 3회 | 평균 |\n|---|---|---|---|---|\n| 왼쪽 | 960 | 958 |   | 959 |\n'), '붙여 넣은 표의 모양이 바뀜');
  ok(log.includes('| 시험 | L | R |\n|:---|---|---:|\n| 바닥 1 | 10 | 12 |\n\n- **Result** — ok\n'), '두 번째 표가 깨짐');
  ok(!log.includes('| Try |'), '붙여 넣은 표를 한 줄씩 쪼갬');
  ok(hw({ tests: [{ what: 'A', measured: 'Box at 20 cm → 21 cm\na | b' }] })['docs/test-log.md'].includes('| 1 | Box at 20 cm → 21 cm |\n| 2 | a \\| b |'), '표가 아닌 글을 표로 봄');
  // 붙여 넣은 글이 뒤의 글을 삼키지 않는다
  const odd = hw({ tests: [{ what: 'A', measured: '|a|\n|---|\n<!-- 숨김\n```\n# 코드 안\n<!-- 그대로' }, { what: 'NEXT', result: 'r' }] })['docs/test-log.md'];
  ok(odd.includes('&lt;!-- 숨김\n```\n# 코드 안\n<!-- 그대로\n```\n\n## 2. NEXT'), '닫지 않은 주석이나 코드 블록이 뒤의 글을 삼킴');
  const T = '| a | b |\n|---|---|\n| x<br>y | <b>1 |\n\n';
  const logOf = (measured) => hw({ tests: [{ what: 'A', measured }] })['docs/test-log.md'];
  ok(logOf(T + '<details>\n`<b>` <https://x.test> 3 < 5').includes('| x<br>y | &lt;b>1 |\n\n&lt;details>\n`<b>` <https://x.test> 3 < 5\n'), '닫지 않은 태그가 뒤의 글을 바꿈');
  ok(logOf(T + 'Big\n===\n\n  ## Small\n\n글\n---\n\n---').includes('### Big\n\n#### Small\n\n#### 글\n\n---\n'), '다른 모양의 제목이 시험 제목보다 커짐');
  ok(logOf(T + '```\na\n\n\n\nb\n```').includes('```\na\n\n\n\nb\n```'), '코드 안의 빈 줄이 사라짐');
  ok(logOf('1.2\n| - |\n1.3').includes('| 1 | 1.2 |'), '표가 아닌 줄을 표로 봄');

  // README 에는 목표와 통과 여부가 있는 시험만 나온다
  const tests = [{ what: 'Calibration', measured: pasted }, { what: 'Stop', goal: '20 cm', result: '19 cm', pass: 'Yes' }, { what: 'No verdict', goal: '1 s', result: '2 s' }];
  const readme = hw({ tests })['README.md'];
  ok(readme.includes('| What I tested | Goal | Result | Pass |\n|---|---|---|---|\n| Stop | 20 cm | 19 cm | Yes |\n\nFull test records:'), 'README 의 시험 표');
  ok(!readme.includes('Calibration') && !readme.includes('No verdict'), '통과를 따지지 않는 측정이 README 표에 나옴');
  const only = hw({ tests: tests.slice(0, 1) })['README.md'];
  ok(only.includes('## Test Results\n\nFull test records:') && !only.includes('| What I tested |'), '보정 측정만 있을 때 빈 표가 나옴');

  // Result 에 숫자가 있어도, 측정 기록이 없는 날에는 링크가 붙지 않는다
  ok(hw({ tests, devlog: [{ result: 'Soldered 3 boards' }] })['docs/devlog.md'].endsWith('- **Result** — Soldered 3 boards\n'), '기록이 없는 날에 링크가 붙음');
}

// 6-8. 측정 기록은 쓴 날만 파일이 되고, devlog 와 test-log 에서 찾아갈 수 있다
{
  const pasted = '## 엔코더 [첫] 동작 | `D2` (2026-12-16)\n\n### 펄스 수\n\n| | 1회 |\n|---|---|\n| 왼쪽 | 960 |\n\n\n바퀴 지름 65mm';
  const devlog = [{ date: '2026-12-09', done: 'Bought parts' }, { date: '2026-12-16', result: 'Motor runs', record: pasted }, { record: 'L 10\nR 12' }];
  const make = (st) => generate({ type: 'hardware', ...st }).files;
  const files = make({ devlog });
  eqKeys(files, ['README.md', 'docs/devlog.md', 'docs/measurements/week-02.md', 'docs/measurements/week-03.md', 'docs/test-log.md']);
  ok(files['docs/measurements/week-02.md'] === '# Week 2 Measurements — 2026-12-16\n\nBack to [devlog](../devlog.md)\n\n' + pasted + '\n', '측정 파일의 모양이 바뀜');
  ok(files['docs/measurements/week-03.md'].endsWith('\n\nL 10  \nR 12\n'), '표가 아닌 기록의 줄바꿈이 사라짐');
  ok(files['docs/devlog.md'].includes('- **Result** — Motor runs\n- **Measurements** — [엔코더 첫 동작 `D2` (2026-12-16)](measurements/week-02.md)\n'), 'devlog 의 측정 링크');
  ok(files['docs/devlog.md'].includes('## Week 3\n\n- **Measurements** — [Measurements](measurements/week-03.md)\n'), '제목이 없는 기록의 링크');
  ok(files['docs/test-log.md'] === '# Test Log\n\n## Measurement Records\n\n| Week | Date | Record |\n|---|---|---|\n| 2 | 2026-12-16 | [엔코더 첫 동작 `D2` (2026-12-16)](measurements/week-02.md) |\n| 3 |   | [Measurements](measurements/week-03.md) |\n', 'test-log 의 측정 목록');
  ok(files['README.md'].includes('## Test Results\n\nFull test records:'), '측정 기록만 있을 때 README 에 길이 없음');
  ok(make({ devlog, tests: [{ what: 'Stop', result: '19 cm' }] })['docs/test-log.md'].includes('- **Result** — 19 cm\n\n## Measurement Records\n'), '시험 뒤에 측정 목록이 오지 않음');
  // 코드 안의 # 은 제목이 아니고, 제목의 태그와 닫지 않은 코드 블록은 devlog 로 새지 않는다
  const odd = make({ devlog: [{ record: '```\n# code\n```\n# <b>Real\n```\nopen' }] });
  ok(odd['docs/devlog.md'].includes('[&lt;b>Real](measurements/week-01.md)') && odd['docs/measurements/week-01.md'].endsWith('## &lt;b>Real\n```\nopen\n```\n'), '이상한 기록이 다른 글을 바꿈');
  // 소프트웨어 프로젝트에서는 쓰지 않는다. 종류를 바꿔도 적어 둔 기록은 남는다
  const soft = generate({ type: 'software', devlog }).files;
  ok(!Object.keys(soft).some((p) => p.includes('measurements') || p.includes('test-log')) && !Object.values(soft).join().includes('measurements/'), '소프트웨어 프로젝트에 측정 파일이 생김');
}

// 6-9. 빈 항목이 앞에 있어도 사진 설명의 번호가 제목과 같다
{
  const { compact } = require('../js/clean.js');
  const st = { type: 'hardware', images: { p: { ext: 'jpg' } }, devlog: [{}, { date: '2026-12-16', photo: 'p' }] };
  ok(generate(st).files['docs/devlog.md'].includes('![Week 1]'), '사진 설명의 번호가 제목과 다름');
  ok(generate(compact(st)).files['docs/devlog.md'].includes('## Week 1 — 2026-12-16\n\n![Week 1](images/week-1.jpg)'), '저장할 때 사진 번호가 제목과 다름');
}

// 6-9. 학생이 쓴 글은 HTML 이나 밖의 그림이 되지 않는다. 코드 안은 그대로 둔다
{
  const sw = readmeOf({ name: 'A <img src=x>', oneLine: '<!-- 숨김', why: ['<b>굵게</b> 3 < 5 `<b>` <https://x.test> a<br>b'], learned: '<details>\n```\n<b>코드</b>\n```\n<i>뒤</i>', keep: ['![추적](https://evil.test/p.png)'], try: ['![x][ref]'], demoLink: '<script>' });
  ok(sw.startsWith('# A &lt;img src=x>\n\n> &lt;!-- 숨김\n'), '제목이나 한 줄 소개가 HTML 이 됨');
  ok(sw.includes('&lt;b>굵게&lt;/b> 3 < 5 `<b>` <https://x.test> a<br>b'), '글 속 태그가 HTML 이 되거나 코드가 바뀜');
  ok(sw.includes('&lt;details>  \n```  \n<b>코드</b>  \n```  \n&lt;i>뒤&lt;/i>'), '여러 줄 글의 태그나 코드 블록 처리가 틀림');
  ok(!/<(b|i|script|img|details)\b|<!--/.test(sw.replace(/`[^`]*`|```[\s\S]*?```/g, '')), '태그가 남음');
  ok(sw.includes('- [추적](https://evil.test/p.png)') && sw.includes('- [x][ref]') && !sw.includes('!['), '밖의 그림을 문서에 띄움');
  const hw = (st) => generate({ type: 'hardware', ...st }).files;
  const bom = hw({ bom: [{ part: 'A', link: 'https://x.test/a)<img src=y>' }, { part: 'B', link: 'https://x.test/b' }] })['hardware/BOM.md'];
  ok(!bom.includes('<img') && bom.includes('[link](https://x.test/b)'), '구입 주소로 HTML 이 들어감');
  ok(hw({ firmwareFiles: [{ file: 'a<b>.ino', does: 'x' }] })['README.md'].includes('| `a<b>.ino` | x |'), '코드 칸의 글자를 바꿈');
}

// 7. 빈 상태에서는 제목만 나온다
for (const type of ['software', 'hardware']) {
  const out = generate({ type });
  assert.deepStrictEqual(Object.keys(out.files), ['README.md']);
  assert.strictEqual(out.files['README.md'], '# Project Name\n');
  checks += 2;
}

// 8. 그림 id 가 객체에 원래 있는 이름이어도 그림으로 보지 않는다
for (const id of ['constructor', 'toString', '__proto__']) {
  const out = generate({ type: 'software', images: {}, heroImage: id });
  assert.deepStrictEqual(out.images, []);
  checks++;
}

// 9. 화면 언어(js/i18n.js): 영어 화면의 글자가 빠짐없이 있고, 언어를 바꿔도 저장소에 올라가는 파일은 같다
{
  const I18n = require('../js/i18n.js');
  const EN = require('../js/schema.en.js');
  const hangul = /[가-힣]/;
  ok(I18n.lang === 'ko', 'node 에서는 한국어로 시작해야 함');
  // 질문 목록에서 화면에 보이는 글자를 모두 모읍니다. hint 함수는 영어 사전에 넣은 앞부분을 씁니다.
  const shown = new Set();
  const add = (v) => {
    if (typeof v === 'string') return hangul.test(v) && shown.add(v);
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.values(v).forEach(add);
  };
  const walk = (d) => {
    for (const k of ['title', 'intro', 'label', 'hint', 'itemName', 'optional', 'otherHint', 'to']) add(d[k]);
    (d.options || []).forEach((o) => add(typeof o === 'object' ? o.label : o));
    (d.fields || []).forEach(walk);
    (d.cols || []).forEach(walk);
  };
  window.PORTFOLIO_SCHEMA.forEach(walk);
  for (const text of shown) ok(Object.prototype.hasOwnProperty.call(EN, text), '영어가 없는 질문 글자: ' + text);
  const source = fs.readFileSync(path.join(__dirname, '../js/schema.js'), 'utf8');
  for (const [ko, en] of Object.entries(EN)) {
    for (const v of typeof en === 'string' ? [en] : [en.text, en.item]) ok(typeof v === 'string' && v && !hangul.test(v), '영어 글자가 비었거나 한글이 섞임: ' + ko);
    ok(shown.has(ko) || source.includes("schemaSay('" + ko + "')"), '질문 목록에 없는 글자가 영어 사전에 남음: ' + ko);
  }
  // hint 함수도 영어로 나온다. 같은 한국어라도 목록 항목 이름이면 따로 바꾼다
  I18n.set('en');
  assert.deepStrictEqual([I18n.tr('기능'), I18n.tr('기능', true), I18n.tr('부품', true)], ['Features', 'Feature', 'Part']);
  checks++;
  const parts = window.PORTFOLIO_SCHEMA.find((x) => x.id === 'how').fields.find((f) => f.key === 'parts');
  for (const c of parts.cols.filter((c) => typeof c.hint === 'function')) ok(!hangul.test(c.hint({ part: 'AI' })), '영어 화면에서 hint 함수가 한국어: ' + c.key);
  // 저장소에 올라가는 파일과 portfolio.json 은 언어와 상관없이 같다
  const Sync = require('../js/sync.js');
  const getImage = async (id) => new TextEncoder().encode('image:' + id);
  (async () => {
    const en = {};
    for (const type of ['software', 'hardware']) en[type] = await Sync.buildFiles(fixtures[type], getImage);
    I18n.set('ko');
    for (const type of ['software', 'hardware']) {
      const ko = await Sync.buildFiles(fixtures[type], getImage);
      assert.deepStrictEqual(Object.keys(en[type].files).sort(), Object.keys(ko.files).sort());
      for (const p of Object.keys(ko.files)) assert.deepStrictEqual(Buffer.from(en[type].files[p]), Buffer.from(ko.files[p]), type + ' ' + p + ' 이(가) 언어에 따라 달라짐');
      checks += 1 + Object.keys(ko.files).length;
    }
    // 오류 안내도 고른 언어로 나온다 (브라우저에서는 window 가 globalThis 입니다)
    globalThis.PortfolioI18n = I18n;
    I18n.set('en');
    await assert.rejects(Sync.buildFiles({ type: 'software', images: {}, learned: 'a'.repeat(3e6) }, getImage), /too long/);
    I18n.set('ko');
    await assert.rejects(Sync.buildFiles({ type: 'software', images: {}, learned: 'a'.repeat(3e6) }, getImage), /너무 깁니다/);
    delete globalThis.PortfolioI18n;
    checks += 2;
    console.log(`통과: 확인 ${checks}개`);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

