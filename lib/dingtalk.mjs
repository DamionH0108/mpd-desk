// 待办「要发的话」经钉钉官方命令行 dws 以用户本人身份发到这个需求的钉钉群（回复单聊的发到那个人的单聊）。
// 需求群的群名里带【单号数字】（如【12345】），按这个找群；待办写了收件人（to）就在群里 @ 他。
// 只在用户在控制台点「确认发送」时调用；先 --dry-run 核对群（或收件人）、正文和 @ 的人，对上了才正式发。
// 群和人的钉钉 id 只存在本机（sent/ 不进仓库），台账里只写名字。
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// MPD_DESK_DWS_DRY_RUN=1：只模拟，不真发（预览、测试用）
export const DRY_RUN_ONLY = /^(1|true|yes)$/i.test(process.env.MPD_DESK_DWS_DRY_RUN || '');

// dws 装在 npm 全局目录：控制台不一定从带 nvm PATH 的终端启动，所以 PATH 找不到时再看 node 自己旁边
function dwsBin() {
  if (process.env.MPD_DESK_DWS) return process.env.MPD_DESK_DWS;
  const beside = path.join(path.dirname(process.execPath), 'dws');
  return fs.existsSync(beside) ? beside : 'dws';
}

function run(args, input = '', timeoutMs = 60000) {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let child;
    try {
      child = spawn(dwsBin(), args, { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      return resolve({ code: -1, out, err: e.message });
    }
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (err += c));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: -1, out, err: e.code === 'ENOENT' ? '找不到 dws：先在终端运行 npm i -g dingtalk-workspace-cli' : e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
    child.stdin.end(input);
  });
}

function parse(r) {
  try {
    return JSON.parse(r.out);
  } catch {
    return null;
  }
}

// 返回里的字段层级随命令不同，按名字往下找第一个
function dig(o, k) {
  if (!o || typeof o !== 'object') return undefined;
  if (Array.isArray(o)) {
    for (const v of o) {
      const r = dig(v, k);
      if (r !== undefined) return r;
    }
    return undefined;
  }
  if (k in o) return o[k];
  for (const v of Object.values(o)) {
    const r = dig(v, k);
    if (r !== undefined) return r;
  }
  return undefined;
}

// dws 出错时常把一整段 JSON 打到 stderr，只取最后一行会只剩一个「}」：先按 JSON 读出原因
function errJson(s) {
  const t = String(s || '').trim();
  const i = t.indexOf('{');
  if (i < 0) return null;
  try {
    return JSON.parse(t.slice(i));
  } catch {
    return null;
  }
}
export function failure(r, d, fallback) {
  if (r.code === 2) return '钉钉登录失效：在终端运行 dws auth login 重新登录';
  const e = d || errJson(r.err);
  const reason = e && (dig(e, 'reason') || dig(e, 'message'));
  const hint = e && dig(e, 'hint');
  const tail = String(r.err || '')
    .trim()
    .split('\n')
    .filter((l) => !/^[\s{}[\],]*$/.test(l))
    .pop();
  return [reason, hint].filter(Boolean).join('；') || (tail && tail.trim().slice(0, 200)) || fallback;
}

export const textHash = (text) => crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 12);

export async function authStatus() {
  const r = await run(['auth', 'status', '--readonly', '--format', 'json'], '', 20000);
  const d = parse(r);
  if (!d) return { ok: false, error: failure(r, d, 'dws 状态读不出来') };
  return { ok: Boolean(d.authenticated) && d.token_valid !== false, name: String(d.user_name || ''), error: d.authenticated ? '' : '钉钉还没登录：在终端运行 dws auth login' };
}

// 单号的数字部分：ABC-12345 → 12345
export const keyNumber = (key) => (/(\d+)$/.exec(String(key)) || [])[1] || '';

