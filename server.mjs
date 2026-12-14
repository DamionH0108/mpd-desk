// MPD 控制台。只监听本机 127.0.0.1。
// 作者 DamionH0108 · https://github.com/DamionH0108/mpd-desk · MIT 许可证，复制或改编时请保留这一行。
// 台账只读：不改 mpd-control 里的任何文件。会写的只有两样：审查台的标记（POST /api/marks/<单号>），
// 写在总控笔记目录的 <单号>-审查/marks.json，详见 lib/notes.mjs；控制台里写给总控的答复记录（POST /api/replies/<单号>），
// 写在本目录的 replies/<单号>.json，答复里贴的截图放在 replies/<单号>/（都只在本机，不进版本库）。
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAll, loadOne, parseCommits, progressOf, ownerOf, isOthers, fastTrackTip } from './lib/ledger.mjs';
import { NOTES_ROOT, findNotesDir, reviewPages, resolveNoteFile, readMarks, writeMarks, marksFile } from './lib/notes.mjs';
import { liveSessions, matchLive, normTitle } from './lib/agents.mjs';
import { readGate, arrangeGate, GATE_LEDGER, GATE_TITLE } from './lib/gate.mjs';
import { buildStatus, deliveryFor, commitDiff, commitBriefs } from './lib/builds.mjs';
import { annotateBasis } from './lib/basis.mjs';
import { DRY_RUN_ONLY, ackMessage, authStatus, dropLeadingAt, findDirectMessage, findGroups, findMessage, findPeople, groupBody, groupMembers, groupMessagesSince, idemKey, keyNumber, listenIm, matchMember, memberToken, plainText, prepareDirectReply, prepareGroup, preparePerson, prepareReply, reactedBy, textHash } from './lib/dingtalk.mjs';
import { chatToken, createInbox, judgeTopic, keysIn, msgToken, pendingOf, splitTopics } from './lib/direct.mjs';
import { ASK_STATUS, askLink, forgetAsks, listAsks } from './lib/asks.mjs';

// test 构建只看还在做的需求（已上线的不用再盯构建）
const BUILD_STAGES = new Set(['开发中', '待测试', '测试中', '待上线']);

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, 'public');
// 控制台试写的简报草稿（台账里没有 brief 时才用），只在 mpd-desk 里，不写进台账
const DRAFTS = path.join(here, 'drafts');
const REPLIES = process.env.MPD_REPLIES_DIR || path.join(here, 'replies');
// 群回复点了「不用管」：每个需求记到哪条为止（消息时间，到秒），只在本机，不改台账
const GROUP_SEEN = process.env.MPD_GROUP_SEEN_DIR || path.join(here, 'group-seen');
// 控制台替你点过「收到」的消息 id：每条只点一次（你在钉钉里取消了也不再点回去），含钉钉消息 id，只在本机
const ACKED = process.env.MPD_ACKED_DIR || path.join(here, 'acked');
// 控制台发到钉钉群的记录（含钉钉的群 id 和人 id，只留本机）；总控更新简报前读它，把送达的当作已发
const SENT = process.env.MPD_SENT_DIR || path.join(here, 'sent');
// 需求群里的人单聊你的消息（含钉钉的会话 id、人 id、消息 id 和原文，只留本机）；别人的单聊读完就丢，不进这里
const DIRECT = process.env.MPD_DIRECT_DIR || path.join(here, 'direct');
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

// ---------- 答复记录：控制台里写给总控的答复，只追加不改 ----------
const KEY_RE = /^[A-Za-z][A-Za-z0-9_-]{0,40}$/;
// 答复里的截图：页面一贴上就传上来，存成 replies/<单号>/<随机名>.<扩展名>；发给总控的话里写它的绝对路径，总控用 Read 打开
const IMG_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const IMG_NAME = /^[0-9a-f-]{36}\.(png|jpg|gif|webp)$/;
const imgDir = (key) => path.join(REPLIES, key);
function readBuffer(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('截图太大（最多 15 MB）'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function saveReplyImage(req, res, key) {
  if (!ORIGINS.has(req.headers.origin || '')) return send(res, 403, { error: '只接受控制台自己页面的请求' });
  if (!KEY_RE.test(key)) return send(res, 400, { error: '单号格式不对' });
  const ext = IMG_EXT[String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()];
  if (!ext) return send(res, 415, { error: '只收 PNG、JPG、GIF、WebP 截图' });
  try {
    const buf = await readBuffer(req, 15 * 1024 * 1024);
    if (!buf.length) return send(res, 400, { error: '截图是空的' });
    const name = `${crypto.randomUUID()}.${ext}`;
    fs.mkdirSync(imgDir(key), { recursive: true });
    fs.writeFileSync(path.join(imgDir(key), name), buf);
    return send(res, 200, { name, path: path.join(imgDir(key), name) });
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
}
// 贴了又删掉、或者最后没发出去的截图：一天后在下次保存答复时清掉
function pruneImages(key, list) {
  const used = new Set(list.flatMap((r) => r.images || []));
  let names = [];
  try {
    names = fs.readdirSync(imgDir(key));
  } catch {
    return;
  }
  for (const name of names) {
    const file = path.join(imgDir(key), name);
    try {
      if (IMG_NAME.test(name) && !used.has(name) && Date.now() - fs.statSync(file).mtimeMs > 864e5) fs.unlinkSync(file);
    } catch {}
  }
}
function readReplies(key) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(REPLIES, `${key}.json`), 'utf8'));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function allReplies() {
  const out = {};
  let names = [];
  try {
    names = fs.readdirSync(REPLIES);
  } catch {
    return out;
  }
  for (const f of names) {
    const m = /^(.+)\.json$/.exec(f);
    if (m && KEY_RE.test(m[1])) out[m[1]] = readReplies(m[1]);
  }
  return out;
}
async function saveReply(req, res, key) {
  if (!ORIGINS.has(req.headers.origin || '')) return send(res, 403, { error: '只接受控制台自己页面的请求' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: '只接受 JSON' });
  if (!KEY_RE.test(key)) return send(res, 400, { error: '单号格式不对' });
  try {
    const body = JSON.parse(await readBody(req, 256 * 1024));
    const images = (Array.isArray(body.images) ? body.images : []).map(String).filter((n) => IMG_NAME.test(n) && fs.existsSync(path.join(imgDir(key), n))).slice(0, 20);
    const answer = String(body.answer || '').trim() || (images.length ? '（见截图）' : '');
    if (!answer) return send(res, 400, { error: '答复是空的' });
    const item = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      refs: (Array.isArray(body.refs) ? body.refs : []).map(String).slice(0, 20),
      field: String(body.field || ''),
      do: String(body.do || '').slice(0, 2000),
      answer: answer.slice(0, 20000),
      images,
    };
    const list = readReplies(key);
    list.push(item);
    fs.mkdirSync(REPLIES, { recursive: true });
    const file = path.join(REPLIES, `${key}.json`);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2));
    fs.renameSync(`${file}.tmp`, file);
    pruneImages(key, list);
    return send(res, 200, { item });
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
}

