// 单聊：钉钉实时推过来的单聊里，只留「进行中需求的钉钉群」里的人发的，判断是哪个需求，记在本机 direct/inbox.json。
// 别人发的在 server.mjs 里读完就丢，到不了这里。判断全是脚本规则，不调 AI、不花 token：
//   1. 消息里写了单号（ABC-12345、【12345】或单号的数字）→ 那个需求；
//   2. 发件人只在一个进行中需求的群里 → 那个需求；
//   3. 消息里的词只和其中一个需求的标题对得上 → 那个需求；
//   都判断不了，就列出发件人所在的那几个需求，让用户在控制台点一个。
// 文件里有钉钉的会话 id、人 id、消息 id 和单聊原文：只在本机，不进版本库（.gitignore 里的 direct/）。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const keyNum = (key) => (/(\d+)$/.exec(String(key)) || [])[1] || '';

// ---------- 判断属于哪个需求 ----------
// 标题里去掉【…】、优先级这些，剩下的才是能拿来对的词
const cleanTitle = (s) =>
  String(s || '')
    .replace(/【[^】]*】|\[[^\]]*\]/g, ' ')
    .replace(/\bP0{0,2}\d?\b/g, ' ')
    .replace(/\s*--\s*.*$/, '')
    .trim();
// 太常见、哪个需求标题里都可能有的词：只对上这些不算
const GENERIC = new Set(
  '需求 优化 功能 页面 支持 新增 调整 问题 修复 改版 相关 实验 一下 这个 那个 我们 你们 可以 是否 什么 怎么 现在 上线 测试 开发 提测 接口 前端 后端 服务 服务端 产品 设计 文案 按钮 弹窗 一个 这边 那边 看看 帮忙 麻烦 谢谢 收到 好的 方案 版本 配置 数据 展示 显示 列表 详情 首页 入口 用户 新版 旧版 全部 部分 改成 改为 处理 逻辑 交互 样式 效果 体验'
    .split(' '),
);
// 长的先去，免得「服务端」只去掉「服务」剩个「端」
const GENERIC_LIST = [...GENERIC].sort((a, b) => b.length - a.length);
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
const cjkLen = (s) => (s.match(/[一-鿿]/g) || []).length;
// 消息和标题共有的最长一段（汉字至少 2 个、字母数字至少 3 个，不是常见词）
export function titleHit(text, title) {
  const t = norm(text);
  const n = norm(cleanTitle(title));
  if (!t || !n) return '';
  let best = '';
  for (let i = 0; i < n.length; i++) {
    for (let j = Math.min(n.length, i + 16); j > i + 1 && j - i > best.length; j--) {
      const s = n.slice(i, j);
      if (!t.includes(s)) continue;
      if (/[\p{P}\p{S}]/u.test(s)) continue;
      // 去掉常见词以后还剩两个以上汉字才算（「需求页面优化」全是常见词，不算）
      const ok = cjkLen(s) >= 2 ? cjkLen(GENERIC_LIST.reduce((r, w) => r.split(w).join(' '), s).replace(/\s+/g, '')) >= 2 : /^[a-z0-9]{3,}$/.test(s) && !/^\d+$/.test(s);
      if (ok) best = s;
      break;
    }
  }
  return best;
}
// text：这几条消息连起来；mine：发件人所在的进行中需求 [{ key, name }]；active：全部进行中需求
export function judgeDemand(text, mine, active) {
  const t = String(text || '');
  const known = new Map(active.map((d) => [d.key, d]));
  // 1. 单号：完整单号，或【数字】、单独一串数字等于某个进行中需求的数字
  const named = new Map();
  for (const m of t.matchAll(/([A-Za-z][A-Za-z0-9]*-\d+)/g)) {
    const k = m[1].toUpperCase();
    if (known.has(k)) named.set(k, m[1]);
  }
  for (const m of t.matchAll(/(?<![\dA-Za-z-])(\d{4,7})(?!\d)/g))
    for (const d of active) if (keyNum(d.key) === m[1] && !named.has(d.key)) named.set(d.key, m[1]);
  const options = [...mine];
  for (const k of named.keys()) if (!options.some((d) => d.key === k)) options.push(known.get(k));
  if (named.size === 1) {
    const [[key, token]] = [...named];
    return { key, how: 'key', basis: `消息里写了「${token}」`, options };
  }
  if (named.size > 1) {
    const ks = [...named.keys()];
    return { key: '', how: '', basis: `消息里提到了 ${ks.join('、')} 几个单号，选一个`, options: options.filter((d) => named.has(d.key)) };
  }
  // 2. 发件人只在一个进行中需求的群里
  if (mine.length === 1) return { key: mine[0].key, how: 'group', basis: '对方只在这个需求群', options };
  // 3. 消息里的词只和一个需求的标题对得上
  const hits = mine.map((d) => ({ d, word: titleHit(t, d.name) })).filter((x) => x.word);
  if (hits.length === 1) return { key: hits[0].d.key, how: 'title', basis: `对方在 ${mine.length} 个需求群里，消息里的「${hits[0].word}」只和这个需求的标题对得上`, options };
  return {
    key: '',
    how: '',
    basis: mine.length ? `对方在 ${mine.length} 个需求群里，${hits.length > 1 ? '消息里的词和几个需求的标题都对得上' : '消息里看不出是哪个需求'}，选一个` : '对方现在不在进行中需求的群里，选一个',
    options,
  };
}

