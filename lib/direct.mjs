// 单聊：钉钉实时推过来的单聊里，只留「进行中需求的钉钉群」里的人发的，判断是哪个需求，记在本机 direct/inbox.json。
// 别人发的在 server.mjs 里读完就丢，到不了这里。判断全是脚本规则，不调 AI、不花 token：
//   先按单号把一个人的单聊分成几件事（见 splitTopics），每件事各自判断：
//   1. 写了进行中需求的单号（ABC-12345、【12345】或单号的数字）→ 那个需求；
//   2. 写了别的单号：哪个进行中需求的台账里有它（子任务、Bug 单这些）→ 那个需求；几个都有就让用户选；
//      都没有 → 不属于进行中的需求，单独列一栏，不再往下猜；
//   3. 没写单号，发件人只在一个进行中需求的群里 → 那个需求；
//   4. 没写单号，消息里的词只和其中一个需求的标题对得上 → 那个需求；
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
// 文字里写的单号：Map（单号 → 原文里的写法）。active：全部进行中需求 [{ key, name }]；prefixes：台账里有过的项目前缀（Set，大写）。
// 进行中需求的单号和它的数字都认；别的单号只认 /browse/ 链接里的，或前缀是台账里有的（UTF-8、iPhone-15 这种不算）
export function keysIn(text, active, prefixes) {
  const t = String(text || '');
  const known = new Set(active.map((d) => d.key));
  const out = new Map();
  for (const m of t.matchAll(/([A-Za-z][A-Za-z0-9]*)-(\d+)/g)) {
    const k = m[0].toUpperCase();
    const inUrl = /\/browse\/$/i.test(t.slice(0, m.index));
    if (!out.has(k) && (known.has(k) || inUrl || (m[2].length >= 3 && prefixes.has(m[1].toUpperCase())))) out.set(k, m[0]);
  }
  for (const m of t.matchAll(/(?<![\dA-Za-z-])(\d{4,7})(?!\d)/g)) for (const d of active) if (keyNum(d.key) === m[1] && !out.has(d.key)) out.set(d.key, m[1]);
  return out;
}
// 把一个人的单聊（按时间排好的全部记录）分成几件事：写了新单号就是新的一件，后面没写单号的跟着上一件走。
// keysOf(m)：这条写的单号（Map）；isOther(单号[])：这些单号都不属于进行中的需求；isPending(m)：还没处理
const GAP = 30 * 60_000;
const at = (m) => Date.parse(`${m.time.replace(' ', 'T')}+08:00`);
export function splitTopics(messages, { keysOf, isOther, isPending }) {
  const topics = [];
  for (const m of messages) {
    const keys = keysOf(m);
    const cur = topics[topics.length - 1];
    const prev = cur && cur.messages[cur.messages.length - 1];
    let join = false;
    if (cur && !keys.size) {
      // 没写单号：半小时内接着上一件；隔得更久，只有上一件还没处理、又不是无关的单号时才接着
      join = at(m) - at(prev) <= GAP || (isPending(prev) && !isOther([...cur.keys.keys()]));
    } else if (cur) {
      // 同样的单号；或者先说「看下这个」、两分钟内再发单号
      join = cur.keys.size ? [...keys.keys()].every((k) => cur.keys.has(k)) : at(m) - at(cur.messages[0]) <= 2 * 60_000;
    }
    if (!join) topics.push({ keys: new Map(keys), messages: [m] });
    else {
      cur.messages.push(m);
      for (const [k, v] of keys) if (!cur.keys.has(k)) cur.keys.set(k, v);
    }
  }
  return topics;
}
// 一件事属于哪个需求。mine：发件人所在的进行中需求 [{ key, name }]；active：全部进行中需求；inLedger(需求, 单号)：这个需求的台账里有没有这个单号
export function judgeTopic(topic, mine, active, inLedger) {
  const known = new Map(active.map((d) => [d.key, d]));
  const withMine = (list) => [...mine, ...list.filter((d) => !mine.some((x) => x.key === d.key))];
  // 1. 进行中需求的单号
  const named = [...topic.keys].filter(([k]) => known.has(k));
  if (named.length === 1) return { key: named[0][0], how: 'key', basis: `消息里写了「${named[0][1]}」`, options: withMine([known.get(named[0][0])]) };
  if (named.length > 1) return { key: '', how: '', basis: `消息里提到了 ${named.map(([k]) => k).join('、')} 几个单号，选一个`, options: named.map(([k]) => known.get(k)) };
  // 2. 别的单号：看进行中需求的台账里有没有
  const others = [...topic.keys.keys()];
  if (others.length) {
    const hits = active.map((d) => ({ d, keys: others.filter((k) => inLedger(d.key, k)) })).filter((x) => x.keys.length);
    if (hits.length === 1) return { key: hits[0].d.key, how: 'ledger', basis: `${hits[0].keys.join('、')} 在这个需求的台账里`, options: withMine([hits[0].d]) };
    if (hits.length > 1) return { key: '', how: '', basis: `${others.join('、')} 在 ${hits.length} 个需求的台账里都有，选一个`, options: hits.map((x) => x.d) };
    return { key: '', how: 'other', others, basis: `${others.join('、')} 不是进行中的需求，进行中需求的台账里也没有`, options: withMine(active) };
  }
  // 3. 发件人只在一个进行中需求的群里
  if (mine.length === 1) return { key: mine[0].key, how: 'group', basis: '对方只在这个需求群', options: mine };
  // 4. 消息里的词只和一个需求的标题对得上
  const text = topic.messages.map((m) => m.text).join('\n');
  const hits = mine.map((d) => ({ d, word: titleHit(text, d.name) })).filter((x) => x.word);
  if (hits.length === 1) return { key: hits[0].d.key, how: 'title', basis: `对方在 ${mine.length} 个需求群里，消息里的「${hits[0].word}」只和这个需求的标题对得上`, options: mine };
  return {
    key: '',
    how: '',
    basis: mine.length ? `对方在 ${mine.length} 个需求群里，${hits.length > 1 ? '消息里的词和几个需求的标题都对得上' : '消息里看不出是哪个需求'}，选一个` : '对方现在不在进行中需求的群里，选一个',
    options: mine,
  };
}