// ---------- 发到群：待办里「要发的话」以用户本人身份发到需求的钉钉群 ----------
// 正文和收件人姓名都从台账读（不收页面传来的正文），页面只传是哪条待办、选了哪个人、看到的正文摘要
function readSent(key) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(SENT, `${key}.json`), 'utf8'));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function allSent() {
  const out = {};
  let names = [];
  try {
    names = fs.readdirSync(SENT);
  } catch {
    return out;
  }
  for (const f of names) {
    const m = /^(.+)\.json$/.exec(f);
    // 页面只要看「发没发、发到哪个群、@ 了谁、送没送达」，不带钉钉的群 id 和人 id
    if (m && KEY_RE.test(m[1])) out[m[1]] = readSent(m[1]).map(({ conversationId, atOpenId, personOpenId, userId, ...rest }) => rest);
  }
  return out;
}
function needOf(key, body) {
  const one = loadOne(CONTROL, key, DRAFTS);
  const list = one?.summary?.brief?.needsYou || [];
  const ref = String(body.ref || '');
  const doText = String(body.do || '');
  return list.find((n) => n.ref === ref && n.do === doText) || null;
}
// 记一条发送记录（本机 sent/，含钉钉 id），回给页面的去掉 id
function recordSent(key, item) {
  const list = readSent(key);
  list.push(item);
  fs.mkdirSync(SENT, { recursive: true });
  const file = path.join(SENT, `${key}.json`);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2));
  fs.renameSync(`${file}.tmp`, file);
  const { conversationId, atOpenId, personOpenId, ...shown } = item;
  return shown;
}

// 发问卷（用户 12-08 定：群里都是自己人）：收件人在需求群里，就在群里 @ 他发链接，一条消息；
// 不在群里（或没找到需求群）才单聊发给他，群里再补一句「已单聊给某某发了问卷」。
// 链接来自本机 asks/<单号>.json；问卷在问卷工具里还得是「还没填」
async function askAction(res, key, action, body, n) {
  const link = askLink(key, n.ask);
  if (!link) return send(res, 400, { error: `问卷 #${n.ask} 的链接不在这台电脑上（问卷工具只在生成时给一次）：让总控撤回这份问卷、重新生成` });
  const st = await listAsks(key);
  const mine = st.ok ? st.asks.find((a) => a.id === n.ask) : null;
  if (st.ok && !mine) return send(res, 400, { error: `问卷工具里找不到问卷 #${n.ask}` });
  if (mine && mine.status !== 'open') return send(res, 400, { error: `问卷 #${n.ask} 现在是「${ASK_STATUS[mine.status] || mine.status}」，不用再发` });
  const count = (mine && mine.qids.length) || link.questions || (n.items || []).length || 1;
  const one = loadOne(CONTROL, key, DRAFTS);
  const title = String(one?.summary?.name || '').trim();
  const head = [`【需求确认】${key}${title ? ` ${title}` : ''}`, dropLeadingAt(n.message || '') || `有 ${count} 个问题需要你确认，点开选一下：`, link.url];
  const found = await findGroups(key);
  const group = found.ok && found.groups.length === 1 ? found.groups[0] : found.ok && found.groups.length ? found.groups.find((g) => g.token === String(body.group || '')) || null : null;
  const to = String(n.to || '').trim();
  const who = String(n.who || '').trim();
  // 收件人候选：需求群成员 + 按 to 在通讯录里搜到的人（不在群里的标出来）
  const candidates = async (g) => {
    const out = [];
    if (g) {
      const m = await groupMembers(g.cid);
      if (!m.ok) throw new Error(m.error);
      out.push(...m.members.map((x) => ({ ...x, inGroup: true })));
    }
    if (to && !matchMember(out, to)) {
      const p = await findPeople(to);
      if (p.ok) for (const x of p.people) if (!out.some((y) => y.openId === x.openId)) out.push({ ...x, names: [x.name], inGroup: false });
    }
    return out;
  };
  // 每个候选人怎么发：在群里 → 群里 @ 他发链接；否则单聊发链接，有需求群就在群里补一句
  const planOf = (p) => {
    if (group && p.inGroup) {
      const text = [...head, `（这份问卷只请${p.name}填，只能提交一次，其他人请别点提交；14 天内有效）`].join('\n');
      return { mode: 'group', text, hash: textHash(`group:${text}`), note: '' };
    }
    const text = [...head, '（14 天内有效，只能提交一次）'].join('\n');
    return { mode: 'dm', text, hash: textHash(`dm:${text}`), note: group ? `已单聊给 ${p.name} 发了 ${key} 的问卷（${count} 个问题）。` : '' };
  };
  if (action === 'preview') {
    const groups = found.ok ? found.groups.map((g) => ({ token: g.token, name: g.name, memberCount: g.memberCount, external: g.external })) : [];
    const people = await candidates(group);
    const def = matchMember(people, to || who) || (to && people.filter((p) => !p.inGroup).length === 1 ? people.find((p) => !p.inGroup) : null);
    return send(res, 200, {
      kind: 'ask',
      askId: n.ask,
      count,
      items: link.items,
      to,
      who,
      groups,
      group: group ? group.token : '',
      people: people.map((p) => {
        const pl = planOf(p);
        return { token: p.token, name: p.name, position: p.position || '', inGroup: p.inGroup, mode: pl.mode, text: pl.text, textHash: pl.hash, note: pl.note };
      }),
      person: def ? def.token : '',
      dryRunOnly: DRY_RUN_ONLY,
    });
  }
  if (found.ok && found.groups.length > 1 && !group) return send(res, 400, { error: '选的群不在搜索结果里，重新点一次' });
  const person = (await candidates(group)).find((p) => p.token === String(body.person || ''));
  if (!person) return send(res, 400, { error: '先选发给谁；选的人不在候选里就重新点一次' });
  const plan = planOf(person);
  if (String(body.textHash || '') !== plan.hash) return send(res, 409, { error: '问卷消息刚变过（总控改了台账或问卷，或群成员变了），重新点一次' });
  const refs = (n.items || []).map((it) => it.id).filter(Boolean).length ? n.items.map((it) => it.id).filter(Boolean) : [n.ref].filter(Boolean);
  const base = { id: crypto.randomUUID(), at: new Date().toISOString(), kind: 'ask', mode: plan.mode, askId: n.ask, refs, do: n.do, to: person.name, personOpenId: person.openId, group: group ? group.name : '', conversationId: group ? group.cid : '', textHash: plan.hash };
  if (plan.mode === 'group') {
    // 一条：群里 @ 收件人发链接，先模拟核对群、正文和 @ 的人
    const gp = await prepareGroup({ group, text: plan.text, atOpenId: person.openId, idem: idemKey(key, `ask${n.ask}`, group.cid, groupBody(plan.text, person.openId)) });
    if (!gp.ok) return send(res, 400, { error: gp.error });
    const out = await gp.send();
    if (!out.ok) return send(res, 400, { error: out.error });
    forgetAsks(key);
    const item = recordSent(key, { ...base, external: group.external, dryRun: Boolean(out.dryRun), deliveryStatus: out.deliveryStatus, openMessageId: out.openMessageId, note: '' });
    return send(res, 200, { item });
  }
  // 两条都先模拟核对，对上了再真发：先单聊，送达了再在群里补一句
  const dm = await preparePerson({ openId: person.openId, text: plan.text, idem: `mpd-ask-${key}-${n.ask}-${person.token}` });
  if (!dm.ok) return send(res, 400, { error: dm.error });
  const gp = plan.note ? await prepareGroup({ group, text: plan.note, atOpenId: '', idem: idemKey(key, `ask${n.ask}`, group.cid, plan.note) }) : null;
  if (gp && !gp.ok) return send(res, 400, { error: `群里那句没核对上：${gp.error}` });
  const out = await dm.send();
  if (!out.ok) return send(res, 400, { error: out.error });
  let noteOut = null;
  if (gp && (out.dryRun || out.deliveryStatus === 'delivered')) noteOut = await gp.send();
  forgetAsks(key);
  const item = recordSent(key, {
    ...base,
    dryRun: Boolean(out.dryRun),
    deliveryStatus: out.deliveryStatus,
    openMessageId: out.openMessageId,
    note: gp ? (noteOut ? (noteOut.ok ? noteOut.deliveryStatus : `没发出：${noteOut.error}`) : '单聊没送达，没补') : '没找到需求群',
  });
  return send(res, 200, { item });
}

