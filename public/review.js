// 审查台：一个需求的代码导读、自测报告、需求主线和其他材料放在一个页面，按标签切换。
// 地址：#/<单号>/review[/<页面 id>[/<锚点>]]，页面 id 见 lib/notes.mjs 的 reviewPages。
// 导读和报告是各需求自己生成的 HTML，放在 iframe 里原样显示；它们的标记由 /hub-shim.js 存进文件。
// 两页之间的链接（导读「验证情况」→ 报告用例、报告 → 导读章节）在这里拦下来，切标签再定位。

export function createReview({ h, icon, app }) {
  const rs = { key: null, info: null, error: null, root: null, panels: new Map(), current: null, doc: null, tabsEl: null, statusEl: null, md: new Map() };

  const enc = (s) => encodeURIComponent(s);
  const fileUrl = (rel) => `/notes/${enc(rs.key)}/${rel.split('/').map(enc).join('/')}`;
  const hashFor = (id, anchor) => `#/${enc(rs.key)}/review${id ? `/${enc(id)}` : ''}${anchor ? `/${enc(anchor)}` : ''}`;
  const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString('zh-CN', { hour12: false }) : '');
  const isDoc = (id) => /^doc-\d+$/.test(id || '');

  // 标签：导读、报告、主线各一个；其他 md 材料合成一个「材料」标签
  function tabsOf(info) {
    const tabs = info.pages.filter((p) => !isDoc(p.id)).map((p) => ({ id: p.id, label: p.label, stale: p.basis && (p.basis.state === 'stale' || p.basis.state === 'diverged') }));
    const docs = info.pages.filter((p) => isDoc(p.id));
    if (docs.length) tabs.push({ id: 'docs', label: '材料', count: docs.length });
    return tabs;
  }

  async function load(key) {
    rs.key = key;
    rs.info = null;
    rs.error = null;
    rs.panels = new Map();
    rs.current = null;
    rs.doc = null;
    try {
      const res = await fetch(`/api/review/${enc(key)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status === 404 ? '没有这个需求的台账' : `HTTP ${res.status}`);
      rs.info = await res.json();
    } catch (e) {
      rs.error = `读取审查材料失败：${e.message}`;
    }
  }

  // ---------- 标记保存状态（iframe 里的注入脚本发消息过来） ----------
  function setStatus(state, extra) {
    if (!rs.statusEl) return;
    rs.statusEl.classList.toggle('warn', state === 'error');
    rs.statusEl.textContent =
      state === 'saving' ? '正在保存标记…' : state === 'saved' ? `标记已存进文件 ${timeOf(extra)}` : state === 'error' ? `标记没保存上：${extra || '控制台连不上'}` : rs.info?.marks?.updatedAt ? `标记存在文件里，上次 ${new Date(rs.info.marks.updatedAt).toLocaleString('zh-CN', { hour12: false })}` : '标记会存进文件';
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.type !== 'mpd-marks' || d.key !== rs.key) return;
    setStatus(d.state, d.extra);
  });

  // ---------- 页面之间的链接 ----------
  function targetOf(href) {
    let u;
    try {
      u = new URL(href, location.href);
    } catch {
      return null;
    }
    if (u.origin !== location.origin) return null;
    let p;
    try {
      p = decodeURIComponent(u.pathname);
    } catch {
      return null;
    }
    const pre = `/notes/${rs.key}/`;
    if (!p.startsWith(pre)) return null;
    const rel = p.slice(pre.length);
    const page = rs.info.pages.find((x) => x.path === rel);
    let hash = '';
    try {
      hash = decodeURIComponent(u.hash.slice(1));
    } catch {
      hash = u.hash.slice(1);
    }
    return { page, rel, hash };
  }

  function go(id, anchor) {
    history.replaceState(null, '', hashFor(id, anchor));
    select(id, anchor);
  }

  // iframe 里点链接：指向另一页的，切标签；指向证据文件（截图、录屏）的，新开窗口，免得把导读本身挤走
  function hookFrame(iframe, page) {
    iframe.addEventListener('load', () => {
      let doc;
      try {
        doc = iframe.contentDocument;
      } catch {
        return;
      }
      if (!doc) return;
      doc.addEventListener(
        'click',
        (e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
          if (!a || a.hasAttribute('download')) return;
          const t = targetOf(a.href);
          if (!t) return;
          if (t.page && t.page.id === page.id) return; // 同一页里的锚点，页面自己处理
          e.preventDefault();
          if (t.page) go(t.page.id, t.hash);
          else window.open(a.href, '_blank', 'noopener');
        },
        true,
      );
    });
  }

  function frameGoto(iframe, anchor) {
    if (!anchor) return;
    try {
      const w = iframe.contentWindow;
      if (decodeURIComponent(w.location.hash.slice(1)) === anchor) {
        // 同一个锚点再点一次：页面收不到 hashchange，替它补发（报告靠它把筛选切回「全部」再定位）
        w.dispatchEvent(new HashChangeEvent('hashchange'));
        const el = w.document.getElementById(anchor);
        if (el) el.scrollIntoView({ block: 'center' });
      } else {
        // 用完整地址：从这里调用时，相对地址「#xx」会按控制台自己的地址解析，把 iframe 跳成控制台
        const u = new URL(w.location.href);
        u.hash = anchor;
        w.location.replace(u.href);
      }
    } catch {}
  }

  // ---------- Markdown（只认常用写法；内容一律当文字，不当 HTML） ----------
  function inline(text, base) {
    const out = [];
    const re = /(`[^`]+`)|(!\[([^\]]*)\]\(([^)\s]+)\))|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(https?:\/\/[^\s<>()（）]+)/g;
    let last = 0;
    let m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      if (m[1]) out.push(h('code', null, m[1].slice(1, -1)));
      else if (m[2]) out.push(mdImage(m[4], m[3], base));
      else if (m[5]) out.push(mdLink(m[7], inline(m[6], base), base));
      else if (m[8]) out.push(h('strong', null, inline(m[9], base)));
      else if (m[10]) out.push(mdLink(m[10], m[10], base));
      last = re.lastIndex;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }
  const resolve = (url, base) => {
    try {
      return new URL(url, location.origin + base);
    } catch {
      return null;
    }
  };
  function mdLink(url, label, base) {
    if (/^https?:\/\//.test(url)) return h('a', { href: url, target: '_blank', rel: 'noreferrer' }, label);
    if (url.startsWith('#')) return h('span', null, label);
    const u = resolve(url, base);
    if (!u || u.origin !== location.origin) return h('span', null, label);
    const a = h('a', { href: u.pathname + u.hash, target: '_blank', rel: 'noreferrer' }, label);
    a.addEventListener('click', (e) => {
      const t = targetOf(u.href);
      if (t && t.page) {
        e.preventDefault();
        go(t.page.id, t.hash);
      }
    });
    return a;
  }
  function mdImage(url, alt, base) {
    const u = /^https?:\/\//.test(url) ? null : resolve(url, base);
    if (!u || u.origin !== location.origin) return h('span', { class: 'empty' }, `[图片 ${alt || url}]`);
    return h('a', { href: u.pathname, target: '_blank', rel: 'noreferrer' }, h('img', { src: u.pathname, alt: alt || '', loading: 'lazy' }));
  }

  function renderMarkdown(text, base) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    const isTableSep = (s) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(s);
    const cells = (s) =>
      s
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split(/(?<!\\)\|/)
        .map((c) => c.trim().replace(/\\\|/g, '|'));
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      const fence = /^\s*(```|~~~)/.exec(line);
      if (fence) {
        const body = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++]);
        i++;
        blocks.push(h('pre', null, h('code', null, body.join('\n'))));
        continue;
      }
      const hd = /^(#{1,6})\s+(.*)$/.exec(line);
      if (hd) {
        blocks.push(h(`h${Math.min(hd[1].length + 1, 6)}`, null, inline(hd[2].replace(/\s+#+\s*$/, ''), base)));
        i++;
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
        blocks.push(h('hr'));
        i++;
        continue;
      }
      if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const head = cells(line);
        i += 2;
        const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cells(lines[i++]));
        blocks.push(h('div', { class: 'md-table' }, h('table', null, h('thead', null, h('tr', null, head.map((c) => h('th', null, inline(c, base))))), h('tbody', null, rows.map((r) => h('tr', null, r.map((c) => h('td', null, inline(c, base)))))))));
        continue;
      }
      if (/^\s*>/.test(line)) {
        const body = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
        blocks.push(h('blockquote', null, renderMarkdown(body.join('\n'), base)));
        continue;
      }
      const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
      if (li) {
        const ordered = /\d/.test(li[2]);
        const items = [];
        while (i < lines.length) {
          const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
          if (m) {
            const task = /^\[([ xX])\]\s+(.*)$/.exec(m[3]);
            const depth = Math.min(Math.floor(m[1].replace(/\t/g, '  ').length / 2), 4);
            items.push(h('li', { class: depth ? `d${depth}` : null }, task ? [h('span', { class: 'md-check' }, task[1].trim() ? '☑' : '☐'), ' ', inline(task[2], base)] : inline(m[3], base)));
            i++;
          } else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length) {
            items[items.length - 1].append(h('br'), ...inline(lines[i].trim(), base));
            i++;
          } else break;
        }
        blocks.push(h(ordered ? 'ol' : 'ul', null, items));
        continue;
      }
      const para = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*```|\s*~~~|\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[i]) && !(/^\s*\|/.test(lines[i]) && i + 1 < lines.length && isTableSep(lines[i + 1]))) para.push(lines[i++]);
      if (!para.length) {
        blocks.push(h('p', null, inline(lines[i++], base)));
        continue;
      }
      blocks.push(h('p', null, para.map((p, k) => [k ? h('br') : null, inline(p, base)])));
    }
    return blocks;
  }

  async function mdPanel(page) {
    const box = h('div', { class: 'md' }, h('p', { class: 'empty' }, '读取中…'));
    try {
      let text = rs.md.get(page.path);
      if (text == null) {
        const res = await fetch(fileUrl(page.path), { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        text = await res.text();
        rs.md.set(page.path, text);
      }
      const base = fileUrl(page.path).replace(/[^/]*$/, '');
      box.replaceChildren(h('div', { class: 'md-src' }, h('span', { class: 'mono' }, page.path), h('a', { href: fileUrl(page.path), target: '_blank', rel: 'noreferrer' }, '看原文')), ...renderMarkdown(text, base));
    } catch (e) {
      box.replaceChildren(h('p', { class: 'empty' }, `读不了：${e.message}`));
    }
    return box;
  }

  // ---------- 各种面板 ----------
  function galleryPanel(page) {
    const groups = (page.groups || []).slice().reverse(); // 最新一轮放最上面
    return h(
      'div',
      { class: 'gallery-wrap' },
      h('p', { class: 'section-tip' }, '这个需求还没有自测报告页，这里按轮次列出自测截图和录屏，点开看原图。'),
      groups.map((g) =>
        h(
          'section',
          { class: 'gallery-group' },
          h('h3', null, g.folder.replace(new RegExp(`^${rs.key}-`), ''), h('span', { class: 'tab-count' }, `${g.files.length} 个`)),
          h(
            'div',
            { class: 'gallery' },
            g.files.map((rel) => {
              const name = rel.split('/').pop();
              const url = fileUrl(rel);
              const cap = h('figcaption', null, name.replace(/\.[^.]+$/, ''));
              if (/\.(mp4|webm|mov)$/i.test(name)) return h('figure', { class: 'shot' }, h('video', { src: url, controls: true, preload: 'metadata' }), cap);
              if (/\.md$/i.test(name)) return h('figure', { class: 'shot shot-doc' }, h('a', { href: url, target: '_blank', rel: 'noreferrer' }, h('span', { class: 'shot-doc-icon' }, 'MD')), cap);
              return h('figure', { class: 'shot' }, h('a', { href: url, target: '_blank', rel: 'noreferrer' }, h('img', { src: url, alt: name, loading: 'lazy' })), cap);
            }),
          ),
        ),
      ),
    );
  }

  // 完成度：需求主线里的需求对照，每条需求做到哪、代码在哪
  const PROGRESS_TONE = { 已完成: 'ok', 部分完成: 'warn', 需运行时确认: 'run', 不属于本仓库: 'muted', 没找到: 'bad' };
  function progressPanel(page) {
    const items = page.items || [];
    const counts = new Map();
    for (const it of items) counts.set(it.status || '未标状态', (counts.get(it.status || '未标状态') || 0) + 1);
    const unmarked = counts.get('未标状态') || 0;
    return h(
      'div',
      { class: 'progress-wrap' },
      h(
        'div',
        { class: 'progress-sum' },
        h('b', null, `需求对照 ${items.length} 条`),
        [...counts].map(([s, n]) => h('span', { class: `pg-chip tone-${PROGRESS_TONE[s] || 'muted'}` }, `${s} ${n}`)),
        h('span', { class: 'pg-src' }, `来自 ${page.path}`),
      ),
      unmarked
        ? h('p', { class: 'section-tip' }, `${unmarked} 条还没标状态：这是独立读者早期的写法，只记了代码位置。按现在的规则，独立读者会给每条写「已完成 / 部分完成 / 需运行时确认 / 不属于本仓库 / 没找到」。`)
        : null,
      h(
        'div',
        { class: 'pg-table-wrap' },
        h(
          'table',
          { class: 'pg-table' },
          h('thead', null, h('tr', null, ['编号', '状态', '说明', '代码位置', '来源'].map((c) => h('th', null, c)))),
          h(
            'tbody',
            null,
            items.map((it) =>
              h(
                'tr',
                null,
                h('td', { class: 'mono' }, it.id),
                h('td', null, it.status ? h('span', { class: `pg-chip tone-${PROGRESS_TONE[it.status] || 'muted'}` }, it.status) : h('span', { class: 'empty' }, '未标')),
                h('td', null, it.text || h('span', { class: 'empty' }, '—'), it.note && it.text ? h('div', { class: 'pg-note' }, it.note) : null),
                h('td', { class: 'pg-where' }, it.where.length ? it.where.map((w) => h('div', { class: 'mono' }, w)) : it.note && !it.text ? it.note : h('span', { class: 'empty' }, '—')),
                h('td', null, it.source || h('span', { class: 'empty' }, '—')),
              ),
            ),
          ),
        ),
      ),
    );
  }

  function docsPanel() {
    const docs = rs.info.pages.filter((p) => isDoc(p.id));
    const view = h('div', { class: 'docs-view' });
    const listEl = h('nav', { class: 'docs-list' });
    const show = async (id) => {
      const page = docs.find((d) => d.id === id) || docs[0];
      rs.doc = page.id;
      for (const b of listEl.children) b.classList.toggle('on', b.dataset.id === page.id);
      view.replaceChildren(await mdPanel(page));
      view.scrollTop = 0;
    };
    listEl.append(
      ...docs.map((d) =>
        h(
          'button',
          {
            type: 'button',
            class: 'doc-item',
            'data-id': d.id,
            onclick: () => {
              history.replaceState(null, '', hashFor(d.id));
              show(d.id);
            },
          },
          h('span', { class: 'doc-name' }, d.label),
          h('span', { class: 'doc-time' }, new Date(d.mtime).toLocaleDateString('zh-CN')),
        ),
      ),
    );
    const panel = h('div', { class: 'docs' }, listEl, view);
    panel._show = show;
    return panel;
  }

  // 这份材料基于哪个提交、分支之后又有几个提交：过期了才显示；基准还没推送时给一行灰色说明
  function basisNote(page) {
    const b = page && page.basis;
    if (b && b.state === 'current' && b.unpushed)
      return h('div', { class: 'basis-note basis-note-info', title: `基准来自：${b.from}` }, h('span', { class: 'basis-chip' }, '未推送'), h('span', null, `这份${page.label}基于 ${b.sha}（${b.repo}），就是本地分支现在的代码，还没推送到 origin。推送前审代码时是正常的。`));
    if (!b || (b.state !== 'stale' && b.state !== 'diverged')) return null;
    const when = b.latestAt ? new Date(b.latestAt).toLocaleString('zh-CN', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const text =
      b.state === 'diverged'
        ? `这份${page.label}基于 ${b.sha}（${b.repo}），但分支历史变了，这个提交已经不在分支上，内容可能对不上。`
        : `这份${page.label}基于 ${b.sha}（${b.repo}${b.unpushed ? '，还没推送' : ''}），分支之后又有 ${b.ahead} 个提交，最新是「${b.latestSubject}」（${when}）。内容可能和现在的代码对不上。`;
    return h('div', { class: 'basis-note', title: `基准来自：${b.from}` }, h('span', { class: 'basis-chip' }, '已过期'), h('span', null, text));
  }

  function panelFor(tabId) {
    if (rs.panels.has(tabId)) return rs.panels.get(tabId);
    const body = rs.root.querySelector('.review-body');
    let el;
    if (tabId === 'docs') el = h('div', { class: 'review-panel' }, docsPanel());
    else {
      const page = rs.info.pages.find((p) => p.id === tabId);
      if (page.kind === 'html') {
        const iframe = h('iframe', { class: 'review-frame', title: page.label, allow: 'clipboard-write' });
        hookFrame(iframe, page);
        el = h('div', { class: 'review-panel frame-panel' }, basisNote(page), iframe);
        el._iframe = iframe;
        el._page = page;
      } else if (page.kind === 'gallery') el = h('div', { class: 'review-panel' }, galleryPanel(page));
      else if (page.kind === 'progress') el = h('div', { class: 'review-panel' }, progressPanel(page));
      else {
        el = h('div', { class: 'review-panel' }, basisNote(page));
        mdPanel(page).then((box) => el.append(box));
      }
    }
    body.append(el);
    rs.panels.set(tabId, el);
    return el;
  }

  function select(id, anchor) {
    if (!rs.info || !rs.root) return;
    const tabs = tabsOf(rs.info);
    if (!tabs.length) return;
    let tabId = isDoc(id) ? 'docs' : id;
    if (!tabs.some((t) => t.id === tabId)) tabId = tabs[0].id;
    for (const b of rs.tabsEl.children) b.classList.toggle('on', b.dataset.tab === tabId);
    const panel = panelFor(tabId);
    for (const [k, p] of rs.panels) p.hidden = k !== tabId;
    rs.current = tabId;
    if (panel._iframe) {
      const iframe = panel._iframe;
      // 地址带上页面的改动时间：重新生成后地址就变了，不会拿到缓存的旧页
      if (!iframe.getAttribute('src')) iframe.setAttribute('src', `${fileUrl(panel._page.path)}?v=${encodeURIComponent(panel._page.mtime || '')}${anchor ? `#${encodeURIComponent(anchor)}` : ''}`);
      else frameGoto(iframe, anchor);
    }
    if (tabId === 'docs') {
      const docsEl = panel.querySelector('.docs');
      const want = isDoc(id) ? id : rs.doc;
      if (docsEl && (want !== rs.doc || !docsEl.querySelector('.docs-view').childElementCount)) docsEl._show(want);
    }
  }

  function build(name) {
    const info = rs.info;
    const crumbs = h('nav', { class: 'crumbs' }, h('a', { href: `#/${enc(rs.key)}` }, icon('back'), '需求详情'), h('span', { class: 'sep' }, '/'), h('span', { class: 'mono' }, rs.key), h('span', { class: 'sep' }, '/'), h('span', null, '审查台'));
    if (rs.error || !info) {
      rs.root = h('div', { class: 'review' }, crumbs, h('p', { class: 'empty' }, rs.error || '读取中…'));
      return;
    }
    const tabs = tabsOf(info);
    rs.tabsEl = h(
      'div',
      { class: 'tabs review-tabs', role: 'tablist' },
      tabs.map((t) => h('button', { type: 'button', class: 'tab', role: 'tab', 'data-tab': t.id, onclick: () => go(t.id === 'docs' ? rs.doc || 'docs' : t.id) }, t.label, t.count ? h('span', { class: 'tab-count' }, String(t.count)) : null, t.stale ? h('span', { class: 'tab-stale', title: '写完以后分支又有新提交，内容可能和现在的代码对不上' }, '已过期') : null)),
    );
    rs.statusEl = h('span', { class: 'review-status', title: info.marks.file ? `标记文件：${info.marks.file}` : '' });
    setStatus();
    const notices = [];
    if (info.oldAddresses.length && !info.marks.exists) {
      const hosts = [...new Set(info.oldAddresses.map((u) => u.replace(/^https?:\/\/([^/]+).*$/, '$1')))];
      notices.push(h('div', { class: 'notice soft', title: info.oldAddresses.join('\n') }, icon('alert'), h('div', null, `以前在 ${hosts.join('、')} 上标过的内容，还存在那个地址的浏览器里，这里看不到。要接着用，先让 Claude 把它搬进标记文件。`)));
    }
    if (info.notesHow && !/^台账里的总控会话$/.test(info.notesHow)) notices.push(h('div', { class: 'notice soft' }, icon('alert'), h('div', null, `${info.notesHow}（${info.notesDir || '没有'}）`)));
    const head = h('div', { class: 'review-head' }, h('div', { class: 'review-title' }, h('span', { class: 'key' }, rs.key), name ? h('span', { class: 'review-name', title: name }, name) : null), rs.statusEl);
    const body = tabs.length ? h('div', { class: 'review-body' }) : h('p', { class: 'empty' }, `没找到审查材料。${info.notesHow || ''}`);
    rs.root = h('div', { class: 'review' }, crumbs, head, notices, tabs.length ? rs.tabsEl : null, body);
  }

  // 进入或停留在审查台。同一个需求只建一次页面（iframe 不重新加载），换标签、换锚点只是切换显示
  async function render(key, id, anchor, name) {
    document.body.classList.add('is-review');
    if (rs.key !== key || !rs.root || !app.contains(rs.root)) {
      if (rs.key !== key || !rs.info) {
        rs.key = key;
        app.replaceChildren(h('div', { class: 'review' }, h('div', { class: 'skeleton', style: 'height:60vh' })));
        await load(key);
      } else rs.panels = new Map();
      build(name);
      app.replaceChildren(rs.root);
    }
    select(id, anchor);
  }

  function leave() {
    document.body.classList.remove('is-review');
  }

  return { render, leave, isOpen: (key) => rs.key === key && rs.root && app.contains(rs.root) };
}