// 群名里带【12345】（也认【ABC-12345】、[12345]）
export function groupMatches(name, key) {
  const num = keyNumber(key);
  if (!num) return false;
  return new RegExp(`[【\\[]\\s*(?:[A-Za-z]+-)?${num}\\s*[】\\]]`).test(String(name || ''));
}

// 群的 openConversationId 只在服务端用，给页面的是它的短哈希
export const groupToken = (cid) => textHash(`group:${cid}`);

export async function findGroups(key) {
  const num = keyNumber(key);
  if (!num) return { ok: false, error: '单号里没有数字，没法按群名找群', groups: [] };
  const r = await run(['chat', '+chat-search', '--query', num, '--limit', '50', '--format', 'json'], '', 30000);
  const d = parse(r);
  if (!d || r.code !== 0) return { ok: false, error: failure(r, d, '钉钉搜群失败'), groups: [] };
  const groups = (Array.isArray(d.chats) ? d.chats : [])
    .filter((c) => c && c.openConversationId && groupMatches(c.name || c.title, key))
    .map((c) => ({ cid: String(c.openConversationId), token: groupToken(c.openConversationId), name: String(c.name || c.title || ''), memberCount: Number(c.memberCount) || 0, external: /EXTERNAL/i.test(String(c.groupType || '')) }));
  return { ok: true, groups };
}

// 群成员（真人）：openDingtalkId 只在服务端用，给页面的是它的短哈希
export const memberToken = (openId) => textHash(`member:${openId}`);
export async function groupMembers(cid) {
  const r = await run(['chat', '+chat-members-list', '--conversation-id', cid, '--member-types', 'user', '--format', 'json'], '', 30000);
  const d = parse(r);
  if (!d || r.code !== 0) return { ok: false, error: failure(r, d, '读群成员失败'), members: [] };
  const members = (Array.isArray(d.users) ? d.users : [])
    .filter((u) => u && u.openDingtalkId)
    .map((u) => ({
      openId: String(u.openDingtalkId),
      token: memberToken(u.openDingtalkId),
      name: String(u.name || u.memberEmpName || u.nick || ''),
      names: [u.name, u.memberEmpName, u.nick, u.memberNick, u.memberGroupNick].filter(Boolean).map(String),
    }));
  return { ok: true, members };
}

