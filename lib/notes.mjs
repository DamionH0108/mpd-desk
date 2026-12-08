// 审查台：读总控笔记目录里的导读、自测报告、需求主线；你的标记存进同一目录的 <单号>-审查/marks.json。
// 笔记目录是 Claude 桌面端给每个会话的 side-session-notes/<会话 id>/，总控把审查材料放在 <单号>-导读/、<单号>-自测/ 这些文件夹里。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const NOTES_ROOT = process.env.MPD_NOTES_DIR || path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'side-session-notes');

const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const mtime = (p) => {
  try {
    return fs.statSync(p).mtimeMs;
  } catch {
    return 0;
  }
};
const list = (p) => {
  try {
    return fs.readdirSync(p);
  } catch {
    return [];
  }
};
// 单号里的 - 在正则里不用转义，但为了稳妥还是转一下
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ownFolders = (dir, key) => list(dir).filter((n) => n.startsWith(`${key}-`) && isDir(path.join(dir, n)));
// 笔记目录根上的 <单号>-xxx.md（自测用例、代码报告之类）
const ownFiles = (dir, key) => list(dir).filter((n) => n.startsWith(`${key}-`) && /\.md$/i.test(n) && !isDir(path.join(dir, n)));
const MEDIA_RE = /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov)$/i;

// 找这个需求的笔记目录：先用台账里总控的会话 id；那里没有这个需求的文件夹，就在所有会话里找，取最新的一个
export function findNotesDir(key, sessionId) {
  if (sessionId && /^local_[0-9a-f-]+$/.test(sessionId)) {
    const dir = path.join(NOTES_ROOT, sessionId);
    if (ownFolders(dir, key).length || ownFiles(dir, key).length) return { dir, sessionId, how: '台账里的总控会话' };
  }
  let best = null;
  for (const s of list(NOTES_ROOT)) {
    const dir = path.join(NOTES_ROOT, s);
    const folders = [...ownFolders(dir, key), ...ownFiles(dir, key)];
    if (!folders.length) continue;
    const t = Math.max(...folders.map((f) => mtime(path.join(dir, f))));
    if (!best || t > best.t) best = { dir, sessionId: s, t };
  }
  return best ? { dir: best.dir, sessionId: best.sessionId, how: sessionId ? '台账里的总控会话没有审查材料，用了最近改过的会话目录' : '台账没写总控会话 id，用了最近改过的会话目录' } : null;
}

// 备份和模板不算正式页面：*.v3.html、*.pre-hub.html、template*.html、v8-xxx/ 子目录不看
const BACKUP_RE = /(^template)|(\.v\d+[a-z]*\.)|(\.pre-)|(\.bak)|(-old\.)|(\.orig\.)/i;

function pickHtml(dir, folder, prefer) {
  const names = list(path.join(dir, folder)).filter((n) => /\.html?$/i.test(n) && !BACKUP_RE.test(n));
  if (!names.length) return null;
  names.sort((a, b) => {
    const pa = prefer.test(a) ? 0 : 1;
    const pb = prefer.test(b) ? 0 : 1;
    return pa - pb || mtime(path.join(dir, folder, b)) - mtime(path.join(dir, folder, a));
  });
  return `${folder}/${names[0]}`;
}

