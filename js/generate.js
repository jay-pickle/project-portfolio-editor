// 입력한 내용(state)을 저장소에 올릴 파일로 바꿉니다.
// 브라우저와 node 양쪽에서 불러 쓸 수 있는 순수 함수입니다: generate(state) → { files, images }
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PortfolioGen = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const t = (v) => (v == null ? '' : String(v)).trim();
  // 학생이 쓴 글 한 줄을 문서에 넣을 수 있게 다듬습니다. 코드(`…`) 안은 그대로 둡니다.
  //   HTML 태그와 주석: 뒤의 글을 숨기거나 모양을 바꾸지 못하게 글자로 둡니다(<br> 과 <주소> 는 그대로).
  //   그림 문법(![…](…), ![…][…]): 밖의 그림을 문서에 띄우지 못하게 링크로 바꿉니다. 그림은 에디터의 그림 칸으로 넣습니다.
  const safe = (line) =>
    line
      .split(/(`+[^`]*`+)/)
      .map((x, i) => (i % 2 ? x : x.replace(/<(?=[a-z/!?])(?!br ?\/?>|https?:)/gi, '&lt;').replace(/!\[([^\[\]]*)\](?=[(\[])/g, '[$1]')))
      .join('');
  // 줄바꿈을 sep 으로 잇습니다. 빈칸을 길게 넣은 글에서 느려지지 않게 줄 단위로 나눠 다룹니다.
  const oneLine = (v, sep) => t(v).split(/\r?\n/).map((l) => safe(l.trim())).filter(Boolean).join(sep);
  const inline = (v) => oneLine(v, ' ');
  // 여러 줄로 쓴 글: README 파일에서는 줄바꿈 하나가 사라지므로, 줄 끝에 공백 두 칸을 붙여 줄바꿈을 살립니다.
  // 코드 블록(``` 로 감싼 줄) 안은 손대지 않습니다.
  const para = (v) => {
    let fence = '';
    return t(v)
      .split(/\r?\n/)
      .map((raw) => {
        const l = raw.trimEnd();
        const mark = /^ {0,3}(`{3,}|~{3,})/.exec(l);
        if (fence) {
          if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !l.trim().slice(mark[1].length)) fence = '';
          return l;
        }
        if (mark) return (fence = mark[1]), l;
        return safe(l);
      })
      .join('\n')
      .replace(/([^\n])\n(?=[^\n])/g, '$1  \n');
  };
  const cell = (v) => oneLine(v, '<br>').replace(/\|/g, '\\|');
  // 코드(`…`)로 넣는 칸. 코드 안의 글자는 그대로 보이므로 다듬지 않습니다.
  const codeCell = (v) => t(v).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(' ').replace(/\|/g, '\\|');
  // 마크다운 표가 들어 있는지: 표의 첫 줄 바로 아래에 칸을 나누는 줄(|---|---|)이 있으면 표로 봅니다.
  const hasTable = (v) => {
    const lines = t(v).split(/\r?\n/).map((l) => l.trim());
    return lines.some((l, i) => i > 0 && lines[i - 1].startsWith('|') && /^\|[ \t:|-]+\|$/.test(l) && l.includes('-'));
  };
  // 붙여 넣은 측정 기록을 원래 모양대로 둡니다. 문서의 나머지를 깨뜨릴 수 있는 것만 고칩니다.
  //   제목: 가장 큰 제목이 base 단계가 되게 맞춥니다. 코드 블록: 닫지 않았으면 닫습니다.
  //   HTML 태그와 주석, 그림 문법: safe 와 같이 다룹니다.
  // title: 글에 처음 나온 제목, shaped: 제목이나 코드 블록이 있어 모양을 지켜야 하는 글인지
  function record(v, base) {
    const parts = []; // { line, text: 코드 블록 밖의 글인지, level: 제목이면 1~6 }
    let fence = '';
    for (const raw of t(v).replace(/\r\n?/g, '\n').split('\n')) {
      const line = raw.trimEnd();
      const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence || mark) {
        if (!fence) fence = mark[1];
        else if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !line.trim().slice(mark[1].length)) fence = '';
        parts.push({ line });
        continue;
      }
      const prev = parts[parts.length - 1];
      const under = /^ {0,3}(=+|-+)$/.exec(line);
      const atx = /^ {0,3}(#{1,6})(?: +(.*))?$/.exec(line);
      // 글 아래에 === 나 --- 를 그은 제목
      if (under && prev && prev.text && !prev.level && /^ {0,3}[^\s|>#*+-]/.test(prev.line)) {
        prev.level = under[1][0] === '=' ? 1 : 2;
        prev.line = prev.line.trim();
      } else parts.push(atx ? { line: atx[2] || '', text: true, level: atx[1].length } : { line, text: true });
    }
    const top = Math.min(7, ...parts.filter((p) => p.level).map((p) => p.level));
    const plain = safe;
    const out = parts.map((p) => (p.text ? (p.level ? '#'.repeat(Math.min(6, p.level - top + base)) + ' ' : '') + plain(p.line) : p.line));
    if (fence) out.push(fence);
    const head = parts.find((p) => p.level && t(p.line));
    return { text: out.join('\n'), title: head ? plain(head.line) : '', shaped: parts.some((p) => p.level || !p.text) };
  }
  // 한 칸에 하나씩 쓴 항목 목록. 빈 칸은 뺍니다.
  const items = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]).map((x) => (typeof x === 'string' ? x : '')).filter((x) => t(x));

  // 날짜(YYYY-MM-DD) 두 개 → "Jun 2026 – Aug 2026 (11 weeks)"
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const parseDate = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t(v));
    if (!m || +m[2] < 1 || +m[2] > 12) return null;
    return { y: +m[1], m: +m[2], day: Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 };
  };
  function formatPeriod(start, end) {
    const a = parseDate(start);
    let b = parseDate(end);
    if (a && b && b.day < a.day) b = null;
    const name = (d) => MONTHS[d.m - 1] + ' ' + d.y;
    if (a && b) {
      const weeks = Math.max(1, Math.round((b.day - a.day + 1) / 7));
      const span = name(a) === name(b) ? name(a) : name(a) + ' – ' + name(b);
      return `${span} (${weeks} ${weeks === 1 ? 'week' : 'weeks'})`;
    }
    if (a) return name(a) + ' – present';
    if (b) return name(b);
    return '';
  }

  const filled = (list, keys) => (list || []).filter((r) => r && keys.some((k) => t(r[k])));
  const chunk = (list, n) => {
    const out = [];
    for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
    return out;
  };

  function table(head, list, cols) {
    const line = (cells) => '| ' + cells.join(' | ') + ' |';
    return [
      line(head),
      '|' + head.map(() => '---').join('|') + '|',
      ...list.map((r) => line(cols.map((c) => (typeof c === 'function' ? c(r) : cell(r[c])) || ' '))),
    ].join('\n');
  }

  // 그림이 놓일 경로를 정합니다. 순서가 바뀌면 파일 이름도 따라 바뀝니다.
  function planImages(state) {
    const meta = state.images || {};
    const hw = state.type === 'hardware';
    const placed = [];
    const byId = Object.create(null);
    const put = (id, base) => {
      if (!id || !Object.prototype.hasOwnProperty.call(meta, id) || !meta[id] || byId[id]) return;
      const path = base + '.' + (meta[id].ext || 'jpg');
      byId[id] = path;
      placed.push({ id, path });
    };
    put(state.heroImage, 'docs/images/demo');
    (state.features || []).forEach((f, i) => put(f.image, 'docs/images/feature-' + (i + 1)));
    put(state.archImage, 'docs/images/' + (hw ? 'system' : 'architecture'));
    if (hw) {
      put(state.circuitImage, 'hardware/circuit');
      (state.buildLog || []).forEach((b, i) => put(b.image, 'docs/images/build-' + (i + 1)));
    }
    (state.devlog || []).forEach((d, i) => put(d.photo, 'docs/images/week-' + (i + 1)));
    (state.runSteps || []).forEach((r, i) => put(r && r.image, 'docs/images/run-' + (i + 1)));
    return { placed, byId };
  }

  const rel = (from, to) => {
    // from: 파일 경로, to: 저장소 맨 위 기준 경로 → from 에서 본 상대 경로
    const a = from.split('/').slice(0, -1);
    const b = to.split('/');
    while (a.length && b.length > 1 && a[0] === b[0]) {
      a.shift();
      b.shift();
    }
    return a.map(() => '..').concat(b).join('/');
  };

  function generate(state) {
    state = state || {};
    const hw = state.type === 'hardware';
    const { placed, byId } = planImages(state);
    const files = {};
    // 그림 설명 글자는 표와 링크 문법을 깨지 않게 다듬습니다.
    const altText = (v) => inline(v).replace(/[|\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    const img = (id, alt, from) => (byId[id] ? `![${altText(alt)}](${rel(from, byId[id])})` : '');

    const devlog = filled(state.devlog, ['date', 'goal', 'done', 'result', 'problem', 'next', 'photo', ...(hw ? ['record'] : [])]);
    const issues = filled(state.issues, ['title', 'summary', 'symptom', 'checks', 'cause', 'solution', 'beforeAfter', 'verification']);
    const features = filled(state.features, ['title', 'desc', 'image']);

    const tests = hw ? filled(state.tests, ['what', 'goal', 'setup', 'measured', 'result', 'changed']) : [];

    // ---------- docs/measurements/week-NN.md ----------
    // 측정 기록을 쓴 날만 파일이 생깁니다. 번호는 devlog 제목의 Week 번호와 같습니다.
    const records = new Map(); // devlog 항목 → { week, date, title, name }
    if (hw)
      devlog.forEach((d, i) => {
        if (!t(d.record)) return;
        const week = i + 1;
        const name = `week-${String(week).padStart(2, '0')}.md`;
        const { text, title, shaped } = record(d.record, 2);
        records.set(d, { week, date: d.date, title: altText(title) || 'Measurements', name });
        files['docs/measurements/' + name] = `# Week ${week} Measurements${t(d.date) ? ' — ' + inline(d.date) : ''}\n\nBack to [devlog](../devlog.md)\n\n${shaped || hasTable(d.record) ? text : para(d.record)}\n`;
      });

    // ---------- docs/devlog.md ----------
    if (devlog.length) {
      const out = ['# Devlog', ''];
      devlog.forEach((d, i) => {
        out.push(`## Week ${i + 1}${t(d.date) ? ' — ' + inline(d.date) : ''}`, '');
        const item = (label, v) => t(v) && out.push(`- **${label}** — ${inline(v)}`);
        item('Goal', d.goal);
        item('Done', d.done);
        item('Result', d.result);
        const r = records.get(d);
        if (r) out.push(`- **Measurements** — [${r.title}](measurements/${r.name})`);
        item('Problem', d.problem);
        item('Next', d.next);
        const photo = img(d.photo, 'Week ' + (i + 1), 'docs/devlog.md');
        if (photo) out.push('', photo);
        out.push('');
      });
      files['docs/devlog.md'] = out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
    }

    // ---------- docs/troubleshooting.md ----------
    if (issues.length) {
      const out = ['# Troubleshooting', ''];
      issues.forEach((s, i) => {
        out.push(`## ${i + 1}. ${inline(s.title) || 'Untitled'}`, '');
        const item = (label, v) => t(v) && out.push(`- **${label}** — ${inline(v)}`);
        item('Symptom', s.symptom);
        if (hw) item('Checks', s.checks);
        item('Cause', s.cause);
        item(hw ? 'Fix' : 'Solution', s.solution);
        if (!hw) item('Before & After', s.beforeAfter);
        item('Verification', s.verification);
        out.push('');
      });
      files['docs/troubleshooting.md'] = out.join('\n').trimEnd() + '\n';
    }

    // ---------- 하드웨어 전용 파일 ----------
    const bom = hw ? filled(state.bom, ['part', 'model', 'qty', 'role', 'why', 'link']) : [];
    const tools = hw ? filled(state.tools, ['text']) : [];
    const wiring = hw ? filled(state.wiring, ['part', 'partPin', 'boardPin', 'note']) : [];
    const power = hw ? filled(state.power, ['source', 'voltage', 'powers']) : [];
    const cad = hw ? filled(state.cad, ['file', 'part', 'qty', 'notes']) : [];
    const buildLog = hw ? filled(state.buildLog, ['title', 'image', 'caption']) : [];
    const hasCircuit = hw && !!byId[state.circuitImage];

    if (bom.length || tools.length) {
      const out = ['# Bill of Materials', ''];
      if (bom.length) {
        out.push(
          table(['#', 'Part', 'Model / Spec', 'Qty', 'Role', 'Where to buy'], bom, [
            (r) => String(bom.indexOf(r) + 1),
            'part',
            'model',
            'qty',
            'role',
            // 주소에 빈칸·괄호·꺾쇠가 있으면 링크 문법을 벗어나 글이 HTML 이 될 수 있어, 그때는 글자로 둡니다.
            (r) => (/^https?:\/\/[^\s<>()|`]+$/.test(t(r.link)) ? `[link](${t(r.link)})` : cell(r.link)),
          ]),
          ''
        );
      }
      if (tools.length) out.push('## Tools', '', ...tools.map((x) => '- ' + inline(x.text)), '');
      files['hardware/BOM.md'] = out.join('\n').trimEnd() + '\n';
    }

    if (hasCircuit || wiring.length || power.length || t(state.powerCaution)) {
      const out = ['# Wiring', ''];
      if (hasCircuit) out.push(img(state.circuitImage, 'Circuit diagram', 'hardware/wiring.md'), '');
      if (wiring.length) {
        out.push('## Pin Connections', '', table(['Part', 'Part pin', 'Board pin', 'Note'], wiring, ['part', 'partPin', 'boardPin', 'note']), '');
      }
      if (power.length || t(state.powerCaution)) {
        out.push('## Power', '');
        if (power.length) out.push(table(['Source', 'Voltage', 'Powers'], power, ['source', 'voltage', 'powers']), '');
        if (t(state.powerCaution)) out.push('- **Cautions** — ' + inline(state.powerCaution), '');
      }
      files['hardware/wiring.md'] = out.join('\n').trimEnd() + '\n';
    }

    if (cad.length) {
      files['cad/README.md'] =
        ['# 3D Models', '', table(['File', 'Part', 'Qty', 'Print notes'], cad, [(r) => (t(r.file) ? '`' + codeCell(r.file) + '`' : ''), 'part', 'qty', 'notes'])].join('\n') + '\n';
    }

    if (tests.length || records.size) {
      const out = ['# Test Log', ''];
      const pasted = []; // 빈 줄을 정리한 다음에 끼워 넣어, 붙여 넣은 글의 빈 줄을 그대로 둡니다
      tests.forEach((x, i) => {
        out.push(`## ${i + 1}. ${inline(x.what) || 'Untitled'}`, '');
        const item = (label, v) => t(v) && out.push(`- **${label}** — ${inline(v)}`);
        item('Goal', x.goal);
        item('Setup', x.setup);
        const lines = t(x.measured).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        if (hasTable(x.measured)) out.push('', '\u0000' + (pasted.push(record(x.measured, 3).text) - 1) + '\u0000', '');
        else if (lines.length) {
          out.push('', table(['Try', 'Measured'], lines.map((l, k) => ({ n: String(k + 1), l })), ['n', 'l']), '');
        }
        item('Result', x.result);
        item('What I changed after this test', x.changed);
        out.push('');
      });
      if (records.size) {
        const row = [(r) => String(r.week), 'date', (r) => `[${r.title}](measurements/${r.name})`];
        out.push('## Measurement Records', '', table(['Week', 'Date', 'Record'], [...records.values()], row));
      }
      files['docs/test-log.md'] = out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd().replace(/\u0000(\d+)\u0000/g, (m, k) => pasted[+k]) + '\n';
    }

    // ---------- README.md ----------
    const R = [];
    const push = (...lines) => R.push(...lines);
    const section = (title, body) => {
      const lines = body.filter((x) => x !== null && x !== undefined && x !== false);
      if (lines.some((x) => t(x))) push('## ' + title, '', ...lines, '');
    };

    push('# ' + (inline(state.name) || 'Project Name'), '');
    if (t(state.oneLine)) push('> ' + inline(state.oneLine), '');
    const hero = img(state.heroImage, hw ? 'Finished build' : 'Demo', 'README.md');
    if (hero) push(hero, '');

    const info = [
      [hw ? 'Demo video' : 'Live / Demo', state.demoLink],
      ['Period', formatPeriod(state.periodStart, state.periodEnd) || state.period],
      hw ? ['Board', state.board] : null,
      ['Built with', items(state.builtWith).map(inline).join(', ')],
      ['Made by', state.madeBy],
    ].filter((r) => r && t(r[1]));
    if (info.length) push(table(['Item', 'Detail'], info, [(r) => `**${r[0]}**`, (r) => cell(r[1])]), '');

    // 한 칸만 쓰면 줄글, 여러 칸이면 목록
    const why = items(state.why);
    section('Why', [why.length > 1 ? why.map((x) => '- ' + inline(x)).join('\n') : para(why[0])]);

    // 기능
    const featBody = [];
    const named = features.filter((f) => t(f.title) || t(f.desc));
    if (named.length) {
      featBody.push(
        named
          .map((f) => (t(f.title) && t(f.desc) ? `- **${inline(f.title)}** — ${inline(f.desc)}` : `- ${t(f.title) ? '**' + inline(f.title) + '**' : inline(f.desc)}`))
          .join('\n'),
        ''
      );
    }
    const pictured = features.filter((f) => byId[f.image]);
    chunk(pictured, 3).forEach((group) => {
      featBody.push(
        table(
          group.map((f) => cell(f.title) || 'Feature ' + ((state.features || []).indexOf(f) + 1)),
          [group],
          group.map((f, k) => () => img(group[k].image, inline(group[k].title) || 'Feature', 'README.md'))
        ),
        ''
      );
    });
    section(hw ? 'What It Does' : 'Features', featBody.length ? featBody.slice(0, -1) : []);

    // 동작 원리
    const howBody = [];
    const arch = img(state.archImage, hw ? 'System diagram' : 'Architecture', 'README.md');
    if (arch) howBody.push(arch, '');
    if (hw) {
      const steps = filled(state.steps, ['text']);
      if (steps.length) howBody.push(steps.map((s, i) => `${i + 1}. ${inline(s.text)}`).join('\n'), '');
    } else {
      const parts = filled(state.parts, ['part', 'used', 'role']);
      if (parts.length) howBody.push(table(['Part', 'What I used', 'What it does'], parts, ['part', 'used', 'role']), '');
    }
    section('How It Works', howBody.length ? howBody.slice(0, -1) : []);

    if (hw) {
      // Hardware
      const H = [];
      const mainParts = bom.some((r) => r.main) ? bom.filter((r) => r.main) : bom;
      if (mainParts.length) {
        H.push('### Parts', '', table(['Part', 'Role', 'Why I chose it'], mainParts, [(r) => cell([t(r.part), t(r.model)].filter(Boolean).join(' — ')), 'role', 'why']), '');
        H.push('Full parts list: [hardware/BOM.md](hardware/BOM.md)', '');
      }
      if (files['hardware/wiring.md']) {
        H.push('### Circuit', '');
        if (hasCircuit) H.push(img(state.circuitImage, 'Circuit diagram', 'README.md'), '');
        H.push('Pin connections and power: [hardware/wiring.md](hardware/wiring.md)', '');
      }
      if (t(state.enclosure) || cad.length) {
        H.push('### Enclosure', '');
        if (t(state.enclosure)) H.push(para(state.enclosure), '');
        if (cad.length) H.push('3D model files: [cad/](cad/)', '');
      }
      section('Hardware', H.length ? H.slice(0, -1) : []);

      // Firmware
      const F = [];
      const fw = filled(state.firmwareFiles, ['file', 'does']);
      if (fw.length) F.push(table(['File', 'What it does'], fw, [(r) => (t(r.file) ? '`' + codeCell(r.file) + '`' : ''), 'does']), '');
      const bullets = [];
      if (t(state.mainLogic)) bullets.push('- **Main logic** — ' + inline(state.mainLogic));
      if (t(state.libraries)) bullets.push('- **Libraries** — ' + inline(state.libraries));
      if (bullets.length) F.push(bullets.join('\n'), '');
      section('Firmware', F.length ? F.slice(0, -1) : []);

      // Build Log
      const B = [];
      chunk(buildLog, 3).forEach((group) => {
        const head = group.map((b) => `${buildLog.indexOf(b) + 1}. ${cell(b.title) || 'Step'}`);
        const rows = [];
        if (group.some((b) => byId[b.image])) rows.push(group.map((b) => img(b.image, inline(b.title) || 'Build step', 'README.md')));
        if (group.some((b) => t(b.caption))) rows.push(group.map((b) => cell(b.caption)));
        if (!rows.length) rows.push(group.map(() => ''));
        B.push(table(head, rows, group.map((_, k) => (r) => r[k])), '');
      });
      if (B.length && files['docs/devlog.md']) B.push('Full weekly log: [docs/devlog.md](docs/devlog.md)', '');
      section('Build Log', B.length ? B.slice(0, -1) : []);

      // Test Results
      const T = [];
      if (files['docs/test-log.md']) {
        // 목표와 통과 여부가 있는 시험만 표에 올립니다. 나머지 측정은 docs/test-log.md 에서 찾아갑니다.
        const judged = tests.filter((x) => t(x.goal) && t(x.pass));
        if (judged.length) T.push(table(['What I tested', 'Goal', 'Result', 'Pass'], judged, ['what', 'goal', 'result', 'pass']), '');
        T.push('Full test records: [docs/test-log.md](docs/test-log.md)', '');
      }
      section('Test Results', T.length ? T.slice(0, -1) : []);
    } else {
      // Process
      const P = [];
      const done = devlog.filter((d) => t(d.done) || t(d.result));
      if (done.length) {
        P.push(table(['Week', 'What I did', 'Result'], done, [(r) => String(devlog.indexOf(r) + 1), 'done', 'result']), '');
      }
      if (files['docs/devlog.md']) P.push('Full weekly log: [docs/devlog.md](docs/devlog.md)', '');
      section('Process', P.length ? P.slice(0, -1) : []);
    }

    // Challenges
    const C = [];
    issues.forEach((s, i) => {
      C.push(`### ${i + 1}. ${inline(s.title) || 'Untitled'}`, '');
      const summary = para(s.summary) || [s.symptom, s.cause, s.solution].map(inline).filter(Boolean).map((x) => (/[.!?。]$/.test(x) ? x : x + '.')).join(' ');
      if (summary) C.push(summary, '');
    });
    if (issues.length) C.push('Full troubleshooting notes: [docs/troubleshooting.md](docs/troubleshooting.md)', '');
    section('Challenges', C.length ? C.slice(0, -1) : []);

    // Retrospective
    const retro = [];
    [
      ['Keep', state.keep],
      ['Regret', state.regret],
      ['Try', state.try],
    ].forEach(([label, v]) => {
      const list = items(v);
      if (list.length) retro.push(`**${label}**`, '', list.map((x) => '- ' + inline(x)).join('\n'), '');
    });
    section('Retrospective', retro.length ? retro.slice(0, -1) : []);

    section('What I Learned', [para(state.learned)]);

    // 실행 방법
    // 단계마다 코드 블록과 그림을 붙일 수 있습니다. 붙인 것은 번호 아래에 들여 써야 번호가 이어집니다.
    const run = [];
    if (hw && files['hardware/BOM.md']) run.push({ text: 'Get the parts in [hardware/BOM.md](hardware/BOM.md).' });
    if (hw && files['hardware/wiring.md']) run.push({ text: 'Connect them as shown in [hardware/wiring.md](hardware/wiring.md).' });
    filled(state.runSteps, ['text', 'code', 'image']).forEach((r) => run.push(r));
    const codeSlots = [];
    const steps = run
      .map((r, i) => {
        const pad = ' '.repeat(`${i + 1}. `.length);
        const blocks = [];
        if (t(r.text)) blocks.push(inline(r.text));
        const code = String(r.code == null ? '' : r.code).replace(/\r\n?/g, '\n').replace(/^\n+/, '').trimEnd();
        if (code) {
          const longest = Math.max(0, ...(code.match(/`+/g) || []).map((x) => x.length));
          const fence = '`'.repeat(Math.max(3, longest + 1));
          codeSlots.push([fence, ...code.split('\n'), fence].map((l, k) => (k ? pad : '') + l).map((l) => l.trimEnd()).join('\n'));
          blocks.push('\u0000' + (codeSlots.length - 1) + '\u0000');
        }
        const picture = img(r.image, 'Step ' + (i + 1), 'README.md');
        if (picture) blocks.push(picture);
        return blocks.length ? { n: blocks.length, text: `${i + 1}. ` + blocks.join('\n\n' + pad) } : null;
      })
      .filter(Boolean);
    section(hw ? 'Build It Yourself' : 'How to Run', steps.length ? [steps.map((x) => x.text).join(steps.some((x) => x.n > 1) ? '\n\n' : '\n')] : []);

    // 빈 줄을 정리한 다음에 코드 블록을 끼워 넣어, 코드 안의 빈 줄을 그대로 둡니다.
    files['README.md'] =
      R.join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trimEnd()
        .replace(/\u0000(\d+)\u0000/g, (m, k) => codeSlots[+k]) + '\n';

    // README 를 맨 앞에 두고 나머지는 경로 순서로
    const ordered = { 'README.md': files['README.md'] };
    Object.keys(files).sort().forEach((k) => (ordered[k] = files[k]));
    return { files: ordered, images: placed };
  }

  return { generate, planImages, formatPeriod };
});