// 台账写的人（to，没写就看「找谁」去掉括号）在群里对一个：先精确匹配姓名、昵称，再看唯一一个名字里包含它的（「小明」→「王小明」）
export function matchMember(members, who) {
  const want = String(who || '')
    .replace(/[（(].*$/, '')
    .split(/[；;，,、/]/)[0]
    .trim();
  if (!want || want === '你') return null;
  let hit = members.filter((m) => m.names.includes(want));
  if (hit.length !== 1) hit = members.filter((m) => m.names.some((n) => n.includes(want)));
  return hit.length === 1 ? hit[0] : null;
}

// 幂等键：同一条待办、同一个群、同一段正文，重试不会重复发
export function idemKey(key, ref, cid, text) {
  const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'x';
  return `mpd-${safe(key)}-${safe(ref)}-${groupToken(cid)}-${textHash(text)}`;
}

// 总控在正文开头自己写的 @某人：@ 统一由控制台按「@ 谁」加，这里先去掉，免得群里出现两个 @（发出过「@张三 @张三」这样的消息）
// 只去掉开头连着的 @名字 和跟在后面的空白、逗号、冒号；名字遇到空白或标点就停
export const dropLeadingAt = (text) => String(text).replace(/^\s*(?:@[^\s@，,：:。；;！!？?（(]+[\s，,：:]*)+/, '');

// 发到群里的正文：要 @ 的人放在最前面（dws 要求正文里有 <@openDingTalkId> 占位）
export const groupBody = (text, atOpenId) => (atOpenId ? `<@${atOpenId}> ${text}` : String(text));

// 按名字在钉钉通讯录里找人（问卷收件人不在需求群里时用）：给页面名字和职位，openDingTalkId 只在服务端用
export async function findPeople(name) {
  const r = await run(['aisearch', 'person', '--query', name, '--dimension', 'name', '--format', 'json'], '', 30000);
  const d = parse(r);
  if (!d || r.code !== 0) return { ok: false, error: failure(r, d, '钉钉查人失败'), people: [] };
  const people = (Array.isArray(d.result) ? d.result : [])
    .filter((p) => p && p.openDingTalkId)
    .map((p) => ({ openId: String(p.openDingTalkId), token: memberToken(p.openDingTalkId), name: String(p.title || ''), position: String(p.meta?.position || '') }));
  return { ok: true, people };
}

// 先 dry-run 核对，再给出正式发的函数；DRY_RUN_ONLY 时正式发也只回「只模拟」
async function prepare(base, body, check) {
  const dry = await run([...base, '--dry-run'], body);
  const dd = parse(dry);
  if (!dd || dry.code !== 0) return { ok: false, error: failure(dry, dd, '模拟发送没通过') };
  const args = dig(dd, 'arguments') || {};
  let content = null;
  try {
    content = JSON.parse(args.content || '{}').content;
  } catch {}
  // 单聊引用回复的 content 可能直接是正文，不是包了一层的 JSON
  if (typeof content !== 'string' && typeof args.content === 'string' && !/^\s*\{/.test(args.content)) content = args.content;
  if (typeof content !== 'string' || content.trim() !== body.trim()) return { ok: false, error: '核对没通过：dws 要发的正文和这里的不一样，没有发送' };
  const bad = check(args);
  if (bad) return { ok: false, error: `核对没通过：${bad}，没有发送` };
  return {
    ok: true,
    send: async () => {
      if (DRY_RUN_ONLY) return { ok: true, dryRun: true, deliveryStatus: 'dry-run', openMessageId: '' };
      const real = await run([...base, '--yes', '--wait-delivery'], body, 90000);
      const rd = parse(real);
      if (!rd || real.code !== 0) return { ok: false, error: failure(real, rd, '发送失败') };
      if (dig(rd, 'reason') === 'confirmation_required') return { ok: false, error: '钉钉要求再确认一次，没有发送：到钉钉里手动发，或稍后重试' };
      return { ok: true, dryRun: false, deliveryStatus: String(dig(rd, 'deliveryStatus') || 'unknown'), openMessageId: String(dig(rd, 'openMessageId') || '') };
    },
  };
}

// 发到群：核对群、正文和 @ 的人
export function prepareGroup({ group, text, atOpenId, idem }) {
  const body = groupBody(text, atOpenId);
  const base = ['chat', '+messages-send', '--as', 'user', '--group', group.cid, '--text', '-', '--body-stdin', '--idempotency-key', idem, '--format', 'json'];
  if (atOpenId) base.push('--at-open-dingtalk-ids', atOpenId);
  return prepare(base, body, (args) => {
    if (args.openConversationId !== group.cid) return 'dws 要发去的群和你选的群对不上';
    const ats = Array.isArray(args.atOpenDingTalkIds) ? args.atOpenDingTalkIds : [];
    if (ats.length !== (atOpenId ? 1 : 0) || (atOpenId && ats[0] !== atOpenId)) return 'dws 要 @ 的人和你看到的不一样';
    return '';
  });
}

// 单聊：核对收件人和正文；带「AI 发送」角标（dws 默认就带，这里写明）
export function preparePerson({ openId, text, idem }) {
  const base = ['chat', '+messages-send', '--as', 'user', '--open-dingtalk-id', openId, '--text', '-', '--body-stdin', '--ai-tag', '--idempotency-key', idem, '--format', 'json'];
  return prepare(base, String(text), (args) => (args.receiverOpenDingTalkId !== openId ? 'dws 要发给的人和你选的人对不上' : ''));
}

// 引用回复要先找到对方那条消息：按台账写的「谁、几点（到分钟）」读群里那一分钟的消息，
// 发送人对上（钉钉 id 或群里显示的名字）的取最后一条。消息 id 只在服务端用，不进台账
const pad2 = (x) => String(x).padStart(2, '0');
export function nextMinute(at) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(at));
  if (!m) return '';
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]) + 1);
  return `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())} ${pad2(t.getHours())}:${pad2(t.getMinutes())}`;
}
export async function findMessage(cid, { at, openIds = [], names = [] }) {
  const end = nextMinute(at);
  if (!end) return { ok: false, error: '要回复的那条消息时间格式不对' };
  const r = await run(['chat', '+chat-messages', '--group', cid, '--start', `${at}:00`, '--end', `${end}:00`, '--order', 'asc', '--limit', '50', '--no-reactions', '--format', 'json'], '', 30000);
  const d = parse(r);
  if (!d || r.code !== 0) return { ok: false, error: failure(r, d, '读群消息失败') };
  const hit = (Array.isArray(d.messages) ? d.messages : []).filter(
    (m) => m && m.messageId && String(m.createTime || '').startsWith(at) && (openIds.includes(String(m.senderId || '')) || names.includes(String(m.sender || ''))),
  );
  const m = hit[hit.length - 1];
  return {
    ok: true,
    message: m ? { id: String(m.messageId), sender: String(m.sender || ''), time: String(m.createTime || ''), text: String(m.text || '').replace(/\[图片消息\]\(mediaId=[^)]*\)/g, '[图片]').trim().slice(0, 200) } : null,
  };
}

