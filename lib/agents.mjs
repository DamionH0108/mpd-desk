// 各线程现在忙不忙：读 `claude agents --json`（Claude Code 自己的会话列表，app 里开着的会话都在里面）。
// 只取会话名、状态和目录，进程号等其他字段一读到就丢掉，不往外传。
// 返回的名字就是侧边栏里的会话标题，台账里也记着标题，所以按标题对上；对不上或者重名的，不显示状态，不猜。
import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const TTL = 10_000;
const CANDIDATES = [
  process.env.MPD_CLAUDE_BIN,
  'claude',
  // 用 npm 全局装的 claude 和当前 node 在同一个 bin 目录（nvm 之类）
  path.join(path.dirname(process.execPath), 'claude'),
  path.join(os.homedir(), '.local', 'bin', 'claude'),
  path.join(os.homedir(), '.claude', 'local', 'claude'),
  '/opt/homebrew/bin/claude',
  '/usr/local/bin/claude',
].filter(Boolean);

let cache = { at: 0, value: null };
let inflight = null;
let goodBin = null;

function run(bin) {
  return new Promise((resolve, reject) => {
    execFile(bin, ['agents', '--json'], { timeout: 8000, maxBuffer: 4 * 1024 * 1024, env: process.env }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

// { ok, at, sessions: [{ name, status, cwd }], error }
export function liveSessions() {
  if (cache.value && Date.now() - cache.at < TTL) return Promise.resolve(cache.value);
  if (inflight) return inflight;
  inflight = (async () => {
    let value = { ok: false, at: new Date().toISOString(), sessions: [], error: '找不到 claude 命令，或者它没有返回会话列表' };
    for (const bin of goodBin ? [goodBin, ...CANDIDATES] : CANDIDATES) {
      try {
        const list = JSON.parse(await run(bin));
        if (!Array.isArray(list)) continue;
        goodBin = bin;
        value = {
          ok: true,
          at: new Date().toISOString(),
          sessions: list.filter((x) => x && typeof x === 'object').map((x) => ({ name: String(x.name || ''), status: String(x.status || ''), cwd: String(x.cwd || '') })),
        };
        break;
      } catch {
        // 换下一个位置试
      }
    }
    cache = { at: Date.now(), value };
    return value;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

// 标题比较时去掉会变的部分：完成、替换标记，执行线程前面的「┆ ↳」，空白
export const normTitle = (s) =>
  String(s || '')
    .replace(/【(完成|已替换)】/g, '')
    .replace(/^[\s┆↳]+/, '')
    .replace(/\s+/g, '');

// threads: [{ sessionId, title, cwd? }]（台账里的总控和执行线程）→ { <会话 id>: 'busy' | 'idle' | … }
// 只有开着的会话才在列表里；不在列表里的不给状态（可能关了、归档了，或者 app 没开）
export function matchLive(threads, live) {
  const out = {};
  if (!live || !live.ok) return out;
  const byName = new Map();
  for (const s of live.sessions) {
    const k = normTitle(s.name);
    if (!k) continue;
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(s);
  }
  // 台账里两个线程标题一样（比如重开过），分不清是哪个，都不给
  const ledgerCount = new Map();
  for (const t of threads) {
    const k = normTitle(t.title);
    if (k) ledgerCount.set(k, (ledgerCount.get(k) || 0) + 1);
  }
  for (const t of threads) {
    if (!t.sessionId || /【已替换】/.test(String(t.title || ''))) continue;
    const k = normTitle(t.title);
    if (!k || ledgerCount.get(k) > 1) continue;
    let cands = byName.get(k) || [];
    if (cands.length > 1 && t.cwd) cands = cands.filter((s) => s.cwd && String(t.cwd).includes(s.cwd));
    if (cands.length === 1) out[t.sessionId] = cands[0].status;
  }
  return out;
}
