// 화면 동작: 질문 그리기, 자동 저장, 그림 처리, 미리보기, ZIP 내려받기와 불러오기.
(function () {
  'use strict';
  const SCHEMA = window.PORTFOLIO_SCHEMA;
  const Cloud = window.PortfolioCloud; // GitHub 연동 (js/cloud.js)
  const STORE_KEY = 'portfolio-editor:v1';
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
  const blank = () => ({ version: 1, type: 'software', images: {} });
  let state = blank();
  let step = 'basics';
  let rawView = false;
  const urls = {}; // 그림 id → 미리보기용 주소

  // 저장해 둔 내용을 지금 질문 형식에 맞춥니다. 글자로 저장된 칸을 항목 목록으로 바꿉니다.
  function normalize(st) {
    if (!['software', 'hardware'].includes(st.type)) st.type = 'software';
    st.images = st.images && typeof st.images === 'object' ? st.images : {};
    delete st.managed; // 저장소의 portfolio.json 에만 붙는 파일 목록
    const toList = (v, sep) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : typeof v === 'string' ? (sep ? v.split(sep) : [v]).map((x) => x.trim()).filter(Boolean) : []);
    st.why = toList(st.why);
    for (const k of ['keep', 'regret', 'try']) st[k] = toList(st[k], /\r?\n/);
    st.builtWith = toList(st.builtWith, ',');
    for (const sec of SCHEMA) for (const f of sec.fields) if (f.kind === 'list' && !Array.isArray(st[f.key])) delete st[f.key];
    return st;
  }

  const pick = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v[state.type] : v);
  const visible = (x) => !x.only || x.only === state.type;
  const sections = () => SCHEMA.filter(visible);

  // ---------- 그림 저장소 (IndexedDB) ----------
  const db = (() => {
    let opened;
    const open = () =>
      opened ||
      (opened = new Promise((resolve, reject) => {
        const req = indexedDB.open('portfolio-editor', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('images');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }));
    const run = async (mode, fn) => {
      const d = await open();
      return new Promise((resolve, reject) => {
        const tx = d.transaction('images', mode);
        const req = fn(tx.objectStore('images'));
        tx.oncomplete = () => resolve(req && req.result);
        tx.onerror = () => reject(tx.error);
      });
    };
    return {
      put: (id, blob) => run('readwrite', (s) => s.put(blob, id)),
      get: (id) => run('readonly', (s) => s.get(id)),
      del: (id) => run('readwrite', (s) => s.delete(id)),
      clear: () => run('readwrite', (s) => s.clear()),
    };
  })();

  // ---------- 저장 ----------
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(state));
      } catch (e) {
        toast('브라우저에 저장하지 못했습니다. ZIP 으로 내려받아 두세요.');
      }
    }, 300);
  }
  let previewTimer;
  const changeListeners = [];
  function changed() {
    save();
    changeListeners.forEach((fn) => fn());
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
    if (file.type === 'image/gif') return { blob: file, ext: 'gif' };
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
    try {
      const { blob, ext } = await processImage(file);
      await removeImage(target[key]);
      const id = 'img' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      await db.put(id, blob);
      state.images[id] = { ext };
      urls[id] = URL.createObjectURL(blob);
      target[key] = id;
      changed();
      renderForm();
    } catch (e) {
      toast(e.message);
    }
  }
  async function removeImage(id) {
    if (!id) return;
    delete state.images[id];
    if (urls[id]) URL.revokeObjectURL(urls[id]);
    delete urls[id];
    await db.del(id).catch(() => {});
  }
  async function loadUrls() {
    for (const id of Object.keys(state.images || {})) {
      const blob = await db.get(id).catch(() => null);
      if (blob) urls[id] = URL.createObjectURL(blob);
      else delete state.images[id]; // 그림이 사라졌으면 표시도 지움
    }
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
      control = el('input', { ...common, type: 'text', value: target[def.key] || '', oninput: (e) => ((target[def.key] = e.target.value), changed()) });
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
      control = el('textarea', { ...common, rows: def.rows || 3, class: def.mono ? 'mono' : null, spellcheck: def.mono ? 'false' : null, oninput: (e) => ((target[def.key] = e.target.value), changed()) });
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
    const input = el('input', { ...common, type: 'text', placeholder: '쓰고 Enter', autocomplete: 'off' });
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
      list.push(...fresh);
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
        'aria-label': `${label} ${i + 1}`,
        oninput: (e) => ((list[i] = e.target.value), fit(e.target), changed()),
        onkeydown: (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!list[i].trim()) return;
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
    box.append(el('button', { type: 'button', class: 'btn add-btn', onclick: () => (list.push(''), redraw(list.length - 1)) }, '+ 추가'));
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
      custom && el('input', { type: 'text', 'aria-label': pick(def.label) + ' 직접 입력', placeholder: def.otherHint || '', value, oninput: (e) => ((target[def.key] = e.target.value), changed()) })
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
      el('span', { class: 'image-text' }, has ? '그림이 들어 있습니다.' : '그림을 여기에 끌어다 놓거나 「그림 고르기」를 누릅니다.'),
      input,
      el('button', { type: 'button', class: 'btn small', onclick: () => input.click() }, has ? '바꾸기' : '그림 고르기'),
      has &&
        el(
          'button',
          {
            type: 'button',
            class: 'btn small',
            onclick: async () => {
              await removeImage(imgId);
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
                  onclick: async () => {
                    for (const c of def.cols) if (c.kind === 'image') await removeImage(item[c.key]);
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
    nav.replaceChildren();
    const items = sections().map((s) => ({ id: s.id, title: pick(s.title), on: hasContent(s) }));
    items.push({ id: 'export', title: Cloud && Cloud.available() ? '저장하기' : '내려받기' });
    for (const it of items) {
      nav.append(
        el(
          'button',
          { type: 'button', 'aria-current': it.id === step ? 'step' : null, onclick: () => go(it.id) },
          it.id === 'export' ? el('span', { class: 'dot', style: 'visibility:hidden' }) : el('span', { class: 'dot' + (it.on ? ' on' : '') }),
          it.title
        )
      );
    }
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

  // ---------- 내려받기 화면 ----------
  function exportView() {
    const out = PortfolioGen.generate(state);
    const missing = [];
    if (!String(state.name || '').trim()) missing.push('프로젝트 이름');
    if (!String(state.oneLine || '').trim()) missing.push('한 줄 소개');
    const paths = [...Object.keys(out.files), ...out.images.map((i) => i.path), 'portfolio.json'];
    const cloud = Cloud && Cloud.available();
    const check = missing.length ? el('div', { class: 'notice' }, '아직 비어 있습니다: ' + missing.join(', ')) : el('div', { class: 'notice ok' }, '꼭 필요한 항목을 모두 채웠습니다.');
    const files = [el('h2', {}, cloud ? '저장소에 올라가는 파일' : 'ZIP 에 들어가는 파일'), el('ul', { class: 'file-list' }, paths.map((p) => el('li', {}, p)))];
    const aiBtn = el('button', { type: 'button', class: 'btn', onclick: copyAiPrompt }, 'AI 에게 영어 교정 부탁하는 글 복사');
    const zipHow = [
      el(
        'ol',
        {},
        el('li', {}, '내려받은 ZIP 의 압축을 풉니다.'),
        el('li', {}, 'GitHub 에서 내 저장소를 열고 Add file → Upload files 를 누릅니다.'),
        el('li', {}, '압축을 푼 폴더 안의 파일과 폴더를 모두 골라 끌어다 놓습니다. 폴더 자체가 아니라 그 안의 내용을 올립니다.'),
        el('li', {}, '아래 Commit changes 를 누릅니다.')
      ),
      el('p', { class: 'hint' }, '이렇게 올리면 저장소에 원래 있던 자리 표시 그림과 쓰지 않는 파일은 그대로 남습니다. 쓰지 않는 것은 저장소에서 직접 지웁니다.'),
    ];
    const notes = el(
      'ul',
      {},
      el('li', {}, '저장소의 README.md 와 docs 안의 같은 이름 파일이 덮어써집니다. 코드 파일(src 등)은 건드리지 않습니다.'),
      el('li', {}, 'GitHub 에서 README 를 직접 고쳤다면 그 내용은 이 에디터로 가져올 수 없습니다. 고칠 때는 이 에디터에서 고쳐 다시 저장합니다.'),
      el('li', {}, '쓴 내용 원본은 저장소의 portfolio.json 에 들어 있습니다. 이 파일은 지우지 않습니다.'),
      el('li', {}, '프로젝트 종류를 바꾸면, 바꾼 종류의 문서에 쓰이지 않는 그림(예: 회로도)은 올라가지 않습니다.'),
      el('li', {}, '사진은 긴 쪽 ' + MAX_SIDE + '픽셀로 줄이고, 사진에 들어 있는 위치 정보를 지워서 넣습니다.'),
      el('li', {}, cloud ? '학원이나 다른 사람과 함께 쓰는 컴퓨터라면, 저장한 뒤 위쪽 「로그아웃」을 누릅니다. 이 브라우저에 남은 내용도 함께 지워집니다.' : '학원이나 다른 사람과 함께 쓰는 컴퓨터라면, 내려받은 뒤 위쪽 「새로 시작」으로 이 브라우저에 남은 내용을 지웁니다.')
    );
    if (cloud) {
      return el(
        'div',
        { class: 'export' },
        el('h1', { tabindex: '-1' }, '저장하기'),
        el('p', { class: 'intro' }, '쓴 내용을 파일로 만들어 내 GitHub 저장소에 커밋 하나로 올립니다.'),
        check,
        Cloud.exportSection(),
        el('div', { class: 'row' }, aiBtn),
        files,
        el('h2', {}, '알아 둘 것'),
        notes,
        el('details', { class: 'more' }, el('summary', {}, '로그인하지 않고 ZIP 으로 내려받아 올리기'), el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: downloadZip }, 'ZIP 내려받기')), zipHow, el('p', { class: 'hint' }, '이어서 쓸 때는 받은 ZIP 을 위쪽 「불러오기」로 엽니다.'))
      );
    }
    return el(
      'div',
      { class: 'export' },
      el('h1', { tabindex: '-1' }, '내려받기'),
      el('p', { class: 'intro' }, '쓴 내용을 저장소에 올릴 파일로 만들어 ZIP 하나로 내려받습니다.'),
      check,
      files,
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn primary', onclick: downloadZip }, 'ZIP 내려받기'), aiBtn),
      el('h2', {}, '내 저장소에 올리는 방법'),
      zipHow,
      el('h2', {}, '알아 둘 것'),
      notes,
      el('p', { class: 'hint' }, '다음에 이어서 쓰려면 이 ZIP 을 「불러오기」로 엽니다. ZIP 안의 portfolio.json 에 쓴 내용이 들어 있습니다.')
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
    const out = PortfolioGen.generate(state);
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
    const byPath = {};
    out.images.forEach((im) => (byPath[im.path] = urls[im.id]));
    const dir = currentFile.split('/').slice(0, -1);
    const resolve = (src) => {
      const parts = dir.slice();
      for (const seg of src.split('/')) seg === '..' ? parts.pop() : parts.push(seg);
      return byPath[parts.join('/')];
    };
    body.innerHTML = PortfolioMarkdown.toHtml(text, resolve);
  }

  // ---------- ZIP ----------
  const slug = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  async function buildZip() {
    const out = PortfolioGen.generate(state);
    const entries = Object.entries(out.files).map(([path, text]) => ({ path, data: MiniZip.encode(text) }));
    for (const im of out.images) {
      const blob = await db.get(im.id);
      if (blob) entries.push({ path: im.path, data: new Uint8Array(await blob.arrayBuffer()) });
    }
    entries.push({ path: 'portfolio.json', data: MiniZip.encode(JSON.stringify(state, null, 2) + '\n') });
    return MiniZip.create(entries);
  }
  async function downloadZip() {
    const bytes = await buildZip();
    const a = el('a', { href: URL.createObjectURL(new Blob([bytes], { type: 'application/zip' })), download: (slug(state.name) || 'project') + '-portfolio.zip' });
    document.body.append(a);
    a.click();
    setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 1000);
    toast('ZIP 을 내려받았습니다. 압축을 풀어 저장소에 올립니다.');
  }

  const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif' };
  // 에디터의 내용을 통째로 바꿉니다. images: [{ id, bytes }]
  async function applyState(next, images) {
    normalize(next);
    await db.clear();
    Object.keys(urls).forEach((id) => (URL.revokeObjectURL(urls[id]), delete urls[id]));
    for (const im of images || []) {
      const meta = next.images[im.id];
      if (meta) await db.put(im.id, new Blob([im.bytes], { type: MIME[meta.ext] || 'application/octet-stream' }));
    }
    state = next;
    await loadUrls();
    step = 'basics';
    clearTimeout(saveTimer);
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    render();
  }
  async function clearAll() {
    clearTimeout(saveTimer);
    localStorage.removeItem(STORE_KEY);
    await db.clear();
    Object.keys(urls).forEach((id) => (URL.revokeObjectURL(urls[id]), delete urls[id]));
    state = blank();
    step = 'basics';
    render();
  }
  async function imageBytes(id) {
    const blob = await db.get(id).catch(() => null);
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  }
  const hasAny = () => SCHEMA.some(hasContent) || Object.keys(state.images || {}).length > 0;
  async function loadFile(file) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let next;
      let zip = null;
      if (/\.json$/i.test(file.name)) next = JSON.parse(MiniZip.decode(bytes));
      else {
        zip = await MiniZip.read(bytes);
        const key = Object.keys(zip).find((k) => k === 'portfolio.json' || k.endsWith('/portfolio.json'));
        if (!key) throw new Error('이 ZIP 에는 portfolio.json 이 없습니다. 이 에디터로 내려받은 ZIP 을 골라 주세요.');
        next = JSON.parse(MiniZip.decode(zip[key]));
        zip.prefix = key.slice(0, -'portfolio.json'.length);
      }
      if (!next || typeof next !== 'object' || !['software', 'hardware'].includes(next.type)) throw new Error('포트폴리오 파일이 아닙니다.');
      normalize(next);
      const placed = PortfolioGen.planImages(next).placed;
      const found = [];
      if (zip) for (const im of placed) if (zip[zip.prefix + im.path]) found.push({ id: im.id, bytes: zip[zip.prefix + im.path] });
      await applyState(next, found);
      // 지금 종류의 문서에 쓰이는 그림 가운데 파일에 없던 것만 셉니다.
      const lost = placed.filter((im) => !state.images[im.id]).length;
      if (Cloud) Cloud.contentReplaced();
      toast(lost ? `불러왔습니다. 그림 ${lost}장은 파일에 없어 다시 넣어야 합니다.` : '불러왔습니다.');
    } catch (e) {
      toast(e instanceof SyntaxError ? '파일을 읽을 수 없습니다.' : e.message);
    }
  }

  async function copyAiPrompt() {
    const readme = PortfolioGen.generate(state).files['README.md'];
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

  async function start() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (saved && typeof saved === 'object') state = Object.assign(blank(), saved);
    } catch (e) {
      /* 저장된 내용을 읽지 못하면 빈 상태로 시작 */
    }
    normalize(state);
    await loadUrls();

    document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => setType(b.dataset.type)));
    $('#zip-btn').addEventListener('click', downloadZip);
    $('#load-input').addEventListener('change', (e) => {
      if (e.target.files[0]) loadFile(e.target.files[0]);
      e.target.value = '';
    });
    $('#raw-btn').addEventListener('click', (e) => {
      rawView = !rawView;
      e.target.setAttribute('aria-pressed', String(rawView));
      e.target.textContent = rawView ? '화면처럼 보기' : '원본 글자 보기';
      renderPreview();
    });
    const reset = $('#reset-btn');
    reset.addEventListener('click', async () => {
      if (!reset.classList.contains('armed')) {
        reset.classList.add('armed');
        reset.textContent = '정말 모두 지우기';
        setTimeout(() => (reset.classList.remove('armed'), (reset.textContent = '새로 시작')), 4000);
        return;
      }
      reset.classList.remove('armed');
      reset.textContent = '새로 시작';
      if (Cloud) Cloud.forget();
      await clearAll();
      toast('이 브라우저에 저장된 내용을 모두 지웠습니다.');
    });
    render();
    if (Cloud) Cloud.init({ el, toast, getState: () => state, applyState, clearAll, imageBytes, hasAny, render, onChange: (fn) => changeListeners.push(fn) });
  }

  // 시험과 점검에 쓰는 창구
  window.PortfolioEditor = {
    getState: () => state,
    setState: (next) => {
      state = normalize(Object.assign(blank(), next));
      changed();
      render();
    },
    buildZip,
    loadFile,
  };

  start();
})();