// 读群里某个时刻（本地时间 YYYY-MM-DD HH:MM:SS）之后的消息，按时间先后，最多 200 条。
// 带上表情回应（reactions）：看你是不是已经在那条 @ 你的消息上点过「收到」。
// end（不含）给了就只读到它为止；order 'desc' 从新往旧读，200 条截断时留下的是最近的
export async function groupMessagesSince(cid, since, { end = '', order = 'asc' } = {}) {
  const args = ['chat', '+chat-messages', '--group', cid, '--start', since, '--order', order, '--page-all', '--max-items', '200', '--format', 'json'];
  if (end) args.push('--end', end);
  const r = await run(args, '', 90000);
  const d = parse(r);
  if (!d || r.code !== 0) return { ok: false, error: failure(r, d, '读群消息失败') };
  return { ok: true, messages: (Array.isArray(d.messages) ? d.messages : []).filter((m) => m && typeof m === 'object') };
}

// 消息上点过表情的人：reactions.details[].replyUsers 里的名字
export const reactedBy = (m) =>
  (Array.isArray(m?.reactions?.details) ? m.reactions.details : []).flatMap((x) => (Array.isArray(x?.replyUsers) ? x.replyUsers.map(String) : []));

// 在别人 @ 你的那条消息上点「收到」：就是钉钉里那个 Received 按钮，表情名 OK（群里显示 👌 和你的名字）。
// 只加表情，不发消息；同一条重复加不会多出一个。DRY_RUN_ONLY 时只模拟
export async function ackMessage(cid, msgId) {
  if (DRY_RUN_ONLY) return { ok: true, dryRun: true };
  const r = await run(['chat', '+messages-add-emoji', '--conversation-id', cid, '--msg-id', msgId, '--emoji', 'OK', '--yes', '--format', 'json'], '', 30000);
  const d = parse(r);
  if (!d || r.code !== 0 || d.success === false) return { ok: false, error: failure(r, d, '点「收到」失败') };
  return { ok: true, dryRun: false };
}