// ---------- 本机记录 direct/inbox.json ----------
// { chats: { <会话 id>: { senderId, sender, demands: [{ key, name }], messages: [{ msgId, time, text, quote, at, pick, done }],
//   doneUpTo, handed: [{ id, at, key, upTo, count, msgs, cleared }] } } }
// messages 的 time 是钉钉时间（UTC+8，YYYY-MM-DD HH:MM:SS）。一个人可能连着说几件事，所以逐条记：pick 是你选的需求，
// done 是 skip（点过「不用管」）或 handed（交给总控了），没有 done 的就是还没处理。
// handed 是交给过总控的几批（msgs 是那几条的 msgId），总控在台账 directReadAt 里记过、或你点了「不用管」（cleared）就不再显示。
// 老记录按时间记：doneUpTo 和没有 msgs 的 handed 之前的都算处理过；整个单聊的 pick 读进来时改记到每条上
export const chatToken = (cid) => crypto.createHash('sha1').update(`direct:${cid}`).digest('hex').slice(0, 12);
export const msgToken = (m) => crypto.createHash('sha1').update(`msg:${m.msgId}`).digest('hex').slice(0, 12);
const oldUpTo = (c) => (c.handed || []).reduce((s, x) => (!x.msgs && x.upTo > s ? x.upTo : s), c.doneUpTo || '');
export const pendingOf = (c) => {
  const from = oldUpTo(c);
  return c.messages.filter((m) => !m.done && m.time > from);
};

export function createInbox(dir) {
  const file = path.join(dir, 'inbox.json');
  let cache = null;
  const load = () => {
    if (cache) return cache;
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      cache = v && typeof v.chats === 'object' && v.chats ? v : { chats: {} };
      for (const c of Object.values(cache.chats)) {
        if (c.pick) for (const m of pendingOf(c)) m.pick ||= c.pick;
        delete c.pick;
      }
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
  const pendingIn = (token, ids) => {
    const hit = byToken(token);
    const want = new Set(ids);
    return hit ? pendingOf(hit[1]).filter((m) => want.has(msgToken(m))) : [];
  };
  return {
    chats: () => load().chats,
    byToken,
    // 收到一条（已确认是需求群里的人）：同一条推两次只记一次
    add(msg, demands) {
      const all = load().chats;
      const c = (all[msg.conversationId] ||= { senderId: msg.senderId, sender: msg.sender, demands: [], messages: [], doneUpTo: '', handed: [] });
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
    // 下面三个都只动 ids（msgToken）里还没处理的那几条；一条都没对上返回 null / false
    pick(token, key, ids) {
      const list = pendingIn(token, ids);
      for (const m of list) m.pick = key;
      if (list.length) save();
      return list.length > 0;
    },
    // 「不用管」；带 handedId 是清掉那一批「已交给总控」的提示
    dismiss(token, ids, handedId) {
      if (handedId) {
        const x = (byToken(token)?.[1].handed || []).find((y) => y.id === handedId);
        if (!x) return false;
        x.cleared = true;
        save();
        return true;
      }
      const list = pendingIn(token, ids);
      for (const m of list) m.done = 'skip';
      if (list.length) save();
      return list.length > 0;
    },
    hand(token, key, ids) {
      const list = pendingIn(token, ids);
      if (!list.length) return null;
      const c = byToken(token)[1];
      const item = { id: crypto.randomUUID().slice(0, 8), at: new Date().toISOString(), key, upTo: list[list.length - 1].time, count: list.length, msgs: list.map((m) => m.msgId) };
      for (const m of list) m.done = 'handed';
      c.handed = [...(c.handed || []), item].slice(-20);
      save();
      return item;
    },
  };
}