// 按固定模板做的导读：文件头部有 <meta name="mpd-template" content="code-tour@…">。按文件名排，页签顺序不随改动时间跳
function templateTours(dir, folder) {
  return list(path.join(dir, folder))
    .filter((n) => /\.html?$/i.test(n) && !BACKUP_RE.test(n))
    .sort()
    .filter((n) => {
      try {
        const fd = fs.openSync(path.join(dir, folder, n), 'r');
        const buf = Buffer.alloc(2048);
        fs.readSync(fd, buf, 0, 2048, 0);
        fs.closeSync(fd);
        return /<meta\s+name=["']mpd-template["']\s+content=["']code-tour@/i.test(buf.toString('utf8'));
      } catch {
        return false;
      }
    })
    .map((n) => {
      const name = n.replace(/\.html?$/i, '');
      return { rel: `${folder}/${n}`, name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x' };
    });
}

// 列出这个需求能看的页面。id 固定：tour（多份时 tour-<文件名>）代码导读、report 自测报告、spine 需求主线、doc-* 其他 md 材料
export function reviewPages(key, notes) {
  if (!notes) return [];
  const { dir } = notes;
  const folders = ownFolders(dir, key);
  const pages = [];
  const add = (id, label, rel, kind) => rel && pages.push({ id, label, path: rel, kind, mtime: new Date(mtime(path.join(dir, rel))).toISOString() });

  // 代码导读：<单号>-导读/ 里的正式页面。按固定模板做的导读（带 mpd-template 标记）每个执行仓库一份，各占一个页签；
  // 老需求没用模板的，照旧只挑一份
  if (folders.includes(`${key}-导读`)) {
    const tours = templateTours(dir, `${key}-导读`);
    if (tours.length > 1) tours.forEach((t, i) => add(i ? `tour-${t.slug}` : 'tour', `代码导读 · ${t.name}`, t.rel, 'html'));
    else add('tour', '代码导读', tours.length ? tours[0].rel : pickHtml(dir, `${key}-导读`, /tour|导读/i), 'html');
  }

  // 自测报告：固定路径 <单号>-自测/report.html；老需求按日期分了文件夹，取最新一份 report.html
  const selfTest = folders.filter((f) => new RegExp(`^${esc(key)}-自测`).test(f));
  const fixed = `${key}-自测/report.html`;
  let report = fs.existsSync(path.join(dir, fixed)) ? fixed : null;
  if (!report) {
    const withReport = selfTest.filter((f) => fs.existsSync(path.join(dir, f, 'report.html'))).sort((a, b) => mtime(path.join(dir, b, 'report.html')) - mtime(path.join(dir, a, 'report.html')));
    if (withReport.length) report = `${withReport[0]}/report.html`;
  }
  add('report', '自测报告', report, 'html');
  // 没有报告页的，用最新一轮自测的索引（md）
  if (!report && selfTest.length) {
    const latest = selfTest.slice().sort((a, b) => mtime(path.join(dir, b)) - mtime(path.join(dir, a)))[0];
    const idx = list(path.join(dir, latest)).find((n) => /^(索引|index|README)\.md$/i.test(n));
    if (idx) add('report', '自测记录', `${latest}/${idx}`, 'md');
  }

  // 也没有索引的（只有截图）：按轮次列出截图和录屏
  if (!report && selfTest.length && !pages.some((p) => p.id === 'report')) {
    const groups = selfTest
      .slice()
      .sort()
      .map((f) => ({
        folder: f,
        files: list(path.join(dir, f))
          .filter((n) => MEDIA_RE.test(n) || /\.md$/i.test(n))
          .sort()
          .map((n) => `${f}/${n}`),
      }))
      .filter((g) => g.files.length);
    if (groups.length) pages.push({ id: 'report', label: '自测截图', path: groups[groups.length - 1].folder, kind: 'gallery', groups, mtime: new Date(Math.max(...selfTest.map((f) => mtime(path.join(dir, f))))).toISOString() });
  }

  // 完成度：需求主线 spine.json 里的需求对照（reqIds），每条需求做到哪、代码在哪
  const spineJson = path.join(dir, `${key}-需求主线`, 'spine.json');
  if (fs.existsSync(spineJson)) {
    const items = progressItems(spineJson);
    if (items.length) pages.push({ id: 'progress', label: '完成度', path: `${key}-需求主线/spine.json`, kind: 'progress', items, mtime: new Date(mtime(spineJson)).toISOString() });
  }

  // 需求主线：独立读者写的 spine.md
  if (fs.existsSync(path.join(dir, `${key}-需求主线`, 'spine.md'))) add('spine', '需求主线', `${key}-需求主线/spine.md`, 'md');

  // 其他 md 材料：<单号>-审查/ 里人写的（审查清单之类；README 是旧入口的说明，不算），和笔记目录根上的 <单号>-xxx.md
  const hub = `${key}-审查`;
  const docs = [
    ...list(path.join(dir, hub))
      .filter((n) => /\.md$/i.test(n) && !/^readme\.md$/i.test(n))
      .sort()
      .map((n) => `${hub}/${n}`),
    ...ownFiles(dir, key).sort(),
  ];
  docs.forEach((rel, i) => add(`doc-${i + 1}`, path.basename(rel).replace(/\.md$/i, '').replace(new RegExp(`^${esc(key)}-`), ''), rel, 'md'));
  return pages;
}

// 需求对照有几种写法，统一成 [{ id, status, text, source, where, note }]：
//   规则约定：[{ id, text, source, status, where: [{ repo, file, line, key }], note }]（12-02 起位置都带仓库；更早是 ['文件:行']）
//   早期写法：{ R1: '代码位置说明' } 或 [{ rule, file, line, ids: ['C10'] }]（按编号归拢）
const STATUS = [
  ['已完成', /^(已完成|完成|done)/i],
  ['部分完成', /^部分/],
  ['需运行时确认', /(运行时|需确认|待确认)/],
  ['不属于本仓库', /(不属于|非本)/],
  ['没找到', /(没找到|未找到|缺失|未实现)/],
];
const statusOf = (s) => {
  const v = String(s || '').trim();
  if (!v) return '';
  const hit = STATUS.find(([, re]) => re.test(v));
  return hit ? hit[0] : v;
};
function progressItems(file) {
  let spine;
  try {
    spine = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  const r = spine.reqIds || spine.requirements;
  const byId = new Map();
  const get = (id) => {
    if (!byId.has(id)) byId.set(id, { id, status: '', text: '', source: '', where: [], note: '' });
    return byId.get(id);
  };
  // 位置先原样收集（字符串或 { repo, file, line, key }），最后统一转成文字；位置来自不止一个仓库时才在前面写仓库名
  const whereOf = (x) => (Array.isArray(x.where) ? x.where : x.where ? [x.where] : x.file ? [{ file: x.file, line: x.line }] : []);
  if (Array.isArray(r)) {
    for (const x of r) {
      if (!x || typeof x !== 'object') continue;
      if (x.id) {
        const it = get(String(x.id));
        Object.assign(it, { status: statusOf(x.status), text: String(x.text || x.rule || ''), source: String(x.source || ''), note: String(x.note || '') });
        it.where.push(...whereOf(x));
      } else if (Array.isArray(x.ids)) {
        for (const id of x.ids) {
          const it = get(String(id));
          if (x.rule) it.text = it.text ? `${it.text}；${x.rule}` : String(x.rule);
          it.where.push(...whereOf(x));
        }
      }
    }
  } else if (r && typeof r === 'object') {
    for (const [id, v] of Object.entries(r)) {
      const it = get(id);
      if (typeof v === 'string') it.note = v;
      else if (v && typeof v === 'object') {
        Object.assign(it, { status: statusOf(v.status), text: String(v.text || v.rule || ''), source: String(v.source || ''), note: String(v.note || '') });
        it.where.push(...whereOf(v));
      }
    }
  }
  // 依赖库的位置（repo 带 @版本，如 ui-lib@1.2.3）总写库名；需求自己的仓库不止一个时才写仓库名
  const isLib = (repo) => String(repo).includes('@');
  const repos = new Set();
  for (const it of byId.values()) for (const w of it.where) if (w && typeof w === 'object' && w.repo && !isLib(w.repo)) repos.add(String(w.repo));
  const posText = (w) => {
    if (w == null) return '';
    if (typeof w !== 'object') return String(w);
    const file = String(w.file || w.path || '');
    if (!file) return JSON.stringify(w);
    const showRepo = w.repo && (isLib(w.repo) || repos.size > 1);
    return `${showRepo ? `${w.repo} · ` : ''}${file}${w.line ? `:${w.line}` : ''}`;
  };
  for (const it of byId.values()) it.where = it.where.map(posText).filter(Boolean);
  const num = (s) => Number((/\d+/.exec(s) || [0])[0]);
  return [...byId.values()].sort((a, b) => a.id.replace(/\d+/g, '').localeCompare(b.id.replace(/\d+/g, '')) || num(a.id) - num(b.id));
}

// 只允许读这个需求自己的文件夹（<单号>-*），不能读笔记目录里别的东西
export function resolveNoteFile(key, notes, rel) {
  if (!notes) return null;
  const clean = rel.replace(/^\/+/, '');
  const top = clean.split('/')[0];
  if (!top.startsWith(`${key}-`)) return null;
  const file = path.resolve(notes.dir, clean);
  if (!file.startsWith(path.join(notes.dir, top) + path.sep) && file !== path.join(notes.dir, top)) return null;
  return file;
}

// ---------- 标记 ----------
// 页面原来把标记存在浏览器的 localStorage（按端口分开，换端口就丢）。控制台托管页面时把这几个读写接到这个文件：
// { version, updatedAt, keys: { <页面的存储 key>: { value: <页面原样存的字符串>, page: <哪个页面>, at } } }
// 每次改动另记一行到 marks-log.jsonl，方便追溯和恢复
const marksDir = (key, notes) => path.join(notes.dir, `${key}-审查`);
export const marksFile = (key, notes) => path.join(marksDir(key, notes), 'marks.json');

export function readMarks(key, notes) {
  if (!notes) return null;
  try {
    const data = JSON.parse(fs.readFileSync(marksFile(key, notes), 'utf8'));
    return data && typeof data === 'object' && data.keys && typeof data.keys === 'object' ? data : { version: 1, keys: {} };
  } catch {
    return null;
  }
}

const MAX_VALUE = 5 * 1024 * 1024;

// 页面用到的存储 key：生成的页面都写成 const KEY = '…'、SEEN_KEY = '…' 这样，或者直接 localStorage.getItem('…')。
// 搬旧标记时只收这些 key，并且按页面成组：同一页的几个 key 互相关联（比如导读的 KEY 和 MIGRATED_KEY），只搬一半会出错
export function pageKeys(notes, pages) {
  const out = [];
  for (const p of pages || []) {
    if (p.kind !== 'html') continue;
    let html = '';
    try {
      html = fs.readFileSync(path.join(notes.dir, p.path), 'utf8');
    } catch {
      continue;
    }
    const keys = new Set();
    for (const m of html.matchAll(/\b[A-Z_]*KEY[A-Z_]*\s*=\s*['"]([^'"\s]{3,120})['"]/g)) keys.add(m[1]);
    for (const m of html.matchAll(/localStorage\.(?:get|set|remove)Item\(\s*['"]([^'"\s]{3,120})['"]/g)) keys.add(m[1]);
    if (keys.size) out.push({ page: p.path, label: p.label, keys: [...keys] });
  }
  return out;
}

// changes: { <存储 key>: <字符串> | null（删除） }；meta.source 记进日志（比如「从 127.0.0.1:3173 搬来」）
export function writeMarks(key, notes, page, changes, meta = {}) {
  const entries = Object.entries(changes || {});
  if (!entries.length) return { ok: true, count: 0 };
  for (const [k, v] of entries) {
    if (typeof k !== 'string' || !k || k.length > 200) throw new Error('存储 key 不合法');
    if (v !== null && typeof v !== 'string') throw new Error('值只能是字符串或 null');
    if (typeof v === 'string' && v.length > MAX_VALUE) throw new Error('值太大');
  }
  const dir = marksDir(key, notes);
  fs.mkdirSync(dir, { recursive: true });
  const data = readMarks(key, notes) || { version: 1, keys: {} };
  const at = new Date().toISOString();
  for (const [k, v] of entries) {
    if (v === null) delete data.keys[k];
    else data.keys[k] = { value: v, page: String(page || ''), at };
  }
  data.updatedAt = at;
  const file = marksFile(key, notes);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, file);
  fs.appendFileSync(path.join(dir, 'marks-log.jsonl'), entries.map(([k, v]) => JSON.stringify({ at, page, key: k, value: v, ...(meta.source ? { source: meta.source } : {}) })).join('\n') + '\n');
  return { ok: true, count: entries.length, updatedAt: at };
}
