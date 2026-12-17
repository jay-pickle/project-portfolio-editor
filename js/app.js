// 편집 화면: 질문 그리기, 그림 처리, 미리보기. 로그인과 저장은 js/cloud.js 가 맡습니다.
(function () {
  'use strict';
  const SCHEMA = window.PORTFOLIO_SCHEMA;
  const Cloud = window.PortfolioCloud; // 로그인 · 저장소 · 저장 (js/cloud.js)
  const { clean, compact, imageType, LIMIT } = window.PortfolioClean;
  const MAX_GIF = 10 * 1024 * 1024;
  const MAX_SIDE = 1600; // 그림의 긴 쪽 최대 픽셀

  const $ = (sel, root) => (root || document).querySelector(sel);
  const el = (tag, attrs, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (k === 'value') node.value = v;
      else if (k === 'checked') node.checked = !!v;
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid);
    return node;
  };

  // ---------- 상태 ----------
  const blank = () => clean({}, SCHEMA);
  let state = blank();
  let step = 'basics';
  let rawView = false;
  const urls = Object.create(null); // 그림 id → 미리보기용 주소
  const blobs = new Map(); // 그림 id → 그림

  const pick = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v[state.type] : v);
  const visible = (x) => !x.only || x.only === state.type;
  const sections = () => SCHEMA.filter(visible);

  // 만들어질 파일. 저장할 때처럼 빈 항목을 빼고 만들어야 미리보기의 번호가 저장한 파일과 같습니다.
  const output = () => PortfolioGen.generate(compact(state));

  // ---------- 바뀜 알리기 ----------
  // 바뀔 때마다 cloud.js 에 알리고, cloud.js 가 이 컴퓨터에 자동저장합니다.
  let previewTimer;
  function changed() {
    Cloud.changed();
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      renderPreview();
      renderNav();
    }, 200);
  }

  function toast(msg) {
    const node = $('#toast');
    node.textContent = msg;
    node.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('show'), 3500);
  }

  // ---------- 그림 처리 ----------
  // 모든 그림을 캔버스로 다시 그려 저장합니다. 크기를 줄이고, 사진에 들어 있는 위치 정보를 없앱니다.
  async function processImage(file) {
    // 이름이 아니라 내용으로 확인합니다. GIF 라고 적힌 사진을 그대로 넣으면 위치 정보가 남습니다.
    if (imageType(new Uint8Array(await file.slice(0, 16).arrayBuffer())) === 'gif') {
      if (file.size > MAX_GIF) throw new Error('GIF 는 10MB 까지 넣을 수 있습니다.');
      return { blob: new Blob([file], { type: 'image/gif' }), ext: 'gif' };
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch (e) {
      throw new Error('이 그림 형식은 열 수 없습니다. JPG 나 PNG 로 바꿔서 넣어 주세요. (아이폰 HEIC 사진은 열리지 않습니다)');
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    const png = file.type === 'image/png';
    if (!png) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, png ? 'image/png' : 'image/jpeg', 0.88));
    if (!blob) throw new Error('그림을 처리하지 못했습니다.');
    return { blob, ext: png ? 'png' : 'jpg' };
  }

  async function setImage(target, key, file) {
    if (!file || !file.type.startsWith('image/')) return toast('그림 파일을 골라 주세요.');
    const opened = state; // 그림을 처리하는 사이에 다른 저장소를 열었으면 넣지 않습니다
    try {
      const { blob, ext } = await processImage(file);
      if (state !== opened) return;
      removeImage(target[key]);
      const id = 'img' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      state.images[id] = { ext };
      blobs.set(id, blob);
      urls[id] = URL.createObjectURL(blob);
      target[key] = id;
      Cloud.imageChanged(id, blob);
      changed();
      renderForm();
    } catch (e) {
      toast(e.message);
    }
  }
  function removeImage(id) {
    if (!id) return;
    delete state.images[id];
    if (urls[id]) URL.revokeObjectURL(urls[id]);
    delete urls[id];
    blobs.delete(id);
    Cloud.imageChanged(id, null);
  }

  // ---------- 질문 그리기 ----------
  let uid = 0;
  function inputFor(def, target, sub) {
    const id = 'f' + ++uid;
    const label = pick(def.label);
    const hint = typeof def.hint === 'function' ? def.hint(target) : pick(def.hint);
    const to = pick(def.to);
    const head = el(def.kind === 'period' || def.kind === 'bullets' ? 'div' : 'label', { for: def.kind === 'period' || def.kind === 'bullets' ? null : id, class: 'label' }, label, def.required && el('span', { class: 'req' }, '꼭 필요'), to && el('span', { class: 'to' }, to));
    const hintNode = hint && el('p', { class: 'hint', id: id + 'h' }, hint);
    const common = { id, 'aria-describedby': hint ? id + 'h' : null };
    let control;
    if (def.kind === 'text') {
      control = el('input', { ...common, type: 'text', maxlength: LIMIT.text, value: target[def.key] || '', oninput: (e) => ((target[def.key] = e.target.value), changed()) });
    } else if (def.kind === 'date') {
      control = el('input', { ...common, type: 'date', value: target[def.key] || '', oninput: (e) => ((target[def.key] = e.target.value), changed()) });
    } else if (def.kind === 'period') {
      control = periodBox(id);
    } else if (def.kind === 'tags') {
      control = tagsBox(def, target, common);
    } else if (def.kind === 'bullets') {
      control = bulletsBox(def, target, label);
    } else if (def.kind === 'choice') {
      control = choiceBox(def, target, common);
    } else if (def.kind === 'textarea') {
      control = el('textarea', { ...common, maxlength: LIMIT.textarea, rows: def.rows || 3, class: def.mono ? 'mono' : null, spellcheck: def.mono ? 'false' : null, oninput: (e) => ((target[def.key] = e.target.value), changed()) });
      control.value = target[def.key] || '';
    } else if (def.kind === 'select') {
      control = el('select', { ...common, onchange: (e) => ((target[def.key] = e.target.value), changed()) }, def.options.map((o) => el('option', { value: o }, o || '고르기')));
      control.value = target[def.key] || '';
    } else if (def.kind === 'check') {
      control = el('input', { id, type: 'checkbox', checked: target[def.key], onchange: (e) => ((target[def.key] = e.target.checked), changed()) });
      return el('div', { class: 'sub check' }, control, el('label', { for: id }, label));
    } else if (def.kind === 'image') {
      control = imageBox(def, target, id);
    }
    const cls = sub ? 'sub' + (def.short ? ' short' : '') + (def.half ? ' half' : '') : 'field';
    return el('div', { class: cls }, head, hintNode, control);
  }

  // 만든 기간: 날짜 두 개를 고르면 README 에 들어갈 영어 글자로 바뀝니다.
  function periodBox(id) {
    const out = el('p', { class: 'readout', 'aria-live': 'polite' });
    const show = () => {
      const { periodStart: a, periodEnd: b } = state;
      const text = PortfolioGen.formatPeriod(a, b) || String(state.period || '').trim();
      const wrong = a && b && b < a;
      out.className = 'readout' + (wrong ? ' warn' : '');
      out.replaceChildren(...(wrong ? ['끝난 날이 시작한 날보다 빠릅니다. 날짜를 다시 골라 주세요.'] : text ? ['README 에 들어가는 글: ', el('strong', {}, text)] : ['날짜를 고르면 여기에 README 에 들어갈 글이 보입니다.']));
    };
    const pickDate = (key, text, inputId) =>
      el(
        'label',
        {},
        text,
        el('input', {
          id: inputId,
          type: 'date',
          value: state[key] || '',
          oninput: (e) => {
            state[key] = e.target.value;
            delete state.period;
            show();
            changed();
          },
        })
      );
    show();
    return el('div', {}, el('div', { class: 'period' }, pickDate('periodStart', '시작한 날', id), pickDate('periodEnd', '끝난 날', id + 'e')), out);
  }

  // 사용 기술: 하나 쓰고 Enter 를 누르면 등록됩니다. README 에는 쉼표로 이어져 들어갑니다.
  function tagsBox(def, target, common) {
    const list = (target[def.key] = Array.isArray(target[def.key]) ? target[def.key] : []);
    const input = el('input', { ...common, type: 'text', maxlength: LIMIT.text, placeholder: '쓰고 Enter', autocomplete: 'off' });
    const box = el('div', { class: 'tags', onclick: (e) => e.target === box && input.focus() });
    const draw = () => {
      box.querySelectorAll('.chip').forEach((n) => n.remove());
      list.forEach((text, i) => {
        input.before(
          el(
            'span',
            { class: 'chip' },
            text,
            el('button', { type: 'button', 'aria-label': text + ' 지우기', onclick: () => (list.splice(i, 1), draw(), changed(), input.focus()) }, '×')
          )
        );
      });
    };
    const commit = () => {
      const fresh = input.value.split(',').map((x) => x.trim()).filter((x) => x && !list.includes(x));
      input.value = '';
      if (!fresh.length) return;
      list.push(...fresh.slice(0, LIMIT.list - list.length));
      draw();
      changed();
    };
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        commit();
      } else if (e.key === 'Backspace' && !input.value && list.length) {
        list.pop();
        draw();
        changed();
      }
    });
    input.addEventListener('blur', commit);
    input.addEventListener('paste', () => setTimeout(() => input.value.includes(',') && commit()));
    box.append(input);
    draw();
    return box;
  }

  // 한 칸에 하나씩 쓰는 항목 목록. Enter 를 누르면 다음 칸이 생깁니다.
  function bulletsBox(def, target, label) {
    const list = (target[def.key] = Array.isArray(target[def.key]) ? target[def.key] : []);
    if (!list.length) list.push('');
    const box = el('div', { class: 'bullets', 'data-key': def.key });
    const fit = (ta) => ((ta.style.height = 'auto'), (ta.style.height = ta.scrollHeight + 2 + 'px'));
    const redraw = (focus) => {
      renderForm();
      const rows = $('#form').querySelectorAll(`.bullets[data-key="${def.key}"] textarea`);
      const node = rows[Math.max(0, Math.min(focus, rows.length - 1))];
      if (node) (node.focus(), node.setSelectionRange(node.value.length, node.value.length));
    };
    list.forEach((text, i) => {
      const ta = el('textarea', {
        rows: 1,
        maxlength: LIMIT.textarea,
        'aria-label': `${label} ${i + 1}`,
        oninput: (e) => ((list[i] = e.target.value), fit(e.target), changed()),
        onkeydown: (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!list[i].trim() || list.length >= LIMIT.list) return;
            list.splice(i + 1, 0, '');
            redraw(i + 1);
          } else if (e.key === 'Backspace' && !list[i] && list.length > 1) {
            e.preventDefault();
            list.splice(i, 1);
            changed();
            redraw(i - 1);
          }
        },
      });
      ta.value = text;
      box.append(
        el(
          'div',
          { class: 'bullet-row' },
          el('span', { class: 'mark', 'aria-hidden': 'true' }, '•'),
          ta,
          el('button', { type: 'button', class: 'icon-btn', 'aria-label': `${label} ${i + 1} 지우기`, disabled: list.length === 1 && !text, onclick: () => (list.splice(i, 1), changed(), redraw(i)) }, '지우기')
        )
      );
      requestAnimationFrame(() => fit(ta));
    });
    box.append(el('button', { type: 'button', class: 'btn add-btn', disabled: list.length >= LIMIT.list, onclick: () => (list.push(''), redraw(list.length - 1)) }, '+ 추가'));
    return box;
  }

  // 정해 둔 것 가운데 고르기. 목록에 없으면 「직접 입력」을 고릅니다.
  const OTHER = '__other';
  const customOpen = new WeakMap(); // 항목 → 직접 입력을 연 칸 이름
  const opened = (map, item, key) => !!(map.get(item) && map.get(item).has(key));
  const open = (map, item, key, on) => {
    const set = map.get(item) || new Set();
    on ? set.add(key) : set.delete(key);
    map.set(item, set);
  };
  function choiceBox(def, target, common) {
    const value = target[def.key] || '';
    const custom = (value && !def.options.some((o) => o.value === value)) || opened(customOpen, target, def.key);
    const select = el(
      'select',
      {
        ...common,
        onchange: (e) => {
          const v = e.target.value;
          const at = [...$('#form').querySelectorAll('.item')].indexOf(e.target.closest('.item'));
          open(customOpen, target, def.key, v === OTHER);
          target[def.key] = v === OTHER ? '' : v;
          changed();
          renderForm(); // 옆 칸의 예시가 고른 것에 맞게 바뀝니다
          const node = $('#form').querySelectorAll('.item')[at];
          const next = node && node.querySelector(v === OTHER ? '.choice input[type=text]' : '.choice select');
          if (next) next.focus();
        },
      },
      el('option', { value: '' }, '고르기'),
      def.options.map((o) => el('option', { value: o.value }, o.label)),
      el('option', { value: OTHER }, '직접 입력')
    );
    select.value = custom ? OTHER : value;
    return el(
      'div',
      { class: 'choice' },
      select,
      custom && el('input', { type: 'text', maxlength: LIMIT.text, 'aria-label': pick(def.label) + ' 직접 입력', placeholder: def.otherHint || '', value, oninput: (e) => ((target[def.key] = e.target.value), changed()) })
    );
  }
  const optionalOpen = new WeakMap(); // 항목 → 버튼을 눌러 연 칸 이름

  function imageBox(def, target, id) {
    const imgId = target[def.key];
    const has = imgId && urls[imgId];
    const input = el('input', { id, type: 'file', accept: 'image/*', hidden: true, onchange: (e) => setImage(target, def.key, e.target.files[0]) });
    const box = el(
      'div',
      { class: 'image-box' },
      has && el('img', { src: urls[imgId], alt: '' }),
      el('span', { class: 'image-text' }, has ? '그림이 들어 있습니다.' : imgId ? '이 컴퓨터에서 그림을 찾지 못했습니다. 그림을 다시 넣어 주세요.' : '그림을 여기에 끌어다 놓거나 「그림 고르기」를 누릅니다.'),
      input,
      el('button', { type: 'button', class: 'btn small', onclick: () => input.click() }, has ? '바꾸기' : '그림 고르기'),
      imgId &&
        el(
          'button',
          {
            type: 'button',
            class: 'btn small',
            onclick: () => {
              removeImage(imgId);
              target[def.key] = '';
              changed();
              renderForm();
            },
          },
          '지우기'
        )
    );
    box.addEventListener('dragover', (e) => (e.preventDefault(), box.classList.add('over')));
    box.addEventListener('dragleave', () => box.classList.remove('over'));
    box.addEventListener('drop', (e) => {
      e.preventDefault();
      box.classList.remove('over');
      setImage(target, def.key, e.dataTransfer.files[0]);
    });
    return box;
  }

  function listField(def) {
    const list = (state[def.key] = state[def.key] || []);
    const cols = def.cols.filter(visible);
    const label = pick(def.label);
    const to = pick(def.to);
    const hint = pick(def.hint);
    const wrap = el('div', { class: 'field' }, el('div', { class: 'label' }, label, to && el('span', { class: 'to' }, to)), hint && el('p', { class: 'hint' }, hint));
    const box = el('div', { class: 'list' });
    const move = (i, d) => {
      const [x] = list.splice(i, 1);
      list.splice(i + d, 0, x);
      changed();
      renderForm();
    };
    list.forEach((item, i) => {
      const title = (def.numbered ? def.numbered + ' ' : def.itemName + ' ') + (i + 1);
      box.append(
        el(
          'div',
          { class: 'item' },
          el(
            'div',
            { class: 'item-head' },
            el('strong', {}, title),
            el(
              'div',
              { class: 'item-tools' },
              el('button', { type: 'button', class: 'icon-btn', 'aria-label': title + ' 위로', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
              el('button', { type: 'button', class: 'icon-btn', 'aria-label': title + ' 아래로', disabled: i === list.length - 1, onclick: () => move(i, 1) }, '↓'),
              el(
                'button',
                {
                  type: 'button',
                  class: 'icon-btn',
                  'aria-label': title + ' 지우기',
                  onclick: () => {
                    for (const c of def.cols) if (c.kind === 'image') removeImage(item[c.key]);
                    list.splice(i, 1);
                    changed();
                    renderForm();
                  },
                },
                '지우기'
              )
            )
          ),
          itemGrid(cols, item)
        )
      );
    });
    box.append(
      el(
        'button',
        {
          type: 'button',
          class: 'btn add-btn',
          disabled: list.length >= LIMIT.list,
          onclick: () => {
            list.push({});
            changed();
            renderForm();
            const last = [...$('#form').querySelectorAll('.item')].filter((n) => wrapOf(n) === def.key).pop();
            if (last) (last.querySelector('input[type=text], textarea') || last).focus();
          },
        },
        '+ 추가'
      )
    );
    wrap.dataset.key = def.key;
    wrap.append(box);
    return wrap;
  }
  // 버튼을 눌러야 열리는 칸(optional)은, 내용이 없을 때 버튼으로만 보입니다.
  function itemGrid(cols, item) {
    const shown = (c) => !c.optional || item[c.key] || opened(optionalOpen, item, c.key);
    const hidden = cols.filter((c) => !shown(c));
    return el(
      'div',
      { class: 'item-grid' },
      cols.filter(shown).map((c) => inputFor(c, item, true)),
      hidden.length > 0 &&
        el(
          'div',
          { class: 'optional-row' },
          hidden.map((c) =>
            el(
              'button',
              {
                type: 'button',
                class: 'btn small',
                onclick: (e) => {
                  open(optionalOpen, item, c.key, true);
                  const at = [...$('#form').querySelectorAll('.item')].indexOf(e.target.closest('.item'));
                  renderForm();
                  const node = $('#form').querySelectorAll('.item')[at];
                  const target = node && node.querySelector(c.kind === 'image' ? '.image-box button' : 'textarea.mono');
                  if (target) target.focus();
                },
              },
              c.optional
            )
          )
        )
    );
  }
  const wrapOf = (node) => {
    const f = node.closest('.field');
    return f && f.dataset.key;
  };

  function hasContent(section) {
    const text = (x) => x && String(x).trim();
    const some = (v) => (Array.isArray(v) ? v.some((r) => (r && typeof r === 'object' ? Object.values(r).some(text) : text(r))) : text(v));
    return section.fields.filter(visible).some((f) => (f.keys || [f.key]).some((k) => some(state[k])));
  }

  function renderNav() {
    const nav = $('#nav');
    const items = [...sections().map((s) => ({ id: s.id, title: pick(s.title), on: hasContent(s) })), { id: 'export', title: '저장하기' }];
    // 목록이 그대로면 버튼을 다시 만들지 않습니다. 누르는 중인 버튼이 사라지면 클릭이 먹지 않습니다.
    const shape = JSON.stringify(items.map((it) => [it.id, it.title]));
    if (nav.dataset.shape !== shape) {
      nav.dataset.shape = shape;
      nav.replaceChildren(...items.map((it) => el('button', { type: 'button', onclick: () => go(it.id) }, el('span', { class: 'dot', style: it.id === 'export' ? 'visibility:hidden' : null }), it.title)));
    }
    items.forEach((it, i) => {
      const button = nav.children[i];
      it.id === step ? button.setAttribute('aria-current', 'step') : button.removeAttribute('aria-current');
      button.firstChild.classList.toggle('on', !!it.on);
    });
  }

  function go(id) {
    step = id;
    render();
    $('#form').scrollTop = 0;
    window.scrollTo(0, 0);
    const h = $('#form h1');
    if (h) h.focus();
  }

  function renderForm() {
    const form = $('#form');
    const keepScroll = form.scrollTop;
    form.replaceChildren();
    const order = [...sections().map((s) => s.id), 'export'];
    if (!order.includes(step)) step = order[0];
    if (step === 'export') form.append(exportView());
    else {
      const s = SCHEMA.find((x) => x.id === step);
      form.append(el('h1', { tabindex: '-1' }, pick(s.title)), el('p', { class: 'intro' }, pick(s.intro)));
      for (const f of s.fields.filter(visible)) form.append(f.kind === 'list' ? listField(f) : inputFor(f, state, false));
    }
    const i = order.indexOf(step);
    form.append(
      el(
        'div',
        { class: 'steps-foot' },
        i > 0 ? el('button', { type: 'button', class: 'btn', onclick: () => go(order[i - 1]) }, '← 이전') : el('span'),
        i < order.length - 1 ? el('button', { type: 'button', class: 'btn primary', onclick: () => go(order[i + 1]) }, '다음 →') : el('span')
      )
    );
    form.scrollTop = keepScroll;
  }

  function setType(type) {
    state.type = type;
    changed();
    render();
  }

  // ---------- 저장하기 화면 ----------
  function exportView() {
    const out = output();
    const missing = [];
    if (!String(state.name || '').trim()) missing.push('프로젝트 이름');
    if (!String(state.oneLine || '').trim()) missing.push('한 줄 소개');
    const paths = [...Object.keys(out.files), ...out.images.map((i) => i.path), 'portfolio.json'];
    return el(
      'div',
      { class: 'export' },
      el('h1', { tabindex: '-1' }, '저장하기'),
      el('p', { class: 'intro' }, '쓴 내용을 파일로 만들어 내 GitHub 저장소에 커밋 하나로 올립니다.'),
      missing.length ? el('div', { class: 'notice' }, '아직 비어 있습니다: ' + missing.join(', ')) : el('div', { class: 'notice ok' }, '꼭 필요한 항목을 모두 채웠습니다.'),
      Cloud.exportSection(),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: copyAiPrompt }, 'AI 에게 영어 교정 부탁하는 글 복사')),
      el('h2', {}, '저장소에 올라가는 파일'),
      el('ul', { class: 'file-list' }, paths.map((p) => el('li', {}, p))),
      el('h2', {}, '알아 둘 것'),
      el(
        'ul',
        {},
        el('li', {}, '쓰는 동안에는 이 컴퓨터의 이 브라우저에만 자동저장됩니다. 브라우저 기록을 지우면 사라지므로, 쓰고 나면 GitHub 에 저장합니다.'),
        el('li', {}, '다른 컴퓨터에서 이어 쓰려면 먼저 GitHub 에 저장합니다.'),
        el('li', {}, '저장소의 README.md 와 docs 안의 같은 이름 파일이 덮어써집니다. 코드 파일(src 등)은 건드리지 않습니다.'),
        el('li', {}, 'GitHub 에서 README 를 직접 고쳤다면 그 내용은 이 에디터로 가져올 수 없습니다. 고칠 때는 이 에디터에서 고쳐 다시 저장합니다.'),
        el('li', {}, '쓴 내용 원본은 저장소의 portfolio.json 에 들어 있습니다. 이 파일은 지우지 않습니다.'),
        el('li', {}, '프로젝트 종류를 바꾸면, 바꾼 종류의 문서에 쓰이지 않는 그림(예: 회로도)은 올라가지 않습니다.'),
        el('li', {}, '사진은 긴 쪽 ' + MAX_SIDE + '픽셀로 줄이고, 사진에 들어 있는 위치 정보를 지워서 넣습니다.')
      )
    );
  }

  // ---------- 미리보기 ----------
  let currentFile = 'README.md';
  // 탭 줄이 넘칠 때 더 있는 쪽 가장자리만 흐리게 합니다.
  function updateTabFade() {
    const tabs = $('#file-tabs');
    const max = tabs.scrollWidth - tabs.clientWidth;
    tabs.classList.toggle('more-left', tabs.scrollLeft > 1);
    tabs.classList.toggle('more-right', tabs.scrollLeft < max - 1);
  }
  (function bindTabScroll() {
    const tabs = $('#file-tabs');
    tabs.addEventListener('scroll', updateTabFade, { passive: true });
    // 마우스 휠을 위아래로 굴려도 탭 줄은 옆으로 움직입니다.
    tabs.addEventListener('wheel', (e) => {
      if (tabs.scrollWidth <= tabs.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      e.preventDefault();
      tabs.scrollLeft += e.deltaY;
    }, { passive: false });
    if (window.ResizeObserver) new ResizeObserver(updateTabFade).observe(tabs);
    else window.addEventListener('resize', updateTabFade);
  })();
  function renderPreview() {
    const tabs = $('#file-tabs');
    const body = $('#preview');
    const out = output();
    const names = Object.keys(out.files);
    if (!names.includes(currentFile)) currentFile = 'README.md';
    // 파일 목록이 바뀔 때만 탭을 다시 만듭니다.
    if (tabs.dataset.names !== names.join('|')) {
      tabs.dataset.names = names.join('|');
      tabs.replaceChildren(...names.map((n) => el('button', { type: 'button', role: 'tab', 'data-file': n, title: n, onclick: (e) => ((currentFile = n), renderPreview(), e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })) }, n)));
    }
    tabs.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.file === currentFile));
    });
    updateTabFade();
    const text = out.files[currentFile];
    if (rawView) {
      body.replaceChildren(el('pre', { class: 'raw' }, text));
      return;
    }
    const byPath = Object.create(null);
    out.images.forEach((im) => (byPath[im.path] = urls[im.id]));
    const dir = currentFile.split('/').slice(0, -1);
    const full = (src) => {
      const parts = dir.slice();
      for (const seg of src.split('/')) seg === '..' ? parts.pop() : parts.push(seg);
      return parts.join('/');
    };
    body.innerHTML = PortfolioMarkdown.toHtml(text, (src) => byPath[full(src)], (href) => (names.includes(full(href)) ? full(href) : ''));
  }
  // 문서 사이의 링크를 누르면 그 파일의 탭으로 갑니다.
  $('#preview').addEventListener('click', (e) => {
    const link = e.target.closest('a[data-file]');
    if (!link) return;
    e.preventDefault();
    currentFile = link.dataset.file;
    renderPreview();
    $('#preview').scrollTop = 0;
    const tab = $('#file-tabs [aria-selected="true"]');
    if (tab) (tab.scrollIntoView({ block: 'nearest', inline: 'nearest' }), tab.focus({ preventScroll: true }));
  });

  // ---------- cloud.js 와 주고받는 것 ----------
  // 에디터의 내용을 통째로 바꿉니다. next 는 clean 을 거친 내용, images 는 Map(그림 id → Blob) 입니다.
  function replaceState(next, images) {
    for (const id of Object.keys(urls)) (URL.revokeObjectURL(urls[id]), delete urls[id]);
    blobs.clear();
    for (const [id, blob] of images || []) (blobs.set(id, blob), (urls[id] = URL.createObjectURL(blob)));
    state = next;
    step = 'basics';
    clearTimeout(previewTimer);
    render();
  }
  async function imageBytes(id) {
    const blob = blobs.get(id);
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  }

  async function copyAiPrompt() {
    const readme = output().files['README.md'];
    const text =
      '아래는 내가 쓴 프로젝트 포트폴리오(README)입니다. 내용과 구조, 제목은 바꾸지 말고 영어 문법과 어색한 표현만 고쳐 주세요. ' +
      '고친 곳마다 무엇을 왜 고쳤는지 한국어로 짧게 알려 주세요. 내가 쓰지 않은 내용을 더하지 마세요.\n\n' +
      readme;
    try {
      await navigator.clipboard.writeText(text);
      toast('복사했습니다. ChatGPT 같은 대화형 AI 에 붙여 넣습니다.');
    } catch (e) {
      toast('복사하지 못했습니다. 미리보기에서 「원본 글자 보기」로 직접 복사해 주세요.');
    }
  }

  // ---------- 전체 그리기와 시작 ----------
  function render() {
    document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === state.type)));
    renderNav();
    renderForm();
    renderPreview();
  }

  document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => setType(b.dataset.type)));
  $('#raw-btn').addEventListener('click', (e) => {
    rawView = !rawView;
    e.target.setAttribute('aria-pressed', String(rawView));
    e.target.textContent = rawView ? '화면처럼 보기' : '원본 글자 보기';
    renderPreview();
  });

  // 시험과 점검에 쓰는 창구
  window.PortfolioEditor = {
    getState: () => state,
    setState: (next) => {
      state = clean(next, SCHEMA);
      Cloud.stateReplaced(state);
      changed();
      render();
    },
  };

  Cloud.init({ el, toast, getState: () => state, replaceState, blank, imageBytes, render });
})();
