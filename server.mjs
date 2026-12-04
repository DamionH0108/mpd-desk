// MPD 控制台。只监听本机 127.0.0.1。
// 作者 DamionH0108 · https://github.com/DamionH0108/mpd-desk · MIT 许可证，复制或改编时请保留这一行。
// 台账只读：不改 mpd-control 里的任何文件。唯一会写的是审查台的标记（POST /api/marks/<单号>），
// 写在总控笔记目录的 <单号>-审查/marks.json，详见 lib/notes.mjs。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAll, loadOne } from './lib/ledger.mjs';
import { NOTES_ROOT, findNotesDir, reviewPages, resolveNoteFile, readMarks, writeMarks, marksFile } from './lib/notes.mjs';
import { liveSessions, matchLive } from './lib/agents.mjs';
import { buildStatus } from './lib/builds.mjs';
import { annotateBasis } from './lib/basis.mjs';

// test 构建只看还在做的需求（已上线的不用再盯构建）
const BUILD_STAGES = new Set(['开发中', '待测试', '测试中', '待上线']);

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, 'public');
// 控制台试写的简报草稿（台账里没有 brief 时才用），只在 mpd-desk 里，不写进台账
const DRAFTS = path.join(here, 'drafts');
const PORT = Number(process.env.MPD_DESK_PORT || 3210);
const CONTROL = process.env.MPD_CONTROL_DIR || path.join(os.homedir(), 'LocalWork', 'Projects', 'mpd-control');
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const ORIGINS = new Set([...HOSTS].map((h) => `http://${h}`));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.cjs': 'text/plain; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', // 新窗口打开时直接显示原文，不下载
  '.txt': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

const tilde = (p) => p.replace(os.homedir(), '~');

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

// 给需求摘要附上各线程忙不忙：{ <会话 id>: 'busy' | 'idle' }，对不上的不给
function withLive(summary, live) {
  const th = summary.threads || { control: {}, execution: [] };
  const threads = [th.control, ...th.execution].map((t) => ({ sessionId: t.sessionId, title: t.title, cwd: t.cwd }));
  return { ...summary, live: matchLive(threads, live) };
}
const liveMeta = (live) => ({ ok: live.ok, at: live.at, ...(live.ok ? {} : { error: live.error }) });

// 笔记目录按需求缓存 30 秒（要读台账拿总控会话 id，还要扫目录）
const notesCache = new Map();
function notesFor(key) {
  const hit = notesCache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.value;
  const one = loadOne(CONTROL, key, DRAFTS);
  let value = null;
  if (one) {
    const sessionId = String(one.ledger?.claudeThreads?.control?.sessionId || '');
    const notes = findNotesDir(key, sessionId);
    value = { one, notes, pages: reviewPages(key, notes) };
  }
  notesCache.set(key, { at: Date.now(), value });
  return value;
}

