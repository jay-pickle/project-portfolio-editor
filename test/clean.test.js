// 실행: node test/clean.test.js
// 망가지거나 일부러 꾸민 portfolio.json 을 읽어도 안전한 내용만 남는지 확인합니다.
const assert = require('assert');
const { clean, compact, imageType, LIMIT } = require('../js/clean.js');
const { generate } = require('../js/generate.js');
const { toHtml } = require('../js/markdown.js');
const fixtures = require('./fixtures.js');
global.window = {};
require('../js/schema.js');
const SCHEMA = window.PORTFOLIO_SCHEMA;

let checks = 0;
const ok = (cond, msg) => (assert.ok(cond, msg), checks++);
const eq = (a, b, msg) => (assert.deepStrictEqual(a, b, msg), checks++);
const tidy = (raw) => clean(raw, SCHEMA);
const same = (x) => JSON.parse(JSON.stringify(x));

// 1. 제대로 쓴 포트폴리오는 파일이 그대로 나온다
for (const type of ['software', 'hardware']) {
  const before = generate(fixtures[type]).files;
  eq(generate(tidy(fixtures[type])).files, before, type + ': 검사한 뒤 파일이 달라짐');
  eq(generate(compact(tidy(fixtures[type]))).files, before, type + ': 빈 칸을 뺀 뒤 파일이 달라짐');
  eq(tidy(same(tidy(fixtures[type]))), tidy(fixtures[type]), type + ': 두 번 검사하면 달라짐');
}

// 2. 예전 형식(글자로 저장된 목록)을 바꿔 준다
eq(tidy({ type: 'software', why: 'one', keep: 'a\nb\n', builtWith: 'HTML, CSS' }).keep, ['a', 'b']);
eq(tidy({ type: 'software', builtWith: 'HTML, CSS' }).builtWith, ['HTML', 'CSS']);

// 3. 화면을 열어 보기만 해서 생긴 빈 칸은 저장할 내용이 아니다
eq(compact(tidy({ type: 'software', name: 'A', keep: [''], features: [{}, { title: '' }], parts: [] })), { version: 1, type: 'software', images: {}, name: 'A' });

// 4. 망가진 내용: 오류 없이 파일과 미리보기가 만들어진다
const BAD = [null, 5, 'x', [], {}, { a: 1 }, [null], ['a', 1, null], [{ title: { a: 1 }, image: 'constructor' }], { toString: 1 }, 'constructor', '__proto__', true];
const keys = SCHEMA.flatMap((s) => s.fields.flatMap((f) => f.keys || [f.key]));
for (const type of ['software', 'hardware', 'other', null]) {
  for (const bad of BAD) {
    const raw = Object.fromEntries(keys.map((k) => [k, bad]));
    const st = tidy({ type, images: bad, ...raw });
    for (const text of Object.values(generate(st).files)) toHtml(text, () => undefined);
    JSON.stringify(st);
    checks++;
  }
}
for (const bad of BAD) ok(tidy(bad).type === 'software');
ok(toHtml('![x](constructor)', (src) => Object.create(null)[src]).includes('src=""'));
ok(!('evil' in tidy({ type: 'software', evil: 1, managed: ['src/a'] })) && !('managed' in tidy({ managed: ['a'] })), '모르는 칸이 남음');
eq(Object.getPrototypeOf(tidy(JSON.parse('{"type":"software","__proto__":{"name":"x"}}'))), Object.prototype);

// 5. 그림: 정해진 종류만, 한 칸에서만
const pic = (ext) => tidy({ type: 'software', heroImage: 'i', images: { i: { ext } } });
for (const ext of ['html', 'svg', 'md', 'png/../x.png', '', null, {}, 'PNG']) eq([pic(ext).heroImage, pic(ext).images], ['', {}], '받으면 안 되는 그림 종류: ' + ext);
eq(pic('png').images, { i: { ext: 'png' } });
for (const id of ['__proto__', 'constructor', '-a', 'a b', '../a']) {
  const st = tidy(JSON.parse(`{"type":"software","heroImage":"${id}","archImage":"${id}","images":{"i":{"ext":"png"}${id === 'constructor' ? '' : `,"${id}":{"ext":"png"}`}}}`));
  eq([st.heroImage, Object.keys(st.images), Object.getPrototypeOf(st.images) === Object.prototype], ['', [], true], '받으면 안 되는 그림 id: ' + id);
}
ok(!generate(tidy({ type: 'software', learned: 'a\u00000\u0000b' })).files['README.md'].includes('undefined'), 'NUL 글자가 코드 블록 자리로 읽힘');
eq(tidy({ type: 'software', heroImage: 'i', archImage: 'i', images: { i: { ext: 'png' } } }).archImage, '');
eq(imageType([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]), 'png');
eq(imageType([0xff, 0xd8, 0xff, 0xe0]), 'jpg');
eq(imageType(new TextEncoder().encode('GIF89a')), 'gif');
for (const s of ['<html>', '', '<svg xmlns']) eq(imageType(new TextEncoder().encode(s)), null);

// 6. 길이: 아무리 긴 글이어도 미리보기가 멈추지 않는다
const LONG = ['![', '[', '![](', '[a](', '[![a](b)', '`a', '**a', '|', ' ', '\n', '- ', '\n ', '1. ', '|-', '|-|\n', '#', '# a\n', '```\n'];
for (const s of LONG) {
  const v = s.repeat(200000);
  const st = tidy({ type: 'hardware', name: v, learned: v, enclosure: v, why: [v], runSteps: [{ text: v, code: v }], issues: [{ title: v, summary: v }], tests: [{ what: v, measured: '|-|\n' + v }, { what: 'b', measured: v }] });
  ok(st.learned.length <= LIMIT.textarea && st.name.length <= LIMIT.text, '길이 제한이 없음');
  const t = performance.now();
  for (const text of Object.values(generate(st).files)) toHtml(text, () => undefined);
  const ms = performance.now() - t;
  ok(ms < 2000, `${JSON.stringify(s)} 를 되풀이한 글에서 ${Math.round(ms)}ms 걸림`);
}
// 글 사이에 낀 빈칸과 빈 줄, 그리고 여러 칸을 모두 채운 내용. 파일 크기 제한(2MB)까지 채워도 멈추지 않는다
for (const gap of [' ', '\n', ' \n', '\t', '\n\n   ']) {
  const v = ('a' + gap.repeat(20000)).slice(0, 19999) + 'b';
  const rows = Array(12).fill(0);
  const st = tidy({
    type: 'hardware',
    learned: v,
    runSteps: rows.map(() => ({ text: 'x', code: v })),
    issues: rows.map(() => ({ title: 'x', summary: v, symptom: v, cause: v, solution: v })),
    tests: rows.map(() => ({ what: 'x', setup: v, measured: v })),
  });
  ok(JSON.stringify(st).length > 1.5e6, '시험할 내용이 너무 작음');
  const t = performance.now();
  for (const text of Object.values(generate(st).files)) toHtml(text, () => undefined);
  const ms = performance.now() - t;
  ok(ms < 2500, `${JSON.stringify(gap)} 를 길게 낀 글에서 ${Math.round(ms)}ms 걸림`);
}
eq(tidy({ type: 'software', features: Array(5000).fill({ title: 'a' }) }).features.length, LIMIT.list);

console.log(`통과: 확인 ${checks}개`);