// 实时听「有人 @ 我」和「全部单聊」：dws 的个人事件长连接，一条事件一行 JSON。用 event consume 加事件名（就是 +listen-im
// --kind at-me / all-direct 编译出来的那两个），因为 +listen-im 不收 --flatten，平铺后的字段（conversation_id 等在顶层）更稳。
// 两个事件放在同一个 consume 里：dws 各建一个订阅，共用一条长连接，stderr 出现「[event] ready」才算两个都连上。
// @ 我：只把会话 id 交给回调，正文、人名都不往外传、不落盘。
// 单聊：把发件人、正文、消息 id 交给回调（服务端只留需求群里的人发的，见 server.mjs「单聊」），这里不记、不落盘。
// 断了（网络、合盖、dws 出错）隔一会儿重连：5 秒起，连不上就翻倍，最长 5 分钟；连上过一次就回到 5 秒。
// 单聊的订阅建不起来（比如这个账号没开权限）不能连累 @ 我：带单聊的连续两次没连上就先只听 @ 我，30 分钟后再试带上单聊。
// 停的时候发 SIGTERM，dws 会顺手取消这次建的订阅（不能 kill -9，会跳过清理）；
// 控制台进程没了，dws 的 stdin 关掉，它也会自己退出、取消订阅
export const EVENT_AT = 'user_im_message_receive_at';
export const EVENT_DIRECT = 'user_im_message_receive_o2o_all';
const DIRECT_RETRY_MS = 30 * 60_000;
// 事件里的时间：dws 平铺后是「YYYY-MM-DD HH:MM:SS」（UTC+8），也可能是毫秒数；一律换成钉钉命令行的样子
const dingNow = (ms) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
function dingTimeOf(v, fallbackMs) {
  const s = String(v ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(s)) return s.replace('T', ' ');
  if (/^\d{12,14}$/.test(s)) return dingNow(Number(s));
  const t = s ? Date.parse(s) : NaN;
  if (Number.isFinite(t) && /[zZ]|[+-]\d\d:?\d\d$/.test(s)) return dingNow(t);
  return Number(fallbackMs) > 0 ? dingNow(Number(fallbackMs)) : dingNow(Date.now());
}
// 单聊事件 → { kind: 'direct', conversationId, messageId, senderId, sender, text, time, quote }；字段对不上的给 unknown
function directOf(e, inner) {
  const get = (...names) => {
    for (const n of names) {
      if (e[n] != null && e[n] !== '') return e[n];
      if (inner[n] != null && inner[n] !== '') return inner[n];
    }
    return '';
  };
  const senderId = String(get('sender_open_dingtalk_id', 'senderOpenDingTalkId', 'senderOpenDingtalkId', 'senderId'));
  const messageId = String(get('message_id', 'messageId', 'openMessageId'));
  if (!senderId || !messageId) return { kind: 'direct', unknown: Object.keys(e).slice(0, 20) };
  const q = get('quoted_message', 'quotedMessage');
  const quote = q && typeof q === 'object' ? { sender: String(q.sender || ''), senderId: String(q.sender_open_dingtalk_id || q.senderOpenDingTalkId || ''), text: String(q.content || q.text || '') } : null;
  const content = get('content', 'text');
  return {
    kind: 'direct',
    conversationId: String(get('conversation_id', 'conversationId', 'openConversationId')),
    messageId,
    senderId,
    sender: String(get('sender', 'senderNick', 'senderName')),
    text: typeof content === 'string' ? content : JSON.stringify(content),
    time: dingTimeOf(get('create_time', 'createTime'), get('event_time', 'timestamp')),
    quote,
  };
}
export function listenIm({ direct = true, onEvent, onState = () => {} }) {
  let child = null;
  let stopped = false;
  let wait = 5000;
  let timer = null;
  // 带单聊连续没连上几次；到点之前只听 @ 我
  let directFails = 0;
  let soloUntil = 0;
  let upgradeTimer = null;
  const retry = (error) => {
    onState({ state: 'down', error });
    timer = setTimeout(start, wait);
    wait = Math.min(wait * 2, 300_000);
  };
  const lines = (stream, fn) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) fn(line);
      }
    });
  };
  function start() {
    if (stopped) return;
    let errTail = '';
    let ended = false;
    let ready = false;
    const withDirect = direct && Date.now() >= soloUntil;
    const events = withDirect ? [EVENT_AT, EVENT_DIRECT] : [EVENT_AT];
    try {
      child = spawn(dwsBin(), ['event', 'consume', ...events, '--flatten', '-f', 'ndjson'], { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      return retry(e.message);
    }
    onState({ state: 'connecting', direct: !direct ? 'off' : withDirect ? 'connecting' : 'failed' });
    lines(child.stdout, (line) => {
      let e;
      try {
        e = JSON.parse(line);
      } catch {
        return;
      }
      // --flatten 时会话 id 在顶层（文档写的）；没 flatten 的旧格式在 data 这个 JSON 字符串里，都认
      let inner = e.payload && typeof e.payload === 'object' ? e.payload : {};
      if (typeof e.data === 'string')
        try {
          inner = { ...JSON.parse(e.data), ...inner };
        } catch {}
      // 哪个事件：平铺后 type 就是事件名，旧格式在 event_type
      const type = String(e.event_type || e.type || inner.event_type || '');
      if (type === EVENT_DIRECT) return onEvent(directOf(e, inner));
      const cid = String(e.conversation_id || e.conversationId || inner.conversation_id || inner.conversationId || inner.openConversationId || '');
      // 认不出群的推送只记字段名（不记内容），方便对格式
      onEvent(cid ? { kind: 'at', conversationId: cid } : { kind: 'at', unknown: Object.keys(e).slice(0, 20) });
    });
    lines(child.stderr, (line) => {
      if (/^\[event\] ready\b/.test(line)) {
        wait = 5000;
        ready = true;
        if (withDirect) directFails = 0;
        onState({ state: 'ready', direct: !direct ? 'off' : withDirect ? 'on' : 'failed' });
        // 只听 @ 我的时候，到点断开重连一次，带上单聊再试
        if (direct && !withDirect && !upgradeTimer)
          upgradeTimer = setTimeout(() => {
            upgradeTimer = null;
            if (!stopped && child) child.kill('SIGTERM');
          }, Math.max(soloUntil - Date.now(), 1000));
      } else if (!/^\[event\] /.test(line)) errTail = `${errTail}\n${line}`.slice(-2000);
    });
    // 退出原因：dws 出错时 stderr 是一段 JSON（error.message），否则取最后一行
    const why = (code) => {
      const t = errTail.trim();
      if (!t) return `dws 退出（${code}）`;
      try {
        const d = JSON.parse(t);
        return String(d?.error?.message || d?.error?.reason || d?.message || t).slice(0, 200);
      } catch {
        return t.split('\n').pop().slice(0, 200);
      }
    };
    const end = (msg) => {
      if (ended) return;
      ended = true;
      child = null;
      if (stopped) return;
      // 带单聊的还没连上就退了：连续两次就先只听 @ 我（单聊订阅可能建不起来），30 分钟后再试
      if (withDirect && !ready && ++directFails >= 2) {
        directFails = 0;
        soloUntil = Date.now() + DIRECT_RETRY_MS;
        wait = 5000;
        onState({ state: 'down', error: msg, direct: 'failed', directError: msg });
        timer = setTimeout(start, wait);
        return;
      }
      // 只听 @ 我、到点主动断开的：马上带上单聊重连
      if (!withDirect && direct && Date.now() >= soloUntil) {
        wait = 5000;
        timer = setTimeout(start, 1000);
        return;
      }
      retry(msg);
    };
    child.on('error', (e) => end(e.message));
    child.on('close', (code) => end(why(code)));
  }
  start();
  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(upgradeTimer);
      if (child) child.kill('SIGTERM');
    },
  };
}