// ---------- 本机记录 direct/inbox.json ----------
// { chats: { <会话 id>: { senderId, sender, demands: [{ key, name }], messages: [{ msgId, time, text, quote, at }],
//   doneUpTo, pick, handed: [{ id, at, key, upTo, count, cleared }] } } }
// messages 的 time 是钉钉时间（UTC+8，YYYY-MM-DD HH:MM:SS）。还没处理的 = doneUpTo（点过「不用管」）和最近一次交给总控的 upTo 之后的；
// handed 是交给过总控的几批，总控在台账 directReadAt 里记过、或你点了「不用管」（cleared）就不再显示
const STAMP_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
export const chatToken = (cid) => crypto.createHash('sha1').update(`direct:${cid}`).digest('hex').slice(0, 12);
export const handedUpTo = (c) => (c.handed || []).reduce((s, x) => (x.upTo > s ? x.upTo : s), '');
export const pendingOf = (c) => {
  const from = [c.doneUpTo || '', handedUpTo(c)].sort().pop();
  return c.messages.filter((m) => m.time > from);
};

export function createInbox(dir) {
  const file = path.join(dir, 'inbox.json');
  let cache = null;
  const load = () => {
    if (cache) return cache;
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      cache = v && typeof v.chats === 'object' && v.chats ? v : { chats: {} };
    } catch {
      cache = { chats: {} };
    }
    return cache;
  };
  const save = () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(cache, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  };
  // 每个单聊只留最近 50 条、交给总控的最近 20 批；两周没动静、也没有还没处理的整个丢掉
  const prune = () => {
    const old = Date.now() - 14 * 864e5;
    for (const [cid, c] of Object.entries(cache.chats)) {
      c.messages = c.messages.slice(-50);
      c.handed = (c.handed || []).slice(-20);
      const last = c.messages[c.messages.length - 1];
      if (!pendingOf(c).length && (!last || Date.parse(last.at) < old)) delete cache.chats[cid];
    }
  };
  const byToken = (token) => Object.entries(load().chats).find(([cid]) => chatToken(cid) === token) || null;
  return {
    chats: () => load().chats,
    byToken,
    // 收到一条（已确认是需求群里的人）：同一条推两次只记一次
    add(msg, demands) {
      const all = load().chats;
      const c = (all[msg.conversationId] ||= { senderId: msg.senderId, sender: msg.sender, demands: [], messages: [], doneUpTo: '', pick: '', handed: [] });
      c.senderId = msg.senderId;
      if (msg.sender) c.sender = msg.sender;
      c.demands = demands;
      if (c.messages.some((m) => m.msgId === msg.messageId)) return false;
      c.messages.push({ msgId: msg.messageId, time: msg.time, text: msg.text, quote: msg.quote, at: new Date().toISOString() });
      c.messages.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
      prune();
      save();
      return true;
    },
    pick(token, key) {
      const hit = byToken(token);
      if (!hit) return false;
      hit[1].pick = key;
      save();
      return true;
    },
    // 「不用管」：还没处理的记到 upTo 为止；带 handedId 是清掉那一批「已交给总控」的提示
    dismiss(token, upTo, handedId) {
      const hit = byToken(token);
      if (!hit) return false;
      const c = hit[1];
      if (handedId) {
        const x = (c.handed || []).find((y) => y.id === handedId);
        if (!x) return false;
        x.cleared = true;
      } else {
        if (!STAMP_RE.test(upTo)) return false;
        if (upTo > (c.doneUpTo || '')) c.doneUpTo = upTo;
        c.pick = '';
      }
      save();
      return true;
    },
    hand(token, key, upTo) {
      const hit = byToken(token);
      if (!hit || !STAMP_RE.test(upTo)) return null;
      const c = hit[1];
      const count = pendingOf(c).filter((m) => m.time <= upTo).length;
      if (!count) return null;
      const item = { id: crypto.randomUUID().slice(0, 8), at: new Date().toISOString(), key, upTo, count };
      c.handed = [...(c.handed || []), item].slice(-20);
      c.pick = '';
      save();
      return item;
    },
  };
}
