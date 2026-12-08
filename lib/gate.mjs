// 测试门卡（bug-gate）的转发台账：~/.config/bug-gate/intake.md，只读。
// 门卡在台账里记一行 <!-- 门卡会话：local_… -->，控制台按它打开门卡会话；表格里每行一个转发过的问题。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sideOf } from './ledger.mjs';

export const GATE_LEDGER = process.env.MPD_GATE_LEDGER || path.join(os.homedir(), '.config', 'bug-gate', 'intake.md');
export const GATE_TITLE = '【门卡】测试问题转发';
// 这些状态算结束了，不再列出
const CLOSED = new Set(['关闭', '非本需求']);

// 一行表格 → 单元格；单元格里的 \| 不算分隔
const cells = (line) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, '|'));

// { exists, sessionId, items: [{ id, at, key, control, summary, source, status, updated }], total, error }
export function readGate(file = GATE_LEDGER) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    return { exists: false, sessionId: null, items: [], total: 0, error: e.code === 'ENOENT' ? null : e.message };
  }
  const sessionId = /门卡会话[：:]\s*(local_[0-9a-f-]{8,})/.exec(text)?.[1] || null;
  const lines = text.split('\n').filter((l) => l.trim().startsWith('|'));
  const head = lines.length ? cells(lines[0]) : [];
  const col = (name) => head.indexOf(name);
  const idx = { id: col('编号'), at: col('收到'), key: col('需求'), control: col('总控会话'), summary: col('问题摘要'), source: col('来源'), status: col('状态'), updated: col('最近更新') };
  const all = [];
  for (const line of lines.slice(1)) {
    if (/^\|[\s|:-]+\|?$/.test(line.trim())) continue; // 表头下面的 |---|
    const c = cells(line);
    const get = (k) => (idx[k] >= 0 ? c[idx[k]] || '' : '');
    if (!get('id')) continue;
    all.push({ id: get('id'), at: get('at'), key: get('key'), control: get('control'), summary: get('summary'), source: get('source'), status: get('status'), updated: get('updated') });
  }
  return { exists: true, sessionId, rows: all, items: all.filter((x) => !CLOSED.has(x.status)), total: all.length, error: null };
}

// ---------- 按需求台账的测试问题整理门卡条目 ----------
// 门卡只收到 已派发、已修复待审、已修复待回测、关闭 这几种回执，中间的进度（已进 test、待你定…）要看需求台账 testIssues 里同一个 gateId 的条目。

// 门卡自己的投递状态优先，照门卡台账显示
const GATE_FIRST = new Set(['待批准', '需补充', '失败', '排队', '待认领']);
// 测试问题的进度 → 卡片上显示的状态，按顺序取第一个命中的（要你动手的在前）
const BY_PROGRESS = [
  ['待你审', '已修复待审'],
  ['已构建', '已修复待回测'],
  ['待你定', '待你定'],
  ['已派发', '已派发'],
  ['已进 test', '已进 test'],
  ['已通知测试', '等测试复测'],
];
const SETTLED = new Set(['测试通过', '不修']);
export const GATE_NEEDS_YOU = new Set(['待批准', '需补充', '已修复待审', '已修复待回测', '待你定', '失败', '待认领']);

// 文字里的第一个日期时间 → 'YYYY-MM-DD HH:MM'，只有日期补 00:00，没有就空串（拿来排序）
const stamp = (s) => {
  const m = /(20\d\d-\d\d-\d\d)(?:[ T](\d\d:\d\d))?/.exec(String(s || ''));
  return m ? `${m[1]} ${m[2] || '00:00'}` : '';
};
const latest = (list) => list.filter(Boolean).sort().pop() || '';

// rows：readGate 的全部行；linked(it) → 这条在需求台账里的测试问题 [{ id, progress, progressAt, commits }]
// 返回 { items: 没结束的（要你处理的需求排前面，再按最近动静），done: 已结束的（按结束时间倒序，最多 doneLimit 条），doneTotal }
export function arrangeGate(rows, linked, { doneLimit = 20 } = {}) {
  const open = [];
  const done = [];
  for (const row of rows) {
    const issues = linked(row) || [];
    // 同一个提交可能修了好几条（T13、T14 一起改）：按提交合并，记下修的是哪几条
    const commits = new Map();
    for (const x of issues) {
      for (const c of x.commits || []) {
        const had = commits.get(c.raw);
        commits.set(c.raw, { ...c, issues: [...new Set([...(had ? had.issues : []), x.id].filter(Boolean))] });
      }
    }
    const it = { ...row, shown: row.status, issues: issues.map(({ id, progress, owner, fast }) => ({ id, progress, owner: owner || '', fast: fast || '' })), commits: [...commits.values()] };
    // 拆出的问题都是别人修的（服务端、产品…）：提交不记在我们台账，没修好时显示「等服务端」（MPD 规则 test-issues.md 第 8 条）
    const others = issues.length > 0 && issues.every((x) => x.others);
    if (others) it.others = [...new Set(issues.map((x) => x.owner).filter(Boolean))];
    const marks = issues.map((x) => x.progress).filter(Boolean);
    const settled = issues.length > 0 && issues.every((x) => SETTLED.has(x.progress));
    if (CLOSED.has(row.status) || settled) {
      const results = [...new Set(marks)];
      it.result = CLOSED.has(row.status) ? row.status : results.length === 1 ? results[0] : '已结束';
      // 门卡台账还没关，是按需求台账的进度算结束的
      it.derived = !CLOSED.has(row.status);
      it.endedAt = (it.derived ? latest(issues.map((x) => stamp(x.progressAt))) : '') || stamp(row.updated) || stamp(row.at);
      done.push(it);
      continue;
    }
    if (!GATE_FIRST.has(row.status)) {
      const hit = BY_PROGRESS.find(([p]) => marks.includes(p));
      if (hit) it.shown = hit[1];
    }
    if (others && it.shown === '已派发') {
      const sides = [...new Set(it.others.map(sideOf))];
      it.shown = sides.length === 1 ? `等${sides[0]}` : '等别人修';
    }
    it.activity = latest([stamp(row.updated), stamp(row.at), ...issues.map((x) => stamp(x.progressAt))]);
    open.push(it);
  }
  // 按需求分组：组里有要你处理的排前面，再按组里最近的动静；组内同样
  const group = new Map();
  for (const it of open) {
    const g = group.get(it.key) || { needs: false, latest: '' };
    g.needs ||= GATE_NEEDS_YOU.has(it.shown);
    if (it.activity > g.latest) g.latest = it.activity;
    group.set(it.key, g);
  }
  const cmp = (a, b) => (a < b ? 1 : a > b ? -1 : 0); // 倒序
  open.sort((a, b) => {
    const ga = group.get(a.key);
    const gb = group.get(b.key);
    return Number(gb.needs) - Number(ga.needs) || cmp(ga.latest, gb.latest) || String(a.key).localeCompare(String(b.key)) || Number(GATE_NEEDS_YOU.has(b.shown)) - Number(GATE_NEEDS_YOU.has(a.shown)) || cmp(a.activity, b.activity);
  });
  done.sort((a, b) => cmp(a.endedAt, b.endedAt));
  return { items: open, done: done.slice(0, doneLimit), doneTotal: done.length };
}
