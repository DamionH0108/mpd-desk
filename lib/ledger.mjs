// 只读：从 mpd-control 读每个需求的台账，整理成看板要用的摘要。不写任何文件。
import fs from 'node:fs';
import path from 'node:path';
import { releaseCheck, ledgerTimes } from './git.mjs';

export const STAGES = ['开发中', '待测试', '测试中', '待上线', '已上线', '保留·勿归档'];
const KEY_RE = /^[A-Z][A-Z0-9]*-\d+$/;
const LOCAL_URL_RE = /https?:\/\/(?:localhost|127\.0\.0\.1):\d+[^\s"'（）()，,；;]*/g;
const URL_RE = /https?:\/\/[^\s"'（）()，,；;]+/;

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v));
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);
const short = (s) => str(s).split(/[（(]/)[0].trim();
const statusShort = (s) => str(s).split(/[（(，,；;]/)[0].trim();

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// 主目录和 .claude/worktrees 下的每个工作树里，都可能有同一个需求的台账副本
export function findCopies(controlDir) {
  const copies = new Map();
  const scan = (base, from) => {
    let entries = [];
    try {
      entries = fs.readdirSync(base, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() || !KEY_RE.test(e.name)) continue;
      const file = path.join(base, e.name, `${e.name}-control.json`);
      let st;
      try {
        st = fs.statSync(file);
      } catch {
        continue;
      }
      if (!copies.has(e.name)) copies.set(e.name, []);
      copies.get(e.name).push({ file, from, root: base, mtimeMs: st.mtimeMs });
    }
  };
  scan(controlDir, '主目录');
  const wtRoot = path.join(controlDir, '.claude', 'worktrees');
  let wts = [];
  try {
    wts = fs.readdirSync(wtRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch {}
  for (const w of wts) scan(path.join(wtRoot, w.name), `工作树 ${w.name}`);
  return copies;
}

// 一份副本的两个时间（毫秒）：
//   changedMs 内容最后改动的时间：有未提交改动按文件修改时间，否则按这个工作目录里最后一次提交它的时间
//   realMs    最后一次「不是巡检」的改动：判断简报过期用（巡检只记阶段、置顶这类，不动简报）
function copyTimes(c) {
  if (c.times) return c.times;
  const t = ledgerTimes(c.root);
  const rel = path.relative(c.root, c.file).split(path.sep).join('/');
  const f = t && !t.dirty.has(rel) ? t.files.get(rel) : null;
  c.times = f ? { changedMs: f.last * 1000, realMs: (f.lastReal ?? f.last) * 1000 } : { changedMs: c.mtimeMs, realMs: c.mtimeMs };
  return c.times;
}

// 选内容最新的一份。总控自己工作树里那份不一定最新：巡检和其他会话会把改动推到 master，
// 别的工作树拉下来后反而更新（实测遇到过：某个需求的总控工作树停在巡检之前）。
// 按 git 提交时间比，不按文件修改时间：切分支、拉代码会刷新修改时间，旧内容也会显得新
function pickCopy(copies) {
  // 一样新（同一个提交拉到了好几个工作目录）就用主目录那份，免得来源显示成随便哪个工作树
  const sorted = [...copies].sort((a, b) => copyTimes(b).changedMs - copyTimes(a).changedMs || (b.from === '主目录') - (a.from === '主目录') || b.mtimeMs - a.mtimeMs);
  for (const c of sorted) {
    const data = readJson(c.file);
    if (data) return { copy: c, data, reason: c === sorted[0] ? '改动时间最新的一份' : '最新那份读不了，用次新的一份' };
  }
  return { copy: sorted[0], data: null, reason: '读不了' };
}

export const stageOf = (section) => {
  const s = str(section).trim();
  return STAGES.find((x) => s.startsWith(x)) || '未标注';
};

const priorityOf = (...cands) => {
  for (const c of cands) {
    const m = /P(00|[0-3])/.exec(str(c));
    if (m) return `P${m[1]}`;
  }
  return '';
};

// 问题是否已了结：以「待 / open」开头的算未了结；含已关闭、已答、已定、已拍板等字样的算了结
// 只看状态的开头（去掉打头的日期）：台账的状态常是一段描述，中间出现「已完成」之类的字不代表这条已了结
// 「已了结」「已结」「已核对」「已拆分为…」「已被 C25 取代」「已由自测覆盖」「按先例定」「不阻塞，可不问」这些说法也算（实际台账里都出现过）
const SETTLED_RE = /^(closed|resolv|已关闭|关闭|已答|已定|已拍板|已确认|已解决|已修复|已对齐|不再需要|用户决定|已处理|已完成|作废|不做|done|已了结|已结|已核对|已拆分|已被|已由|已取消|已撤回|已作废|按先例定|不阻塞|不处理|不用)/i;
export const isSettled = (status) => {
  const s = str(status).trim().replace(/^20\d\d-\d\d-\d\d(?:[ T]\d\d:\d\d)?\s*/, '');
  if (!s || /^(open|待|暂缓|pending)/i.test(s)) return false;
  return SETTLED_RE.test(s);
};

// 测试问题分三种：closed 关了（不用再管）、retest 修好了等测试复测（测试的事）、open 还没修
// 先认「已关闭 / 不处理 / 已定」这类，再认「等复测」，再认「待 / 未」开头的没修，最后认修好、合进 test 的说法
const ISSUE_CLOSED_RE = /^(已关闭|关闭|closed|不处理|不改|不修|已定|已答|已拍板|作废|已作废|非本需求|非问题|不是问题|重复|已撤回|已取消|已了结|已结)/i;
const ISSUE_WAIT_RE = /(待测试复测|等测试复测|待复测|等复测|待回测|等回测)/;
const ISSUE_FIXED_RE = /(已修|已合|已单合|合进|合入|并进|进 ?test|部署|已在 ?(origin\/)?test|上 ?test)/i;
export const issueState = (status) => {
  const s = str(status).trim().replace(/^20\d\d-\d\d-\d\d(?:[ T]\d\d:\d\d)?\s*/, '');
  // 「已解决：ABC-123 已关闭…」「已解决：…（测试 11-24 已回测）」：缺陷单关了或测试回测过，也算关了
  if (ISSUE_CLOSED_RE.test(s) || /(已关闭|复测通过|回测通过|已回测|验证通过)/.test(s)) return 'closed';
  if (ISSUE_WAIT_RE.test(s)) return 'retest';
  if (!s || /^(待|未|open|pending)/i.test(s)) return 'open';
  if (ISSUE_FIXED_RE.test(s)) return 'retest';
  return isDone(s) || isSettled(s) ? 'closed' : 'open';
};

// 测试问题的交付进度（MPD 规则 references/test-issues.md，2026-12-07 起）：总控按证据一步步往前改 progress
export const PROGRESS = ['待你定', '已派发', '待你审', '已进 test', '已构建', '已通知测试', '测试通过', '不修'];
const squash = (s) => str(s).replace(/\s+/g, '').toLowerCase();
export const progressOf = (r) => {
  const s = squash(obj(r).progress);
  return (s && PROGRESS.find((p) => squash(p) === s)) || '';
};
// 谁来修（MPD 规则 test-issues.md 第 8 条，2026-12-08 起）：owner 不含「前端」就是别人修的（服务端、产品…），没写算前端
export const ownerOf = (r) => str(obj(r).owner).trim();
export const isOthers = (r) => {
  const o = ownerOf(r);
  return Boolean(o) && !/前端/.test(o);
};
// 「服务端（张三）」「服务端 李四」→「服务端」
export const sideOf = (owner) => str(owner).trim().split(/[（(\s,，、]/)[0] || '别人';
// 小修复自动进 test（MPD 规则 test-issues.md 第 9 条）：台账 fastTrack 的悬停说明；没有或已撤回给空串
export const fastTrackTip = (r) => {
  const f = r && typeof r === 'object' && r.fastTrack && typeof r.fastTrack === 'object' ? r.fastTrack : null;
  if (!f || String(f.revertedAt || '').trim()) return '';
  const s = (v) => (v == null ? '' : String(v));
  return [
    '小修复自动进 test：总控按规则核对过，直接合进了 develop、test，没等你审',
    f.at && `时间 ${s(f.at)}`,
    f.head && `提交 ${s(f.head)}`,
    (f.files || f.lines) && `改动 ${s(f.files) || '?'} 个文件、${s(f.lines) || '?'} 行`,
    f.checks && `检查 ${s(f.checks)}`,
    f.scope && `范围 ${s(f.scope)}`,
    f.review && `审查 ${s(f.review)}`,
    '要撤回在总控说',
  ].filter(Boolean).join('\n');
};
// 看板按这几类数：open 没修、others 别人在修（不标橙）、fixed 修好未进 test、inTest 已进 test 等构建、built 已部署可以告诉测试、retest 等测试复测、closed 了结
const BUCKET = { 待你定: 'open', 已派发: 'open', 待你审: 'fixed', '已进 test': 'inTest', 已构建: 'built', 已通知测试: 'retest', 测试通过: 'closed', 不修: 'closed' };
export const issueBucket = (r) => {
  const p = progressOf(r);
  const b = p ? BUCKET[p] : guessBucket(r);
  // 别人修的、还没修好：等别人，不算我们没修（待你定还是你的事）
  return b === 'open' && p !== '待你定' && isOthers(r) ? 'others' : b;
};
// 没记进度的旧记录按状态文字猜；「已合 develop」这类没提到 test 的，算修好未进 test，不算等复测
function guessBucket(r) {
  const st = str(obj(r).status);
  const s = issueState(st);
  if (s === 'retest' && !ISSUE_WAIT_RE.test(st) && !/test|部署/i.test(st)) return 'fixed';
  return s;
}
// 修复提交：「仓库@提交号」，也认 { repo, sha }
export const parseCommits = (r) =>
  arr(obj(r).commits)
    .map((c) => {
      if (c && typeof c === 'object') return { raw: `${str(c.repo).trim()}@${str(c.sha).trim()}`, repo: str(c.repo).trim(), sha: str(c.sha).trim() };
      const m = /^\s*([^@\s]+)@([0-9a-f]{7,40})\s*$/i.exec(str(c));
      return m ? { raw: str(c).trim(), repo: m[1], sha: m[2] } : null;
    })
    .filter((c) => c && c.repo && c.sha);

const isDone = (status) =>
  /(已完成|已满足|已执行|已上线|不需要|不适用|done|完成)/i.test(str(status)) && !/^(待|未)/.test(str(status).trim());

const questionText = (q) => str(q.question || q.q || q.text || q.topic || q.ask || q.summary || q.title || q);

const DATE_RE = /20\d\d-\d\d-\d\d/;

// 阶段在不同时期的台账里记在不同地方。以 claudeThreads.control.section 为准（现行规则记在这里），
// 其他位置的记录一并列出，和它不一致时在页面上提示
function stageCandidates(data, threads, control) {
  const out = [];
  const add = (source, v, dateHint) => {
    const raw = typeof v === 'string' ? v : str(obj(v).value || obj(v).current || obj(v).name);
    if (!raw) return;
    const date = (DATE_RE.exec(str(dateHint)) || DATE_RE.exec(raw) || [''])[0];
    out.push({ source, stage: stageOf(raw), raw, date });
  };
  add('claudeThreads.control.section', control.section);
  add('claudeThreads.stage', threads.stage, obj(threads.stage).checkedAt);
  add('stage', data.stage, obj(data.stage).movedAt || obj(data.stage).checkedAt);
  add('claudeThreads.section', threads.section);
  add('claudeThreads.stageSection', threads.stageSection);
  return out;
}

// Jira 子单有两种写法：[{key, role, status}] 或 {"ABC-1": "测试｜待办｜经办人"}
function subtasksOf(jira) {
  if (Array.isArray(jira.subtasks)) {
    return jira.subtasks
      .filter((s) => s && typeof s === 'object')
      .map((s) => ({ key: str(s.key), role: str(s.role), status: statusShort(s.status), assignee: str(s.assignee) }));
  }
  return Object.entries(obj(jira.subtasks)).map(([k, v]) => {
    const parts = str(v).split(/[｜|]/).map((p) => p.trim());
    const assignee = parts.slice(2).find((p) => p && !/^到期/.test(p)) || '';
    return { key: k, role: parts[0] || '', status: statusShort(parts[1] || ''), assignee };
  });
}

function summarize(key, data, pick, allCopies) {
  const demand = obj(data.demand);
  const jira = obj(data.jira);
  const threads = obj(data.claudeThreads);
  const control = obj(threads.control);
  const execution = arr(threads.execution || threads.executions).filter((t) => t && typeof t === 'object');
  const stages = stageCandidates(data, threads, control);
  const primary = stages[0] || { stage: '未标注', raw: '' };
  let conflicts = stages.filter((s) => s.stage !== primary.stage);

  // 「已上线」按 git 判断（和巡检同一条规则）：台账里的分区字段巡检并不维护，不能只信它
  const git = releaseCheck(data.projects);
  let stage = primary.stage;
  let stageNote = '';
  let stageStale = false;
  if (git.state === 'released' && stage !== '已上线' && stage !== '保留·勿归档') {
    stageNote = `台账分区写「${primary.raw || stage}」，但执行分支都已合进 origin/master，按 git 算已上线`;
    stage = '已上线';
    stageStale = true;
    conflicts = [];
  } else if (git.state === 'not-released' && stage === '已上线') {
    stageNote = '台账写已上线，但 git 显示还有分支没合进 origin/master（本机记录可能没更新，或者是返工）';
  }

  const questions = arr(data.openQuestions).filter((q) => q && typeof q === 'object');
  const openQs = questions.filter((q) => !isSettled(q.status));
  const release = arr(data.releaseChecklist).filter((r) => r && typeof r === 'object');
  const issues = arr(data.testIssues).filter((r) => r && typeof r === 'object');
  const ts = obj(data.testSubmission);

  const localLinks = new Map();
  for (const field of ['reviewHub', 'codeTour', 'selfTest']) {
    for (const u of str(data[field]).match(LOCAL_URL_RE) || []) {
      if (!localLinks.has(u)) localLinks.set(u, field);
    }
  }

  return {
    key,
    name: str(demand.name) || str(control.title),
    link: URL_RE.exec(str(demand.link))?.[0] || '',
    demoLink: URL_RE.exec(str(demand.demoLink))?.[0] || '',
    priority: priorityOf(demand.priority, control.title),
    stage,
    stageRaw: primary.raw,
    stageRecords: stages,
    stageConflict: conflicts.length > 0,
    stageStale,
    stageNote,
    // 提测以后测试提了问题、挪回开发中返工的需求：总控记了原来在哪一列（claudeThreads.stageBeforeRework），看板上标出来
    reworkFrom: (() => {
      const from = stageOf(typeof threads.stageBeforeRework === 'string' ? threads.stageBeforeRework : obj(threads.stageBeforeRework).value || obj(threads.stageBeforeRework).stage);
      return stage === '开发中' && ['待测试', '测试中', '待上线', '已上线'].includes(from) ? from : '';
    })(),
    git,
    mode: short(demand.mode),
    sprint: short(demand.sprint),
    goal: str(data.goal),
    jira: {
      mainStatus: statusShort(jira.mainStatus),
      readAt: str(jira.readAt),
      subtasks: subtasksOf(jira),
    },
    repos: arr(data.projects)
      .filter((p) => p && typeof p === 'object')
      .map((p) => ({ repo: str(p.repo), branch: short(p.branch), phase: str(p.phase) })),
    threads: {
      control: { title: str(control.title), sessionId: str(control.sessionId), cwd: str(control.cwd) },
      execution: execution.map((t) => ({
        title: str(t.title),
        repo: str(t.repo),
        role: str(t.role),
        model: str(t.model),
        effort: short(t.effort),
        sessionId: str(t.sessionId),
        cwd: str(t.cwd),
        done: /【完成】/.test(str(t.title)),
      })),
    },
    questions: {
      total: questions.length,
      open: openQs.length,
      openItems: openQs.map((q) => ({
        id: str(q.id),
        text: questionText(q),
        status: str(q.status),
        who: str(q.askedTo || q.to || q.owner),
      })),
    },
    release: {
      total: release.length,
      pending: release.filter((r) => !isDone(r.status)).length,
    },
    // 按交付进度数（没记进度的按状态文字猜）：open 没修（看板标橙、算进「要处理的」），built 已部署到 test、该告诉测试了
    testIssues: (() => {
      const n = { total: issues.length, open: 0, others: 0, fixed: 0, inTest: 0, built: 0, retest: 0, closed: 0, noProgress: 0 };
      for (const r of issues) {
        const b = issueBucket(r);
        n[b] += 1;
        if (b !== 'closed' && !progressOf(r)) n.noProgress += 1;
      }
      return n;
    })(),
    // 需求原文变化：巡检比对 Jira 改动记录后写进 sourceCheck；总控重新对齐后更新 sourceSnapshot
    sourceCheck: (() => {
      const c = obj(data.sourceCheck);
      const snap = obj(data.sourceSnapshot);
      if (!c.at && !snap.at) return null;
      // 总控对齐（sourceSnapshot.at）晚于发现变化的时间，就算已经对齐
      const changedAt = str(c.changedAt);
      const aligned = changedAt && str(snap.at) && str(snap.at) >= changedAt;
      return { checkedAt: str(c.at), changed: Boolean(c.changed) && !aligned, changedAt, fields: arr(c.fields).map(str), by: str(c.by), snapshotAt: str(snap.at) };
    })(),
    testSubmission: ts.status ? { status: statusShort(ts.status), updatedAt: str(ts.updatedAt), file: str(ts.file) } : null,
    localLinks: [...localLinks].map(([url, field]) => ({ url, field })),
    source: {
      file: pick.copy.file,
      from: pick.copy.from,
      reason: pick.reason,
      mtime: new Date(copyTimes(pick.copy).changedMs).toISOString(),
      copies: allCopies
        .slice()
        .sort((a, b) => copyTimes(b).changedMs - copyTimes(a).changedMs)
        .map((c) => ({ from: c.from, mtime: new Date(copyTimes(c).changedMs).toISOString() })),
    },
  };
}

// ---------- 简报：给人看的一层 ----------
// 台账里有 brief / needsYou 就用台账的（总控写的）；没有就读 mpd-desk/drafts/<单号>.json（控制台试写的草稿）。
// needsYou 每条都要指向台账里一条真实的记录（ref），这里逐条核对：找不到、或原记录已了结的，都标出来
const REF_FALLBACK = ['openQuestions', 'releaseChecklist', 'testIssues', 'risks', 'blockers', 'bugs', 'followUps', 'todo', 'preMergeReview', 'crossReview'];
const localDay = (ms) => new Date(ms).toLocaleDateString('sv-SE');
const isRef = (x, id) => x && typeof x === 'object' && !Array.isArray(x) && (str(x.id) === id || str(x.gateId) === id);

// refField 可以是顶层字段（openQuestions），也可以是带点的路径（preMergeReview.records）。
// 记录可能藏得很深，比如审查发现在 preMergeReview.records[3].review.findings[0]，
// 所以在这一段里逐层往下找 id：先看这一层自己，再看下面的数组和对象。台账里 id 不复用，找到第一条就是它
function findRecord(data, field, id) {
  if (!id) return null;
  const root = field.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), data);
  const walk = (v, depth) => {
    if (!v || typeof v !== 'object' || depth > 8) return null;
    if (Array.isArray(v)) {
      for (const x of v) {
        const t = walk(x, depth + 1);
        if (t) return t;
      }
      return null;
    }
    if (isRef(v, id)) return v;
    for (const x of Object.values(v)) {
      const t = walk(x, depth + 1);
      if (t) return t;
    }
    return null;
  };
  return walk(root, 0);
}

// 一个问题从头到尾的经过（台账记录的 thread）：问过谁、对方追问了什么、你怎么回的、最后怎么定的，按时间排
const MINUTE_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
function threadOf(list) {
  return arr(list)
    .filter((e) => e && typeof e === 'object' && !Array.isArray(e))
    .map((e) => ({ at: str(e.at).trim().slice(0, 16), who: str(e.who).trim().slice(0, 40), what: str(e.what || e.text).trim().slice(0, 400), about: str(e.about).trim().slice(0, 40) }))
    .filter((e) => e.what)
    .map((e, i) => ({ e, i }))
    .sort((a, b) => (a.e.at && b.e.at && a.e.at !== b.e.at ? (a.e.at < b.e.at ? -1 : 1) : a.i - b.i))
    .map(({ e }) => e)
    .slice(-30);
}

// 这条记录是用哪份问卷问的（askedVia，可以是一份或几份）：编号和对应的题号（qids，没写就看经过里 about 写的「问卷 Q9」）
function asksOf(t) {
  const fromThread = arr(t.thread)
    .map((e) => /问卷\s*(Q\d+)/.exec(str(e && e.about)))
    .filter(Boolean)
    .map((m) => m[1]);
  return (Array.isArray(t.askedVia) ? t.askedVia : [t.askedVia])
    .filter((v) => v && typeof v === 'object' && /^\d{1,6}$/.test(str(v.id).trim()))
    .map((v) => {
      const own = arr(v.qids).map((q) => str(q).trim()).filter((q) => /^Q\d+$/.test(q));
      return { id: Number(str(v.id).trim()), to: str(v.to).trim().slice(0, 40), qids: [...new Set(own.length ? own : fromThread)] };
    })
    .slice(0, 3);
}

function briefOf(key, data, draftsDir, ledgerChangedMs) {
  let source = null;
  let raw = null;
  if (data.brief != null || data.needsYou != null) {
    source = '总控';
    raw = { brief: data.brief, needsYou: data.needsYou };
  } else if (draftsDir) {
    const d = readJson(path.join(draftsDir, `${key}.json`));
    if (d) {
      source = '草稿';
      raw = d;
    }
  }
  if (!source) return null;
  const b = obj(raw.brief);
  // 先在 refField 里找，找不到再到常用字段里找；返回 { field, target }
  const locate = (field, id) => {
    let t = field ? findRecord(data, field, id) : null;
    if (t) return { field, target: t };
    for (const g of REF_FALLBACK) {
      t = findRecord(data, g, id);
      if (t) return { field: g, target: t };
    }
    return { field, target: null };
  };
  const needsYou = arr(raw.needsYou)
    .filter((n) => n && typeof n === 'object')
    .map((n) => {
      const ref = str(n.ref);
      const { field, target } = locate(str(n.refField), ref);
      const refStatus = target ? str(target.status) : '';
      // 一件事可以对应多条记录（比如一条消息里问 4 个问题）：逐条带上原题和「没答复前的做法」
      const refIds = arr(n.refs).length ? arr(n.refs).map(str) : ref ? [ref] : [];
      const items = refIds.map((id) => {
        const { field: f, target: t } = locate(field, id);
        return {
          id,
          field: f,
          found: Boolean(t),
          status: t ? str(t.status) : '',
          text: t ? str(t.question || t.q || t.text || t.topic || t.what || t.item || t.summary || t.issue || t.risk) : '',
          fallback: t ? str(t.default || t.untilAnswered || t.recommend) : '',
          thread: t ? threadOf(t.thread) : [],
          asks: t ? asksOf(t) : [],
        };
      });
      return {
        ref,
        refField: field,
        do: str(n.do),
        who: str(n.who),
        due: str(n.due),
        why: str(n.why),
        message: str(n.message),
        messageSource: str(n.messageSource),
        // 发到需求群时要 @ 的人：钉钉上的姓名，一条待办一个人；不写就不 @ 人
        to: str(n.to).trim().slice(0, 40),
        // 回复群里某人的哪条消息：{ who: 群里显示的名字, at: "YYYY-MM-DD HH:MM" }；发的时候按这个找到原消息，引用它回复。
        // 带 direct: true 的是回复单聊（对方单聊你的那条），控制台给「发到单聊」，不发到群
        replyTo: (() => {
          const rt = obj(n.replyTo);
          const at = str(rt.at).trim();
          const who = str(rt.who).trim().slice(0, 40);
          return MINUTE_RE.test(at) && who ? { who, at, ...(rt.direct === true ? { direct: true } : {}) } : null;
        })(),
        // 问卷编号：有它就是「发问卷」，链接在本机 asks/<单号>.json
        ask: /^\d{1,6}$/.test(str(n.ask).trim()) ? Number(str(n.ask).trim()) : 0,
        // 一点就答的选项（如「要」「不要」）：最多 3 个，控制台显示成按钮
        answers: arr(n.answers).map((a) => str(a).trim()).filter(Boolean).slice(0, 3),
        // 关键截图：总控笔记目录里的路径，控制台经 /notes/<单号>/ 显示
        image: /^[^/].*\.(png|jpe?g|gif|webp)$/i.test(str(n.image)) && !str(n.image).includes('..') ? str(n.image) : '',
        items,
        found: Boolean(target),
        refStatus,
        // 上线清单按「做没做完」看，其余按「了结没有」看
        settled: Boolean(target) && (field.split('.')[0] === 'releaseChecklist' ? isDone(refStatus) : isSettled(refStatus)),
      };
    });
  // 过期：总控写的简报，比台账最后一次改动早（巡检提交不算，见 copyTimes）。带时间的按分钟比（留 10 分钟余量），只有日期的按天比
  const updatedAt = str(b.updatedAt);
  let stale = false;
  if (source === '总控' && updatedAt) {
    const t = Date.parse(updatedAt.replace(' ', 'T'));
    stale = updatedAt.length > 10 && !Number.isNaN(t) ? ledgerChangedMs - t > 10 * 60 * 1000 : updatedAt.slice(0, 10) < localDay(ledgerChangedMs);
  }
  // 简报更新时刻（毫秒）：在服务端按台账同一个时钟换算，页面拿它比答复时间，不在浏览器里解析时间字符串
  const updatedMs = updatedAt.length > 10 ? Date.parse(updatedAt.replace(' ', 'T')) || 0 : 0;
  return { source, author: str(b.author), updatedAt, updatedMs, now: str(b.now), blocked: str(b.blocked), next: str(b.next), needsYou, stale };
}

export function loadAll(controlDir, draftsDir) {
  const out = [];
  const errors = [];
  for (const [key, copies] of findCopies(controlDir)) {
    const pick = pickCopy(copies);
    if (!pick.data) {
      errors.push({ key, file: pick.copy.file, error: '台账不是合法 JSON' });
      continue;
    }
    const summary = summarize(key, pick.data, pick, copies);
    summary.brief = briefOf(key, pick.data, draftsDir, copyTimes(pick.copy).realMs);
    out.push({ summary, data: pick.data });
  }
  return { demands: out, errors };
}

export function loadOne(controlDir, key, draftsDir) {
  if (!KEY_RE.test(key)) return null;
  const copies = findCopies(controlDir).get(key);
  if (!copies) return null;
  const pick = pickCopy(copies);
  if (!pick.data) return null;
  const summary = summarize(key, pick.data, pick, copies);
  summary.brief = briefOf(key, pick.data, draftsDir, copyTimes(pick.copy).realMs);
  return { summary, ledger: pick.data };
}