// 读单聊里某一分钟的消息（引用回复要先找到对方那条）：按对方的 openDingTalkId 读，发件人对上的取最后一条
export async function findDirectMessage(openId, at) {
  const end = nextMinute(at);
  if (!end) return { ok: false, error: '要回复的那条消息时间格式不对' };
  const r = await run(['chat', '+chat-messages', '--open-dingtalk-id', openId, '--start', `${at}:00`, '--end', `${end}:00`, '--order', 'asc', '--limit', '50', '--no-reactions', '--format', 'json'], '', 30000);
  const d = parse(r);
  if (!d || r.code !== 0) return { ok: false, error: failure(r, d, '读单聊消息失败') };
  const hit = (Array.isArray(d.messages) ? d.messages : []).filter((m) => m && m.messageId && String(m.createTime || '').startsWith(at) && String(m.senderId || '') === openId);
  const m = hit[hit.length - 1];
  return { ok: true, message: m ? { id: String(m.messageId), sender: String(m.sender || ''), time: String(m.createTime || '').slice(0, 19), text: plainText(m.text).slice(0, 200) } : null };
}

// 单聊里引用对方那条消息回复：核对收件人、被引用的消息和正文；带「AI 发送」角标（dws 默认就带，这里写明）。
// dws 模拟发送回来的字段名单聊和群聊可能不一样：收件人认 receiverOpenDingTalkId，没有就认单聊的会话 id（控制台收到那条时记下的）
export function prepareDirectReply({ openId, cid = '', refMsgId, text, idem }) {
  const base = ['chat', '+messages-reply', '--as', 'user', '--open-dingtalk-id', openId, '--ref-msg-id', refMsgId, '--content', '-', '--body-stdin', '--ai-tag', '--idempotency-key', idem, '--format', 'json'];
  return prepare(base, String(text), (args) => {
    if (!JSON.stringify(args).includes(refMsgId)) return 'dws 要引用的消息和你看到的不一样';
    const recv = String(dig(args, 'receiverOpenDingTalkId') || dig(args, 'openDingTalkId') || '');
    if (recv) return recv === openId ? '' : 'dws 要发给的人和你选的人对不上';
    const conv = String(args.openConversationId || dig(args, 'conversationId') || '');
    if (conv && cid) return conv === cid ? '' : 'dws 要发去的单聊和你看到的不一样';
    return 'dws 没说要发给谁，核对不了收件人';
  });
}
// 消息正文给人看：图片换成「[图片]」，去掉 @ 后面跟的一串数字 id（控制台发的消息里 @ 的是 id），都不带 id
export const plainText = (t) =>
  String(t || '')
    .replace(/\[图片消息\]\(mediaId=[^)]*\)/g, '[图片]')
    .replace(/@\d{5,}\s*/g, '')
    .trim();

