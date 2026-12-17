// 미리보기용 마크다운 → HTML. 에디터가 만드는 파일에 나오는 문법만 다룹니다.
// 남이 쓴 저장소의 글도 들어오므로, 글이 태그나 속성이 되지 않게 합니다.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PortfolioMarkdown = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // 글 한 줄 → HTML. 문법을 한 번에 하나씩 떼어 내고, 남은 글은 모두 esc 를 거칩니다.
  // 만든 HTML 을 다시 치환하지 않습니다. 다시 치환하면 속성 안에 태그가 끼어들 수 있습니다.
  // 대괄호 안에는 대괄호를 받지 않습니다. 받으면 ![ 를 길게 되풀이한 글에서 화면이 멈춥니다.
  const INLINE = /<br>|&lt;|`([^`]+)`|!\[([^\[\]]*)\]\(([^)\s]+)\)|\[((?:!\[[^\[\]]*\]\([^)\s]+\)|[^\[\]])+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  // page(주소): 미리보기에 있는 다른 파일이면 그 경로. 그런 링크는 누를 수 있게 data-file 을 붙입니다.
  function inlineMd(text, resolve, page) {
    let out = '';
    let last = 0;
    for (const m of text.matchAll(INLINE)) {
      const [all, code, alt, src, label, href, bold] = m;
      out += esc(text.slice(last, m.index));
      last = m.index + all.length;
      if (code != null) out += `<code>${esc(code)}</code>`;
      else if (src != null) out += `<img alt="${esc(alt)}" src="${esc(resolve(src) || '')}">`;
      else if (href != null) {
        const file = page && page(href);
        const open = /^https?:\/\//.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">` : file ? `<a href="#" data-file="${esc(file)}">` : '<a>';
        out += open + inlineMd(label, resolve, page) + '</a>';
      } else if (bold != null) out += `<strong>${inlineMd(bold, resolve, page)}</strong>`;
      else out += all === '<br>' ? '<br>' : '&lt;';
    }
    return out + esc(text.slice(last));
  }
  const splitRow = (line) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.trim().replace(/\\\|/g, '|'));
  function mdToHtml(md, resolve, page) {
    const lines = md.split('\n');
    const out = [];
    let i = 0;
    const inl = (x) => inlineMd(x, resolve, page);
    while (i < lines.length) {
      const line = lines[i];
      let m;
      if (!line.trim()) i++;
      else if ((m = /^(#{1,6}) (.*)$/.exec(line))) {
        out.push(`<h${m[1].length}>${inl(m[2])}</h${m[1].length}>`);
        i++;
      } else if (line.startsWith('> ')) {
        out.push(`<blockquote><p>${inl(line.slice(2))}</p></blockquote>`);
        i++;
      } else if (line.startsWith('|') && /^\|[-| :]+\|$/.test(lines[i + 1] || '')) {
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].startsWith('|')) rows.push(splitRow(lines[i++]));
        out.push(`<table><thead><tr>${head.map((c) => `<th>${inl(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inl(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      } else if ((m = /^(`{3,})/.exec(line))) {
        const code = [];
        i++;
        while (i < lines.length && !(lines[i].startsWith(m[1]) && !lines[i].replace(/`/g, '').trim())) code.push(lines[i++]);
        i++;
        out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      } else if ((m = /^(- |\d+\. )/.exec(line))) {
        // 목록. 번호 아래에 들여 쓴 코드 블록과 그림은 그 항목 안에 넣습니다.
        const ordered = m[1] !== '- ';
        const marker = ordered ? /^\d+\. / : /^- /;
        const items = [];
        while (i < lines.length) {
          const cur = lines[i];
          const mk = marker.exec(cur);
          if (mk) items.push({ pad: mk[0].length, lines: [cur.slice(mk[0].length)] });
          else if (/^ {2,}\S/.test(cur)) items[items.length - 1].lines.push(cur.slice(Math.min(items[items.length - 1].pad, cur.search(/\S/))));
          else if (!cur.trim()) {
            let j = i;
            while (j < lines.length && !lines[j].trim()) j++;
            if (!(j < lines.length && (/^ {2,}\S/.test(lines[j]) || marker.test(lines[j])))) break;
            // 빈 줄 묶음을 한 번에 넘깁니다. 한 줄씩 넘기면 줄마다 끝까지 다시 찾아 느려집니다.
            for (; i < j; i++) items[items.length - 1].lines.push('');
            continue;
          } else break;
          i++;
        }
        const body = (it) => {
          while (it.lines.length && !it.lines[it.lines.length - 1].trim()) it.lines.pop();
          return it.lines.length === 1 && !/^`{3,}/.test(it.lines[0]) ? inl(it.lines[0]) : mdToHtml(it.lines.join('\n'), resolve, page);
        };
        out.push(`<${ordered ? 'ol' : 'ul'}>${items.map((it) => `<li>${body(it)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
      } else {
        // 표가 아닌데 | 로 시작하는 줄도 여기로 옵니다. 첫 줄은 무조건 넣어야 끝없이 돌지 않습니다.
        const para = [lines[i++]];
        while (i < lines.length && lines[i].trim() && !/^(#{1,6} |> |- |\d+\. |\||`{3,})/.test(lines[i])) para.push(lines[i++]);
        out.push(`<p>${para.map(inl).join('<br>')}</p>`);
      }
    }
    return out.join('\n');
  }

  return { toHtml: mdToHtml };
});