// 旧的审查入口地址（各需求自己开的端口），标记还留在那个地址的浏览器存储里
function oldAddresses(ledger) {
  const out = new Set();
  const scan = (v) => {
    const s = typeof v === 'string' ? v : JSON.stringify(v || '');
    for (const m of s.matchAll(/https?:\/\/(?:127\.0\.0\.1|localhost):(\d{2,5})\/[^\s，。；、"'）)]*/g)) if (Number(m[1]) !== PORT) out.add(m[0]);
  };
  scan(ledger?.reviewHub);
  scan(ledger?.codeTour?.address);
  scan(ledger?.selfTest?.address);
  return [...out];
}

function reviewInfo(key) {
  const n = notesFor(key);
  if (!n) return null;
  const marks = n.notes ? readMarks(key, n.notes) : null;
  return {
    key,
    notesDir: n.notes ? tilde(n.notes.dir) : null,
    notesHow: n.notes ? n.notes.how : `在 ${tilde(NOTES_ROOT)} 里没找到 ${key}-* 文件夹`,
    pages: n.notes ? annotateBasis(n.pages, n.notes.dir, n.one.ledger) : n.pages,
    marks: {
      file: n.notes ? tilde(marksFile(key, n.notes)) : null,
      exists: Boolean(marks),
      updatedAt: marks?.updatedAt || null,
      keys: marks ? Object.entries(marks.keys).map(([k, v]) => ({ key: k, page: v.page, at: v.at, size: String(v.value || '').length })) : [],
    },
    oldAddresses: oldAddresses(n.one.ledger),
  };
}

// 把标记初始值和注入脚本插到页面最前面，页面自己的脚本跑之前就接好
function injectShim(html, key, page, marks) {
  const values = {};
  for (const [k, v] of Object.entries(marks?.keys || {})) values[k] = v.value;
  // < 和两个行分隔符（U+2028、U+2029）要转义，否则会提前结束 <script> 或打断脚本
  const data = JSON.stringify({ key, page, marks: values }).replace(/[<\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const tag = `<script>window.__MPD_MARKS__=${data};</script><script src="/hub-shim.js"></script>`;
  const m = /<head[^>]*>/i.exec(html);
  if (m) return html.slice(0, m.index + m[0].length) + tag + html.slice(m.index + m[0].length);
  const m2 = /<html[^>]*>/i.exec(html);
  if (m2) return html.slice(0, m2.index + m2[0].length) + tag + html.slice(m2.index + m2[0].length);
  return tag + html;
}

// 静态文件，视频要支持 Range 才能拖进度条
function sendFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: '找不到' });
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : st.size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : st.size - 1;
      start = Math.max(0, start);
      end = Math.min(end, st.size - 1);
      if (start > end) {
        res.writeHead(416, { 'content-range': `bytes */${st.size}` });
        return res.end();
      }
      res.writeHead(206, { 'content-type': type, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${st.size}`, 'accept-ranges': 'bytes', 'cache-control': 'no-store' });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'accept-ranges': 'bytes', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('内容太大'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function saveMarks(req, res, key) {
  // 只收本控制台页面发来的：Origin 必须是本机这个端口，内容必须是 JSON（别的网站跨域发不进来）
  if (!ORIGINS.has(req.headers.origin || '')) return send(res, 403, { error: '只接受控制台自己页面的请求' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: '只接受 JSON' });
  const n = notesFor(key);
  if (!n || !n.notes) return send(res, 404, { error: '没有这个需求的笔记目录' });
  try {
    const body = JSON.parse(await readBody(req, 12 * 1024 * 1024));
    const out = writeMarks(key, n.notes, String(body.page || ''), body.changes);
    return send(res, 200, out);
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
}

const server = http.createServer((req, res) => {
  // 只认本机地址访问，防止别的网站借 DNS 重绑定读本机文件
  if (!HOSTS.has(req.headers.host || '')) return send(res, 403, { error: '只能用 127.0.0.1 或 localhost 访问' });
  const url = new URL(req.url, 'http://127.0.0.1');

  const mk = /^\/api\/marks\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'POST' && mk) return void saveMarks(req, res, decodeURIComponent(mk[1]));
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: '只支持 GET（审查标记除外）' });

  if (url.pathname === '/api/demands') {
    return void (async () => {
      const { demands, errors } = loadAll(CONTROL, DRAFTS);
      const live = await liveSessions();
      send(res, 200, {
        generatedAt: new Date().toISOString(),
        controlDir: tilde(CONTROL),
        live: liveMeta(live),
        demands: demands.map((d) => withLive(d.summary, live)),
        errors,
      });
    })();
  }

  const m = /^\/api\/demands\/([^/]+)$/.exec(url.pathname);
  if (m) {
    const key = decodeURIComponent(m[1]);
    const one = loadOne(CONTROL, key, DRAFTS);
    if (!one) return send(res, 404, { error: '没有这个需求的台账' });
    const r = reviewInfo(key);
    return void liveSessions().then((live) => send(res, 200, { ...one, summary: withLive(one.summary, live), live: liveMeta(live), review: r ? { pages: r.pages.length } : null }));
  }

  if (url.pathname === '/api/builds') {
    return void (async () => {
      const { demands } = loadAll(CONTROL, DRAFTS);
      const active = demands.filter((d) => BUILD_STAGES.has(d.summary.stage)).map((d) => ({ key: d.summary.key, name: d.summary.name, stage: d.summary.stage, projects: d.data.projects }));
      send(res, 200, await buildStatus(active));
    })();
  }

  const rv = /^\/api\/review\/([^/]+)$/.exec(url.pathname);
  if (rv) {
    const r = reviewInfo(decodeURIComponent(rv[1]));
    return r ? send(res, 200, r) : send(res, 404, { error: '没有这个需求的台账' });
  }

  // 审查材料：/notes/<单号>/<单号>-导读/xxx.html，相对链接（../<单号>-自测/report.html）照常能用
  const nt = /^\/notes\/([^/]+)\/(.+)$/.exec(url.pathname);
  if (nt) {
    const key = decodeURIComponent(nt[1]);
    const rel = decodeURIComponent(nt[2]);
    const n = notesFor(key);
    const file = n && resolveNoteFile(key, n.notes, rel);
    if (!file) return send(res, 404, { error: '找不到，或不在这个需求的文件夹里' });
    if (/\.html?$/i.test(file)) {
      return fs.readFile(file, 'utf8', (err, html) => {
        if (err) return send(res, 404, { error: '找不到' });
        send(res, 200, injectShim(html, key, rel, readMarks(key, n.notes)), TYPES['.html']);
      });
    }
    return sendFile(req, res, file);
  }

  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: '路径不合法' });
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, { error: '找不到' });
    send(res, 200, buf, TYPES[path.extname(file)] || 'application/octet-stream');
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`MPD 控制台：http://127.0.0.1:${PORT}  （台账目录 ${tilde(CONTROL)}，只读；审查材料 ${tilde(NOTES_ROOT)}）`);
});