// 引用回复：核对群、被引用的消息、正文和 @ 的人
export function prepareReply({ group, refMsgId, text, atOpenId, idem }) {
  const body = groupBody(text, atOpenId);
  const base = ['chat', '+messages-reply', '--as', 'user', '--group', group.cid, '--ref-msg-id', refMsgId, '--content', '-', '--body-stdin', '--idempotency-key', idem, '--format', 'json'];
  if (atOpenId) base.push('--at-open-dingtalk-ids', atOpenId);
  return prepare(base, body, (args) => {
    if (args.openConversationId !== group.cid) return 'dws 要发去的群和你选的群对不上';
    let c = {};
    try {
      c = JSON.parse(args.content || '{}');
    } catch {}
    if (args.msgType !== 'reply' || c.referenceOpenMessageId !== refMsgId) return 'dws 要引用的消息和你看到的不一样';
    const ats = Array.isArray(args.atOpenDingTalkIds) ? args.atOpenDingTalkIds : [];
    if (ats.length !== (atOpenId ? 1 : 0) || (atOpenId && ats[0] !== atOpenId)) return 'dws 要 @ 的人和你看到的不一样';
    return '';
  });
}

export async function sendToGroup(opts) {
  const p = await prepareGroup(opts);
  return p.ok ? p.send() : p;
}