async function dingtalk(req, res, key, action) {
  if (!ORIGINS.has(req.headers.origin || '')) return send(res, 403, { error: '只接受控制台自己页面的请求' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: '只接受 JSON' });
  if (!KEY_RE.test(key)) return send(res, 400, { error: '单号格式不对' });
  try {
    const body = JSON.parse(await readBody(req, 16 * 1024));
    const n = needOf(key, body);
    if (!n) return send(res, 404, { error: '台账里找不到这条待办，可能总控刚改过，刷新一下' });
    if (!n.message && !n.ask) return send(res, 400, { error: '这条待办没写要发的话' });
    const auth = await authStatus();
    if (!auth.ok) return send(res, 400, { error: auth.error });
    if (n.ask) return await askAction(res, key, action, body, n);
    if (n.replyTo && n.replyTo.direct) return await directAction(res, key, action, body, n);
    const found = await findGroups(key);
    if (!found.ok) return send(res, 400, { error: found.error });
    const num = keyNumber(key);
    if (!found.groups.length) return send(res, 400, { error: `没找到群名里带【${num}】的钉钉群：建群或改群名时带上【${num}】，再点一次` });
    const to = String(n.to || '').trim();
    const who = String(n.who || '').trim();
    const membersOf = async (g) => {
      const m = await groupMembers(g.cid);
      if (!m.ok) throw new Error(m.error);
      return m.members;
    };
    const hash = textHash(n.message);
    // 待办写了 replyTo（回复群里某人几点那条消息）：在群里找到那条，引用它回复，群里看是连着的一串
    const rt = n.replyTo;
    const quoteOf = async (g, members) => {
      if (!rt) return null;
      const m = matchMember(members, rt.who);
      const f = await findMessage(g.cid, { at: rt.at, openIds: m ? [m.openId] : [], names: [rt.who] });
      if (!f.ok) throw new Error(f.error);
      return f.message;
    };
    if (action === 'preview') {
      // 每个候选群给出成员（只给名字和短哈希），默认选台账写的人：to，没写就看「找谁」
      const groups = [];
      for (const g of found.groups) {
        const members = await membersOf(g);
        const def = matchMember(members, to || who);
        const q = await quoteOf(g, members);
        groups.push({
          token: g.token,
          name: g.name,
          memberCount: g.memberCount,
          external: g.external,
          members: members.map((m) => ({ token: m.token, name: m.name })),
          at: def ? def.token : '',
          quote: q ? { sender: q.sender, time: q.time, text: q.text } : null,
        });
      }
      return send(res, 200, { text: dropLeadingAt(n.message), textHash: hash, to, who, replyTo: rt, groups, dryRunOnly: DRY_RUN_ONLY });
    }
    // 发送：正文要和预览时看到的一样，群要是按单号搜出来的那几个之一，@ 的人要还在群里（你在面板里选的为准）
    if (String(body.textHash || '') !== hash) return send(res, 409, { error: '要发的话刚被总控改过，重新点一次看新内容' });
    const group = found.groups.find((g) => g.token === String(body.group || ''));
    if (!group) return send(res, 400, { error: '选的群不在搜索结果里，重新点一次' });
    const members = await membersOf(group);
    let at = null;
    if (body.at) {
      at = members.find((m) => m.token === String(body.at)) || null;
      if (!at) return send(res, 409, { error: '要 @ 的人不在这个群里了，重新点一次' });
    }
    // 预览时找到了要引用的消息，发的时候再找一次；找不到了（比如对方撤回了）就不发，让你重新看
    const quote = body.quote ? await quoteOf(group, members) : null;
    if (body.quote && !quote) return send(res, 409, { error: '要引用的那条消息在群里找不到了（可能撤回了），重新点一次' });
    const atOpenId = at ? at.openId : '';
    const text = dropLeadingAt(n.message);
    const bodyText = groupBody(text, atOpenId);
    const p = quote
      ? await prepareReply({ group, refMsgId: quote.id, text, atOpenId, idem: idemKey(key, `${n.ref}-re`, group.cid, bodyText) })
      : await prepareGroup({ group, text, atOpenId, idem: idemKey(key, n.ref, group.cid, bodyText) });
    const out = p.ok ? await p.send() : p;
    if (!out.ok) return send(res, 400, { error: out.error });
    const item = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      refs: (n.items || []).map((it) => it.id).filter(Boolean).length ? n.items.map((it) => it.id).filter(Boolean) : [n.ref].filter(Boolean),
      do: n.do,
      group: group.name,
      external: group.external,
      to: at ? at.name : '',
      quoted: quote ? { sender: quote.sender, time: quote.time } : null,
      conversationId: group.cid,
      atOpenId: at ? at.openId : '',
      textHash: hash,
      dryRun: Boolean(out.dryRun),
      deliveryStatus: out.deliveryStatus,
      openMessageId: out.openMessageId,
    };
    return send(res, 200, { item: recordSent(key, item) });
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
}

