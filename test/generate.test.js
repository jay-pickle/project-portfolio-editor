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
  for (const p of paths) ok(!/^(src|include|lib)\/|^platformio\.ini$|^\.gitignore$|^TEMPLATE_GUIDE\.md$/.test(p), `${type}: 만들면 안 되는 파일 ${p}`);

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

  // devlog 의 Result 에는 숫자가 있을 때만 링크가 붙는다
  const devlog = [{ date: '2026-12-16', result: '1 m is about 4,701 pulses' }, { date: '2026-12-17', result: 'Working motor' }, { date: '2026-12-18', result: 'Wired HC-SR04 to D9 on the v2 board' }];
  const log2 = hw({ tests, devlog })['docs/devlog.md'];
  ok(log2.includes('- **Result** — 1 m is about 4,701 pulses ([test log](test-log.md))\n') && log2.includes('- **Result** — Working motor\n') && log2.includes('v2 board\n'), 'devlog 의 test-log 링크');
  ok(!hw({ devlog })['docs/devlog.md'].includes('test-log'), '없는 파일로 가는 링크가 붙음');
  ok(!generate({ type: 'software', devlog, tests }).files['docs/devlog.md'].includes('test-log'), '소프트웨어 프로젝트에 링크가 붙음');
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

console.log(`통과: 확인 ${checks}개`);
