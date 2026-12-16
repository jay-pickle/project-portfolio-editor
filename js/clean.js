// 밖에서 온 내용(저장소의 portfolio.json, 이 컴퓨터의 초안)을 지금 질문 형식에 맞춥니다.
// 질문 목록(schema.js)에 있는 칸만, 정해진 형식과 길이로 새로 만듭니다. 나머지는 버립니다.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PortfolioClean = api;
})(typeof self !== 'undefined' ? self : this, function () {
  // 입력 칸에도 같은 길이를 걸어 두므로, 에디터로 쓴 글은 여기서 잘리지 않습니다.
  const LIMIT = { text: 2000, textarea: 20000, list: 200 };
  const TYPES = ['software', 'hardware'];
  const EXTS = ['png', 'jpg', 'gif'];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  // NUL 글자는 js/generate.js 가 코드 블록 자리를 표시할 때 씁니다. 글에 들어 있으면 뺍니다.
  const str = (v, max) => (typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : '').replace(/\u0000/g, '').slice(0, max);
  // 예전 형식: 목록이 한 덩어리 글자로 저장된 칸
  const strings = (v, sep) =>
    (Array.isArray(v) ? v : typeof v === 'string' ? (sep ? v.split(sep) : [v]).map((x) => x.trim()).filter(Boolean) : [])
      .filter((x) => typeof x === 'string')
      .slice(0, LIMIT.list)
      .map((x) => str(x, LIMIT.textarea));

  // 그림 파일의 앞부분으로 실제 종류를 알아냅니다. 이름이나 적어 둔 종류는 믿지 않습니다.
  function imageType(b) {
    const starts = (...sig) => b && b.length >= sig.length && sig.every((x, i) => b[i] === x);
    if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
    if (starts(0xff, 0xd8, 0xff)) return 'jpg';
    if (starts(0x47, 0x49, 0x46, 0x38)) return 'gif';
    return null;
  }

  function clean(raw, schema) {
    const src = isObject(raw) ? raw : {};
    const get = (o, k) => (own(o, k) ? o[k] : undefined);
    const meta = isObject(get(src, 'images')) ? src.images : {};
    const out = { version: 1, type: TYPES.includes(get(src, 'type')) ? src.type : 'software', images: {} };
    // 그림 하나는 한 칸에서만 씁니다. 두 칸이 같은 그림을 가리키면 한쪽을 지울 때 다른 쪽도 사라집니다.
    const image = (id) => {
      if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(id) || !own(meta, id) || own(out.images, id)) return '';
      if (!isObject(meta[id]) || !EXTS.includes(meta[id].ext)) return '';
      out.images[id] = { ext: meta[id].ext };
      return id;
    };
    const value = (def, v) => {
      if (def.kind === 'image') return image(v);
      if (def.kind === 'check') return v === true;
      if (def.kind === 'select') return def.options.includes(v) ? v : '';
      if (def.kind === 'bullets') return strings(v, def.key === 'why' ? null : /\r?\n/);
      if (def.kind === 'tags') return strings(v, ',');
      return str(v, def.kind === 'textarea' ? LIMIT.textarea : LIMIT.text);
    };
    const copy = (def, from, to) => {
      const v = get(from, def.key);
      if (v === undefined || v === null) return;
      to[def.key] = value(def, v);
    };
    for (const sec of schema) {
      for (const def of sec.fields) {
        if (def.kind === 'period') {
          for (const k of def.keys) if (get(src, k) != null) out[k] = str(src[k], LIMIT.text);
        } else if (def.kind === 'list') {
          const list = get(src, def.key);
          if (!Array.isArray(list)) continue;
          out[def.key] = list
            .filter(isObject)
            .slice(0, LIMIT.list)
            .map((item) => {
              const row = {};
              for (const c of def.cols) copy(c, item, row);
              return row;
            });
        } else copy(def, src, out);
      }
    }
    return out;
  }

  // 저장소에 올릴 때 씁니다. 빈 칸을 빼서, 화면을 열어 보기만 했는데 파일이 바뀐 것으로 나오지 않게 합니다.
  // clean 을 거친 내용을 넣으면 칸의 순서도 늘 같습니다.
  function compact(state) {
    const out = {};
    for (const [k, v] of Object.entries(state)) {
      if (k === 'version' || k === 'type' || k === 'images') out[k] = v;
      else if (Array.isArray(v)) {
        const list = v.map((x) => (isObject(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => y))  : x)).filter((x) => (isObject(x) ? Object.keys(x).length : String(x).trim()));
        if (list.length) out[k] = list;
      } else if (v) out[k] = v;
    }
    return out;
  }

  return { clean, compact, imageType, LIMIT, EXTS };
});