// ---------- 群里冲着你来的新回复 ----------
// 只看控制台往群里发过消息的需求（发送记录里有群 id），已上线的不看。从台账 groupReadAt（总控读到哪）之后读起，
// 没有就从第一次发到群的时候读起；挑出别人发的、@ 你或引用你消息的。给页面的不带钉钉 id。
// 页面每 30 秒问一次：消息每个需求缓存 25 秒，群成员（很少变）缓存 10 分钟，登录状态缓存 1 分钟；同一时间只读一轮，后来的等这一轮的结果
// 钉钉命令行的时间是 UTC+8、不带时区：发送记录的 ISO 时间先换成它，才能跟消息的 createTime 比
const dingStamp = (ms) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
const groupCache = new Map();
const STAMP_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
function readSeen(key) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(GROUP_SEEN, `${key}.json`), 'utf8'));
    return STAMP_RE.test(String(v.upTo || '')) ? String(v.upTo) : '';
  } catch {
    return '';
  }
}
function readAcked(key) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(ACKED, `${key}.json`), 'utf8'));
    return new Set(Array.isArray(v.ids) ? v.ids.map(String) : []);
  } catch {
    return new Set();
  }
}
function writeAcked(key, ids) {
  fs.mkdirSync(ACKED, { recursive: true });
  // 只留最近 500 条，文件不会一直长
  fs.writeFileSync(path.join(ACKED, `${key}.json`), JSON.stringify({ ids: [...ids].slice(-500), at: new Date().toISOString() }, null, 2));
}
// 群里有人 @ 你（不含只有客套的、你已引用回过的、点了「不用管」的），控制台读到就先替你在那条消息上点「收到」（钉钉的 Received，表情 OK）：
// 对方马上知道你看到了，回复由总控起草、你在控制台发。你已经点过表情的不再点；控制台点过的记在 acked/，每条只点一次。
// 只点 24 小时内的：控制台很久没开、刚打开时，不去给一堆旧消息补点。
// 总控先读过的 @（groupReadAt 已经过了它，卡上不再提醒）也要点：总控读到的那一分钟本来就在每轮读的范围里；
// 更早的那段，groupReadAt 变了（或控制台刚启动）时补读一次（24 小时内、不早于第一次发到群，倒序最多 200 条），只用来点「收到」。
// 每个读到点只补读一次，不多占钉钉的调用次数（调多了钉钉会报「操作频繁」）
const ACK_WINDOW_MS = 24 * 3600_000;
const backfilled = new Map();
async function ackMentions(key, cid, items) {
  const done = readAcked(key);
  const since = dingStamp(Date.now() - ACK_WINDOW_MS);
  let changed = false;
  for (const it of items) {
    if (!it.at || it.repliedAt) continue;
    if (it.reacted || done.has(it.msgId)) {
      it.acked = true;
      continue;
    }
    if (it.time < since) continue;
    const r = await ackMessage(cid, it.msgId);
    if (!r.ok) {
      console.error(`[群回复] ${key} 点「收到」失败：${r.error}`);
      continue;
    }
    it.acked = true;
    if (!r.dryRun) (done.add(it.msgId), (changed = true));
  }
  if (changed) writeAcked(key, done);
}
// 整条只有客套（收到、好的、OK、谢谢、表情……）的不算；引用的是你一句问话时照样算，那可能就是回答
const POLITE_RE = /^(?:收到了?|好的?|好滴|好嘞|好哒|嗯+|哦+|ok(?:ay)?|谢谢|多谢|感谢|辛苦了?|了解|明白了?|知道了|thx|thanks?)*$/i;
function isPolite(text, quote, quotedMine) {
  const bare = String(text || '')
    .replace(/@\S+/g, '')
    .replace(/\[(?!图片|文件|视频|语音)[^\]]{1,6}\]/g, '')
    .replace(/[\s\p{P}\p{S}]/gu, '');
  if (!POLITE_RE.test(bare)) return false;
  return !(quotedMine && /[?？]/.test(String(quote?.text || '')));
}
const memberCache = new Map();
let authCache = null;
let groupRound = null;
// 每个需求最近一次读群成功的结果：读失败时先接着显示它，不让卡片上的回复忽然没了
const groupGood = new Map();
async function groupRepliesOf(key, auth) {
  const one = loadOne(CONTROL, key, DRAFTS);
  if (!one || one.summary.stage === '已上线') return null;
  const sent = readSent(key).filter((r) => r.conversationId && !r.dryRun && !r.recalled);
  if (!sent.length) return null;
  const cid = sent[sent.length - 1].conversationId;
  const readAt = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(one.ledger.groupReadAt || '')) ? String(one.ledger.groupReadAt) : '';
  // 总控读过一次（groupReadAt 变了）就不用缓存，马上重读
  const seen = readSeen(key);
  const hit = groupCache.get(key);
  if (hit && hit.value.readAt === readAt && hit.seen === seen && Date.now() - hit.at < groupTtl()) return hit.value;
  const first = sent.map((r) => Date.parse(r.at)).filter(Number.isFinite).sort((a, b) => a - b)[0];
  const since = readAt ? `${readAt}:00` : dingStamp(first || Date.now());
  const ackFrom = [dingStamp(Date.now() - ACK_WINDOW_MS), first ? dingStamp(first) : ''].sort().pop();
  let value;
  try {
    const got = await groupMessagesSince(cid, since);
    if (!got.ok) throw new Error(got.error);
    // 补读总控读过的那段（只为点「收到」）；失败不影响这一轮，下一轮再补
    let earlier = [];
    if (readAt && ackFrom < since && backfilled.get(key) !== readAt) {
      const b = await groupMessagesSince(cid, ackFrom, { end: since, order: 'desc' });
      if (b.ok) {
        earlier = b.messages.slice().reverse();
        backfilled.set(key, readAt);
      } else console.error(`[群回复] ${key} 补读总控读过的那段失败：${b.error}`);
    }
    const ids = new Set(got.messages.map((m) => m.messageId));
    const msgs = [...earlier.filter((m) => !ids.has(m.messageId)), ...got.messages];
    // 你自己：群成员里名字对上钉钉登录名的人，再加上控制台发出的那几条消息的发送人
    let mc = memberCache.get(cid);
    if (!mc || Date.now() - mc.at > 600_000) {
      mc = { at: Date.now(), value: await groupMembers(cid) };
      if (mc.value.ok) memberCache.set(cid, mc);
    }
    const members = mc.value;
    const me = members.ok && auth.name ? members.members.find((m) => m.names.includes(auth.name)) : null;
    const ownMsg = new Set(sent.map((r) => r.openMessageId).filter(Boolean));
    const selfIds = new Set([me && me.openId].filter(Boolean));
    const selfNames = new Set([auth.name, ...(me ? me.names : [])].filter(Boolean));
    for (const m of msgs) if (ownMsg.has(m.messageId)) (selfIds.add(String(m.senderId || '')), selfNames.add(String(m.sender || '')));
    for (const m of msgs) if (selfIds.has(String(m.senderId || ''))) ownMsg.add(m.messageId);
    const fromMe = (m) => selfIds.has(String(m.senderId || '')) || (!m.senderId && selfNames.has(String(m.sender || '')));
    // 卡上只提醒总控读到点之后的；之前的（含读到点那一分钟）只用来点「收到」
    const shown = (m) => String(m.createTime || '').slice(0, 16) > (readAt || since.slice(0, 16)) || (!readAt && String(m.createTime || '') >= since);
    const found = msgs
      .filter((m) => !fromMe(m))
      .map((m) => {
        const text = plainText(m.text);
        const q = m.quotedMessage && typeof m.quotedMessage === 'object' ? m.quotedMessage : null;
        const at = [...selfNames].some((n) => text.includes(`@${n}`));
        const quoted = Boolean(q && (ownMsg.has(q.messageId) || selfNames.has(String(q.sender || ''))));
        if (!at && !quoted) return null;
        if (seen && String(m.createTime || '') <= seen) return null;
        if (isPolite(m.text, q, quoted)) return null;
        // 你后来在钉钉里引用它回过的，标「你已回复」，照样交给总控记
        const back = msgs.find((x) => fromMe(x) && x.quotedMessage && x.quotedMessage.messageId === m.messageId);
        return {
          shown: shown(m),
          msgId: String(m.messageId || ''),
          reacted: reactedBy(m).some((n) => selfNames.has(n)),
          who: String(m.sender || ''),
          time: String(m.createTime || '').slice(0, 19),
          text: text.slice(0, 300),
          at,
          quote: q ? { who: String(q.sender || ''), text: plainText(q.text).slice(0, 80), mine: quoted } : null,
          repliedAt: back ? String(back.createTime || '').slice(0, 19) : '',
        };
      })
      .filter(Boolean);
    await ackMentions(key, cid, found);
    const items = found.filter((it) => it.shown);
    // 给页面的不带消息 id
    for (const it of items) (delete it.msgId, delete it.reacted, delete it.shown);
    value = { readAt, group: sent[sent.length - 1].group || '', items };
  } catch (e) {
    // 读失败（dws 偶尔出错）：接着显示上次读到、还没过总控读到点和「不用管」的；不缓存，下一轮马上重读
    const good = groupGood.get(key);
    const items = good ? good.items.filter((it) => (!readAt || it.time.slice(0, 16) > readAt) && (!seen || it.time > seen)) : [];
    console.error(`[群回复] ${key} 读群失败：${e.message}`);
    return { readAt, group: sent[sent.length - 1].group || '', items, error: e.message, staleAt: good ? good.at : '' };
  }
  groupGood.set(key, { at: new Date().toISOString(), items: value.items });
  groupCache.set(key, { at: Date.now(), seen, value });
  return value;
}
// 「不用管」：记下这个需求到哪条为止都不用再提醒（页面传它显示的最后一条的时间，之后来的照样提醒）
async function dismissGroup(req, res, key) {
  if (!ORIGINS.has(req.headers.origin || '')) return send(res, 403, { error: '只接受控制台自己页面的请求' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: '只接受 JSON' });
  if (!KEY_RE.test(key)) return send(res, 400, { error: '单号格式不对' });
  try {
    const body = JSON.parse(await readBody(req, 4 * 1024));
    const upTo = String(body.upTo || '');
    if (!STAMP_RE.test(upTo)) return send(res, 400, { error: '时间格式不对' });
    const before = readSeen(key);
    const next = before > upTo ? before : upTo;
    fs.mkdirSync(GROUP_SEEN, { recursive: true });
    fs.writeFileSync(path.join(GROUP_SEEN, `${key}.json`), JSON.stringify({ upTo: next, at: new Date().toISOString() }, null, 2));
    groupCache.delete(key);
    return send(res, 200, { ok: true, upTo: next });
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
}

function sentKeys() {
  try {
    return fs.readdirSync(SENT).map((f) => /^(.+)\.json$/.exec(f)).filter(Boolean).map((m) => m[1]).filter((k) => KEY_RE.test(k));
  } catch {
    return [];
  }
}
async function currentAuth() {
  if (!authCache || Date.now() - authCache.at > 60_000) authCache = { at: Date.now(), value: await authStatus() };
  return authCache.value;
}
// 同一个需求的群一次只读一个：实时事件和页面轮询撞在一起时，后来的等前一个读完、直接用它的缓存
const groupLock = new Map();
function lockedGroup(key, fn) {
  const p = (groupLock.get(key) || Promise.resolve()).then(fn, fn);
  groupLock.set(key, p.catch(() => {}));
  return p;
}

async function groupReplies(res, fresh) {
  const keys = sentKeys();
  if (!keys.length) return send(res, 200, { ok: true, byKey: {}, listen: listenInfo() });
  if (fresh && !groupRound) (groupCache.clear(), memberCache.clear(), (authCache = null));
  groupRound ||= (async () => {
    const auth = await currentAuth();
    if (!auth.ok) return { ok: false, error: auth.error, byKey: {} };
    const byKey = {};
    for (const key of keys) {
      const v = await lockedGroup(key, () => groupRepliesOf(key, auth));
      if (v) byKey[key] = v;
    }
    return { ok: true, byKey };
  })().finally(() => (groupRound = null));
  return send(res, 200, { ...(await groupRound), listen: listenInfo() });
}

// ---------- 实时：群里有人 @ 你，钉钉推过来，马上读那个群 ----------
// 推送连着时，群的缓存放到 2 分钟（页面每 30 秒问一次，多半直接用缓存，少调钉钉）；
// 有人 @ 你就清掉那个群的缓存、马上读一次（点「收到」就在这一步），再告诉开着的页面立刻来取。
// 只引用你、没 @ 你的回复推送里没有，靠 2 分钟一次的轮询发现；推送断了，回到每 30 秒读一次。
// MPD_DESK_LISTEN=0 关掉推送，只轮询
// 单聊也在同一条推送里（见下面「单聊」）；MPD_DESK_LISTEN_DIRECT=0 只关单聊
const LISTEN_ON = !/^(0|false|no|off)$/i.test(process.env.MPD_DESK_LISTEN || '');
const DIRECT_ON = LISTEN_ON && !/^(0|false|no|off)$/i.test(process.env.MPD_DESK_LISTEN_DIRECT || '');
const listen = { state: 'off', since: '', error: '', lastAt: '', direct: DIRECT_ON ? 'connecting' : 'off', directError: '', directAt: '' };
const groupTtl = () => (listen.state === 'ready' ? 120_000 : 25_000);
const listenInfo = () => ({
  state: listen.state,
  since: listen.since,
  lastAt: listen.lastAt,
  ...(listen.error && listen.state !== 'ready' ? { error: listen.error } : {}),
  direct: listen.state === 'ready' || listen.direct === 'off' || listen.direct === 'failed' ? listen.direct : 'connecting',
  ...(listen.direct === 'failed' && listen.directError ? { directError: listen.directError } : {}),
});
// 打开着的页面（Server-Sent Events）：有新回复就推一句「group」，页面马上去取
const liveClients = new Set();
function pushLive(event, data) {
  for (const c of liveClients) c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
function liveStream(req, res) {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
  res.write(`event: listen\ndata: ${JSON.stringify(listenInfo())}\n\n`);
  liveClients.add(res);
  req.on('close', () => liveClients.delete(res));
}
setInterval(() => {
  for (const c of liveClients) c.write(': ping\n\n');
}, 25_000).unref();
function keyOfConversation(cid) {
  for (const key of sentKeys()) if (readSent(key).some((r) => r.conversationId === cid && !r.dryRun)) return key;
  return '';
}
// 同一个群几秒内连着来几条，只读一次
const refreshTimers = new Map();
function onIm(ev) {
  if (ev.kind === 'direct') return void onDirect(ev).catch((e) => console.error(`[单聊] 处理一条单聊出错：${e.message}`));
  onMention(ev);
}
function onMention({ conversationId, unknown }) {
  if (unknown) return void console.error(`[实时] 收到一条推送，但认不出是哪个群（字段：${unknown.join(', ')}）；靠轮询兜底`);
  const key = keyOfConversation(conversationId);
  if (!key) return; // 不是需求群（或单聊）：不管，也不记
  listen.lastAt = new Date().toISOString();
  clearTimeout(refreshTimers.get(key));
  refreshTimers.set(
    key,
    setTimeout(async () => {
      refreshTimers.delete(key);
      console.log(`[实时] ${key} 群里有人 @ 你，马上读群`);
      try {
        const auth = await currentAuth();
        if (!auth.ok) throw new Error(auth.error);
        groupCache.delete(key);
        await lockedGroup(key, () => groupRepliesOf(key, auth));
        pushLive('group', { key });
      } catch (e) {
        console.error(`[实时] ${key} 读群失败：${e.message}`);
      }
    }, 2000),
  );
}
function onListenState({ state, error, direct, directError }) {
  const was = listen.state;
  const wasDirect = listen.direct;
  listen.state = state;
  if (direct) listen.direct = direct;
  if (directError) listen.directError = directError;
  if (state === 'ready') (listen.since = new Date().toISOString()), (listen.error = '');
  if (error) listen.error = error;
  if (state === 'ready' && was !== 'ready') console.log(`[实时] 已连上钉钉推送：群里有人 @ 你会马上读${listen.direct === 'on' ? '，需求群里的人单聊你也马上显示' : ''}`);
  if (state === 'down' && was === 'ready') console.error(`[实时] 钉钉推送断了，先回到每 30 秒读一次群：${error || ''}`);
  if (direct === 'failed' && wasDirect !== 'failed') console.error(`[实时] 单聊的推送没连上，先只听 @ 你，30 分钟后再试：${directError || error || ''}`);
  if (state !== was || listen.direct !== wasDirect) pushLive('listen', listenInfo());
}

// ---------- 单聊：需求群里的人单聊你 ----------
// 钉钉把全部单聊实时推过来（和「有人 @ 我」同一条推送，见 lib/dingtalk.mjs listenIm）。这里只在本机脚本里处理，不进 AI、不花 token：
// 发件人不在「进行中需求的钉钉群」（群名带【单号数字】）里的，读完就丢：不显示、不落盘、不记日志。
// 留下的按 lib/direct.mjs 的规则，先按单号分成几件事，再判断各是哪个需求，记进本机 direct/inbox.json，页面上显示在那个需求的卡上
// （判断不了的在首页「单聊」栏里让你选；写了别的单号、和进行中需求都对不上的，在首页「不属于进行中的需求」栏）。
// 单聊不自动点「收到」（公司强调 AI 回复等于本人）。你点「交给总控」，总控读单聊、起草回复（待办 replyTo 带 direct: true），
// 你在控制台点「发到单聊」，先模拟核对，点「确认发送」才以你本人身份发出，引用对方那条消息、带「AI 发送」角标。
// 名单不手动维护：进行中需求（开发中到待上线）的群成员，群 30 分钟、成员 10 分钟缓存；发件人不在名单里、名单又过了 2 分钟，先重读一次再丢
const inbox = createInbox(DIRECT);
const activeDemands = (all = loadAll(CONTROL, DRAFTS).demands) =>
  all
    .filter((d) => BUILD_STAGES.has(d.summary.stage))
    .map((d) => ({ key: d.summary.key, name: d.summary.name, ledger: d.data }));
const groupsByKey = new Map();
async function groupsOfKey(key) {
  const hit = groupsByKey.get(key);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.value;
  const v = await findGroups(key);
  if (v.ok) groupsByKey.set(key, { at: Date.now(), value: v });
  return v;
}
async function membersOfCid(cid) {
  let mc = memberCache.get(cid);
  if (!mc || Date.now() - mc.at > 600_000) {
    mc = { at: Date.now(), value: await groupMembers(cid) };
    if (mc.value.ok) memberCache.set(cid, mc);
  }
  return mc.value;
}
// 名单：人的 openDingTalkId → 他在哪几个进行中需求的群里；你自己（群成员里名字对上钉钉登录名的）单列
let roster = null;
let rosterBuilding = null;
async function buildRoster() {
  const auth = await currentAuth();
  if (!auth.ok) return { at: Date.now(), ok: false, error: auth.error, byId: new Map(), self: new Set() };
  const byId = new Map();
  const self = new Set();
  let fails = 0;
  const demands = activeDemands();
  for (const d of demands) {
    const g = await groupsOfKey(d.key);
    if (!g.ok) {
      fails++;
      console.error(`[单聊] ${d.key} 找需求群失败：${g.error}`);
      continue;
    }
    for (const grp of g.groups) {
      const m = await membersOfCid(grp.cid);
      if (!m.ok) {
        fails++;
        console.error(`[单聊] ${d.key} 读群成员失败：${m.error}`);
        continue;
      }
      for (const u of m.members) {
        if (auth.name && u.names.includes(auth.name)) {
          self.add(u.openId);
          continue;
        }
        const list = byId.get(u.openId) || [];
        if (!list.some((x) => x.key === d.key)) list.push({ key: d.key, name: d.name });
        byId.set(u.openId, list);
      }
    }
  }
  // 一个群都没读成（dws 出错）不能当成「谁都不在群里」
  const ok = !(demands.length && fails && !byId.size);
  return { at: Date.now(), ok, error: ok ? '' : '读不出需求群成员', byId, self };
}
function getRoster(maxAge) {
  if (roster && roster.ok && Date.now() - roster.at < maxAge) return Promise.resolve(roster);
  rosterBuilding ||= buildRoster()
    .then((r) => (roster = r))
    .finally(() => (rosterBuilding = null));
  return rosterBuilding;
}
// 名单读不出来（没登录、dws 出错）时，单聊先在内存里等一会儿再判断：最多 50 条，每分钟试一次，5 次不行就丢（不落盘）
const directWait = [];
let directWaitTimer = null;
function waitDirect(ev, why) {
  const tries = (ev.tries || 0) + 1;
  if (tries > 5) return void console.error(`[单聊] 一直读不出需求群成员（${why}），丢掉一条单聊`);
  if (directWait.length >= 50) directWait.shift();
  directWait.push({ ...ev, tries });
  directWaitTimer ||= setTimeout(() => {
    directWaitTimer = null;
    for (const e of directWait.splice(0)) onIm(e);
  }, 60_000);
}
async function onDirect(ev) {
  if (ev.unknown) return void console.error(`[单聊] 收到一条推送，但认不出字段（${ev.unknown.join(', ')}）`);
  let r = await getRoster(10 * 60_000);
  if (r.ok && !r.byId.has(ev.senderId) && !r.self.has(ev.senderId) && Date.now() - r.at > 2 * 60_000) r = await getRoster(0);
  if (!r.ok) return waitDirect(ev, r.error);
  const mine = r.byId.get(ev.senderId);
  // 你自己发的，或不是进行中需求群里的人：到这里就丢，什么都不留
  if (r.self.has(ev.senderId) || !mine) return;
  const q = ev.quote && (ev.quote.text || ev.quote.sender) ? ev.quote : null;
  const quoteMine = Boolean(q && (q.senderId ? q.senderId !== ev.senderId : q.sender !== ev.sender));
  // 只有客套（收到、好的、谢谢、表情……）的不算，除非它引用的是你一句问话
  if (isPolite(ev.text, q, quoteMine)) return;
  const msg = {
    ...ev,
    text: plainText(ev.text).slice(0, 2000),
    quote: q ? { who: quoteMine ? '' : String(q.sender || ''), text: plainText(q.text).slice(0, 80), mine: quoteMine } : null,
  };
  if (!inbox.add(msg, mine)) return;
  listen.directAt = new Date().toISOString();
  console.log(`[单聊] 需求群里的人单聊你一条（${mine.map((x) => x.key).join('、')}）`);
  pushLive('direct', {});
}
// 台账顶层 directReadAt：{ "<名字>": "YYYY-MM-DD HH:MM" }，总控读这个人的单聊读到哪（钉钉时间）
const MINUTE_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
function readAtOf(ledgers, key, who) {
  const v = ledgers.get(key)?.directReadAt;
  const s = v && typeof v === 'object' ? String(v[who] || '') : '';
  return MINUTE_RE.test(s) ? s : '';
}
// 给页面的：不带会话 id、人 id、消息 id（消息只给一个本机算的短编号）。
// chats：一个人的一件事一条（同一个需求的并在一起）；handed：交给过总控、台账还没记的几批
function directView() {
  const all = loadAll(CONTROL, DRAFTS).demands;
  const active = activeDemands(all);
  const ledgers = new Map(active.map((d) => [d.key, d.ledger]));
  const list = active.map(({ key, name }) => ({ key, name }));
  const prefixes = new Set(all.map((d) => d.summary.key.replace(/-\d+$/, '')));
  // 台账里有没有这个单号：整个台账当文字找，写了别的单号时才用到
  const texts = new Map();
  const inLedger = (demand, k) => {
    if (!texts.has(demand)) texts.set(demand, JSON.stringify(ledgers.get(demand) || {}));
    return new RegExp(`(?<![A-Za-z0-9])${k}(?!\\d)`).test(texts.get(demand));
  };
  const isOther = (keys) => keys.length > 0 && !keys.some((k) => ledgers.has(k) || active.some((d) => inLedger(d.key, k)));
  const keysOf = (m) => {
    const own = keysIn(m.text, list, prefixes);
    return own.size || !m.quote ? own : keysIn(m.quote.text, list, prefixes);
  };
  const chats = [];
  const handed = [];
  for (const [cid, c] of Object.entries(inbox.chats())) {
    const id = chatToken(cid);
    for (const x of c.handed || [])
      if (!x.cleared && x.upTo > (c.doneUpTo || '') && !(readAtOf(ledgers, x.key, c.sender) >= x.upTo.slice(0, 16)) && Date.now() - Date.parse(x.at) < 7 * 864e5)
        handed.push({ chat: id, sender: c.sender, id: x.id, at: x.at, key: x.key, count: x.count });
    const pending = new Set(pendingOf(c));
    if (!pending.size) continue;
    const mine = (c.demands || []).filter((d) => ledgers.has(d.key));
    const groups = new Map();
    for (const t of splitTopics(c.messages, { keysOf, isOther, isPending: (m) => pending.has(m) })) {
      const g = judgeTopic(t, mine, list, inLedger);
      const pick = t.messages.map((m) => m.pick).filter((k) => k && ledgers.has(k)).pop() || '';
      const key = pick || g.key;
      // 总控已经在台账里记过读到哪的，不再提醒
      const readAt = key ? readAtOf(ledgers, key, c.sender) : '';
      const live = t.messages.filter((m) => pending.has(m) && (!readAt || m.time.slice(0, 16) > readAt));
      if (!live.length) continue;
      const gid = key ? `${key}|${pick ? 1 : 0}` : `${g.how}|${(g.others || []).join(',')}|${g.basis}`;
      const hit = groups.get(gid);
      if (hit) {
        hit.messages.push(...live);
        if (!hit.basis.includes(g.basis)) hit.basis.push(g.basis);
      } else groups.set(gid, { key, picked: Boolean(pick), g, basis: [g.basis], messages: live });
    }
    for (const { key, picked, g, basis, messages } of groups.values())
      chats.push({
        id,
        sender: c.sender,
        key,
        picked,
        guess: { key: g.key, how: g.how, basis: basis.join('；') },
        others: (g.others || []).map((k) => ({ key: k, url: linkOf(messages, k) })),
        options: g.options.map(({ key: k, name }) => ({ key: k, name })),
        messages: messages.map((m) => ({ id: msgToken(m), time: m.time, text: m.text, quote: m.quote })),
      });
  }
  const last = (x) => x.messages[x.messages.length - 1].time;
  chats.sort((a, b) => (last(a) < last(b) ? 1 : -1));
  return { ok: true, chats, handed, listen: listenInfo() };
}
// 消息里这个单号的 Jira 链接（只认 https 的 /browse/<单号>），没有就不给链接
function linkOf(messages, key) {
  for (const m of messages)
    for (const u of m.text.matchAll(/https:\/\/[A-Za-z0-9.-]+\/browse\/([A-Za-z][A-Za-z0-9]*-\d+)/g)) if (u[1].toUpperCase() === key) return u[0];
  return '';
}
// 选需求、不用管、交给总控：只改本机 direct/inbox.json，不改台账
async function directPost(req, res, token, action) {
  if (!ORIGINS.has(req.headers.origin || '')) return send(res, 403, { error: '只接受控制台自己页面的请求' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: '只接受 JSON' });
  if (!/^[0-9a-f]{12}$/.test(token)) return send(res, 400, { error: '单聊编号不对' });
  try {
    const body = JSON.parse(await readBody(req, 4 * 1024));
    const key = String(body.key || '');
    const ids = Array.isArray(body.msgs) ? body.msgs.map(String).slice(0, 50) : [];
    if (!body.handed && !ids.length) return send(res, 400, { error: '没说是哪几条，刷新一下页面再点' });
    const isActive = () => KEY_RE.test(key) && activeDemands().some((d) => d.key === key);
    let ok;
    if (action === 'pick') {
      if (!isActive()) return send(res, 400, { error: '只能选进行中的需求' });
      ok = inbox.pick(token, key, ids);
    } else if (action === 'dismiss') ok = inbox.dismiss(token, ids, String(body.handed || ''));
    else {
      if (!isActive()) return send(res, 400, { error: '只能交给进行中需求的总控' });
      ok = inbox.hand(token, key, ids);
    }
    if (!ok) return send(res, 404, { error: '找不到这几条单聊（可能已经处理过），刷新一下' });
    return send(res, 200, { ok: true });
  } catch (e) {
    return send(res, 400, { error: e.message });
  }
}
// 回复单聊：待办写了 replyTo 且 direct: true（总控按 dingtalk-send.md 起草的）。
// 找人：先看控制台收到过的单聊（名字对上的；对上几个人时只看交给过这个需求的），再看这个需求群的成员，最后按名字查通讯录；只认唯一一个
async function directPerson(key, who) {
  const chats = Object.entries(inbox.chats()).filter(([, c]) => c.sender === who);
  const one = (list) => {
    const ids = [...new Set(list.map(([, c]) => c.senderId))];
    if (ids.length !== 1) return null;
    const [cid, c] = list.find(([, x]) => x.senderId === ids[0]);
    return { openId: c.senderId, name: c.sender, cid, how: '控制台收到过对方的单聊' };
  };
  const hit = one(chats) || one(chats.filter(([, c]) => (c.handed || []).some((x) => x.key === key)));
  if (hit) return hit;
  const withCid = (p) => ({ ...p, cid: (Object.entries(inbox.chats()).find(([, c]) => c.senderId === p.openId) || [''])[0] });
  const g = await groupsOfKey(key);
  if (g.ok)
    for (const grp of g.groups) {
      const m = await membersOfCid(grp.cid);
      const u = m.ok ? matchMember(m.members, who) : null;
      if (u) return withCid({ openId: u.openId, name: u.name, how: `需求群「${grp.name}」里的成员` });
    }
  const p = await findPeople(who);
  if (p.ok && p.people.length === 1) return withCid({ openId: p.people[0].openId, name: p.people[0].name, how: '按名字在钉钉通讯录里找到' });
  return null;
}
// 要引用的那条：先在本机收到过的单聊里找（时间到分钟对上的最后一条），没有再用 dws 读单聊那一分钟
async function directQuote(person, at) {
  const c = person.cid ? inbox.chats()[person.cid] : null;
  const local = c ? c.messages.filter((m) => m.time.startsWith(at)).pop() : null;
  if (local) return { id: local.msgId, sender: c.sender, time: local.time, text: local.text.slice(0, 200) };
  const f = await findDirectMessage(person.openId, at);
  if (!f.ok) throw new Error(f.error);
  return f.message;
}
async function directAction(res, key, action, body, n) {
  const rt = n.replyTo;
  const text = dropLeadingAt(n.message);
  const hash = textHash(n.message);
  const person = await directPerson(key, rt.who);
  if (!person) return send(res, 400, { error: `没找到「${rt.who}」是谁：控制台没收到过这个名字的单聊，需求群和通讯录里也对不上唯一一个人。让总控把 replyTo.who 写成钉钉上显示的名字` });
  const token = memberToken(person.openId);
  if (action === 'preview') {
    const q = await directQuote(person, rt.at);
    return send(res, 200, { direct: true, text, textHash: hash, to: n.to, who: n.who, replyTo: rt, person: { token, name: person.name, how: person.how }, quote: q ? { sender: q.sender, time: q.time, text: q.text } : null, dryRunOnly: DRY_RUN_ONLY });
  }
  // 发送：正文要和预览时一样，人要还是那个人；预览时找到了要引用的消息，发的时候再找一次
  if (String(body.textHash || '') !== hash) return send(res, 409, { error: '要发的话刚被总控改过，重新点一次看新内容' });
  if (String(body.person || '') !== token) return send(res, 409, { error: '要发给的人和刚才看到的不一样了，重新点一次' });
  const quote = body.quote ? await directQuote(person, rt.at) : null;
  if (body.quote && !quote) return send(res, 409, { error: '要引用的那条消息在单聊里找不到了（可能撤回了），重新点一次' });
  const idem = idemKey(key, `${n.ref}-dm`, person.openId, text);
  let p = null;
  let note = '';
  if (quote) {
    p = await prepareDirectReply({ openId: person.openId, cid: person.cid, refMsgId: quote.id, text, idem: `${idem}-re` });
    // 引用回复没核对上（dws 不认那条消息、核对不了收件人）：改成普通单聊发，收件人和正文照样先核对
    if (!p.ok) (note = `没能引用对方那条（${p.error}），作为普通单聊发出`), (p = null);
  }
  if (!p) p = await preparePerson({ openId: person.openId, text, idem });
  if (!p.ok) return send(res, 400, { error: note ? `${note}也没核对上：${p.error}` : p.error });
  const out = await p.send();
  if (!out.ok) return send(res, 400, { error: out.error });
  const item = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    mode: 'direct',
    refs: (n.items || []).map((it) => it.id).filter(Boolean).length ? n.items.map((it) => it.id).filter(Boolean) : [n.ref].filter(Boolean),
    do: n.do,
    to: person.name,
    quoted: quote && !note ? { sender: quote.sender, time: quote.time } : null,
    personOpenId: person.openId,
    textHash: hash,
    dryRun: Boolean(out.dryRun),
    deliveryStatus: out.deliveryStatus,
    openMessageId: out.openMessageId,
    note,
  };
  return send(res, 200, { item: recordSent(key, item) });
}

const server = http.createServer((req, res) => {
  // 只认本机地址访问，防止别的网站借 DNS 重绑定读本机文件
  if (!HOSTS.has(req.headers.host || '')) return send(res, 403, { error: '只能用 127.0.0.1 或 localhost 访问' });
  const url = new URL(req.url, 'http://127.0.0.1');

  const mk = /^\/api\/marks\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'POST' && mk) return void saveMarks(req, res, decodeURIComponent(mk[1]));
  const rp = /^\/api\/replies\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'POST' && rp) return void saveReply(req, res, decodeURIComponent(rp[1]));
  const ri = /^\/api\/replies\/([^/]+)\/images$/.exec(url.pathname);
  if (req.method === 'POST' && ri) return void saveReplyImage(req, res, decodeURIComponent(ri[1]));
  const gd = /^\/api\/group-replies\/([^/]+)\/dismiss$/.exec(url.pathname);
  if (req.method === 'POST' && gd) return void dismissGroup(req, res, decodeURIComponent(gd[1]));
  const dp = /^\/api\/direct\/([^/]+)\/(pick|dismiss|hand)$/.exec(url.pathname);
  if (req.method === 'POST' && dp) return void directPost(req, res, decodeURIComponent(dp[1]), dp[2]);
  const dt = /^\/api\/dingtalk\/([^/]+)\/(preview|send)$/.exec(url.pathname);
  if (req.method === 'POST' && dt) return void dingtalk(req, res, decodeURIComponent(dt[1]), dt[2]);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: '只支持 GET（审查标记、答复记录、发到群、群回复和单聊的「不用管」除外）' });
  if (url.pathname === '/api/replies') return send(res, 200, allReplies());
  if (url.pathname === '/api/sent') return send(res, 200, allSent());
  if (url.pathname === '/api/group-replies') return void groupReplies(res, url.searchParams.get('fresh') === '1').catch((e) => send(res, 500, { error: e.message }));
  if (url.pathname === '/api/live') return liveStream(req, res);
  if (url.pathname === '/api/direct') return send(res, 200, directView());
  const ak = /^\/api\/asks\/([^/]+)$/.exec(url.pathname);
  if (ak) {
    const key = decodeURIComponent(ak[1]);
    if (!KEY_RE.test(key)) return send(res, 400, { error: '单号格式不对' });
    return void listAsks(key).then((v) => send(res, 200, v));
  }
  const rg = /^\/api\/replies\/([^/]+)\/images\/([^/]+)$/.exec(url.pathname);
  if (rg) {
    const key = decodeURIComponent(rg[1]);
    const name = decodeURIComponent(rg[2]);
    const file = KEY_RE.test(key) && IMG_NAME.test(name) ? path.join(imgDir(key), name) : null;
    if (!file || !fs.existsSync(file)) return send(res, 404, { error: '找不到这张截图' });
    return sendFile(req, res, file);
  }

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

  // 测试门卡：转发台账里没关的条目，和门卡会话开没开着（按标题对上，重名的不给）
  if (url.pathname === '/api/gate') {
    return void liveSessions().then(async (live) => {
      const g = readGate();
      // 每条按门卡编号找需求台账 testIssues 里 gateId 相同的条目（一条转发可能被总控拆成几条）：带上编号、进度、修复提交，
      // 门卡台账落后时按进度显示，都测试通过或不修了就算结束
      const ledgers = new Map();
      const linked = (it) => {
        if (!/^[A-Z][A-Z0-9]+-\d+$/.test(it.key)) return [];
        if (!ledgers.has(it.key)) ledgers.set(it.key, loadOne(CONTROL, it.key, DRAFTS));
        const list = ledgers.get(it.key)?.ledger?.testIssues;
        return (Array.isArray(list) ? list : [])
          .filter((x) => x && typeof x === 'object' && String(x.gateId || '').trim() === it.id)
          .map((r) => ({ id: String(r.id || r.gateId || ''), progress: progressOf(r) || '', progressAt: String(r.progressAt || ''), commits: parseCommits(r), owner: ownerOf(r), others: isOthers(r), fast: fastTrackTip(r) }));
      };
      const { rows, ...rest } = g;
      Object.assign(rest, g.exists ? arrangeGate(rows, linked) : { done: [], doneTotal: 0 });
      // 面板按「改一次列一次」列改动：每个提交补上说明和时间（本机 git，不查流水线）
      const all = [...(rest.items || []), ...(rest.done || [])].flatMap((it) => it.commits || []);
      const briefs = all.length ? await commitBriefs(all) : {};
      for (const c of all) Object.assign(c, briefs[c.raw] || {});
      const same = live.ok ? live.sessions.filter((s) => normTitle(s.name) === normTitle(GATE_TITLE)) : [];
      send(res, 200, { ...rest, ledger: tilde(GATE_LEDGER), title: GATE_TITLE, live: live.ok ? (same.length === 1 ? same[0].status || 'open' : same.length ? 'many' : 'closed') : null });
    });
  }

  if (url.pathname === '/api/builds') {
    return void (async () => {
      const { demands } = loadAll(CONTROL, DRAFTS);
      const active = demands.filter((d) => BUILD_STAGES.has(d.summary.stage)).map((d) => ({ key: d.summary.key, name: d.summary.name, stage: d.summary.stage, projects: d.data.projects }));
      send(res, 200, await buildStatus(active));
    })();
  }

  // 测试问题的修复提交到哪了：本机 git 看进没进 origin/test，glab 看 test 流水线部署没有（只读，不 fetch）
  const iq = /^\/api\/issues\/([^/]+)$/.exec(url.pathname);
  if (iq) {
    const one = loadOne(CONTROL, decodeURIComponent(iq[1]), DRAFTS);
    if (!one) return send(res, 404, { error: '没有这个需求的台账' });
    const issues = Array.isArray(one.ledger.testIssues) ? one.ledger.testIssues : [];
    return void deliveryFor(issues.flatMap(parseCommits)).then((commits) => send(res, 200, { at: new Date().toISOString(), commits }));
  }

  // 一次提交的 diff：/api/diff?repo=<仓库目录名>&sha=<提交号>，用本机仓库 git show，没推送的提交也能看
  if (url.pathname === '/api/diff') {
    return void commitDiff(url.searchParams.get('repo') || '', url.searchParams.get('sha') || '').then((r) => send(res, r.ok ? 200 : 400, r));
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

const listener = LISTEN_ON ? listenIm({ direct: DIRECT_ON, onEvent: onIm, onState: onListenState }) : null;
// 退出时先让 dws 取消订阅再走
for (const sig of ['SIGTERM', 'SIGINT'])
  process.on(sig, () => {
    if (listener) listener.stop();
    setTimeout(() => process.exit(0), 300);
  });
