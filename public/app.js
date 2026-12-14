import { createReview } from './review.js';

// MPD 控制台前端：只读，从 /api 取台账摘要，渲染看板和需求详情。
// 作者 DamionH0108 · https://github.com/DamionH0108/mpd-desk · MIT 许可证，复制或改编时请保留这一行。
const STAGE_ORDER = ['开发中', '待测试', '测试中', '待上线', '已上线', '保留·勿归档', '未标注'];
const STAGE_TONE = { 开发中: 'dev', 待测试: 'wait', 测试中: 'test', 待上线: 'ship', 已上线: 'done', '保留·勿归档': 'other', 未标注: 'other' };
const PRI_RANK = { P00: 0, P0: 1, P1: 2, P2: 3, P3: 4 };
const LINK_LABEL = { reviewHub: '审查台', codeTour: '代码导读', selfTest: '自测报告' };

// 详情页按主题分标签页。没列在这里的台账字段一律进「其他」，保证每个字段都有地方显示
const TABS = [
  { id: 'overview', label: '概览', keys: ['demand', 'jira', 'testSubmission', 'context', 'source', 'phase', 'estimate', 'ledgerRepo'] },
  { id: 'questions', label: '问题', keys: ['openQuestions', 'localQuestions', 'localQuestionsIndex', 'openQuestionsPolicy', 'questionNumberingNote', 'productQuestionsDraft'] },
  { id: 'scope', label: '需求与范围', keys: ['scope', 'requirementChecklist', 'requirementItems', 'jiraRequirements', 'prdSummary', 'design', 'figma', 'prototypeDiffs', 'acceptedDeviations', 'outOfScope'] },
  { id: 'dev', label: '开发', keys: ['claudeThreads', 'threads', 'projects', 'branch', 'base', 'sharedContract', 'contract', 'contractUpdates', 'serverDelivery', 'serverHandoff', 'serverDocs', 'handoff', 'handoffReport', 'handoffReports', 'apiIntegration', 'crossDemand', 'crossRepo', 'legacyChange', 'masterSync', 'masterSync2', 'branchConflicts', 'interfaceDocsDispatch', 'interfaceDocsSupplements', 'executeDispatch20261102', 'auditDispatch20261102', 'dispatchFix1024'] },
  { id: 'quality', label: '审查与测试', keys: ['selfTest', 'testIssues', 'bugs', 'preMergeReview', 'crossReview', 'codeTour', 'reviewHub', 'tsopsReview', 'validation', 'findings', 'gapReview', 'uiPolish', 'testing', 'testPipeline2', 'pendingChecks', 'testSubmissionFollowUp'] },
  { id: 'release', label: '上线', keys: ['releaseChecklist', 'releaseOrder', 'release', 'releaseNotes', 'tsops', 'registry', 'stage'] },
  { id: 'log', label: '决定与记录', keys: ['decisions', 'risks', 'blockers', 'followUps', 'todo', 'notes', 'lessons', 'retrospective', 'outbox', 'pushNote'] },
  { id: 'other', label: '其他', keys: [] },
];
const SKIP_KEYS = new Set(['goal']); // 目标在页头显示

const SECTION_LABEL = {
  demand: '需求信息', jira: 'Jira', testSubmission: '提测说明', context: '背景', source: '来源', phase: '阶段', estimate: '估时', ledgerRepo: '台账仓库',
  openQuestions: '待定问题', localQuestions: '执行线程里的问题', localQuestionsIndex: '执行线程问题索引', openQuestionsPolicy: '问题处理约定', questionNumberingNote: '问题编号说明', productQuestionsDraft: '给产品的问题草稿',
  scope: '范围', requirementChecklist: '需求核对清单', requirementItems: '需求条目', jiraRequirements: 'Jira 需求', prdSummary: 'PRD 摘要', design: '设计', figma: '设计稿', prototypeDiffs: '原型差异', acceptedDeviations: '认可的偏差', outOfScope: '不做的范围',
  claudeThreads: '线程', threads: '线程（旧记录）', projects: '仓库与分支', branch: '分支', base: '基线', sharedContract: '共享接口', contract: '接口契约', contractUpdates: '契约变更', serverDelivery: '服务端交付', serverHandoff: '服务端交接', serverDocs: '服务端文档', handoff: '交接', handoffReport: '交接报告', handoffReports: '交接报告', apiIntegration: '接口联调', crossDemand: '跨需求关系', crossRepo: '跨仓库', legacyChange: '改动旧代码', masterSync: '主干同步', masterSync2: '主干同步（二）', branchConflicts: '分支冲突', interfaceDocsDispatch: '接口文档派发', interfaceDocsSupplements: '接口文档补充',
  selfTest: '自测', testIssues: '测试问题', bugs: '缺陷', preMergeReview: '合并前审查', crossReview: '交叉审查', codeTour: '代码导读', reviewHub: '审查台', tsopsReview: 'TSOps 审查', validation: '验证', findings: '发现', gapReview: '缺口审查', uiPolish: 'UI 打磨', testing: '测试', testPipeline2: '测试流水线', pendingChecks: '待核对', testSubmissionFollowUp: '提测后续',
  releaseChecklist: '上线清单', releaseOrder: '上线顺序', release: '上线', releaseNotes: '上线说明', tsops: 'TSOps 登记', registry: '登记', stage: '阶段记录',
  decisions: '决定记录', risks: '风险', blockers: '卡点', followUps: '后续事项', todo: '待办', notes: '备注', lessons: '经验', retrospective: '复盘', outbox: '待发消息', pushNote: '推送说明',
};
const FIELD_LABEL = {
  id: '编号', key: '单号', title: '标题', name: '名称', status: '状态', date: '日期', at: '时间', by: '执行人', from: '来自', to: '发给', owner: '负责', who: '谁', askedTo: '问谁', answer: '答复', answerRef: '答复出处',
  question: '问题', q: '问题', text: '内容', topic: '话题', ask: '要问', recommend: '建议', default: '默认做法', untilAnswered: '答复前做法', blocks: '影响', type: '类型', form: '形式', created: '创建', note: '备注', notes: '备注',
  source: '来源', evidence: '证据', reason: '原因', result: '结果', decision: '决定', quote: '原话', what: '事项', item: '事项', when: '时机', system: '系统', dependsOn: '依赖', rollback: '回滚', testEnv: '测试环境',
  repo: '仓库', role: '角色', branch: '分支', phase: '进度', commit: '提交', commits: '提交', cwd: '目录', environment: '环境', model: '模型', effort: '推理强度', sessionId: '会话', createdAt: '创建时间',
  file: '文件', updatedAt: '更新时间', basis: '依据提交', version: '版本', jiraComment: 'Jira 评论', skill: '技能', summary: '摘要', issue: '问题', fix: '修复', gateId: '门卡编号', receivedAt: '收到时间', thread: '线程', controlCheck: '总控核对',
  risk: '风险', action: '措施', scope: '范围', detail: '详情', link: '链接', priority: '优先级', sprint: '迭代', mode: '模式', people: '相关人', demoLink: 'demo 地址', demoBranch: 'demo 分支', expectedRelease: '期望上线',
  address: '地址', plan: '计划', port: '端口', readAt: '读取时间', mainStatus: '主单状态', subtasks: '子单', comments: '评论', actions: '操作记录', assignee: '经办人', reporter: '报告人', requester: '提需求', server: '服务端', frontend: '前端', client: '客户端',
  tester: '测试', productAcceptance: '产品验收', demoAuthor: 'demo 作者', ui: 'UI', product: '产品', section: '侧栏分区', pinned: '置顶', topLevel: '顶层会话', control: '总控', execution: '执行线程', executions: '执行线程', retired: '已退役', where: '位置', items: '条目',
  impact: '影响', raisedAt: '提出时间', remaining: '剩余问题', checkedAt: '核对时间', movedAt: '移动时间', value: '值', current: '当前', rounds: '轮次', records: '记录', rule: '规则', closed: '关闭', apiDoc: '接口文档', points: '要点', round: '轮次', range: '范围', inTest: '已进 test', latestHead: '最新提交', latestComment: '最新评论', files: '文件', keys: '存储键', session: '会话',
  regenOrder: '重新生成顺序', backups: '备份', usage: '用量', output: '产出', trigger: '触发', report: '报告', total: '总数', frontendSubtask: '前端子单', devChecklist: '开发清单', readyForTest: '提测', jiraSync: 'jira-sync', ruleChange: '规则变更', doneCheck: '完成核对', groupId: '分组 id', groupName: '分组名', stageSection: '分区记录', stageBeforeRework: '返工前阶段',
};
Object.assign(FIELD_LABEL, { progress: '进度', progressAt: '进度更新', notified: '已通知', fastTrack: '自动进 test', head: '提交', lines: '行数', checks: '检查', review: '审查', revertedAt: '撤回时间' });
const PEOPLE_LABEL = { assignee: '经办人', reporter: '报告人', requester: '提需求', server: '服务端', frontend: '前端', client: '客户端', tester: '测试', productAcceptance: '产品验收', demoAuthor: 'demo 作者', ui: 'UI', product: '产品' };

const $ = (id) => document.getElementById(id);
const app = $('app');
const bannerEl = $('banner');
const metaEl = $('meta');
const filterEl = $('filter');
const refreshBtn = $('refresh');
const themeBtn = $('theme');

const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(`mpd-desk:${k}`);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(`mpd-desk:${k}`, JSON.stringify(v));
    } catch {}
  },
};

const state = { buildsOpen: false, list: null, generatedAt: null, error: null, detail: null, filter: '', quick: store.get('quick', 'all'), theme: store.get('theme', 'auto'), fullOpen: new Set(), lastList: null };

// ---------- 小工具 ----------
// 用 DOM 节点拼页面，台账文字一律走 textContent，不当 HTML 解析
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'href') {
      // 只放行外链、页内地址、审查材料（/notes/…）、答复里的截图（/api/replies/…）和 Claude app 的会话深链
      if (/^(https?:\/\/|#|\/notes\/|\/api\/replies\/)/.test(v) || /^claude:\/\/claude\.ai\/epitaxy\/local_[0-9a-f-]+$/.test(v)) el.setAttribute('href', v);
    } else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// 图标是写死在这里的 SVG，不含台账内容
const ICONS = {
  search: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg>',
  refresh: '<svg viewBox="0 0 16 16"><path d="M13.5 8A5.5 5.5 0 1 1 11.9 4.1"/><path d="M13.5 2.5v3h-3"/></svg>',
  sun: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/></svg>',
  moon: '<svg viewBox="0 0 16 16"><path d="M13.5 9.5A5.5 5.5 0 1 1 6.5 2.5a4.5 4.5 0 0 0 7 7Z"/></svg>',
  auto: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M8 2.5v11" /><path d="M8 2.5a5.5 5.5 0 0 1 0 11Z" fill="currentColor"/></svg>',
  external: '<svg viewBox="0 0 16 16"><path d="M9.5 2.5h4v4"/><path d="M13.5 2.5 8 8"/><path d="M11.5 9.5v4h-9v-9h4"/></svg>',
  back: '<svg viewBox="0 0 16 16"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>',
  alert: '<svg viewBox="0 0 16 16"><path d="M8 2 14.5 13.5h-13Z"/><path d="M8 6.5v3M8 11.5v.01"/></svg>',
  bell: '<svg viewBox="0 0 16 16"><path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1 1.5H3Z"/><path d="M6.5 14.5a1.6 1.6 0 0 0 3 0"/></svg>',
};
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = ICONS[name].replace('<svg', '<svg class="icon" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"');
  return t.content.firstChild;
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v));
const ago = (iso) => {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return '刚刚';
  if (s < 3600) return `${Math.round(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.round(s / 3600)} 小时前`;
  return `${Math.round(s / 86400)} 天前`;
};
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('zh-CN', { hour12: false }) : '');
const shortId = (id) => (id ? String(id).replace(/^local_/, '').slice(0, 8) : '');

// 去掉名称里的噪音：「P2【单号】【总控】」前缀、「【产品需求】」这类标签、末尾「 -- 提需求的人」
const cleanName = (s) =>
  String(s || '')
    .replace(/^P\d{1,2}【[^】]*】【总控】/, '')
    .replace(/^【[^】]*】/, '')
    .replace(/\s+--\s+\S+$/, '')
    .trim();

// 和服务端 lib/ledger.mjs 的判断一致
const isSettled = (s) => {
  s = str(s).trim().replace(/^20\d\d-\d\d-\d\d(?:[ T]\d\d:\d\d)?\s*/, '');
  if (!s || /^(open|待|暂缓|pending)/i.test(s)) return false;
  return /^(closed|resolv|已关闭|关闭|已答|已定|已拍板|已确认|已解决|已修复|已对齐|不再需要|用户决定|已处理|已完成|作废|不做|done)/i.test(s);
};
function statusTone(s) {
  s = str(s);
  if (/已完成|已发布|可以验收|可验收|无需关注|已上线|已满足|已执行/.test(s)) return 'ok';
  if (/进行中|正在进行|开发中|测试中|已提测|开发完成/.test(s)) return 'run';
  return '';
}
const looseTone = (s) => (!s ? '' : /^(待|等|open|未)/i.test(s.trim()) ? 'warn' : isSettled(s) ? 'ok' : statusTone(s));
const status = (text, tone = statusTone(text)) => h('span', { class: `status ${tone}`, title: text }, text || '—');
const priPill = (p) => (p === 'P00' || p === 'P0' || p === 'P1' ? h('span', { class: `pri ${p}` }, p) : null);
const stagePill = (stage) => h('span', { class: `stage-pill tone-${STAGE_TONE[stage] || 'other'}` }, h('span', { class: 'dot' }), stage);
const subtaskCount = (d) => {
  const subs = d.jira.subtasks.filter((t) => t.role);
  return { done: subs.filter((t) => /已完成|无需关注/.test(t.status)).length, total: subs.length };
};
const answerText = (a) => {
  if (a == null || typeof a !== 'object') return str(a);
  if (Array.isArray(a)) return a.map(answerText).join('；');
  const text = a.quote || a.text || a.answer || a.summary || a.decision;
  return text ? [a.date, a.by || a.who, text].filter(Boolean).join(' ') : JSON.stringify(a);
};

function matches(d, q) {
  if (!q) return true;
  const hay = [d.key, d.name, d.goal, ...d.repos.map((r) => r.repo)].join(' ').toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((w) => hay.includes(w));
}
const sortDemands = (a, b) => (PRI_RANK[a.priority] ?? 9) - (PRI_RANK[b.priority] ?? 9) || a.key.localeCompare(b.key);

// 每张卡最多两句提示；有要处理的事才用强调色，没有就给一句平静的现状
function signals(d) {
  const out = [];
  if (d.sourceCheck && d.sourceCheck.changed) out.push({ text: '需求原文改过', hot: true });
  if (d.stageConflict) out.push({ text: '阶段记录不一致', hot: true });
  if (d.stageStale) out.push({ text: '台账分区没更新' });
  if (d.git && d.git.state === 'not-released' && d.stage === '已上线') out.push({ text: 'git：有分支没合进 master', hot: true });
  const ti = d.testIssues;
  if (ti.open) out.push({ text: `${ti.open} 个测试问题没修`, hot: true });
  // 别人修的（服务端、产品…）还没修好：等别人，不是我们的事，不标橙
  if (ti.others) out.push({ text: `${ti.others} 个等别人修` });
  // 已部署到 test、还没告诉测试的：这一步是你的事（发消息），所以标出来
  if (ti.built && d.stage !== '已上线') out.push({ text: `${ti.built} 个已上 test，该告诉测试了`, hot: true });
  if (d.questions.open) out.push({ text: `${d.questions.open} 个问题没定` });
  if (ti.fixed && d.stage !== '已上线') out.push({ text: `${ti.fixed} 个修好未进 test` });
  if (ti.inTest && d.stage !== '已上线') out.push({ text: `${ti.inTest} 个已进 test 等构建` });
  // 已上线的需求不再提等复测（台账里常是没更新的旧状态）
  if (ti.retest && d.stage !== '已上线') out.push({ text: `${ti.retest} 个等测试复测` });
  if (d.release.pending) out.push({ text: `上线前还有 ${d.release.pending} 件事`, hot: d.stage === '待上线' });
  if (!out.length) {
    const n = d.threads.execution.length;
    const done = d.threads.execution.filter((t) => t.done).length;
    const calm = { 开发中: n ? `执行线程 ${done}/${n} 完成` : '', 待测试: '等测试接手', 测试中: '测试中', 待上线: '等上线' }[d.stage];
    if (calm) out.push({ text: calm });
  }
  return out.slice(0, 2);
}
const needsAction = (d) => (d.sourceCheck && d.sourceCheck.changed) || d.stageConflict || d.testIssues.open > 0 || (d.testIssues.built > 0 && d.stage !== '已上线') || (d.release.pending > 0 && d.stage === '待上线');

// ---------- 看板 ----------
function progress(done, total, label) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return h('span', { class: 'progress', title: `${label} ${done}/${total} 完成` }, h('span', { class: 'bar' }, h('span', { class: 'fill', style: `width:${pct}%` })), h('span', { class: 'progress-text' }, `${label} ${done}/${total}`));
}

// ---------- test 构建提示区 ----------
// 数据来自 /api/builds：在做的需求里，合进 test 的执行分支，GitLab test 流水线跑到哪了、本需求的代码部署上去没有
const BUILD_LABEL = { deployed: '已部署', building: '构建中', failed: '构建失败', waiting: '等流水线', unknown: '查不到' };
const BUILD_TIP = {
  deployed: '最近一次成功的 test 构建里有本需求的代码，可以通知测试了',
  building: '本需求的代码正在 test 上构建',
  failed: '含本需求代码的 test 构建失败了，把流水线链接发给合并的执行线程',
  waiting: '已合进 test，还没有对应的流水线',
  unknown: '判断不了',
};
const DAY = 24 * 3600 * 1000;
// 同一个仓库的同一次流水线，常常同时带着好几个需求的代码：合成一组，下面逐个列出带上的需求和它最新的提交
function groupBuilds(items) {
  const groups = new Map();
  for (const b of items) {
    const k = b.pipeline ? `${b.repo}|${b.pipeline.id}|${b.state}` : `${b.repo}|${b.key}|${b.state}`;
    if (!groups.has(k)) groups.set(k, { ...b, keys: [], demands: [] });
    const g = groups.get(k);
    if (!g.keys.includes(b.key)) {
      g.keys.push(b.key);
      g.demands.push({ key: b.key, name: b.name, branch: b.branch, subject: b.subject, tip: b.tip });
    }
  }
  return [...groups.values()];
}
// 一次构建一行：状态、仓库、什么时候、带上了哪几个需求（短名）；点「明细」才列出各需求最新提交
const shortName = (s) => (cleanName(s) || '').replace(/^【[^】]*】/, '').replace(/\s*--\s*.*$/, '').trim();
function buildRow(g) {
  const p = g.pipeline;
  const when = p && p.at ? ago(p.at) : '';
  const verdict =
    g.state === 'deployed'
      ? `${when}部署好${g.newer && g.newer.status !== 'success' ? `（之后有新构建${g.newer.status === 'failed' ? '失败了' : '在跑'}）` : ''}`
      : g.state === 'building'
        ? `${when}开始构建`
        : g.state === 'failed'
          ? `${when}构建失败`
          : g.why || BUILD_TIP[g.state];
  const names = g.demands.map((d) => h('a', { class: 'build-demand', href: `#/${encodeURIComponent(d.key)}`, title: `${d.key} ${cleanName(d.name)}${d.subject ? `\n最新提交：${d.subject}` : ''}` }, shortName(d.name) || d.key));
  return h(
    'li',
    { class: `build build-${g.state}` },
    h(
      'div',
      { class: 'build-line' },
      h('span', { class: `build-state st-${g.state}` }, h('span', { class: 'build-dot', 'aria-hidden': 'true' }), BUILD_LABEL[g.state] || g.state),
      h('span', { class: 'build-repo' }, g.repo),
      h('span', { class: 'build-text' }, verdict),
      h('span', { class: 'build-names' }, '带上：', names.flatMap((n, i) => (i ? ['、', n] : [n]))),
      p && p.url ? h('a', { class: 'build-link', href: p.url, target: '_blank', rel: 'noreferrer', title: `流水线 #${p.id}（${p.status}）${p.title ? `：${p.title}` : ''}` }, `#${p.id}`, icon('external')) : null,
    ),
    state.buildsOpen
      ? h(
          'ul',
          { class: 'build-demands' },
          g.demands.map((d) => h('li', null, h('span', { class: 'mono' }, d.key), d.subject ? h('span', { class: 'build-commit', title: `分支 ${d.branch} 最新提交 ${d.tip}` }, d.subject) : null)),
        )
      : null,
  );
}

// 平时只占一行；有事才展开：正在构建、构建失败、等流水线，或 1 小时内刚部署好（可以去通知测试了）
const HOUR = 3600 * 1000;
function buildStrip() {
  const data = state.builds;
  if (!data || !data.items.length) return h('div', { id: 'buildStrip', hidden: true });
  const now = Date.now();
  const groups = groupBuilds(data.items);
  const age = (g) => (g.pipeline && g.pipeline.at ? now - new Date(g.pipeline.at).getTime() : Infinity);
  const urgent = groups.filter((g) => g.state !== 'deployed' || age(g) < HOUR);
  const rest = groups.filter((g) => !urgent.includes(g));
  const open = state.buildsOpen;
  const latest = groups.map((g) => g.pipeline && g.pipeline.at).filter(Boolean).sort().pop();
  const count = (s) => groups.filter((g) => g.state === s).length;
  const parts = [
    count('building') ? `${count('building')} 个在构建` : '',
    count('failed') ? `${count('failed')} 个失败` : '',
    count('deployed') ? `${count('deployed')} 个已部署` : '',
    count('waiting') ? `${count('waiting')} 个等流水线` : '',
  ].filter(Boolean);
  const toggle = groups.length
    ? h(
        'button',
        {
          type: 'button',
          class: 'builds-toggle',
          onclick: () => {
            state.buildsOpen = !state.buildsOpen;
            refreshBuildStrip();
          },
        },
        open ? '收起明细' : rest.length ? `明细（另有 ${rest.length} 个较早已部署）` : '明细',
      )
    : null;
  const line = h(
    'div',
    { class: 'builds-line' },
    h('span', { class: 'builds-title' }, 'test 构建'),
    h('span', { class: 'builds-sub' }, `${parts.join('，')}${latest ? `，最近一次 ${ago(latest)}` : ''}`),
    toggle,
  );
  const list = [...urgent, ...(open ? rest : [])];
  return h('section', { class: `builds ${urgent.length ? 'has-urgent' : 'quiet'}`, id: 'buildStrip', 'aria-label': 'test 构建' }, line, list.length ? h('ul', { class: 'build-list' }, list.map(buildRow)) : null);
}
function refreshBuildStrip() {
  const el = document.getElementById('buildStrip');
  if (el) el.replaceWith(buildStrip());
}

// ---------- 线程忙闲、在 Claude 里打开 ----------
// 会话深链：点了由 Claude app 打开那个会话（总控、执行线程都行）
const claudeHref = (id) => (/^local_[0-9a-f-]+$/.test(String(id || '')) ? `claude://claude.ai/epitaxy/${id}` : null);
const LIVE_LABEL = { busy: '在忙', idle: '空闲' };
const liveOf = (d, id) => (d && d.live && id ? d.live[id] : '');
function liveDot(status, who) {
  if (!status) return null;
  const text = LIVE_LABEL[status] || status;
  return h('span', { class: `live live-${status}`, title: `${who ? `${who}：` : ''}${text}（来自 Claude Code 的会话列表，约 10 秒更新一次）` }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }), text);
}
// 看板、首页卡片上的一行：总控在忙 / 几个执行线程在忙
function liveLine(d) {
  const ctl = liveOf(d, d.threads?.control?.sessionId);
  const busy = (d.threads?.execution || []).filter((t) => liveOf(d, t.sessionId) === 'busy').length;
  if (ctl !== 'busy' && !busy) return null;
  const parts = [ctl === 'busy' ? '总控在忙' : '', busy ? `${busy} 个执行线程在忙` : ''].filter(Boolean);
  return h('div', { class: 'live-line', title: '来自 Claude Code 的会话列表' }, h('span', { class: 'live live-busy' }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }), parts.join('，')));
}
function openClaude(id, label, status, who) {
  const href = claudeHref(id);
  if (!href) return null;
  return h('a', { class: 'link-btn open-claude', href, title: `在 Claude app 里打开${who || '这个会话'}` }, status ? h('span', { class: `live-dot dot-${status}`, 'aria-hidden': 'true' }) : null, label);
}

// 返工中的需求：提测过，测试提了问题挪回开发中；我们的修复进 test 构建成功、自测完就离开开发中，不等测试复测（MPD 规则 sidebar-stages.md，2026-12-07）
const reworkPill = (d) =>
  d.reworkFrom ? h('span', { class: 'rework', title: `已提测过，测试提了问题，挪回开发中返工；我们的修复进 test 构建成功、自测完，剩下的只等测试或别人时，就离开开发中，按当时情况去待测试或测试中，不等测试复测` }, `返工中 · 原在${d.reworkFrom}`) : null;

// 列宽：有卡片的列宽些，空列窄些，把地方让给要看的列（窄屏改成一列一行时 CSS 不用这个）
const boardCols = (filled) => `--board-cols: ${filled.map((f) => (f ? 'minmax(260px, 1fr)' : 'minmax(170px, 0.55fr)')).join(' ')}`;

function card(d) {
  const sig = signals(d);
  const sub = subtaskCount(d);
  return h(
    'a',
    { class: 'card', href: `#/${encodeURIComponent(d.key)}` },
    h('div', { class: 'card-top' }, h('span', { class: 'key' }, d.key), priPill(d.priority), reworkPill(d), h('span', { class: 'time', title: `台账 ${fmt(d.source.mtime)} 更新` }, ago(d.source.mtime))),
    h('div', { class: 'card-title', title: d.name }, cleanName(d.name) || d.key),
    d.brief?.now ? h('div', { class: 'todo-now card-now', title: `现状：${d.brief.now}` }, d.brief.now) : null,
    d.jira.mainStatus || sub.total ? h('div', { class: 'card-meta' }, d.jira.mainStatus ? h('span', null, '主单 ', h('b', null, d.jira.mainStatus)) : null, sub.total ? progress(sub.done, sub.total, '子单') : null) : null,
    sig.length ? h('div', { class: 'tags' }, sig.map((s) => h('span', { class: `tag ${s.hot ? 'hot' : ''}` }, s.text))) : null,
    liveLine(d),
    muteOf(d.key) !== 'all' ? h('div', { class: 'mute-tag' }, MUTE_LABEL[muteOf(d.key)]) : null,
  );
}

const QUICK = [
  { id: 'all', label: '全部', test: () => true },
  { id: 'hot', label: '要处理的', test: needsAction },
  { id: 'p0', label: 'P0 及以上', test: (d) => d.priority === 'P00' || d.priority === 'P0' },
];

function renderBoard() {
  const loading = !state.list;
  const quick = QUICK.find((q) => q.id === state.quick) || QUICK[0];
  const all = loading ? [] : state.list.filter((d) => matches(d, state.filter));
  const demands = all.filter(quick.test);
  const cols = STAGE_ORDER.filter((s) => (s === '保留·勿归档' || s === '未标注' ? demands.some((d) => d.stage === s) : true));
  const total = state.list ? state.list.length : 0;
  const chips = h(
    'div',
    { class: 'chips', role: 'tablist' },
    QUICK.map((q) =>
      h(
        'button',
        {
          class: `chip-btn ${q.id === quick.id ? 'on' : ''}`,
          type: 'button',
          role: 'tab',
          'aria-selected': q.id === quick.id ? 'true' : 'false',
          onclick: () => {
            state.quick = q.id;
            store.set('quick', q.id);
            renderBoard();
          },
        },
        q.label,
        loading ? null : h('span', { class: 'chip-count' }, all.filter(q.test).length),
      ),
    ),
  );
  const head = h('div', { class: 'page-head' }, h('div', null, h('h1', null, '需求看板'), h('p', null, loading ? '读取台账中…' : `${total} 个需求，按阶段排列`)), chips);
  const board = h(
    'div',
    { class: 'board', style: boardCols(cols.map((stage) => loading || demands.some((d) => d.stage === stage))) },
    cols.map((stage) => {
      const items = demands.filter((d) => d.stage === stage).sort(sortDemands);
      return h(
        'section',
        { class: `col tone-${STAGE_TONE[stage]}` },
        h('header', { class: 'col-head' }, h('span', { class: 'dot' }), h('h2', null, stage), h('span', { class: 'count' }, loading ? '·' : items.length)),
        h('div', { class: 'cards' }, loading ? [h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })] : items.length ? items.map(card) : h('div', { class: 'col-empty' }, '暂无需求')),
      );
    }),
  );
  app.replaceChildren(head, buildStrip(), board);
}

// ---------- 通用展示：任何结构的台账字段都能完整显示 ----------
const DATE_LEAD = /^(20\d\d-\d\d-\d\d(?:[ T]\d\d:\d\d(?::\d\d)?(?:[+-]\d\d:?\d\d)?)?)\s*[：:，,]?\s*/;
const TITLE_KEYS = ['title', 'summary', 'issue', 'risk', 'question', 'q', 'text', 'topic', 'decision', 'what', 'item', 'name', 'repo', 'thread', 'action'];
const ID_KEYS = ['id', 'gateId', 'key'];
const DATE_KEYS = ['date', 'at', 'created', 'createdAt', 'raisedAt', 'receivedAt', 'updatedAt'];
const label = (k) => FIELD_LABEL[k] || k;

// field：顶层字段名，一路往下传，给每条带编号的记录加锚点（简报里的「Q19」「PM4-1」都能跳到那一条，嵌套多深都行）
function renderAny(v, depth = 0, field) {
  if (v == null || v === '') return h('span', { class: 'empty' }, '—');
  if (typeof v === 'boolean') return h('span', { class: 'val' }, v ? '是' : '否');
  if (typeof v !== 'object') return h('span', { class: 'val' }, String(v));
  return Array.isArray(v) ? renderArray(v, depth, field) : renderObject(v, depth, null, field);
}

function renderArray(list, depth, field) {
  if (!list.length) return h('span', { class: 'empty' }, '（空）');
  if (list.every(isObj)) return h('div', { class: 'records' }, list.map((x) => renderRecord(x, depth + 1, { anchor: field })));
  if (list.every((x) => typeof x === 'string' || typeof x === 'number')) {
    const dated = list.filter((x) => DATE_LEAD.test(String(x))).length;
    if (dated >= Math.max(2, list.length / 2)) {
      return timeline(
        list.map((x) => {
          const s = String(x);
          const m = DATE_LEAD.exec(s);
          return { date: m ? m[1] : '', body: h('span', { class: 'val' }, m ? s.slice(m[0].length) : s) };
        }),
      );
    }
    return h('ul', { class: 'val-list' }, list.map((x) => h('li', null, h('span', { class: 'val' }, String(x)))));
  }
  return h('ul', { class: 'val-list' }, list.map((x) => h('li', null, renderAny(x, depth + 1, field))));
}

function renderObject(o, depth = 0, omit, field) {
  const entries = Object.entries(o).filter(([k, x]) => x !== undefined && !(omit && omit.has(k)));
  if (!entries.length) return null;
  return h('dl', { class: `kv ${depth > 1 ? 'kv-nested' : ''}` }, entries.map(([k, x]) => [h('dt', { title: k }, label(k)), h('dd', null, renderAny(x, depth + 1, field))]));
}

// 一条记录：编号、状态、日期放一行，标题加粗，其余字段在下面逐项列出
function renderRecord(o, depth = 1, opts = {}) {
  const used = new Set();
  const pick = (keys) => {
    for (const k of keys) {
      const v = o[k];
      if (v != null && v !== '' && typeof v !== 'object') {
        used.add(k);
        return String(v);
      }
    }
    return '';
  };
  const id = pick(opts.idKeys || ID_KEYS);
  const title = pick(opts.titleKeys || TITLE_KEYS);
  const st = o.status != null && typeof o.status !== 'object' ? (used.add('status'), String(o.status)) : '';
  const date = pick(DATE_KEYS);
  let answer = null;
  if (opts.answer && o.answer != null) {
    used.add('answer');
    answer = h('p', { class: 'q-answer' }, `答复：${answerText(o.answer)}`);
  }
  const tone = opts.tone ? opts.tone(st, o) : looseTone(st);
  const stale = id && st ? state.staleRefs?.get(id) : null;
  const head = id || st || date || opts.badge ? h('div', { class: 'record-head' }, id ? h('span', { class: 'record-id' }, id) : null, st ? statusOrStale(st, tone, stale) : null, opts.badge || null, date ? h('span', { class: 'record-date' }, date) : null) : null;
  for (const k of opts.skip || []) used.add(k);
  // 测试问题按自己的编号（T13）做锚点；门卡编号另记在 data-gate，按门卡编号跳转也找得到（一条转发可能拆成几条）
  return h('article', { class: 'record', id: opts.anchor && id ? `rec-${opts.anchor}-${id}` : null, 'data-gate': opts.anchor && o.gateId && String(o.gateId) !== id ? String(o.gateId) : null }, head, title ? h('div', { class: 'record-title' }, title) : null, answer, opts.extra || null, renderObject(o, depth, used, opts.anchor));
}

function timeline(items) {
  return h(
    'ol',
    { class: 'timeline' },
    items.map((it) => h('li', null, h('span', { class: 'tl-dot' }), h('div', { class: 'tl-body' }, it.date ? h('time', null, it.date) : null, it.body))),
  );
}

// ---------- 详情：各字段的专门展示 ----------
function section(key, title, sub, ...body) {
  return h('section', { class: 'section', id: `sec-${key}` }, h('h2', null, title, sub ? h('span', { class: 'sub' }, sub) : null, h('code', { class: 'raw-key', title: '台账里的字段名' }, key)), ...body);
}

function fold(summary, ...body) {
  return h('details', { class: 'fold' }, h('summary', null, summary), h('div', { class: 'fold-body' }, ...body));
}

function table(headers, rows) {
  if (!rows.length) return h('p', { class: 'empty' }, '无');
  return h(
    'div',
    { class: 'table-wrap' },
    h('table', null, h('thead', null, h('tr', null, headers.map((x) => h('th', null, x)))), h('tbody', null, rows.map((r) => h('tr', null, r.map((c) => (c instanceof Node && c.tagName === 'TD' ? c : h('td', null, c))))))),
  );
}

const VIEWS = {
  demand(v) {
    if (!isObj(v)) return renderAny(v);
    const { people, ...rest } = v;
    return h(
      'div',
      null,
      renderObject(rest),
      isObj(people) ? h('div', { class: 'people' }, Object.entries(people).map(([k, x]) => h('div', { class: 'person' }, h('span', { class: 'person-role' }, PEOPLE_LABEL[k] || k), h('span', { class: 'person-name' }, str(x))))) : people != null ? renderAny(people) : null,
    );
  },

  jira(v) {
    if (!isObj(v)) return renderAny(v);
    const subs = v.subtasks;
    let rows = [];
    if (Array.isArray(subs)) {
      rows = subs.filter(isObj).map((s) => {
        const extra = Object.fromEntries(Object.entries(s).filter(([k]) => !['key', 'role', 'status', 'assignee'].includes(k)));
        return [h('td', { class: 'mono nowrap' }, str(s.key)), h('td', { class: 'nowrap' }, str(s.role)), h('td', null, status(str(s.status))), h('td', { class: 'nowrap' }, str(s.assignee)), h('td', null, Object.keys(extra).length ? fold(Object.keys(extra).map(label).join('、'), renderObject(extra, 2)) : '')];
      });
    } else if (isObj(subs)) {
      rows = Object.entries(subs).map(([k, x]) => {
        const parts = str(x).split(/[｜|]/).map((p) => p.trim());
        return [h('td', { class: 'mono nowrap' }, k), h('td', { class: 'nowrap' }, parts[0] || ''), h('td', null, status(parts[1] || '')), h('td', { class: 'nowrap' }, parts[2] || ''), parts.slice(3).join('｜')];
      });
    }
    const omit = new Set(['subtasks', 'mainStatus']);
    return h(
      'div',
      null,
      h('div', { class: 'main-status' }, h('span', { class: 'kv-label' }, '主单'), status(str(v.mainStatus).split(/[（(，,；;]/)[0].trim() || '—'), h('span', { class: 'main-status-full' }, str(v.mainStatus))),
      rows.length ? table(['子单', '角色', '状态', '经办人', '补充'], rows) : subs != null ? renderAny(subs) : null,
      renderObject(v, 1, omit),
    );
  },

  openQuestions(v, ctx) {
    if (!Array.isArray(v)) return renderAny(v);
    const items = v.filter(isObj);
    const openIds = new Set(ctx.summary.questions.openItems.map((q) => q.id));
    const isOpen = (q) => openIds.has(str(q.id));
    const opts = { anchor: 'openQuestions', titleKeys: ['question', 'q', 'text', 'topic', 'ask', 'summary', 'title'], answer: true, tone: (st, o) => (isOpen(o) ? 'warn' : 'ok') };
    const open = items.filter(isOpen);
    const closed = items.filter((q) => !isOpen(q));
    const others = v.filter((x) => !isObj(x));
    return h(
      'div',
      null,
      open.length ? h('div', { class: 'records' }, open.map((q) => renderRecord(q, 1, opts))) : h('p', { class: 'empty' }, '都已了结'),
      closed.length ? fold(`已了结 ${closed.length} 个`, h('div', { class: 'records' }, closed.map((q) => renderRecord(q, 1, opts)))) : null,
      others.length ? renderArray(others, 1) : null,
    );
  },

  claudeThreads(v, ctx) {
    if (!isObj(v)) return renderAny(v);
    const sum = ctx && ctx.summary;
    const control = isObj(v.control) ? v.control : null;
    const execKey = Array.isArray(v.execution) ? 'execution' : Array.isArray(v.executions) ? 'executions' : null;
    const execs = execKey ? v[execKey].filter(isObj) : [];
    const threadCard = (t, isControl) => {
      const done = /【完成】/.test(str(t.title));
      const title = isControl ? cleanName(t.title) || '总控' : str(t.title).replace(/^┆\s*↳\s*/, '').replace('【完成】', '');
      const meta = [t.repo, [str(t.model).replace(/^claude-/, ''), str(t.effort).split(/[（(]/)[0]].filter(Boolean).join(' · '), t.sessionId ? `会话 ${shortId(t.sessionId)}` : ''].filter(Boolean);
      return h(
        'article',
        { class: `thread ${isControl ? 'is-control' : ''}` },
        h(
          'div',
          { class: 'thread-head' },
          h('span', { class: 'thread-title' }, title),
          isControl ? h('span', { class: 'badge' }, '总控') : null,
          done ? h('span', { class: 'badge ok' }, '完成') : null,
          liveDot(liveOf(sum, t.sessionId), isControl ? '总控' : '这个线程'),
          claudeHref(t.sessionId) ? h('a', { class: 'thread-open', href: claudeHref(t.sessionId), title: '在 Claude app 里打开这个会话' }, '在 Claude 里打开') : null,
        ),
        meta.length ? h('div', { class: 'thread-meta' }, meta.join('   ')) : null,
        fold('全部字段', renderObject(t, 2)),
      );
    };
    const omit = new Set(['control', ...(execKey ? [execKey] : [])]);
    return h('div', null, h('div', { class: 'threads' }, control ? threadCard(control, true) : null, execs.map((t) => threadCard(t, false))), renderObject(v, 1, omit));
  },

  projects(v) {
    if (!Array.isArray(v)) return renderAny(v);
    return h('div', { class: 'records' }, v.map((p) => (isObj(p) ? renderRecord(p, 1, { titleKeys: ['repo', 'name'] }) : renderAny(p))));
  },

  releaseChecklist(v) {
    if (!Array.isArray(v)) return renderAny(v);
    return h('div', { class: 'records' }, v.map((r) => (isObj(r) ? renderRecord(r, 1, { anchor: 'releaseChecklist', titleKeys: ['what', 'item', 'title'], tone: (st) => (statusTone(st) === 'ok' ? 'ok' : /^待|未/.test(st) ? 'warn' : '') }) : renderAny(r))));
  },

  decisions(v) {
    if (!Array.isArray(v)) return renderAny(v);
    return timeline(
      v.map((x) => {
        if (isObj(x)) {
          const date = str(x.date || x.at);
          const rest = Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'date' && k !== 'at'));
          return { date, body: renderRecord(rest, 1, { titleKeys: ['decision', 'what', 'topic', 'question', 'item', 'detail'] }) };
        }
        const s = str(x);
        const m = DATE_LEAD.exec(s);
        return { date: m ? m[1] : '', body: h('span', { class: 'val' }, m ? s.slice(m[0].length) : s) };
      }),
    );
  },

  testIssues(v) {
    if (!Array.isArray(v)) return renderAny(v);
    const key = state.detail?.key || '';
    if (key && v.some((r) => isObj(r) && parseCommits(r).length)) loadDelivery(key);
    return h(
      'div',
      { class: 'records' },
      v.map((r) => (isObj(r) ? renderRecord(r, 1, { anchor: 'testIssues', idKeys: ['id', 'gateId'], titleKeys: ['summary', 'issue', 'title', 'text'], skip: ['progress', 'commits'], extra: issueDelivery(r) }) : renderAny(r))),
    );
  },
};

// ---------- 测试问题的交付进度（MPD 规则 references/test-issues.md）----------
const PROGRESS = ['待你定', '已派发', '待你审', '已进 test', '已构建', '已通知测试', '测试通过', '不修'];
const STEPS = ['已派发', '待你审', '已进 test', '已构建', '已通知测试', '测试通过'];
const squash = (s) => str(s).replace(/\s+/g, '').toLowerCase();
const progressOf = (r) => {
  const s = squash(r && r.progress);
  return (s && PROGRESS.find((p) => squash(p) === s)) || '';
};
const parseCommits = (r) =>
  (Array.isArray(r && r.commits) ? r.commits : [])
    .map((c) => {
      if (isObj(c)) return { raw: `${str(c.repo).trim()}@${str(c.sha).trim()}`, repo: str(c.repo).trim(), sha: str(c.sha).trim() };
      const m = /^\s*([^@\s]+)@([0-9a-f]{7,40})\s*$/i.exec(str(c));
      return m ? { raw: str(c).trim(), repo: m[1], sha: m[2] } : null;
    })
    .filter((c) => c && c.repo && c.sha);

// /api/issues/<单号> 的结果：每个提交进没进 test、部署没有。打开详情时取一次，30 秒内复用
const delivery = { key: '', at: 0, data: null, pending: null };
function loadDelivery(key) {
  if (delivery.key === key && (delivery.pending || Date.now() - delivery.at < 30_000)) return;
  if (delivery.key !== key) delivery.data = null;
  delivery.key = key;
  delivery.pending = fetch(`/api/issues/${encodeURIComponent(key)}`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((d) => {
      delivery.data = d && d.commits ? d.commits : {};
      delivery.at = Date.now();
      delivery.pending = null;
      paintDelivery();
    });
}
const commitInfo = (raw) => (delivery.data ? delivery.data[raw] || { state: 'unknown', why: '没查到' } : null);

const COMMIT_STATE = {
  deployed: ['ok', '已部署到 test'],
  building: ['run', 'test 构建中'],
  failed: ['warn', 'test 构建失败'],
  waiting: ['run', '已进 test，等流水线'],
  'not-in-test': ['', '没进 test'],
  missing: ['warn', '本机找不到这个提交'],
  unknown: ['', '判断不了'],
};
function commitBadge(raw) {
  const c = commitInfo(raw);
  if (!c) return [h('span', { class: 'cm-state' }, '查询中…')];
  const [tone, text] = COMMIT_STATE[c.state] || COMMIT_STATE.unknown;
  const p = c.pipeline;
  const tip = [c.subject, c.why, p ? `流水线 ${p.id}（${p.status}）${p.at ? ' ' + p.at.slice(0, 16).replace('T', ' ') : ''}` : ''].filter(Boolean).join('\n');
  return [
    h('span', { class: `cm-state ${tone}`, title: tip }, text),
    c.pushed === false ? h('span', { class: 'cm-state warn', title: 'origin 上还没有这个提交' }, '没推送') : null,
    p && p.url && c.state !== 'not-in-test' ? h('a', { class: 'cm-pipe', href: p.url, target: '_blank', rel: 'noopener', title: '打开 GitLab 流水线' }, `#${p.id}`) : null,
  ];
}

// 台账进度和本机 git 对不上时给一句提示；还没查到就不说
function deliveryNote(progress, commits) {
  if (!progress || progress === '不修' || !commits.length || !delivery.data) return '';
  const states = commits.map((c) => (commitInfo(c.raw) || {}).state);
  const at = (p) => PROGRESS.indexOf(p);
  const i = at(progress);
  const inTest = (s) => ['deployed', 'building', 'failed', 'waiting'].includes(s);
  if (states.every((s) => s === 'deployed') && i < at('已构建')) return '提交都已部署到 test，台账进度还没更新';
  if (states.every(inTest) && i < at('已进 test')) return '提交都已进 test，台账进度还没更新';
  if (i >= at('已进 test') && states.some((s) => s === 'not-in-test' || s === 'missing')) return '台账写已进 test，本机 origin/test 里却没有其中的提交（也可能是本机没更新）';
  if (i >= at('已构建') && states.some((s) => s === 'failed')) return '台账写已构建，可含这个提交的 test 构建失败了';
  return '';
}

// 小修复自动进 test（MPD 规则 test-issues.md 第 9 条）：和 lib/ledger.mjs 的 fastTrackTip 同一份写法
const fastTrackTip = (r) => {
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

function issueDelivery(r) {
  const p = progressOf(r);
  const commits = parseCommits(r);
  const fast = fastTrackTip(r);
  let steps;
  if (p === '待你定' || p === '不修') steps = h('div', { class: 'steps' }, h('span', { class: `step now ${p === '不修' ? 'closed' : ''}` }, p));
  else if (p) {
    const i = STEPS.indexOf(p);
    // 小修复跳过了「待你审」：这一格划掉，不算你审过
    steps = h('div', { class: 'steps', title: '交付进度：总控按证据一步步更新' }, STEPS.map((x, k) => (fast && x === '待你审' && k < i ? h('span', { class: 'step skip', title: '小修复，没等你审就合了' }, x) : h('span', { class: `step ${k < i ? 'done' : k === i ? 'now' : ''}` }, x))));
  } else if (r.progress != null && r.progress !== '') steps = h('div', { class: 'steps' }, h('span', { class: 'step warn' }, `进度写法不认识：${str(r.progress)}`));
  else steps = null;
  const list = commits.length
    ? h(
        'div',
        { class: 'commits' },
        commits.map((c) =>
          h(
            'div',
            { class: 'cm' },
            h('button', { class: 'cm-sha', type: 'button', title: '看这次提交改了什么（本机仓库，没推送的也能看）', onclick: () => openDiff(c.repo, c.sha) }, `${c.repo}@${c.sha.slice(0, 9)}`),
            h('span', { class: 'cm-badge', 'data-commit': c.raw }, commitBadge(c.raw)),
          ),
        ),
      )
    : null;
  const note = h('p', { class: 'cm-note', 'data-progress': p, 'data-commits': JSON.stringify(commits.map((c) => c.raw)) }, deliveryNote(p, commits));
  // 别人修的（MPD 规则 test-issues.md 第 8 条）：提交在对方仓库，台账不记
  const owner = str(r.owner).trim();
  const ownerNote = owner && !/前端/.test(owner) && !commits.length ? h('p', { class: 'cm-owner' }, `${owner}修，提交不记在我们台账`) : null;
  const fastNote = fast ? h('p', { class: 'cm-fast', title: fast }, h('span', { class: 'fast-pill' }, '自动进 test'), '小修复，总控核对后直接合的，没等你审') : null;
  if (!steps && !list && !ownerNote) return null;
  return h('div', { class: 'delivery' }, steps, fastNote, list, ownerNote, note);
}

// 查到结果后只换提交状态和提示，不重画页面
function paintDelivery() {
  if (!state.detail || state.detail.key !== delivery.key) return;
  for (const el of app.querySelectorAll('[data-commit]')) el.replaceChildren(...commitBadge(el.dataset.commit).filter(Boolean));
  for (const el of app.querySelectorAll('.cm-note')) {
    let raws = [];
    try {
      raws = JSON.parse(el.dataset.commits || '[]');
    } catch {}
    el.textContent = deliveryNote(el.dataset.progress, raws.map((raw) => ({ raw })));
  }
}

// 悬浮层（顶栏的弹出框、diff 弹层）开着时锁住主面板，免得在浮层里滚到头带着后面的页面一起滚
function syncScrollLock() {
  document.documentElement.classList.toggle('lock-scroll', Boolean(document.querySelector('details.pop-menu[open], .diff-overlay')));
}

// 一次提交的 diff：弹层，Esc 或点外面关
const diffClass = (l) => (l.startsWith('diff --git') ? 'dl-git' : l.startsWith('+++') || l.startsWith('---') ? 'dl-file' : l.startsWith('@@') ? 'dl-hunk' : l.startsWith('+') ? 'dl-add' : l.startsWith('-') ? 'dl-del' : null);
async function openDiff(repo, sha) {
  const body = h('pre', { class: 'diff-body' }, '读取中…');
  const close = () => {
    ov.remove();
    syncScrollLock();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  const ov = h(
    'div',
    { class: 'diff-overlay', onclick: (e) => e.target === ov && close() },
    h(
      'div',
      { class: 'diff-panel', role: 'dialog', 'aria-label': `${repo}@${sha} 改了什么` },
      h('div', { class: 'diff-head' }, h('code', null, `${repo}@${sha}`), h('span', { class: 'diff-sub' }, '本机仓库 git show：没推送的提交也能看'), h('button', { class: 'diff-close', type: 'button', onclick: close }, '关闭')),
      body,
    ),
  );
  document.body.append(ov);
  syncScrollLock();
  document.addEventListener('keydown', onKey);
  const r = await fetch(`/api/diff?repo=${encodeURIComponent(repo)}&sha=${encodeURIComponent(sha)}`, { cache: 'no-store' })
    .then((x) => x.json())
    .catch((e) => ({ ok: false, error: e.message }));
  if (!r.ok) return body.replaceChildren(r.error || '读取失败');
  // 提交说明里的「- 」不是删除行：只给第一个 diff --git 之后的内容上色
  let inPatch = false;
  body.replaceChildren(
    ...r.text.split('\n').map((l) => {
      if (l.startsWith('diff --git')) inPatch = true;
      return h('span', { class: inPatch ? diffClass(l) : null }, l || ' ');
    }),
  );
  if (r.truncated) body.append(h('span', { class: 'diff-more' }, '…太长了，只显示了前面一部分'));
}

// ---------- 简报与「等你处理」 ----------
function needRow(n, d) {
  const field = n.refField || 'openQuestions';
  const refChip = n.ref
    ? h(
        'a',
        {
          class: `ref ${!n.found ? 'missing' : n.settled ? 'settled' : ''}`,
          href: `#/${encodeURIComponent(d.key)}/${tabOf(field)}/${encodeURIComponent(n.ref)}`,
          title: n.found ? `${SECTION_LABEL[field.split('.')[0]] || field} ${n.ref}：${n.refStatus || '没写状态'}` : '台账里找不到这个编号',
        },
        n.ref,
      )
    : null;
  // 原记录写着已答、已定，但总控还把它列在待办里：照常显示（漏掉一件要做的事比多看一条旧待办糟），只标一句
  const warn = !n.ref ? '没写对应的台账记录' : !n.found ? '编号在台账里找不到' : n.settled ? `原记录写着「${n.refStatus.length > 14 ? `${n.refStatus.slice(0, 14)}…` : n.refStatus}」，总控仍列为待办` : '';
  const extraRefs = (n.items || []).filter((it) => it.id !== n.ref).map((it) => h('a', { class: `ref ${it.found ? '' : 'missing'}`, href: `#/${encodeURIComponent(d.key)}/${tabOf(it.field || field)}/${encodeURIComponent(it.id)}`, title: it.status || '' }, it.id));
  const detail = needDetail(n, d);
  const reply = replyParts(n, d);
  const li = h(
    'li',
    { class: `need ${detail ? 'has-detail' : ''}` },
    h('span', { class: 'need-dot', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'need-body' },
      h('div', { class: 'need-do' }, n.do || '（没写要做什么）'),
      h('div', { class: 'need-meta' }, refChip, extraRefs, n.who ? h('span', null, `找 ${n.who}`) : null, n.due ? h('span', { class: 'need-due' }, n.due) : null, warn ? h('span', { class: 'need-warn', title: warn }, warn) : null, reply.btn),
      reply.note,
      reply.box,
      detail
        ? h(
            'details',
            { class: 'need-more' },
            h('summary', null, n.message ? '看具体内容和要发的话' : '看具体内容'),
            detail,
          )
        : null,
    ),
  );
  return li;
}

function muteSelect(key) {
  const sel = h(
    'select',
    {
      class: 'mute-select',
      id: `mute-${key}`,
      title: '这个需求要不要提醒你（只影响这台电脑）',
      onchange: (e) => {
        const v = e.target.value;
        if (v === 'all') delete state.mute[key];
        else state.mute[key] = v;
        store.set('mute', state.mute);
      },
    },
    Object.entries(MUTE_LABEL).map(([v, label]) => h('option', { value: v }, label)),
  );
  sel.value = muteOf(key);
  return sel;
}

// 「回复总控」：在待办下面直接写答复。「发给总控」把单号、待办编号和答复拼成一段复制好，再在 Claude app 里打开这个需求的总控，
// 你在总控里按 ⌘V、回车发送（app 没有让外部程序替你往已有会话里发消息的接口）。
// 每次答复都存进控制台的 replies/<单号>.json（只在本机，不进版本库）：待办下面显示最近一次，需求详情页「我的答复」列出全部。
// 答复框里可以粘贴或拖入截图：一贴上就传到 replies/<单号>/，发给总控的话末尾写上截图的绝对路径，总控用 Read 打开
const REPLY_HEAD = '【来自控制台】';
state.replyDrafts = new Map();
state.replyImages = new Map(); // 待办 → 已贴的截图 [{ name, path, url, uploading }]
state.replyOpen = new Set();
state.replies = {};
try {
  localStorage.removeItem('mpd-desk:replied'); // 旧版存在浏览器里的记录，已改存服务端
} catch {}

const replyKeyOf = (n, d) => `${d.key}|${n.ref || n.do || ''}`;
function refsOf(n) {
  const r = (n.items || []).map((it) => it.id).filter(Boolean);
  return r.length ? r : [n.ref].filter(Boolean);
}
function replyText(n, d, answer, paths = []) {
  const shots = paths.length ? `\n截图（${paths.length} 张）：\n${paths.join('\n')}` : '';
  return `${REPLY_HEAD}${d.key} 待办（${refsOf(n).join('、')}）：${n.do}\n我的答复：${answer}${shots}`;
}
const imgUrl = (key, name) => `/api/replies/${encodeURIComponent(key)}/images/${encodeURIComponent(name)}`;
async function uploadImage(key, file) {
  const res = await fetch(`/api/replies/${encodeURIComponent(key)}/images`, { method: 'POST', headers: { 'content-type': file.type }, body: file });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  return out;
}
function shortTime(t) {
  const x = new Date(t);
  const p = (v) => String(v).padStart(2, '0');
  return `${p(x.getMonth() + 1)}-${p(x.getDate())} ${p(x.getHours())}:${p(x.getMinutes())}`;
}
const newestFirst = (list) => list.slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
// 钉钉命令行给的时间（消息 createTime、台账里照抄的 replyTo.at、groupReadAt、经过的 at）是 UTC+8，不带时区
// （用发送记录的 ISO 时间和同一条消息的 createTime 对过）。用户 2026-12-09：「以我们为准」，所以显示时一律换成控制台的时间
const DING_RE = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?$/;
function dingDate(s) {
  const m = DING_RE.exec(String(s || '').trim());
  if (!m) return null;
  const t = new Date(`${m[1]}T${m[2]}${m[3] || ':00'}+08:00`);
  return Number.isNaN(t.getTime()) ? null : t;
}
// 钉钉时间 → 控制台时间「MM-DD HH:MM」；只有日期的、认不出的原样返回
const dingTime = (s) => {
  const t = dingDate(s);
  return t ? shortTime(t) : String(s || '');
};
// 这条待办的答复：编号对得上的（没编号的按待办原文对），新的在前。
// 早于简报更新时间的不算：总控之后改过简报，就是处理过了（详情页「我的答复」里照样列着）
function repliesFor(n, d) {
  const refs = refsOf(n);
  const since = Number(d.brief?.updatedMs) || 0;
  return newestFirst(
    (state.replies[d.key] || []).filter((r) => (refs.length ? (r.refs || []).some((x) => refs.includes(x)) : r.do === n.do) && !(since && Date.parse(r.at) < since)),
  );
}
function fillReplied(el, list) {
  el.replaceChildren();
  const last = list[0];
  el.hidden = !last;
  el.title = last ? last.answer : '';
  const shots = last && (last.images || []).length && last.answer !== '（见截图）' ? `（附 ${last.images.length} 张截图）` : '';
  if (last) el.append(`你 ${shortTime(last.at)} 答复过${list.length > 1 ? `（共 ${list.length} 次）` : ''}，总控还没处理：`, h('span', { class: 'reply-done-text' }, last.answer), shots);
}
async function loadReplies() {
  try {
    const res = await fetch('/api/replies', { cache: 'no-store' });
    if (res.ok) state.replies = await res.json();
  } catch {}
}
// 控制台发到钉钉群的记录（服务端 sent/，不带钉钉的群 id 和人 id）
state.sent = {};
async function loadSent() {
  try {
    const res = await fetch('/api/sent', { cache: 'no-store' });
    if (res.ok) state.sent = await res.json();
  } catch {}
}
// 用户在钉钉里撤回的（记录上 recalled: true）不算发过
function sentFor(n, d) {
  const refs = refsOf(n);
  return newestFirst((state.sent[d.key] || []).filter((r) => !r.recalled && (refs.length ? (r.refs || []).some((x) => refs.includes(x)) : r.do === n.do)));
}
async function dingPost(key, action, body) {
  const res = await fetch(`/api/dingtalk/${encodeURIComponent(key)}/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  return out;
}
const DELIVERY = { delivered: '已送达', 'dry-run': '只模拟，没有真发' };

async function saveReply(key, rec) {
  const res = await fetch(`/api/replies/${encodeURIComponent(key)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rec) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  return out.item;
}

// 返回 { btn, note, box }：按钮放在待办的元信息行，最近一次答复和输入框放在它下面
function replyParts(n, d) {
  const href = claudeHref(d.threads?.control?.sessionId);
  if (!href) return {};
  const key = replyKeyOf(n, d);
  const note = h('div', { class: 'reply-done' });
  fillReplied(note, repliesFor(n, d));
  const input = h('textarea', {
    class: 'reply-input',
    rows: 3,
    placeholder: '写你的答复，可以直接粘贴或拖入截图（⌘↵ 发给总控，Esc 收起）',
    oninput: (e) => state.replyDrafts.set(key, e.target.value),
    onpaste: (e) => addImages(e.clipboardData?.files),
    onkeydown: (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        send();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        toggle(false);
      }
    },
  });
  input.value = state.replyDrafts.get(key) || '';
  const HINT = '会带上单号、待办编号和截图路径，答复也会记下来。总控打开后按 ⌘V，再回车';
  const hint = h('span', { class: 'reply-hint' }, HINT);
  const images = () => state.replyImages.get(key) || [];
  const thumbs = h('div', { class: 'reply-thumbs' });
  function renderThumbs() {
    thumbs.replaceChildren(
      ...images().map((im) =>
        h(
          'div',
          { class: `reply-thumb ${im.uploading ? 'loading' : ''}`, title: im.uploading ? '上传中…' : im.path },
          h('img', { src: im.url, alt: '截图' }),
          h('button', { type: 'button', 'aria-label': '去掉这张', onclick: () => (state.replyImages.set(key, images().filter((x) => x !== im)), renderThumbs()) }, '×'),
        ),
      ),
    );
    thumbs.hidden = !images().length;
  }
  // 贴上或拖进来的图片：先用本地预览占位，传完换成服务端地址
  function addImages(files) {
    const list = [...(files || [])].filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
    for (const file of list) {
      const im = { url: URL.createObjectURL(file), uploading: true };
      state.replyImages.set(key, [...images(), im]);
      uploadImage(d.key, file)
        .then((out) => Object.assign(im, { name: out.name, path: out.path, url: imgUrl(d.key, out.name), uploading: false }))
        .catch((e) => {
          state.replyImages.set(key, images().filter((x) => x !== im));
          hint.textContent = `截图没传上：${e.message}`;
        })
        .finally(renderThumbs);
    }
    if (list.length) renderThumbs();
  }
  renderThumbs();
  const box = h(
    'div',
    {
      class: 'reply-box',
      hidden: !state.replyOpen.has(key),
      ondragover: (e) => {
        if ([...(e.dataTransfer?.items || [])].some((it) => it.kind === 'file')) {
          e.preventDefault();
          box.classList.add('dragover');
        }
      },
      ondragleave: () => box.classList.remove('dragover'),
      ondrop: (e) => {
        if (!e.dataTransfer?.files?.length) return;
        e.preventDefault();
        box.classList.remove('dragover');
        addImages(e.dataTransfer.files);
      },
    },
    input,
    thumbs,
    h('div', { class: 'reply-row' }, hint, h('button', { class: 'reply-cancel', type: 'button', onclick: () => toggle(false) }, '收起'), h('button', { class: 'reply-send', type: 'button', onclick: () => send() }, '发给总控')),
  );
  const label = () => (repliesFor(n, d).length ? '再答复' : '回复总控');
  const btn = h(
    'button',
    {
      class: 'reply-btn',
      type: 'button',
      title: '在这里写答复，再发给这个需求的总控',
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(box.hidden);
      },
    },
    label(),
  );
  // 一点就答的按钮，点一下就走「发给总控」那一套，不用打字；要补充（对方回了什么、改了措辞再发）还是点「回复总控」写。
  // - 总控在台账里写了 answers（如「要」「不要」）：每个选项一个按钮，描边，顺序不代表推荐；
  // - 否则带「要发的话」的待办给「发到群」，不再给「已发」：用「发到群」发的总控读发送记录，在群里手动发的总控自己读群消息认出来，
  //   在群外发的（私聊、当面说）用「回复总控」说一声
  // 写了 ask（问卷编号）的给「发问卷」：链接单聊发给本人，群里补一句
  // 回复单聊的（replyTo 带 direct）给「发到单聊」，其余带「要发的话」的给「发到群」
  const ding = n.ask ? askParts(n, d, note) : n.message && !(n.answers || []).length ? (n.replyTo?.direct ? directParts(n, d, note) : dingParts(n, d, note)) : null;
  const quick = (n.answers || []).map((a) =>
    h(
      'button',
      {
        class: 'reply-quick choice',
        type: 'button',
        title: `复制好「${a}」这句答复，并打开这个需求的总控`,
        onclick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          send(a, e.currentTarget);
        },
      },
      a,
    ),
  );
  function toggle(open) {
    box.hidden = !open;
    if (open) {
      state.replyOpen.add(key);
      input.focus();
    } else state.replyOpen.delete(key);
  }
  // preset：点快捷按钮时的固定答复（from 是那个按钮），不读输入框；复制成功时也不动框里写了一半的草稿和截图（复制失败才把整段放进框里）
  async function send(preset, from) {
    const raw = preset || input.value.trim();
    const shots = preset ? [] : images();
    if (shots.some((im) => im.uploading)) {
      hint.textContent = '截图还在上传，稍等一下再发';
      return;
    }
    if (!raw && !shots.length) {
      hint.textContent = '先写上答复，或贴一张截图';
      input.focus();
      return;
    }
    // 上次没复制上时，框里已经换成整段了，不再套一次开头和截图
    const whole = raw.startsWith(REPLY_HEAD);
    const text = whole ? raw : replyText(n, d, raw || '（见截图）', shots.map((im) => im.path));
    const answer = whole ? raw.replace(/^[\s\S]*?我的答复：/, '').replace(/\n截图（\d+ 张）：[\s\S]*$/, '') : raw;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      toggle(true);
      input.value = text;
      input.select();
      hint.textContent = '没复制上：整段已选中，按 ⌘C 复制，再点「发给总控」';
      return;
    }
    // 先发出保存，再打开总控（跳转要趁这次点击，不能等保存完）；存不上也照样打开，只提示一声
    const saving = saveReply(d.key, { refs: refsOf(n), field: n.refField || '', do: n.do || '', answer, images: shots.map((im) => im.name) });
    location.href = href;
    if (!preset) {
      state.replyDrafts.delete(key);
      state.replyImages.delete(key);
      renderThumbs();
      input.value = '';
      hint.textContent = HINT;
      toggle(false);
    }
    const shown = from || btn;
    shown.textContent = '已复制，到总控按 ⌘V';
    setTimeout(() => (shown.textContent = from ? preset : label()), 6000);
    try {
      const item = await saving;
      (state.replies[d.key] ||= []).push(item);
      fillReplied(note, repliesFor(n, d));
    } catch (e) {
      showNotice('reply-save', 'warn', h('span', null, `答复已复制，但没记下来：${e.message}`), 15000);
    }
  }
  // 快捷按钮和「回复总控」包成一组，靠右，窄卡片里要换行就一起换
  if (ding) return { btn: h('span', { class: 'reply-actions' }, ding.btn, btn), note: h('div', null, ding.note, note), box: h('div', null, ding.box, box) };
  return { btn: h('span', { class: 'reply-actions' }, quick, btn), note, box };
}

// 「发到群」：点开先按单号找这个需求的钉钉群（群名里带【单号数字】），给你看群、要 @ 的人和正文；点「确认发送」才发（先模拟核对，对上了再真发）。
// 发出后记一条答复「已发到钉钉群…」，总控更新简报时读发送记录把这条待办关掉，不用再去总控按 ⌘V
function dingParts(n, d, replyNote) {
  const done = h('div', { class: 'ding-done' });
  const box = h('div', { class: 'ding-box', hidden: true });
  const num = (/(\d+)$/.exec(d.key) || [])[1] || d.key;
  const sentLine = (r) =>
    `${r.group ? `群「${r.group}」` : '群'}${r.quoted ? `，引用回复 ${r.quoted.sender} ${dingTime(r.quoted.time)} 那条` : ''}${r.to ? `，@${r.to}` : ''}，${DELIVERY[r.deliveryStatus] || `送达状态：${r.deliveryStatus}`}`;
  function fillDone() {
    const list = sentFor(n, d).filter((r) => r.kind !== 'ask' && r.mode !== 'direct');
    const last = list.find((r) => !r.dryRun) || list[0];
    done.hidden = !last;
    if (last) done.textContent = `${shortTime(last.at)} 已发到${sentLine(last)}`;
    btn.textContent = last && !last.dryRun ? '已发到群' : '发到群';
  }
  const btn = h(
    'button',
    {
      class: 'reply-quick',
      type: 'button',
      title: `以你本人身份发到群名带【${num}】的钉钉群；发之前先给你看群、要 @ 的人和正文`,
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (box.hidden) open();
        else box.hidden = true;
      },
    },
    '发到群',
  );
  const close = () => (box.hidden = true);
  async function open() {
    box.hidden = false;
    box.replaceChildren(h('div', { class: 'ding-hint' }, `在钉钉里找群名带【${num}】的群…`));
    let pv;
    try {
      pv = await dingPost(d.key, 'preview', { ref: n.ref, do: n.do });
    } catch (e) {
      box.replaceChildren(h('div', { class: 'ding-error' }, e.message), h('div', { class: 'reply-row' }, h('button', { class: 'reply-cancel', type: 'button', onclick: close }, '收起')));
      return;
    }
    let picked = pv.groups.length === 1 ? pv.groups[0] : null;
    let atToken = picked ? picked.at : '';
    const shown = h('pre', { class: 'ding-text' });
    // 「@ 谁」：列出所选群的成员，默认是台账写的人（to，没写就看「找谁」）；对不上就提示你自己选，也可以不 @
    const atSelect = h('select', { class: 'ding-select', onchange: (e) => ((atToken = e.target.value), fillText()) });
    const atNote = h('div', { class: 'ding-hint' });
    const atRow = h('div', { class: 'ding-at' }, h('span', { class: 'ding-label' }, '@ 谁'), atSelect);
    const atName = () => (picked && atToken ? (picked.members.find((m) => m.token === atToken) || {}).name || '' : '');
    // 回复群里某人的消息：给你看会引用哪一条；找不到就说明会作为普通消息发
    const quoteBox = h('div', { class: 'ding-quote', hidden: true });
    const fillQuote = () => {
      quoteBox.hidden = !pv.replyTo || !picked;
      if (quoteBox.hidden) return;
      const q = picked.quote;
      quoteBox.className = q ? 'ding-quote' : 'ding-warn';
      if (q) quoteBox.replaceChildren(h('div', { class: 'ding-label' }, `引用回复 ${q.sender} ${dingTime(q.time)} 这条`), h('div', { class: 'ding-quote-text' }, q.text || '（没有文字）'));
      else quoteBox.replaceChildren(`没在群里找到 ${pv.replyTo.who} ${dingTime(pv.replyTo.at)} 那条消息（可能撤回了），会作为普通消息发。`);
    };
    const fillText = () => {
      const name = atName();
      shown.textContent = `${name ? `@${name} ` : ''}${pv.text}`;
      atNote.hidden = !atNote.textContent || Boolean(atToken);
    };
    const fillPick = () => {
      atRow.hidden = !picked;
      atSelect.replaceChildren(h('option', { value: '' }, '不 @ 人'), ...(picked ? picked.members.map((m) => h('option', { value: m.token }, m.name)) : []));
      atToken = picked ? picked.at : '';
      atSelect.value = atToken;
      const named = pv.to || pv.who;
      atNote.className = named && picked && !picked.at && pv.who !== '你' ? 'ding-warn' : 'ding-hint';
      atNote.textContent = !picked ? '' : picked.at ? '' : !named || named === '你' ? '待办没写收件人，要 @ 谁就选一下。' : `待办写的是「${named}」，群里对不上，选一下要 @ 谁。`;
      fillText();
      fillQuote();
      sendBtn.disabled = !picked;
    };
    const groupLabel = (g) => [h('b', null, g.name), ` · ${g.memberCount} 人`, g.external ? h('span', { class: 'ding-ext', title: '外部群：群里可能有公司外的人' }, '外部群') : ''];
    const sendBtn = h('button', { class: 'reply-send', type: 'button', disabled: true, onclick: () => confirm() }, pv.dryRunOnly ? '模拟发送' : '确认发送');
    const groups = h(
      'div',
      { class: 'ding-people' },
      pv.groups.length === 1
        ? h('div', null, ...groupLabel(pv.groups[0]))
        : [
            h('div', { class: 'ding-hint' }, `群名带【${num}】的群有 ${pv.groups.length} 个，选一个：`),
            ...pv.groups.map((g) =>
              h('label', { class: 'ding-person' }, h('input', { type: 'radio', name: `ding-${d.key}-${n.ref}`, value: g.token, onchange: () => ((picked = g), fillPick()) }), ...groupLabel(g)),
            ),
          ],
    );
    const hint = h('div', { class: 'ding-hint' }, pv.dryRunOnly ? '这个控制台只模拟发送（MPD_DESK_DWS_DRY_RUN），不会真发出去。' : '以你本人身份发到群里，发出后撤不回。');
    box.replaceChildren(
      h('div', { class: 'ding-label' }, '发到'),
      groups,
      atRow,
      atNote,
      quoteBox,
      h('div', { class: 'ding-label' }, '正文'),
      shown,
      hint,
      h('div', { class: 'reply-row' }, h('button', { class: 'reply-cancel', type: 'button', onclick: close }, '取消'), sendBtn),
    );
    fillPick();
    async function confirm() {
      if (!picked) return;
      sendBtn.disabled = true;
      sendBtn.textContent = '正在发…';
      try {
        const out = await dingPost(d.key, 'send', { ref: n.ref, do: n.do, group: picked.token, at: atToken || '', quote: Boolean(picked.quote), textHash: pv.textHash });
        (state.sent[d.key] ||= []).push(out.item);
        fillDone();
        close();
        if (!out.item.dryRun) {
          // 记成一条答复，详情页「我的答复」里能看到总控处理没有
          saveReply(d.key, { refs: refsOf(n), field: n.refField || '', do: n.do || '', answer: `已发到钉钉${sentLine(out.item)}`, images: [] })
            .then((item) => {
              (state.replies[d.key] ||= []).push(item);
              fillReplied(replyNote, repliesFor(n, d));
            })
            .catch(() => {});
        }
      } catch (e) {
        sendBtn.disabled = false;
        sendBtn.textContent = pv.dryRunOnly ? '模拟发送' : '确认发送';
        hint.className = 'ding-error';
        hint.textContent = `没发出去：${e.message}`;
      }
    }
  }
  fillDone();
  return { btn, note: done, box };
}

// 「发到单聊」：总控起草的单聊回复（replyTo 带 direct: true）。点开给你看发给谁、引用对方哪条、正文；
// 点「确认发送」才以你本人身份发（先模拟核对收件人和正文，对上了才真发），带「AI 发送」角标。单聊里不 @ 人
const directSentLine = (r) =>
  `单聊 ${r.to || ''}${r.quoted ? `，引用回复 ${dingTime(r.quoted.time)} 那条` : ''}，${DELIVERY[r.deliveryStatus] || `送达状态：${r.deliveryStatus}`}${r.note ? `（${r.note}）` : ''}`;
function directParts(n, d, replyNote) {
  const done = h('div', { class: 'ding-done' });
  const box = h('div', { class: 'ding-box', hidden: true });
  function fillDone() {
    const list = sentFor(n, d).filter((r) => r.mode === 'direct');
    const last = list.find((r) => !r.dryRun) || list[0];
    done.hidden = !last;
    if (last) done.textContent = `${shortTime(last.at)} 已发到${directSentLine(last)}`;
    btn.textContent = last && !last.dryRun ? '已发到单聊' : '发到单聊';
  }
  const btn = h(
    'button',
    {
      class: 'reply-quick',
      type: 'button',
      title: `以你本人身份单聊回复 ${n.replyTo.who}，引用对方那条消息；发之前先给你看发给谁和正文`,
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (box.hidden) open();
        else box.hidden = true;
      },
    },
    '发到单聊',
  );
  const close = () => (box.hidden = true);
  async function open() {
    box.hidden = false;
    box.replaceChildren(h('div', { class: 'ding-hint' }, `在钉钉里找 ${n.replyTo.who} 的单聊…`));
    let pv;
    try {
      pv = await dingPost(d.key, 'preview', { ref: n.ref, do: n.do });
    } catch (e) {
      box.replaceChildren(h('div', { class: 'ding-error' }, e.message), h('div', { class: 'reply-row' }, h('button', { class: 'reply-cancel', type: 'button', onclick: close }, '收起')));
      return;
    }
    const q = pv.quote;
    const quoteBox = q
      ? h('div', { class: 'ding-quote' }, h('div', { class: 'ding-label' }, `引用回复 ${q.sender || pv.person.name} ${dingTime(q.time)} 这条`), h('div', { class: 'ding-quote-text' }, q.text || '（没有文字）'))
      : h('div', { class: 'ding-warn' }, `没在单聊里找到 ${pv.replyTo.who} ${dingTime(pv.replyTo.at)} 那条消息（可能撤回了），会作为普通单聊消息发。`);
    const hint = h('div', { class: 'ding-hint' }, pv.dryRunOnly ? '这个控制台只模拟发送（MPD_DESK_DWS_DRY_RUN），不会真发出去。' : '以你本人身份单聊发出，带「AI 发送」角标，发出后撤不回。');
    const sendBtn = h('button', { class: 'reply-send', type: 'button', onclick: () => confirm() }, pv.dryRunOnly ? '模拟发送' : '确认发送');
    box.replaceChildren(
      h('div', { class: 'ding-label' }, '发给'),
      h('div', { class: 'ding-people' }, h('div', { title: pv.person.how }, h('b', null, pv.person.name), ' · 单聊')),
      quoteBox,
      h('div', { class: 'ding-label' }, '正文'),
      h('pre', { class: 'ding-text' }, pv.text),
      hint,
      h('div', { class: 'reply-row' }, h('button', { class: 'reply-cancel', type: 'button', onclick: close }, '取消'), sendBtn),
    );
    async function confirm() {
      sendBtn.disabled = true;
      sendBtn.textContent = '正在发…';
      try {
        const out = await dingPost(d.key, 'send', { ref: n.ref, do: n.do, person: pv.person.token, quote: Boolean(q), textHash: pv.textHash });
        (state.sent[d.key] ||= []).push(out.item);
        fillDone();
        close();
        if (!out.item.dryRun) {
          saveReply(d.key, { refs: refsOf(n), field: n.refField || '', do: n.do || '', answer: `已发到钉钉${directSentLine(out.item)}`, images: [] })
            .then((item) => {
              (state.replies[d.key] ||= []).push(item);
              fillReplied(replyNote, repliesFor(n, d));
            })
            .catch(() => {});
        }
      } catch (e) {
        sendBtn.disabled = false;
        sendBtn.textContent = pv.dryRunOnly ? '模拟发送' : '确认发送';
        hint.className = 'ding-error';
        hint.textContent = `没发出去：${e.message}`;
      }
    }
  }
  fillDone();
  return { btn, note: done, box };
}

// 「发问卷」：收件人在需求群里，就在群里 @ 他发链接（一条）；不在群里才单聊发，群里补一句。
// 收件人从需求群成员里选（默认是台账写的 to / 找谁），不在群里的按 to 在通讯录里搜出来，标「不在群里」
function askParts(n, d, replyNote) {
  const done = h('div', { class: 'ding-done' });
  const box = h('div', { class: 'ding-box', hidden: true });
  const dl = (r) => DELIVERY[r.deliveryStatus] || `送达状态：${r.deliveryStatus}`;
  const line = (r) =>
    r.mode === 'group'
      ? `问卷 #${r.askId} 发到群「${r.group}」，@${r.to}，${dl(r)}`
      : `问卷 #${r.askId} 单聊发给 ${r.to}，${dl(r)}${r.group ? `；群「${r.group}」${r.note === 'delivered' ? '已补一句' : r.note === 'dry-run' ? '补一句（只模拟）' : `补一句：${r.note}`}` : '；没找到需求群，群里没补'}`;
  function fillDone() {
    const list = sentFor(n, d).filter((r) => r.kind === 'ask' && r.askId === n.ask);
    const last = list.find((r) => !r.dryRun) || list[0];
    done.hidden = !last;
    if (last) done.textContent = `${shortTime(last.at)} ${line(last)}`;
    btn.textContent = last && !last.dryRun ? '已发问卷' : '发问卷';
  }
  const btn = h(
    'button',
    {
      class: 'reply-quick',
      type: 'button',
      title: `把问卷 #${n.ask} 的链接以你本人身份发到需求群并 @ 收件人（不在群里就单聊发）；发之前先给你看`,
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (box.hidden) open();
        else box.hidden = true;
      },
    },
    '发问卷',
  );
  const close = () => (box.hidden = true);
  async function open(groupToken) {
    box.hidden = false;
    box.replaceChildren(h('div', { class: 'ding-hint' }, `读问卷 #${n.ask} 和需求群…`));
    let pv;
    try {
      pv = await dingPost(d.key, 'preview', { ref: n.ref, do: n.do, group: groupToken || '' });
    } catch (e) {
      box.replaceChildren(h('div', { class: 'ding-error' }, e.message), h('div', { class: 'reply-row' }, h('button', { class: 'reply-cancel', type: 'button', onclick: close }, '收起')));
      return;
    }
    let person = pv.person;
    const sendBtn = h('button', { class: 'reply-send', type: 'button', disabled: true, onclick: () => confirm() }, pv.dryRunOnly ? '模拟发送' : '确认发送');
    const msgs = h('div', { class: 'ding-msgs' });
    const personNote = h('div', { class: 'ding-hint' });
    const groupOf = () => pv.groups.find((g) => g.token === pv.group);
    // 要发的消息跟着选的人变：在群里 → 群里 @ 他发链接（一条）；不在群里 → 单聊发链接，群里补一句
    const fill = () => {
      const p = pv.people.find((x) => x.token === person);
      sendBtn.disabled = !p || (pv.groups.length > 1 && !pv.group);
      const pick = pv.groups.length > 1 && !pv.group ? groupLine : null;
      // 原生 replaceChildren 不跳过空值、不展开数组，先整理一遍
      const put = (...xs) => msgs.replaceChildren(...xs.flat(Infinity).filter((x) => x != null && x !== false));
      if (!p) put(h('div', { class: 'ding-sec' }, '会发出去的消息'), pick, h('div', { class: 'ding-hint' }, '先选发给谁。'));
      else if (p.mode === 'group')
        put(h('div', { class: 'ding-sec' }, '会发出去的消息', h('span', { class: 'ding-sec-note' }, '一条，发在需求群里')), h('div', { class: 'ding-label' }, `发到需求群，@${p.name}`), groupLine, h('pre', { class: 'ding-text' }, `@${p.name} ${p.text}`));
      else
        put(
          h('div', { class: 'ding-sec' }, '会发出去的消息', h('span', { class: 'ding-sec-note' }, p.note ? `${p.name}不在需求群里：单聊发链接，群里补一句` : '没找到需求群：只单聊发')),
          pick,
          h('div', { class: 'ding-label' }, `单聊给 ${p.name}（带问卷链接）`),
          h('pre', { class: 'ding-text' }, p.text),
          p.note ? [h('div', { class: 'ding-label' }, '需求群里补一句'), groupLine, h('pre', { class: 'ding-text' }, p.note)] : null,
        );
      const named = pv.to || pv.who;
      personNote.className = person ? 'ding-hint' : 'ding-warn';
      personNote.textContent = person ? '' : named && named !== '你' ? `待办写的是「${named}」，没对上，选一下发给谁。` : '选一下发给谁。';
      personNote.hidden = !personNote.textContent;
    };
    const select = h(
      'select',
      { class: 'ding-select', onchange: (e) => ((person = e.target.value), fill()) },
      h('option', { value: '' }, '选一个人'),
      pv.people.map((p) => h('option', { value: p.token }, `${p.name}${p.inGroup ? '' : `（不在群里${p.position ? ` · ${p.position}` : ''}）`}`)),
    );
    select.value = person;
    const g = groupOf();
    const groupLine = !pv.groups.length
      ? h('div', { class: 'ding-warn' }, `没找到群名带【${(/(\d+)$/.exec(d.key) || [])[1] || d.key}】的需求群：只单聊发，群里不补。`)
      : pv.groups.length > 1 && !g
        ? h(
            'div',
            { class: 'ding-people' },
            h('div', { class: 'ding-hint' }, `需求群有 ${pv.groups.length} 个，选一个（选完重新读成员）：`),
            pv.groups.map((x) => h('label', { class: 'ding-person' }, h('input', { type: 'radio', name: `ask-${d.key}-${n.ref}`, onchange: () => open(x.token) }), h('b', null, x.name), ` · ${x.memberCount} 人`)),
          )
        : h('div', null, h('b', null, g.name), ` · ${g.memberCount} 人`, g.external ? h('span', { class: 'ding-ext', title: '外部群：群里可能有公司外的人' }, '外部群') : '');
    const hint = h('div', { class: 'ding-hint' }, pv.dryRunOnly ? '这个控制台只模拟发送（MPD_DESK_DWS_DRY_RUN），不会真发出去。' : `以你本人身份发出，撤不回。问卷 ${pv.count} 题，只能提交一次。`);
    // 问卷内容：总控生成问卷时存在本机的题目。一题一块：题目醒目，选项一行一个，说明另起一行变浅，引文放在悬停提示里
    // 选项前的圆点一律空心：这里只是给你看，不替收件人选；推荐的只标「推荐」两个字
    const items = pv.items || [];
    const qbox = items.length
      ? h(
          'details',
          { class: 'ask-items' },
          h('summary', { class: 'ding-sec' }, `问卷内容 · ${items.length} 题`, h('span', { class: 'ding-sec-note' }, '点开核对题目和选项')),
          askCards(items),
        )
      : h('div', { class: 'ding-hint' }, '总控没把题目存到本机，这里看不到问卷内容；要看就让总控补上（asks 文件里的 items）。');
    box.replaceChildren(
      h('div', { class: 'ding-at' }, h('span', { class: 'ding-label' }, '发给'), select),
      personNote,
      qbox,
      msgs,
      hint,
      h('div', { class: 'reply-row' }, h('button', { class: 'reply-cancel', type: 'button', onclick: close }, '取消'), sendBtn),
    );
    fill();
    async function confirm() {
      if (!person) return;
      sendBtn.disabled = true;
      sendBtn.textContent = '正在发…';
      try {
        const out = await dingPost(d.key, 'send', { ref: n.ref, do: n.do, group: pv.group, person, textHash: pv.people.find((x) => x.token === person)?.textHash || '' });
        (state.sent[d.key] ||= []).push(out.item);
        fillDone();
        close();
        if (!out.item.dryRun) {
          saveReply(d.key, { refs: refsOf(n), field: n.refField || '', do: n.do || '', answer: `已发问卷：${line(out.item)}`, images: [] })
            .then((item) => {
              (state.replies[d.key] ||= []).push(item);
              fillReplied(replyNote, repliesFor(n, d));
            })
            .catch(() => {});
        }
      } catch (e) {
        sendBtn.disabled = false;
        sendBtn.textContent = pv.dryRunOnly ? '模拟发送' : '确认发送';
        hint.className = 'ding-error';
        hint.textContent = `没发出去：${e.message}`;
      }
    }
  }
  fillDone();
  return { btn, note: done, box };
}

// 详情页「我的答复」：这个需求在控制台里写过的全部答复，新的在前。
// 对应的待办还在「等你处理」里就是「等总控处理」，不在了就是「总控已处理」（总控改了台账、简报里去掉了这条）
function repliesBlock(d) {
  const list = newestFirst(state.replies[d.key] || []);
  if (!list.length) return null;
  const open = d.brief ? d.brief.needsYou : null;
  const openRefs = new Set((open || []).flatMap(refsOf));
  const openDos = new Set((open || []).map((n) => n.do));
  const waiting = (r) => ((r.refs || []).length ? r.refs.some((x) => openRefs.has(x)) : openDos.has(r.do));
  return h(
    'div',
    { class: 'brief-replies' },
    h('h3', null, '我的答复', h('span', { class: 'count' }, list.length)),
    h(
      'ul',
      { class: 'reply-log' },
      list.map((r) =>
        h(
          'li',
          { class: 'reply-item' },
          h(
            'div',
            { class: 'reply-item-head' },
            h('span', null, shortTime(r.at)),
            (r.refs || []).map((x) => h('a', { class: 'ref', href: `#/${encodeURIComponent(d.key)}/${tabOf(r.field || 'openQuestions')}/${encodeURIComponent(x)}` }, x)),
            open ? h('span', { class: `reply-state ${waiting(r) ? 'wait' : 'ok'}` }, waiting(r) ? '等总控处理' : '总控已处理') : null,
          ),
          r.do ? h('div', { class: 'reply-item-do' }, r.do) : null,
          h('div', { class: 'reply-item-answer' }, r.answer),
          (r.images || []).length
            ? h('div', { class: 'reply-item-imgs' }, r.images.map((name) => h('a', { href: imgUrl(d.key, name), target: '_blank', rel: 'noopener', title: '看原图' }, h('img', { src: imgUrl(d.key, name), alt: '截图', loading: 'lazy' }))))
            : null,
        ),
      ),
    ),
  );
}

// 问卷题目：一题一块，题目醒目，选项一行一个，说明另起一行变浅，引文放在悬停提示里。
// 选项前的圆点一律空心：这里只是给你看，不替收件人选；推荐的只标「推荐」两个字
function askCards(items) {
  return [
    h(
      'div',
      { class: 'ask-cards' },
      items.map((q) =>
        h(
          'div',
          { class: 'ask-card', 'data-qid': q.qid || null, title: q.quotes.length ? `出处：${q.quotes.join('；')}` : null },
          h('div', { class: 'ask-q' }, q.qid ? h('span', { class: 'ask-qid' }, q.qid) : null, h('span', null, q.title)),
          h(
            'div',
            { class: 'ask-opts' },
            q.options.map((o, i) =>
              h(
                'div',
                { class: `ask-opt${i === 0 ? ' is-rec' : ''}` },
                h('span', { class: 'ask-dot' }),
                h('div', null, h('div', { class: 'ask-label' }, o.label, i === 0 ? h('span', { class: 'ask-rec' }, '推荐') : null), o.description ? h('div', { class: 'ask-desc' }, o.description) : null),
              ),
            ),
          ),
        ),
      ),
    ),
    h('div', { class: 'ding-hint' }, '每题另有「其他」和「暂时定不了」两个选项，问卷工具自动加。'),
  ];
}

// 这个需求的问卷状态（跑问卷工具的命令行，服务端缓存 60 秒）：同一时刻多处要用时只请求一次
const asksLoading = {};
function loadAsks(key) {
  if (!asksLoading[key]) {
    asksLoading[key] = fetch(`/api/asks/${encodeURIComponent(key)}`)
      .then((r) => r.json())
      .then((v) => ((state.asks ||= {})[key] = v))
      .catch(() => null)
      .finally(() => setTimeout(() => delete asksLoading[key], 3000));
  }
  return asksLoading[key];
}

// 问题卡里的问卷：发给谁、填没填、每题结果；点开看这个问题对应的那几题和选项
function askInline(it, d) {
  const wrap = h('div', { class: 'need-asks' });
  const fill = (v) =>
    wrap.replaceChildren(
      ...it.asks.map((ref) => {
        const a = v && v.ok ? v.asks.find((x) => x.id === ref.id) : null;
        const items = a ? a.items || [] : [];
        const mine = ref.qids.length ? items.filter((q) => ref.qids.includes(q.qid)) : items;
        const res = a ? (a.results || []).filter((r) => !ref.qids.length || ref.qids.includes(r.qid)) : [];
        const st = a ? ASK_ST[a.status] || a.status : v ? '问卷工具里没读到' : '读取中…';
        return h(
          'details',
          { class: `need-ask st-${a ? a.status : 'unknown'}`, 'data-ask': String(ref.id) },
          h(
            'summary',
            null,
            h('b', null, `问卷 #${ref.id}`),
            ref.to || (a && a.who) ? h('span', { class: 'need-ask-to' }, `发给 ${ref.to || a.who}`) : null,
            h('span', { class: 'ask-st' }, st),
            a && a.unmerged ? h('span', { class: 'ask-st ask-unmerged', title: '回答已经记进问卷工具，总控还没把结论写进台账' }, '待总控合并') : null,
            res.map((r) => h('span', { class: `ask-res o-${r.outcome}` }, `${r.qid} ${ASK_OUT[r.outcome] || r.outcome}${r.decision ? `（${r.decision}）` : ''}`)),
            mine.length ? h('span', { class: 'need-ask-more' }, ref.qids.length ? `对应 ${ref.qids.join('、')}` : `共 ${mine.length} 题`) : null,
          ),
          mine.length ? askCards(mine) : h('div', { class: 'ding-hint' }, a ? '题目没存在本机，看不到内容。' : ''),
        );
      }),
    );
  fill((state.asks || {})[d.key]);
  loadAsks(d.key).then(fill);
  return wrap;
}

// 经过里写着「问卷 Q9」的，点一下展开上面的问卷、跳到那一题
function openAskCard(e, qid, askId) {
  e.preventDefault();
  const box = e.currentTarget.closest('.need-items > li');
  const dets = box ? [...box.querySelectorAll('.need-ask')] : [];
  const det = (askId && dets.find((x) => x.dataset.ask === String(askId) && x.querySelector(`.ask-card[data-qid="${qid}"]`))) || dets.find((x) => x.querySelector(`.ask-card[data-qid="${qid}"]`));
  if (!det) return;
  det.open = true;
  const card = det.querySelector(`.ask-card[data-qid="${qid}"]`);
  card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  card.classList.remove('is-flash');
  void card.offsetWidth;
  card.classList.add('is-flash');
}

// 一个问题的经过（台账记录的 thread），按时间往下排；最后一行是这条待办现在到哪了
const threadTime = (at) => (dingDate(at) ? dingTime(at) : String(at || '').slice(5) || at);
// about 写「问卷 Q9」「问卷 Q6、Q9」「问卷 #33 Q9」：每题一个标签，写上题目前几个字（题目在本机 asks/，读到了才有），点一下展开那一题
const ABOUT_ASK_RE = /问卷\s*(?:#(\d+)\s*)?((?:Q\d+[\s、，,和]*)+)/;
function aboutChips(about, key, asks) {
  const m = ABOUT_ASK_RE.exec(about || '');
  if (!m) return about ? h('span', { class: 'thread-about' }, about) : null;
  const qids = m[2].match(/Q\d+/g);
  return qids.map((qid) => {
    // 哪份问卷：写了 #编号就用它；没写就找这条记录用的问卷里对应这一题的，再不行用第一份
    const ref = (asks || []).find((r) => (m[1] ? r.id === Number(m[1]) : r.qids.includes(qid))) || (asks || [])[0];
    const askId = m[1] ? Number(m[1]) : ref ? ref.id : null;
    const q = h('span', { class: 'thread-about-q', hidden: true });
    const btn = h('button', { class: 'thread-about is-link', type: 'button', title: '看问卷里这一题', onclick: (ev) => openAskCard(ev, qid, askId) }, `问卷 ${qid}`, q);
    const fill = (v) => {
      const a = v && v.ok ? v.asks.find((x) => x.id === askId) : null;
      const item = a ? (a.items || []).find((x) => x.qid === qid) : null;
      if (!item) return;
      const short = String(item.title || '').replace(/[？?。.，,：:\s]+$/, '');
      q.textContent = short.length > 14 ? `${short.slice(0, 14)}…` : short;
      q.hidden = !short;
      btn.title = `问卷${askId ? ` #${askId}` : ''} ${qid}：${item.title}（点开看选项）`;
    };
    if ((state.asks || {})[key]) fill(state.asks[key]);
    else if (key) loadAsks(key).then(fill);
    return btn;
  });
}
function threadList(list, tail, key, asks) {
  return h(
    'ol',
    { class: 'need-thread' },
    list.map((e) =>
      h(
        'li',
        null,
        h('span', { class: 'thread-at' }, threadTime(e.at)),
        h(
          'span',
          { class: 'thread-body' },
          e.who ? h('span', { class: `thread-who${e.who === '你' ? ' is-you' : e.who === '总控' ? ' is-ctl' : ''}` }, e.who) : null,
          aboutChips(e.about, key, asks),
          h('span', { class: 'thread-what' }, e.what),
        ),
      ),
    ),
    tail ? h('li', { class: 'is-now' }, h('span', { class: 'thread-at' }, '现在'), h('span', { class: 'thread-body' }, h('span', { class: 'thread-what' }, tail))) : null,
  );
}

// 展开后：为什么要做、对应的原题和经过、「没答复前的做法」、可以直接复制发出去的话
function needDetail(n, d) {
  const itemField = n.refField || 'openQuestions';
  const itemLabel = SECTION_LABEL[itemField.split('.')[0]] || '记录';
  const stale = repliesFor(n, d)[0] || null;
  const items = (n.items || []).filter((it) => it.found && it.text);
  const sending = n.message && !n.ask && !(n.answers || []).length;
  const lastSent = sending ? sentFor(n, d).find((r) => r.kind !== 'ask' && !r.dryRun) : null;
  const tail = !sending ? '' : lastSent ? `你 ${shortTime(lastSent.at)} 已发出，等总控记进来` : n.replyTo?.direct ? '待你发：下面这条单聊回复' : n.replyTo ? '待你发：下面这条回复' : '待你发：下面这条';
  if (!n.why && !items.length && !n.message && !n.image) return null;
  const copyBtn = n.message
    ? h(
        'button',
        {
          class: 'copy-btn',
          type: 'button',
          onclick: async (e) => {
            e.preventDefault();
            const btn = e.currentTarget;
            try {
              await navigator.clipboard.writeText(n.message);
              btn.textContent = '已复制';
            } catch {
              const pre = btn.closest('.msg')?.querySelector('pre');
              if (pre) window.getSelection().selectAllChildren(pre);
              btn.textContent = '已选中，按 ⌘C 复制';
            }
            setTimeout(() => (btn.textContent = '复制'), 1800);
          },
        },
        '复制',
      )
    : null;
  return h(
    'div',
    { class: 'need-detail' },
    n.why ? h('p', { class: 'need-why' }, n.why) : null,
    n.image
      ? h(
          'a',
          { class: 'need-shot', href: `/notes/${encodeURIComponent(d.key)}/${n.image.split('/').map(encodeURIComponent).join('/')}`, target: '_blank', rel: 'noreferrer', title: '点开看大图' },
          h('img', { src: `/notes/${encodeURIComponent(d.key)}/${n.image.split('/').map(encodeURIComponent).join('/')}`, alt: '关键截图', loading: 'lazy' }),
        )
      : null,
    items.length
      ? h(
          'ol',
          { class: 'need-items' },
          items.map((it) =>
            h(
              'li',
              null,
              h(
                'div',
                { class: 'need-item-head' },
                h('a', { class: 'mono need-item-id', href: `#/${encodeURIComponent(d.key)}/${tabOf(itemField)}/${encodeURIComponent(it.id)}`, title: `台账里的${itemLabel} ${it.id}，点开看完整记录（和问卷的题号 Q6、Q9 不是一回事）` }, `${itemLabel} ${it.id}`),
                it.status ? statusOrStale(it.status, looseTone(it.status), stale) : null,
              ),
              h('div', { class: 'need-item-text' }, it.text),
              (it.asks || []).length ? askInline(it, d) : null,
              (it.thread || []).length ? threadList(it.thread, it.id === n.ref ? tail : '', d.key, it.asks) : null,
              it.fallback ? h('div', { class: 'need-item-fallback' }, `没答复前：${it.fallback}`) : null,
            ),
          ),
        )
      : null,
    n.message ? h('div', { class: 'msg' }, h('div', { class: 'msg-head' }, h('span', null, '可以直接发的话'), copyBtn), h('pre', null, n.message), n.messageSource ? h('div', { class: 'msg-src' }, `来源：${n.messageSource}`) : null) : null,
  );
}

function briefSource(b) {
  if (b.source === '草稿') return h('span', { class: 'brief-src draft', title: b.author || '' }, `控制台试写的草稿 · ${b.updatedAt}`);
  if (b.stale) return h('span', { class: 'brief-src stale' }, `可能过期：台账在 ${b.updatedAt} 之后又改过`);
  return h('span', { class: 'brief-src' }, `总控写于 ${b.updatedAt}`);
}

// 「等你处理」分三组：要发问卷（问卷链接）、要发出去（通知类文字，发到需求群）、要你确认（选项、审、自己动手）
const NEED_KINDS = [
  ['ask', '要发问卷', '问卷链接发到需求群并 @ 对方，不在群里的才单聊'],
  ['send', '要发出去', '一点就发到需求群（回复单聊的发到单聊），发没发总控自己核对'],
  ['confirm', '要你确认', '要你拍板或自己动手的'],
];
const needKind = (n) => (n.ask ? 'ask' : n.message && !(n.answers || []).length ? 'send' : 'confirm');
// ---------- 群里冲着你来的新回复 ----------
// 控制台每 30 秒读一次各需求群（用 dws，不花 token）：别人 @ 你或引用你、在台账 groupReadAt 之后的消息。
// @ 你的，服务端读到就先替你点「收到」（👌，见 server.mjs ackMentions），卡上标「👌 已点收到」；除此之外不往群里写
// 控制台只提醒，不记台账；点「交给总控」把要说的话复制好、打开总控，总控读群、记进对应问题、更新 groupReadAt 后这里就清掉
// 你在钉钉里引用回过的不算待办，收成一行小字；「不用管」记在控制台本机（group-seen/），不改台账
state.group = { byKey: {}, error: '' };
const groupAll = (d) => state.group.byKey[d.key]?.items || [];
const groupNew = (d) => groupAll(d).filter((it) => !it.repliedAt);
// 你答复过（含发到群、点了快捷答复）、总控还没记进来的待办，收进「你已答复，等总控记进来」，不算数、不进角标
const answered = (n, d) => repliesFor(n, d).length > 0;
// 台账记录的状态由总控写，你答复（或发到群）以后、总控更新之前就过时了：按编号记下最近一次答复，显示时换成「你几点已发出」，原来写的放悬停里
function staleRefsOf(d) {
  const out = new Map();
  for (const n of d.brief ? d.brief.needsYou : []) {
    const last = repliesFor(n, d)[0];
    if (last) for (const id of refsOf(n)) if (!out.has(id)) out.set(id, last);
  }
  return out;
}
const staleNote = (r) => `你 ${shortTime(r.at)} 已${/^已发/.test(r.answer || '') ? '发出' : '答复'}，等总控更新`;
function statusOrStale(text, tone, r) {
  if (!r) return status(text, tone);
  return h('span', { class: 'status ok', title: `台账里还写着「${text}」，总控按你的答复更新后会换掉` }, staleNote(r));
}
const waitingNeeds = (d) => (d.brief ? d.brief.needsYou.filter((n) => !answered(n, d)) : []);
const todoN = (d) => waitingNeeds(d).length + (groupNew(d).length ? 1 : 0) + directOf(d).length;
const msgTime = (t) => String(t || '').slice(5, 16);

function groupHandText(d, g) {
  const live = g.items.filter((it) => !it.repliedAt);
  const done = g.items.length - live.length;
  const lines = live.map((it) => {
    const how = [it.at ? '@我' : '', it.quote?.mine ? '引用我的消息' : '', it.repliedAt ? `我 ${msgTime(it.repliedAt)} 已在群里回过` : ''].filter(Boolean).join('，');
    return `- ${it.who} ${msgTime(it.time)}（${how}）：${it.text.replace(/\s+/g, ' ').slice(0, 80)}`;
  });
  return [
    `需求群里有 ${live.length} 条冲着我来的新回复${g.readAt ? `（${msgTime(g.readAt)} 之后）` : ''}，请按 dingtalk-send.md「Replies addressed to you」读一次并处理（下面的时间按钉钉命令行）：`,
    ...lines,
    done ? `另有 ${done} 条我已在群里引用回过，一并记进经过。` : '',
    '跟已有问题相关的记进那个问题的经过；要我回的加待办，写好 replyTo 和回复草稿；最后更新 groupReadAt，按规则提交推送。不要在群里回复。',
  ]
    .filter(Boolean)
    .join('\n');
}

function groupBlock(d, compact) {
  const g = state.group.byKey[d.key];
  const live = groupNew(d);
  if (!g || !live.length) return null;
  const done = g.items.length - live.length;
  // 「不用管」：记到页面上最后一条（含你回过的），之后来的照样提醒
  const upTo = g.items.map((it) => it.time).sort().pop();
  const skip = h(
    'button',
    {
      type: 'button',
      class: 'reply-quick choice',
      title: '这几条不用处理：从卡上清掉，不改台账；之后群里再有人 @ 你照样提醒',
      onclick: async (e) => {
        e.preventDefault();
        const b = e.currentTarget;
        b.disabled = true;
        try {
          const res = await fetch(`/api/group-replies/${encodeURIComponent(d.key)}/dismiss`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ upTo }) });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
          g.items = g.items.filter((it) => it.time > upTo);
          if (state.list) updateBadge(state.list);
          refresh();
        } catch (err) {
          b.disabled = false;
          showNotice('group-skip', 'warn', h('span', null, `没清掉：${err.message}`), 10000);
        }
      },
    },
    '不用管',
  );
  const href = claudeHref(d.threads?.control?.sessionId);
  const btn = href
    ? h(
        'button',
        {
          type: 'button',
          class: 'reply-quick',
          title: '把这几条和要总控做的事复制好，打开总控；到总控按 ⌘V，再回车',
          onclick: async (e) => {
            e.preventDefault();
            try {
              await navigator.clipboard.writeText(groupHandText(d, g));
            } catch {
              e.currentTarget.textContent = '没复制上，再点一次';
              return;
            }
            location.href = href;
            e.currentTarget.textContent = '已复制，到总控按 ⌘V';
          },
        },
        '交给总控',
      )
    : h('span', { class: 'group-new-sub' }, '这个需求还没有总控会话');
  return h(
    'div',
    { class: `group-new${compact ? ' compact' : ''}` },
    h('div', { class: 'group-new-head' }, h('span', { class: 'group-new-dot', 'aria-hidden': 'true' }), h('b', null, `群里有 ${live.length} 条新回复`), h('span', { class: 'group-new-sub' }, g.readAt ? `${dingTime(g.readAt)} 之后的，总控还没读` : '总控还没记过读到哪，从第一次发到群算起'),
      g.error && g.staleAt ? h('span', { class: 'group-new-sub group-new-stale', title: `读群没成功：${g.error}` }, `这次读群没成功，先显示 ${shortTime(new Date(g.staleAt))} 读到的`) : null, h('span', { class: 'group-new-btns' }, skip, btn)),
    h(
      'ul',
      { class: 'group-new-list' },
      live.map((it, i) =>
        h(
          'li',
          null,
          h(
            'div',
            { class: 'group-msg-meta' },
            h('b', null, it.who),
            h('span', { title: `钉钉时间 ${msgTime(it.time)}` }, dingTime(it.time)),
            it.at || it.quote?.mine ? h('span', { class: 'group-msg-tag' }, [it.at ? '@你' : '', it.quote?.mine ? '引用你' : ''].filter(Boolean).join(' · ')) : null,
            it.acked ? h('span', { class: 'group-msg-tag', title: '已在这条消息上点了「收到」（钉钉的 Received，👌），对方能看到你收到了；回复还要等总控起草、你发' }, '👌 已点收到') : null,
          ),
          // 连着几条引用同一条消息时，只在第一条下面写引用了什么
          it.quote && !(i && live[i - 1].quote?.text === it.quote.text) ? h('div', { class: 'group-msg-quote', title: it.quote.text }, `${it.quote.mine ? '你' : it.quote.who}：${it.quote.text}`) : null,
          h('div', { class: 'group-msg-text', title: compact ? it.text : null }, it.text.replace(new RegExp(`^@\\S+\\s*`), '')),
        ),
      ),
    ),
    done ? h('div', { class: 'group-new-done' }, `另有你已引用回过的 ${done} 条，不算待办`) : null,
  );
}

// ---------- 需求群里的人单聊你 ----------
// 服务端实时收全部单聊，只留「进行中需求群」里的人发的，先按单号分成几件事，再按脚本规则判断各是哪个需求
// （消息里的单号 → 单号在哪个需求的台账里 → 没写单号的看对方是不是只在一个需求群 → 标题里的词），记在服务端本机 direct/（不进台账）。
// 判断出来的显示在那个需求的卡上（和群回复一个样式），可以改选；判断不了的在首页最上面「单聊」栏里让你选；
// 写了别的单号、和进行中需求都对不上的，在它下面「不属于进行中的需求」栏，不往需求卡上放。
// 单聊不自动点「收到」。「交给总控」复制要说的话、打开总控，总控读单聊、起草回复（replyTo 带 direct），你在控制台「发到单聊」；
// 总控在台账 directReadAt 里记过读到哪，或你点了「不用管」，就从卡上清掉
state.direct = { chats: [], handed: [] };
// 点完以后：收起这一块里开着的折叠区（按钮自己就在「改选」里，开着页面不重画）再重读；别处还开着折叠区、没重画的，按钮上写明已经办了
function directDone(b, label) {
  b.textContent = label;
  for (const x of b.closest('.chat-row, .direct-new')?.querySelectorAll('details[open]') || []) x.open = false;
  loadDirect();
}
const msgIds = (c) => c.messages.map((m) => m.id);
const directOf = (d) => state.direct.chats.filter((c) => c.key === d.key && c.messages.length);
const directUnsure = () => state.direct.chats.filter((c) => !c.key && !c.others.length);
const directOther = () => state.direct.chats.filter((c) => !c.key && c.others.length);
const directHandedOf = (d) => state.direct.handed.filter((x) => x.key === d.key);
async function directApi(c, action, body) {
  const res = await fetch(`/api/direct/${encodeURIComponent(c.id)}/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
}
const directWhy = (c) => (c.picked ? `你选的 ${c.key}${c.guess.key && c.guess.key !== c.key ? `（控制台原来判断是 ${c.guess.key}）` : ''}` : `判断为 ${c.key}，依据：${c.guess.basis}`);
function directHandText(d, c) {
  const lines = c.messages.map((m) => {
    const q = m.quote ? `（引用${m.quote.mine ? '我' : m.quote.who || '对方'}的「${m.quote.text.replace(/\s+/g, ' ').slice(0, 30)}」）` : '';
    return `- ${c.sender} ${msgTime(m.time)}${q}：${m.text.replace(/\s+/g, ' ').slice(0, 120)}`;
  });
  return [
    `钉钉单聊里 ${c.sender} 找我，${c.messages.length} 条新消息（${c.picked ? `我选的 ${d.key}` : `控制台判断是 ${d.key}，依据：${c.guess.basis}`}），请按 dingtalk-send.md「Direct messages」读一次，只处理下面这几条说的事；对方同一段时间里说的别的事，控制台另外放了，不用管（下面的时间按钉钉命令行）：`,
    ...lines,
    '跟已有问题相关的记进那个问题的经过（来源写「钉钉单聊」）；要我回的加待办，写好 replyTo（带 "direct": true）和回复草稿；最后更新 directReadAt，按规则提交推送。不是这个需求的，告诉我是哪个。不要自己在单聊里回复。',
  ].join('\n');
}
function directSkipBtn(c, body, label, title, cls = 'reply-quick choice') {
  return h(
    'button',
    {
      type: 'button',
      class: cls,
      title,
      onclick: async (e) => {
        e.preventDefault();
        const b = e.currentTarget;
        b.disabled = true;
        try {
          await directApi(c, 'dismiss', body);
          directDone(b, '已清掉');
        } catch (err) {
          b.disabled = false;
          showNotice('direct-skip', 'warn', h('span', null, `没清掉：${err.message}`), 10000);
        }
      },
    },
    label,
  );
}
// 选需求（首页「单聊」栏）和改选（需求卡上）：都只改控制台本机的记录
function directPickBtns(c, cls) {
  return c.options
    .filter((o) => o.key !== c.key)
    .map((o) =>
      h(
        'button',
        {
          type: 'button',
          class: `reply-quick choice ${cls || ''}`,
          title: o.name,
          onclick: async (e) => {
            e.preventDefault();
            const b = e.currentTarget;
            b.disabled = true;
            try {
              await directApi(c, 'pick', { key: o.key, msgs: msgIds(c) });
              directDone(b, `已归到 ${o.key}`);
            } catch (err) {
              b.disabled = false;
              showNotice('direct-pick', 'warn', h('span', null, `没选上：${err.message}`), 10000);
            }
          },
        },
        `${o.key} ${shortName(o.name)}`.trim(),
      ),
    );
}
// 钉钉的分享卡片会把同一个链接带好几遍（「[分享] Jira 链接 链接 url: 链接」）：只留第一个。
// keys 里的单号已经在行首显示了，它的 Jira 链接连同「[分享] Jira」一起去掉
function tidyChat(text, keys = []) {
  const seen = new Set();
  let t = String(text || '').replace(/https?:\/\/[^\s]+/g, (u) => {
    const k = (/\/browse\/([A-Za-z][A-Za-z0-9]*-\d+)\/?$/.exec(u) || [])[1];
    if (seen.has(u) || (k && keys.includes(k.toUpperCase()))) return '';
    seen.add(u);
    return u;
  });
  t = t.replace(/\s*\burl:\s*(?=\n|$)/g, '').replace(/[ \t]{2,}/g, ' ').trim();
  return keys.length ? t.replace(/^\[分享\]\s*(Jira)?\s*(?=\n|$)/, '').trim() : t;
}
function directMsgs(c, compact) {
  return h(
    'ul',
    { class: 'group-new-list' },
    c.messages.map((m) =>
      h(
        'li',
        null,
        h('div', { class: 'group-msg-meta' }, h('b', null, c.sender), h('span', { title: `钉钉时间 ${msgTime(m.time)}` }, dingTime(m.time)), h('span', { class: 'group-msg-tag' }, '单聊')),
        m.quote ? h('div', { class: 'group-msg-quote', title: m.quote.text }, `${m.quote.mine ? '你' : m.quote.who || '对方'}：${m.quote.text}`) : null,
        h('div', { class: 'group-msg-text', title: compact ? m.text : null }, tidyChat(m.text)),
      ),
    ),
  );
}
function directChat(c, d, compact) {
  const msgs = msgIds(c);
  const skip = directSkipBtn(c, { msgs }, '不用管', '这几条单聊不用处理：从卡上清掉，不改台账；之后对方再单聊你照样提醒');
  const href = claudeHref(d.threads?.control?.sessionId);
  const hand = href
    ? h(
        'button',
        {
          type: 'button',
          class: 'reply-quick',
          title: '把这几条和要总控做的事复制好，打开总控；到总控按 ⌘V，再回车',
          onclick: async (e) => {
            e.preventDefault();
            const b = e.currentTarget;
            try {
              await navigator.clipboard.writeText(directHandText(d, c));
            } catch {
              b.textContent = '没复制上，再点一次';
              return;
            }
            // 先记下「交给总控了」，再打开总控（跳转要趁这次点击）；记不上也照样打开
            directApi(c, 'hand', { key: d.key, msgs })
              .then(loadDirect)
              .catch((err) => showNotice('direct-hand', 'warn', h('span', null, `已复制，但没记下交给总控：${err.message}`), 10000));
            location.href = href;
            b.textContent = '已复制，到总控按 ⌘V';
          },
        },
        '交给总控',
      )
    : h('span', { class: 'group-new-sub' }, '这个需求还没有总控会话');
  const others = c.options.filter((o) => o.key !== c.key);
  const move = others.length ? h('details', { class: 'direct-move' }, h('summary', { title: '不是这个需求就改一下' }, '改选'), h('div', { class: 'direct-pick' }, directPickBtns(c))) : null;
  return h(
    'div',
    { class: `group-new direct-new${compact ? ' compact' : ''}` },
    h(
      'div',
      { class: 'group-new-head' },
      h('span', { class: 'group-new-dot', 'aria-hidden': 'true' }),
      h('b', null, `${c.sender} 单聊你 ${c.messages.length} 条`),
      h('span', { class: 'group-new-btns' }, skip, hand),
    ),
    h('div', { class: 'direct-basis' }, h('span', { class: 'direct-why', title: directWhy(c) }, directWhy(c)), move),
    directMsgs(c, compact),
  );
}
function directBlock(d, compact) {
  const chats = directOf(d);
  const handed = directHandedOf(d);
  if (!chats.length && !handed.length) return null;
  return h(
    'div',
    { class: 'direct-wrap' },
    chats.map((c) => directChat(c, d, compact)),
    handed.map((x) =>
      h(
        'div',
        { class: 'direct-handed' },
        h('span', null, `${x.sender} 的 ${x.count} 条单聊 ${shortTime(x.at)} 已交给总控，等总控记进来`),
        directSkipBtn({ id: x.chat }, { handed: x.id }, '不用管', '总控已经处理过、只是台账没记 directReadAt：把这一行清掉'),
      ),
    ),
  );
}
// 首页最上面的两栏单聊：判断不了是哪个需求的（点一个需求），和不属于进行中需求的。
// 样子和「test 构建」那一栏一样：一行一件事，左边是谁 / 哪个单号，中间是说了什么，右边是时间和按钮
function chatPanel(title, sub, rows) {
  return h('section', { class: 'chats' }, h('div', { class: 'builds-head' }, h('h2', null, title), h('span', { class: 'builds-sub' }, sub)), rows);
}
function chatRow(c, lead, keys, pick) {
  const said = c.messages.map((m) => ({ m, text: tidyChat(m.text, keys).replace(/\*\*/g, '').replace(/\s*\n\s*/g, '\n') })).filter((x) => x.text || x.m.quote);
  const times = c.messages.map((m) => `${dingTime(m.time)}（钉钉 ${msgTime(m.time)}）`).join('\n');
  return h(
    'li',
    { class: 'chat-row' },
    h('div', { class: 'chat-lead' }, lead),
    h(
      'div',
      { class: 'chat-said' },
      said.length
        ? said.map(({ m, text }) =>
            h('p', { title: text.length > 120 ? text : null }, m.quote ? h('span', { class: 'chat-quote', title: m.quote.text }, `回「${m.quote.text.replace(/\s+/g, ' ').slice(0, 24)}」`) : null, text),
          )
        : h('p', { class: 'chat-none' }, '只发了链接，没说别的'),
      pick.below || null,
    ),
    h(
      'div',
      { class: 'chat-side' },
      h('time', { title: times }, dingTime(c.messages[0].time)),
      pick.menu || null,
      directSkipBtn(c, { msgs: msgIds(c) }, '不用管', '这件事不用在控制台处理：清掉，之后对方再单聊你照样提醒', 'chat-act'),
    ),
  );
}
// 判断不了是哪个需求的：列出可能的几个需求让你点一个
function directUnsureBlock() {
  const list = directUnsure();
  if (!list.length) return null;
  return chatPanel(
    '单聊',
    `${list.length} 件看不出是哪个需求，点一个就到那个需求的卡上`,
    h(
      'ul',
      { class: 'chat-list' },
      list.map((c) => chatRow(c, h('b', null, c.sender), [], { below: h('div', { class: 'chat-pick' }, h('span', null, c.guess.basis), directPickBtns(c)) })),
    ),
  );
}
// 写了别的单号、和进行中需求都对不上的：按人分开，一个单号一行
function directOtherBlock() {
  const list = directOther();
  if (!list.length) return null;
  const people = new Map();
  for (const c of list) people.set(c.id, [...(people.get(c.id) || []), c]);
  const keyOf = (o) => (o.url ? h('a', { class: 'mono', href: o.url, target: '_blank', rel: 'noopener', title: '打开 Jira' }, o.key) : h('span', { class: 'mono' }, o.key));
  const menuOf = (c) => h('details', { class: 'pop-menu chat-menu' }, h('summary', { class: 'chat-act', title: '其实是某个进行中需求的事，就选那个需求' }, '归到需求'), h('div', { class: 'chat-menu-list' }, directPickBtns(c)));
  return chatPanel(
    '不属于进行中的需求',
    '单聊里写的单号，和进行中的需求都对不上',
    [...people.values()].map((mine) => [
      h(
        'div',
        { class: 'chat-who' },
        h('b', null, mine[0].sender),
        h('span', null, `${mine.length} 件`),
        mine.length > 1 ? directSkipBtn(mine[0], { msgs: mine.flatMap(msgIds) }, '全部不用管', `${mine[0].sender} 的这 ${mine.length} 件都清掉，之后对方再单聊你照样提醒`, 'chat-act') : null,
      ),
      // 最早说的排最前，和钉钉里的顺序一样
      h('ul', { class: 'chat-list' }, [...mine].reverse().map((c) => chatRow(c, c.others.map(keyOf), c.others.map((o) => o.key), { menu: menuOf(c) }))),
    ]),
  );
}

// 「你已答复，等总控记进来」那一栏的「让总控记进来」：总控是被动的，没人发消息它不会去读发送记录和答复记录。
// 这段话只是指路，总控按 MPD 规则自己去读 replies/、sent/ 核对；时间按控制台
function recordHandText(d, done) {
  const lines = done.map((n) => {
    const r = repliesFor(n, d)[0];
    const ids = refsOf(n);
    const what = String(r.answer || '').replace(/\s+/g, ' ');
    return `- 「${n.do}」${ids.length ? `（${ids.join('、')}）` : ''}：我 ${shortTime(r.at)} ${what.length > 80 ? `${what.slice(0, 80)}…` : what}`;
  });
  return [
    `控制台里 ${d.key} 有 ${done.length} 件等我的事，我已经答复或发出去了，台账还没记。请按 MPD 规则读 mpd-desk 的答复记录（replies/${d.key}.json）和发送记录（sent/${d.key}.json），一件件记进来（下面时间按控制台）：`,
    ...lines,
    '每件：更新对应记录的状态，在经过里记一条（跟问卷有关的写 about，对不上问卷的写「问卷外」），再从等我的事里关掉；按规则提交推送。不要在群里发消息。',
  ].join('\n');
}
function recordHandBtn(d, done) {
  const href = claudeHref(d.threads?.control?.sessionId);
  if (!href) return null;
  return h(
    'button',
    {
      type: 'button',
      class: 'reply-quick need-done-hand',
      title: '把这几件和要总控做的事复制好，打开总控；到总控按 ⌘V，再回车',
      onclick: async (e) => {
        // 按钮在 summary 里：不让这一下顺带展开或收起
        e.preventDefault();
        e.stopPropagation();
        const btn = e.currentTarget;
        try {
          await navigator.clipboard.writeText(recordHandText(d, done));
        } catch {
          btn.textContent = '没复制上，再点一次';
          return;
        }
        location.href = href;
        btn.textContent = '已复制，到总控按 ⌘V';
      },
    },
    '让总控记进来',
  );
}

function needList(needs, d, cls) {
  const live = needs.filter((n) => !answered(n, d));
  const done = needs.filter((n) => answered(n, d));
  return h(
    'ul',
    { class: cls },
    NEED_KINDS.map(([k, label, tip]) => {
      const list = live.filter((n) => needKind(n) === k);
      return list.length ? [h('li', { class: `need-group-head kind-${k}`, title: tip }, label, h('span', { class: 'count' }, list.length)), list.map((n) => needRow(n, d))] : [];
    }),
    done.length
      ? h(
          'li',
          { class: 'need-done-group' },
          h(
            'details',
            null,
            h('summary', { title: '你已经答复或发出去了，等总控读到后从台账里关掉；还要补充可以点开再回' }, h('span', { class: 'need-done-label' }, '你已答复，等总控记进来'), h('span', { class: 'count' }, done.length), recordHandBtn(d, done)),
            h('ul', { class: cls }, done.map((n) => needRow(n, d))),
          ),
        )
      : null,
  );
}

// 已发出的问卷：从问卷工具只读，只列编号、发给谁、填没填、几题；需求没登记就不显示
const ASK_ST = { open: '还没填', answered: '已填', expired: '已过期', revoked: '已撤回' };
const ASK_OUT = { resolved: '已定', skipped: '暂时定不了', ignored: '已在别处定了', proposed: '待负责人批准' };
function asksBlock(d) {
  const wrap = h('div', { class: 'brief-asks', hidden: true });
  const fill = (v) => {
    wrap.hidden = !(v && v.ok && v.asks.length);
    if (wrap.hidden) return;
    const list = v.asks.slice().sort((a, b) => b.id - a.id);
    wrap.replaceChildren(
      h('h3', null, '问卷', h('span', { class: 'count' }, list.length)),
      h(
        'ul',
        { class: 'ask-list' },
        list.map((a) =>
          h(
            'li',
            { class: `ask-item st-${a.status}` },
            h(
              'div',
              { class: 'ask-row' },
              h('span', { class: 'mono' }, `#${a.id}`),
              h('span', null, a.who),
              h('span', { class: 'ask-st' }, ASK_ST[a.status] || a.status),
              a.unmerged ? h('span', { class: 'ask-st ask-unmerged', title: '回答已经记进问卷工具，总控还没把结论写进台账' }, '待总控合并') : null,
              a.qids.length ? h('span', { class: 'ask-n' }, `${a.qids.length} 题`) : null,
            ),
            (a.results || []).length
              ? h(
                  'div',
                  { class: 'ask-results' },
                  a.results.map((r) => h('span', { class: `ask-res o-${r.outcome}` }, `${r.qid} ${ASK_OUT[r.outcome] || r.outcome}${r.decision ? `（${r.decision}）` : ''}`)),
                )
              : null,
          ),
        ),
      ),
    );
  };
  fill((state.asks || {})[d.key]);
  loadAsks(d.key).then((v) => v && fill(v));
  return wrap;
}

function briefCard(d) {
  const b = d.brief;
  if (!b) {
    return h('section', { class: 'brief is-missing' }, h('div', { class: 'brief-head' }, h('h2', null, '简报')), h('p', { class: 'empty' }, '总控还没写简报，下面直接显示完整台账。'));
  }
  const row = (labelText, text, cls) => h('div', { class: `brief-row ${cls || ''}` }, h('span', { class: 'brief-label' }, labelText), h('span', { class: 'brief-text' }, text || '—'));
  const noBlock = !b.blocked || /^无/.test(b.blocked.trim());
  const open = b.needsYou;
  return h(
    'section',
    { class: 'brief' },
    h('div', { class: 'brief-head' }, h('h2', null, '简报'), briefSource(b)),
    h('div', { class: 'brief-rows' }, row('现状', b.now), row('卡在哪', noBlock ? '没有卡点' : b.blocked, noBlock ? '' : 'hot'), row('下一步', b.next)),
    h(
      'div',
      { class: 'brief-needs' },
      h('h3', null, '等你处理', h('span', { class: 'count' }, todoN(d))),
      groupBlock(d, false),
      directBlock(d, false),
      todoN(d) ? null : h('p', { class: 'empty' }, '没有等你的事'),
      open.length ? needList(open, d, 'needs') : null,
    ),
    asksBlock(d),
    repliesBlock(d),
  );
}

// ---------- 在办的、刚办完：你答完以后，待办清掉了，首页上照样看得到它在干嘛、干完没有 ----------
// 简报每次改动都会写 updatedAt（总控按 git 时间写）；你点开过这个需求时记下当时的值，之后变了、又没有待办、没人在忙，就是「刚办完」
const briefStamp = (d) => (d.brief && (d.brief.updatedAt || '')) || '';
const seenMap = () => store.get('seen', {});
function markSeen(key, stamp) {
  if (!key || !stamp) return;
  const m = seenMap();
  if (m[key] === stamp) return;
  m[key] = stamp;
  store.set('seen', m);
}
// 第一次见到的需求先记下当前的值，免得一打开控制台所有需求都算刚办完
function seenBaseline(list) {
  const m = seenMap();
  let changed = false;
  for (const d of list || []) {
    const st = briefStamp(d);
    if (st && !(d.key in m)) {
      m[d.key] = st;
      changed = true;
    }
  }
  if (changed) store.set('seen', m);
}
const threadIds = (d) => [d.threads?.control?.sessionId, ...(d.threads?.execution || []).map((t) => t.sessionId)].filter(Boolean);
const isBusy = (d) => threadIds(d).some((id) => liveOf(d, id) === 'busy');
function doingOf(d) {
  if (isBusy(d)) return 'busy';
  const st = briefStamp(d);
  const seen = seenMap()[d.key];
  return st && seen && st > seen ? 'done' : '';
}

function doingCard(d, kind) {
  const b = d.brief || {};
  return h(
    'article',
    { class: `card doing-card ${kind}` },
    h(
      'a',
      { class: 'todo-head', href: `#/${encodeURIComponent(d.key)}`, title: '看这个需求的简报和完整台账（看过就收起）' },
      h(
        'div',
        { class: 'card-top' },
        h('span', { class: 'key' }, d.key),
        priPill(d.priority),
        h('span', { class: `doing-tag ${kind}` }, kind === 'busy' ? '在忙' : '刚办完'),
        b.updatedAt ? h('span', { class: 'time', title: `简报 ${b.updatedAt} 更新` }, gateAgo(b.updatedAt) || b.updatedAt) : null,
      ),
      h('div', { class: 'card-title', title: d.name }, cleanName(d.name) || d.key),
      b.now ? h('div', { class: 'doing-row' }, h('span', { class: 'doing-k' }, '现状'), h('span', null, b.now)) : null,
      b.next ? h('div', { class: 'doing-row' }, h('span', { class: 'doing-k' }, '下一步'), h('span', null, b.next)) : null,
    ),
    h(
      'div',
      { class: 'todo-foot' },
      kind === 'busy' ? liveLine(d) : h('button', { type: 'button', class: 'link-btn', title: '不用点进去看，直接收起', onclick: () => (markSeen(d.key, briefStamp(d)), renderInbox()) }, '知道了'),
      claudeHref(d.threads?.control?.sessionId) ? openClaude(d.threads.control.sessionId, '去总控', liveOf(d, d.threads.control.sessionId), '总控') : null,
    ),
  );
}

// 首页卡片上的问卷（从问卷工具实时读）：还没填的写等谁填；已填、还没合进规则的（待合并）给「让总控处理」。
// 已合进规则、过期、撤回的不显示，详情页「问卷」一栏照样全列。用户 2026-12-09 问「问卷怎么消失了」后加的
function askHandText(d, a) {
  const tool = state.asks?.[d.key]?.tool || {};
  return [
    `${d.key} 的问卷 #${a.id}（${a.who}）已经填了，${tool.name || '问卷工具'} 里还显示待合并。`,
    `请按 MPD 规则读回答（list_asks），把结论记进台账对应的问题；还没合并进规则的，${tool.mergeCommand ? `按 ${tool.mergeCommand} 合并` : '也一并合并'}。按规则提交推送。不要在群里发消息。`,
  ].join('\n');
}
function todoAsks(d) {
  const wrap = h('div', { class: 'todo-asks', hidden: true });
  const href = claudeHref(d.threads?.control?.sessionId);
  const row = (a) => {
    const filled = a.status === 'answered';
    const btn =
      filled && href
        ? h(
            'button',
            {
              type: 'button',
              class: 'reply-quick',
              title: '把要总控做的事复制好，打开总控；到总控按 ⌘V，再回车',
              onclick: async (e) => {
                const b = e.currentTarget;
                try {
                  await navigator.clipboard.writeText(askHandText(d, a));
                } catch {
                  b.textContent = '没复制上，再点一次';
                  return;
                }
                location.href = href;
                b.textContent = '已复制，到总控按 ⌘V';
              },
            },
            '让总控处理',
          )
        : null;
    return h(
      'div',
      { class: `todo-ask${filled ? ' is-filled' : ''}` },
      h('span', { class: 'todo-ask-k' }, `问卷 #${a.id}`),
      h('span', { class: 'todo-ask-st', title: filled ? '回答已经在问卷工具里，总控还没合进规则、写进台账' : null }, filled ? `${a.who}已填，待总控合并` : `等${a.who}填`),
      a.qids.length ? h('span', { class: 'ask-n' }, `${a.qids.length} 题`) : null,
      btn,
    );
  };
  const fill = (v) => {
    const list = v && v.ok ? v.asks.filter((a) => a.status === 'open' || (a.status === 'answered' && a.unmerged)).sort((x, y) => y.id - x.id) : [];
    wrap.hidden = !list.length;
    wrap.replaceChildren(...list.map(row));
  };
  fill((state.asks || {})[d.key]);
  loadAsks(d.key).then((v) => v && fill(v));
  return wrap;
}

// 首页：和看板一样按阶段分列，每张卡片只列这个需求等你做的事（已上线不在这里）
const INBOX_STAGES = ['开发中', '待测试', '测试中', '待上线', '已上线'];

function todoCard(d, needs) {
  return h(
    'article',
    { class: 'card todo-card' },
    h(
      'a',
      { class: 'todo-head', href: `#/${encodeURIComponent(d.key)}`, title: '看这个需求的简报和完整台账' },
      h('div', { class: 'card-top' }, h('span', { class: 'key' }, d.key), priPill(d.priority), h('span', { class: 'time' }, `${todoN(d)} 件`)),
      h('div', { class: 'card-title', title: d.name }, cleanName(d.name) || d.key),
      d.brief?.now ? h('div', { class: 'todo-now', title: d.brief.now }, d.brief.now) : null,
    ),
    groupBlock(d, true),
    directBlock(d, true),
    needs.length ? needList(needs, d, 'needs compact') : null,
    todoAsks(d),
    claudeHref(d.threads?.control?.sessionId)
      ? h('div', { class: 'todo-foot' }, liveLine(d), openClaude(d.threads.control.sessionId, '去总控', liveOf(d, d.threads.control.sessionId), '总控'))
      : null,
  );
}

function renderInbox() {
  const loading = !state.list;
  const active = loading ? [] : state.list.filter((d) => INBOX_STAGES.includes(d.stage) && matches(d, state.filter));
  const open = (d) => (d.brief ? d.brief.needsYou : []);
  const total = active.reduce((s, d) => s + todoN(d), 0);
  const withNeeds = active.filter((d) => todoN(d)).length;
  const anyDraft = active.some((d) => d.brief && d.brief.source === '草稿');
  const chip = (d) => h('a', { class: 'mini-chip', href: `#/${encodeURIComponent(d.key)}`, title: d.name }, d.key);

  const doingAll = loading ? [] : active.filter((d) => d.stage !== '已上线' && d.brief && !todoN(d)).map(doingOf);
  const nBusy = doingAll.filter((k) => k === 'busy').length;
  const nDone = doingAll.filter((k) => k === 'done').length;
  const doingText = [nBusy ? `${nBusy} 个在忙` : '', nDone ? `${nDone} 个刚办完` : ''].filter(Boolean).join('，');
  const unsure = loading ? 0 : directUnsure().length;
  const other = loading ? 0 : directOther().length;
  const head = h(
    'div',
    { class: 'page-head' },
    h('div', null, h('h1', null, '等你处理'), h('p', null, loading ? '读取台账中…' : `${total ? `${total} 件事，来自 ${withNeeds} 个需求` : unsure || other ? '需求卡上没有等你的事' : '现在没有等你的事'}${unsure ? `；单聊里 ${unsure} 件事等你选需求` : ''}${other ? `；另有 ${other} 件单聊不属于进行中的需求` : ''}${doingText ? `；另有 ${doingText}` : ''}`)),
  );
  const stages = INBOX_STAGES.filter((stage) => stage !== '已上线' || active.some((d) => d.stage === stage && todoN(d)));
  const filled = (stage) => loading || active.some((d) => d.stage === stage && (todoN(d) || (stage !== '已上线' && d.brief && doingOf(d))));
  const board = h(
    'div',
    { class: 'board', style: boardCols(stages.map(filled)) },
    stages.map((stage) => {
      const inStage = active.filter((d) => d.stage === stage).sort(sortDemands);
      const busy = inStage.filter((d) => todoN(d));
      const released = stage === '已上线';
      const quietAll = inStage.filter((d) => d.brief && !todoN(d));
      // 没有待办的里面，在忙的、刚办完的单独成卡，其余照旧列在「不用你管」
      const doing = released ? [] : quietAll.map((d) => [d, doingOf(d)]).filter(([, k]) => k).sort((a, b) => (a[1] === b[1] ? 0 : a[1] === 'busy' ? -1 : 1));
      const quiet = quietAll.filter((d) => !doing.some(([x]) => x === d));
      const noBrief = inStage.filter((d) => !d.brief && !todoN(d));
      const count = busy.reduce((s, d) => s + todoN(d), 0);
      return h(
        'section',
        { class: `col tone-${STAGE_TONE[stage]}` },
        h('header', { class: 'col-head' }, h('span', { class: 'dot' }), h('h2', null, stage), h('span', { class: 'count', title: '等你处理的事' }, loading ? '·' : count)),
        h(
          'div',
          { class: 'cards' },
          loading ? [h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })] : busy.length ? busy.map((d) => todoCard(d, open(d))) : h('div', { class: 'col-empty' }, '没有等你的事'),
          !loading && doing.length ? h('div', { class: 'doing-list' }, h('div', { class: 'doing-head' }, '在办的'), doing.map(([d, k]) => doingCard(d, k))) : null,
          !released && quiet.length ? h('div', { class: 'col-foot' }, h('span', null, '不用你管：'), quiet.map(chip)) : null,
          !released && noBrief.length ? h('div', { class: 'col-foot' }, h('span', null, '还没有简报：'), noBrief.map(chip)) : null,
        ),
      );
    }),
  );
  // replaceChildren 会把 null 当成文字「null」显示出来，所以先滤掉
  app.replaceChildren(
    ...[
      head,
      buildStrip(),
      loading ? null : directUnsureBlock(),
      loading ? null : directOtherBlock(),
      anyDraft ? h('div', { class: 'notice soft' }, icon('alert'), h('div', null, '这些简报是控制台试写的草稿，不是总控写的。规则定下来以后，由各需求的总控自己维护。')) : null,
      board,
      h('p', { class: 'inbox-tip' }, '已上线的需求只在还有事等你时出现在这里；全部需求去', h('a', { href: '#/board' }, '看板'), '看。'),
    ].filter(Boolean),
  );
}

// ---------- 详情页 ----------
function stat(labelText, value, total, tone) {
  return h('div', { class: `stat ${tone || ''}` }, h('div', { class: 'stat-label' }, labelText), h('div', { class: 'stat-value' }, String(value), total != null ? h('span', { class: 'stat-total' }, ` / ${total}`) : null));
}
const linkBtn = (url, text, title) => h('a', { class: 'link-btn', href: url, target: '_blank', rel: 'noreferrer', title: title || url }, text, icon('external'));

// key 可以是带点的路径（preMergeReview.records），按第一段分标签页
function tabOf(key) {
  const top = String(key).split('.')[0];
  for (const t of TABS) if (t.keys.includes(top)) return t.id;
  return 'other';
}

function goBack(e) {
  e.preventDefault();
  if (state.lastList != null) location.hash = state.lastList;
  else location.hash = '#/';
}

function renderDetail(key, tab, ref) {
  const crumbs = h('nav', { class: 'crumbs' }, h('a', { href: '#/', onclick: goBack }, icon('back'), state.lastList === '#/board' ? '看板' : '等你处理'), h('span', { class: 'sep' }, '/'), h('span', { class: 'mono' }, key));
  if (!state.detail || state.detail.key !== key) {
    app.replaceChildren(h('div', { class: 'detail' }, crumbs, state.error ? h('p', { class: 'empty' }, state.error) : h('div', { class: 'skeleton', style: 'height:180px' })));
    return;
  }
  const { summary: d, ledger } = state.detail.data;
  state.staleRefs = staleRefsOf(d);
  markSeen(key, briefStamp(d)); // 点开看过：首页的「刚办完」收起
  const ctx = { summary: d, ledger };
  const sub = subtaskCount(d);
  const threadsDone = d.threads.execution.filter((t) => t.done).length;
  // 完整台账默认收起；没有简报、或者地址里指定了标签页时直接展开
  const fullOpen = !d.brief || Boolean(tab) || state.fullOpen.has(key);

  const links = [
    d.link ? linkBtn(d.link, 'Jira 主单') : null,
    d.demoLink ? linkBtn(d.demoLink, '产品 demo') : null,
    // 台账里记的本机地址（各需求以前自己开的端口）。有了控制台的审查台就不再显示：同样的材料都在审查台里，
    // 从旧地址进去标的东西不会存进标记文件。旧地址在完整台账里照样能看到
    ...(state.detail.data.review?.pages ? [] : d.localLinks.map((l) => linkBtn(l.url, LINK_LABEL[l.field] || l.field, `${l.url}（台账 ${l.field}）`))),
  ].filter(Boolean);

  const hero = h(
    'section',
    { class: 'hero' },
    h('div', { class: 'hero-top' }, stagePill(d.stage), priPill(d.priority), h('span', { class: 'key' }, d.key), h('span', { class: 'time', title: fmt(d.source.mtime) }, `台账 ${ago(d.source.mtime)}更新`)),
    h('h1', { title: d.name }, cleanName(d.name) || d.key),
    ledger.goal ? h('p', { class: 'goal' }, str(ledger.goal)) : null,
    links.length || state.detail.data.review?.pages || claudeHref(d.threads.control.sessionId)
      ? h(
          'div',
          { class: 'links' },
          state.detail.data.review?.pages ? h('a', { class: 'link-btn review-btn', href: `#/${encodeURIComponent(key)}/review` }, '审查台', h('span', { class: 'tab-count' }, `${state.detail.data.review.pages} 份材料`)) : null,
          muteSelect(d.key),
          openClaude(d.threads.control.sessionId, `打开总控${liveOf(d, d.threads.control.sessionId) ? `（${LIVE_LABEL[liveOf(d, d.threads.control.sessionId)] || liveOf(d, d.threads.control.sessionId)}）` : ''}`, liveOf(d, d.threads.control.sessionId), '总控'),
          links,
        )
      : null,
  );

  const toggle = d.brief
    ? h(
        'button',
        {
          class: `full-toggle ${fullOpen ? 'on' : ''}`,
          type: 'button',
          onclick: () => {
            if (fullOpen) state.fullOpen.delete(key);
            else state.fullOpen.add(key);
            history.replaceState(null, '', `#/${encodeURIComponent(key)}`);
            renderDetail(key);
          },
        },
        fullOpen ? '收起完整台账' : '看完整台账',
        h('span', { class: 'full-hint' }, fullOpen ? '' : `问题、线程、上线清单、决定记录等 ${Object.keys(ledger).length} 个字段`),
      )
    : null;

  const stageNote = d.stageNote ? h('div', { class: `notice ${d.stageStale ? 'soft' : ''}` }, icon('alert'), h('div', null, d.stageNote, d.stageStale ? '。台账里的分区字段需要总控更新。' : '')) : null;
  const sc = d.sourceCheck;
  const sourceNote =
    sc && sc.changed
      ? h(
          'div',
          { class: 'notice' },
          icon('alert'),
          h('div', null, `需求原文在 ${sc.changedAt ? fmt(sc.changedAt) : '最近'}改过${sc.fields.length ? `（${sc.fields.join('、')}）` : ''}${sc.by ? `，改动人 ${sc.by}` : ''}，总控还没重新对齐：待定问题、决定和简报可能要跟着改。巡检查于 ${sc.checkedAt ? fmt(sc.checkedAt) : '—'}。`),
        )
      : null;
  const parts = [crumbs, hero, sourceNote, stageNote, briefCard(d), toggle];
  if (fullOpen) parts.push(...fullLedger(key, tab, d, ledger, ctx, sub, threadsDone));
  app.replaceChildren(h('div', { class: 'detail' }, parts));

  if (ref) {
    // 锚点是 rec-<顶层字段>-<编号>，字段名里没有「-」，编号里可能有（PM4-1）
    const recs = [...app.querySelectorAll('.tab-panel:not([hidden]) [id^="rec-"]')];
    const el = recs.find((x) => x.id.slice(x.id.indexOf('-', 4) + 1) === ref) || recs.find((x) => x.dataset.gate === ref);
    if (el) {
      // 已了结的问题收在折叠里，先展开再滚过去
      for (let p = el.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
      el.scrollIntoView({ block: 'center' });
      el.classList.add('flash');
    }
  }
}

function fullLedger(key, tab, d, ledger, ctx, sub, threadsDone) {
  const stats = h(
    'div',
    { class: 'stats' },
    stat('没定的问题', d.questions.open, d.questions.total, ''),
    stat('上线前未完成', d.release.pending, d.release.total, d.release.pending && d.stage === '待上线' ? 'warn' : ''),
    stat('子单完成', sub.done, sub.total, ''),
    stat('执行线程完成', threadsDone, d.threads.execution.length, ''),
  );

  const notices = [];
  if (d.stageConflict) {
    notices.push(h('div', { class: 'notice' }, icon('alert'), h('div', null, '阶段记录不一致：', d.stageRecords.map((r) => `${r.source} = ${r.stage}${r.date ? `（${r.date}）` : ''}`).join('；'), '。看板按 claudeThreads.control.section 归列。')));
  }
  if (d.source.reason !== '改动时间最新的一份') {
    notices.push(h('div', { class: 'notice' }, icon('alert'), h('div', null, `台账来源：${d.source.reason}（${d.source.from}）。`)));
  }

  // 把每个字段分到标签页
  const byTab = Object.fromEntries(TABS.map((t) => [t.id, []]));
  const order = (k) => {
    const t = TABS.find((x) => x.keys.includes(k));
    return t ? t.keys.indexOf(k) : 999;
  };
  for (const k of Object.keys(ledger).sort((a, b) => order(a) - order(b))) {
    if (SKIP_KEYS.has(k)) continue;
    byTab[tabOf(k)].push(k);
  }
  const sectionFor = (k) => {
    const v = ledger[k];
    const view = VIEWS[k];
    const n = Array.isArray(v) ? `${v.length} 条` : null;
    const body = view ? view(v, ctx) : renderAny(v, 0, k);
    return section(k, SECTION_LABEL[k] || k, n, body || h('span', { class: 'empty' }, '（空）'));
  };
  const sourceSection = h(
    'section',
    { class: 'section' },
    h('h2', null, '台账来源'),
    h('dl', { class: 'kv' }, h('dt', null, '读取'), h('dd', { class: 'mono' }, d.source.file.replace(/^.*?mpd-control\//, 'mpd-control/')), h('dt', null, '依据'), h('dd', null, d.source.reason), h('dt', null, '更新'), h('dd', null, fmt(d.source.mtime))),
    fold(`全部副本 ${d.source.copies.length} 份`, table(['位置', '更新时间'], d.source.copies.map((c) => [c.from, fmt(c.mtime)]))),
  );

  const GIT_STATE = { merged: '已合进 origin/master', 'not-merged': '还没合进 origin/master', 'no-commits': '还没有自己的提交', unknown: '判断不了' };
  const GIT_TONE = { merged: 'ok', 'not-merged': 'warn', 'no-commits': '', unknown: '' };
  const gitSection = d.git
    ? h(
        'section',
        { class: 'section', id: 'sec-git' },
        h('h2', null, '上线核对（git）', h('span', { class: 'sub' }, { released: '按 git 已上线', 'not-released': '按 git 未上线', 'no-evidence': '没有可判断的分支' }[d.git.state])),
        h('p', { class: 'section-tip' }, '规则：执行分支都合进 origin/master 才算已上线。用的是本机已有的 git 记录，不拉取远端，可能比远端旧。'),
        table(
          ['仓库', '分支', '结果', '本机 origin/master 最新提交'],
          d.git.branches.map((b) => [b.repo, h('td', { class: 'mono' }, b.branch || '—'), h('td', null, status(GIT_STATE[b.state] || b.state, GIT_TONE[b.state]), b.state === 'unknown' && b.why ? h('div', { class: 'q-who' }, b.why) : null), b.masterDate ? fmt(b.masterDate) : '—']),
        ),
      )
    : null;
  const badges = { questions: d.questions.open, release: d.release.pending, quality: d.testIssues.open };
  const visible = TABS.filter((t) => t.id === 'overview' || byTab[t.id].length);
  const active = visible.some((t) => t.id === tab) ? tab : 'overview';
  const panels = visible.map((t) =>
    h(
      'div',
      { class: 'tab-panel', id: `panel-${t.id}`, role: 'tabpanel', hidden: t.id !== active ? true : null },
      t.id === 'overview' ? [notices, h('div', { class: 'overview-grid' }, byTab.overview.map(sectionFor), gitSection, sourceSection)] : byTab[t.id].map(sectionFor),
    ),
  );
  const tabButtons = visible.map((t) =>
    h(
      'button',
      { class: `tab ${t.id === active ? 'on' : ''}`, type: 'button', role: 'tab', 'aria-selected': t.id === active ? 'true' : 'false', 'data-tab': t.id, onclick: () => switchTab(key, t.id) },
      t.label,
      badges[t.id] ? h('span', { class: 'tab-badge' }, badges[t.id]) : t.id !== 'overview' ? h('span', { class: 'tab-count' }, byTab[t.id].length) : null,
    ),
  );
  return [stats, h('nav', { class: 'tabs', role: 'tablist' }, tabButtons), panels];
}

// 切标签页不重新取数据，只换显示的面板，并把标签写进地址（可以直接分享到某个标签页）
function switchTab(key, tab) {
  for (const b of app.querySelectorAll('.tab')) {
    const on = b.dataset.tab === tab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  for (const p of app.querySelectorAll('.tab-panel')) p.hidden = p.id !== `panel-${tab}`;
  state.fullOpen.add(key);
  history.replaceState(null, '', `#/${encodeURIComponent(key)}/${tab}`);
}

// ---------- 顶栏、数据与路由 ----------
function renderChrome() {
  metaEl.textContent = state.list ? `${state.list.length} 个需求 · ${ago(state.generatedAt)}读取` : '';
  const { key } = parseHash();
  const view = !key ? 'inbox' : key === 'board' ? 'board' : '';
  for (const a of document.querySelectorAll('[data-nav]')) a.classList.toggle('on', a.dataset.nav === view);
  const msgs = [];
  if (state.error) msgs.push(state.error);
  if (state.loadErrors?.length) msgs.push(`${state.loadErrors.length} 份台账读不了：${state.loadErrors.map((e) => e.key).join('、')}`);
  bannerEl.replaceChildren(...(msgs.length ? [h('div', { class: 'banner' }, msgs.join('；'))] : []));
}

const THEME_NEXT = { auto: 'light', light: 'dark', dark: 'auto' };
const THEME_LABEL = { auto: '主题：跟随系统', light: '主题：浅色', dark: '主题：深色' };
function applyTheme() {
  if (state.theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = state.theme;
  themeBtn.replaceChildren(icon({ auto: 'auto', light: 'sun', dark: 'moon' }[state.theme]));
  themeBtn.title = `${THEME_LABEL[state.theme]}（点击切换）`;
  themeBtn.setAttribute('aria-label', themeBtn.title);
}

async function loadList() {
  try {
    const [res] = await Promise.all([fetch('/api/demands', { cache: 'no-store' }), loadReplies(), loadSent()]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.list = data.demands;
    seenBaseline(state.list);
    state.generatedAt = data.generatedAt;
    state.loadErrors = data.errors || [];
    state.error = null;
    detectChanges();
  } catch (e) {
    state.error = `读取台账失败：${e.message}`;
  }
}

async function loadDetail(key) {
  try {
    const res = await fetch(`/api/demands/${encodeURIComponent(key)}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status === 404 ? '没有这个需求的台账' : `HTTP ${res.status}`);
    state.detail = { key, data: await res.json() };
    state.error = null;
  } catch (e) {
    state.detail = null;
    state.error = `读取失败：${e.message}`;
  }
}

// 地址：#/ 等你处理；#/board 看板；#/<单号>[/<标签页>[/<记录编号>]] 需求详情；#/<单号>/review[/<页面>[/<锚点>]] 审查台
const parseHash = () => {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map((s) => {
    try {
      return decodeURIComponent(s || '');
    } catch {
      return s || '';
    }
  });
  const [key, tab, ref] = parts;
  return { key, tab, ref, anchor: parts.slice(3).join('/') };
};
const review = createReview({ h, icon, app });
const isReview = () => parseHash().tab === 'review';
const activeTab = () => app.querySelector('.tab.on')?.dataset.tab;
const renderList = (key) => (key === 'board' ? renderBoard() : renderInbox());

async function route() {
  const { key, tab, ref, anchor } = parseHash();
  if (key && key !== 'board' && tab === 'review') {
    const d = state.list?.find((x) => x.key === key);
    await review.render(key, ref, anchor, d ? cleanName(d.name) : '');
    renderChrome();
    return;
  }
  review.leave();
  if (!key || key === 'board') {
    state.lastList = key ? '#/board' : '#/';
    renderList(key);
  } else {
    renderDetail(key, tab, ref);
    if (!state.detail || state.detail.key !== key) await loadDetail(key);
    else loadDetail(key).then(() => parseHash().key === key && renderDetail(key, parseHash().tab, parseHash().ref));
    renderDetail(key, tab, ref);
    if (!ref) window.scrollTo(0, 0);
  }
  renderChrome();
}

async function refresh() {
  refreshBtn.classList.add('spinning');
  // 审查台里是别的页面（iframe），自动刷新会把它们重新加载、丢掉滚动位置，所以只更新顶栏
  if (isReview()) {
    await loadList();
    renderChrome();
    setTimeout(() => refreshBtn.classList.remove('spinning'), 300);
    return;
  }
  const { key } = parseHash();
  const tab = activeTab();
  const y = window.scrollY;
  await loadList();
  if (key && key !== 'board') {
    await loadDetail(key);
    renderDetail(key, tab);
    window.scrollTo(0, y);
  } else renderList(key);
  renderChrome();
  setTimeout(() => refreshBtn.classList.remove('spinning'), 300);
}

// ---------- 桌面 app：安装、Dock 角标、系统通知、新需求 ----------
// 在 MPD 控制台客户端（desktop/）里时，通知和角标由客户端转给 macOS，不用 service worker
const NATIVE = Boolean(window.__MPD_NATIVE__);
if (!NATIVE && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
state.notify = { todo: true, ctlDone: true, build: true, group: true, direct: true, ...store.get('notify', {}) };
// 按需求设置通知：all 全部 / todo 只要新待办 / none 不接收。只存在这台电脑上
state.mute = store.get('mute', {});
const muteOf = (key) => state.mute[key] || 'all';
const MUTE_LABEL = { all: '通知：全部', todo: '通知：只要新待办', none: '通知：不接收' };
const openNeedsOf = (d) => (d.brief ? d.brief.needsYou : []);
let snapshot = null;

function takeSnapshot(list) {
  const needs = new Map();
  const ctl = new Map();
  for (const d of list) {
    if (!INBOX_STAGES.includes(d.stage)) continue;
    for (const n of openNeedsOf(d)) needs.set(`${d.key}|${n.ref}|${n.do}`, { d, n });
    const id = d.threads?.control?.sessionId;
    if (id) ctl.set(d.key, { d, st: liveOf(d, id) });
  }
  return { needs, ctl };
}

// Dock 角标和窗口标题：还没处理的待办数（和首页「等你处理」一致）
function updateBadge(list) {
  const count = list.filter((d) => INBOX_STAGES.includes(d.stage)).reduce((s, d) => s + todoN(d), 0) + directUnsure().length + directOther().length;
  try {
    if (navigator.setAppBadge) count ? navigator.setAppBadge(count) : navigator.clearAppBadge();
  } catch {}
  document.title = count ? `(${count}) MPD 控制台` : 'MPD 控制台';
}

async function notify(title, body, hash, tag) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { body, tag, data: { url: `/${hash}` }, icon: '/icons/icon-192.png' };
  try {
    const reg = !NATIVE && navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
    if (reg) return void reg.showNotification(title, opts);
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus();
      location.hash = hash;
    };
  } catch {}
}

// 每次读完列表都比一下：多出来的待办、从「在忙」变成「空闲」的总控，各发一条通知。第一次读只记下来，不提醒
function detectChanges() {
  if (!state.list) return;
  const now = takeSnapshot(state.list);
  if (snapshot) {
    if (state.notify.todo) for (const [k, v] of now.needs) if (!snapshot.needs.has(k) && muteOf(v.d.key) !== 'none') notify(`${v.d.key} 有新待办`, v.n.do, `#/${encodeURIComponent(v.d.key)}`, `todo-${k}`);
    if (state.notify.ctlDone)
      for (const [key, v] of now.ctl) {
        const before = snapshot.ctl.get(key);
        if (before && before.st === 'busy' && v.st === 'idle' && muteOf(key) === 'all') notify(`${key} 总控做完一轮`, `${cleanName(v.d.name)}：可以去看看了`, `#/${encodeURIComponent(key)}`, `ctl-${key}`);
      }
  }
  snapshot = now;
  updateBadge(state.list);
}

// 群里的新回复：读完比一下，多出来的各发一条通知（第一次读只记下来）；没开着折叠区就顺手重画，让卡片马上出现
let groupSnap = null;
let groupBusy = false;
let groupAgain = false;
async function loadGroupReplies(fresh) {
  // 上一次还没回来（群多、dws 慢）就不叠着问；是推送叫的，等这次回来再补问一次
  if (groupBusy) return void (groupAgain = true);
  groupBusy = true;
  try {
    const res = await fetch(`/api/group-replies${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const v = await res.json();
    state.group = { byKey: v.byKey || {}, error: v.ok === false ? v.error || '' : '' };
    if (v.listen) state.listen = v.listen;
  } catch {
    return;
  } finally {
    groupBusy = false;
    if (groupAgain) (groupAgain = false), setTimeout(loadGroupReplies, 0);
  }
  const now = new Map();
  for (const [key, g] of Object.entries(state.group.byKey)) for (const it of g.items) if (!it.repliedAt) now.set(`${key}|${it.time}|${it.who}|${it.text.slice(0, 40)}`, { key, it });
  if (groupSnap && state.notify.group)
    for (const [k, v] of now) if (!groupSnap.has(k) && muteOf(v.key) !== 'none') notify(`${v.key} 群里有人回你`, `${v.it.who}：${v.it.text.replace(/\s+/g, ' ').slice(0, 80)}`, `#/${encodeURIComponent(v.key)}`, `group-${k}`);
  groupSnap = now;
  if (state.list) updateBadge(state.list);
  if (!isReview() && !app.querySelector('details[open], .reply-box:not([hidden]), .ding-box:not([hidden])')) {
    const { key } = parseHash();
    if (!key || key === 'board') renderList(key);
    else if (state.detail?.key === key) renderDetail(key, activeTab());
  }
}

// 单聊：读服务端本机的单聊记录（不调钉钉），多出来的各发一条通知（第一次读只记下来）；没开着折叠区就顺手重画
let directSnap = null;
async function loadDirect() {
  try {
    const res = await fetch('/api/direct', { cache: 'no-store' });
    if (!res.ok) return;
    const v = await res.json();
    state.direct = { chats: v.chats || [], handed: v.handed || [] };
    if (v.listen) state.listen = v.listen;
  } catch {
    return;
  }
  const now = new Map();
  for (const c of state.direct.chats) for (const m of c.messages) now.set(`${c.id}|${m.time}|${m.text.slice(0, 40)}`, { c, m });
  if (directSnap && state.notify.direct)
    for (const [k, v] of now)
      if (!directSnap.has(k) && (!v.c.key || muteOf(v.c.key) !== 'none'))
        notify(`${v.c.sender} 单聊你${v.c.key ? `（${v.c.key}）` : ''}`, v.m.text.replace(/\s+/g, ' ').slice(0, 80), v.c.key ? `#/${encodeURIComponent(v.c.key)}` : '#/', `direct-${k}`);
  directSnap = now;
  if (state.list) updateBadge(state.list);
  if (!isReview() && !app.querySelector('details[open], .reply-box:not([hidden]), .ding-box:not([hidden])')) {
    const { key } = parseHash();
    if (!key || key === 'board') renderList(key);
    else if (state.detail?.key === key) renderDetail(key, activeTab());
  }
}

// test 构建：每 30 秒读一次；从构建中（或之前没有）变成已部署、或变成失败时发通知。第一次读只记下来
let buildSnap = null;
async function loadBuilds() {
  try {
    const res = await fetch('/api/builds', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.builds = await res.json();
  } catch {
    return;
  }
  // 按「仓库 + 流水线」合并：一次构建只提醒一次，正文列出它带着哪些需求的代码
  const now = new Map(groupBuilds(state.builds.items).filter((g) => g.pipeline).map((g) => [`${g.repo}|${g.pipeline.id}|${g.state}`, g]));
  if (buildSnap && state.notify.build) {
    for (const [k, g] of now) {
      if (buildSnap.has(k)) continue;
      // 只提醒没静音的需求；一次构建里都静音了就不提醒
      const keys = g.keys.filter((key) => muteOf(key) === 'all');
      if (!keys.length) continue;
      const hash = `#/${encodeURIComponent(keys[0])}`;
      if (g.state === 'deployed') notify(`${g.repo} test 构建成功`, `含 ${keys.join('、')} 的代码，可以通知测试了`, hash, `build-${k}`);
      if (g.state === 'failed') notify(`${g.repo} test 构建失败`, `含 ${keys.join('、')} 的代码；把流水线链接发给合并的执行线程`, hash, `build-${k}`);
    }
  }
  buildSnap = now;
  refreshBuildStrip();
}

// ---------- 客户端自动更新：客户端通过 mpd-native 事件告诉页面版本和更新情况 ----------
const noticesEl = $('notices');
const nativePost = (m) => {
  try {
    window.__MPD_POST__ && window.__MPD_POST__(m);
  } catch {}
};
function showNotice(id, tone, children, ttl) {
  if (!noticesEl) return;
  noticesEl.querySelector(`[data-id="${id}"]`)?.remove();
  const el = h('div', { class: `notice-bar ${tone}`, 'data-id': id }, children, h('button', { type: 'button', class: 'notice-x', 'aria-label': '关掉', onclick: () => el.remove() }, '×'));
  noticesEl.append(el);
  if (ttl) setTimeout(() => el.remove(), ttl);
}
window.addEventListener('mpd-native', (e) => {
  const d = e.detail || {};
  if (d.type === 'version') state.version = d;
  else if (d.type === 'updated') showNotice('updated', 'ok', h('span', null, d.text), 10000);
  else if (d.type === 'update-note') showNotice('note', 'soft', h('span', null, d.text), 10000);
  else if (d.type === 'shell-update')
    showNotice(
      'shell',
      'soft',
      [
        h('span', null, `客户端外壳有新版本（${d.from || '?'} → ${d.to}）：重新打包大约要 30 秒，期间窗口会关掉再打开。`),
        h('button', { type: 'button', class: 'notice-btn', onclick: () => nativePost({ type: 'update-shell' }) }, '现在更新'),
        h('button', { type: 'button', class: 'notice-btn ghost', onclick: () => noticesEl.querySelector('[data-id="shell"]')?.remove() }, '以后再说'),
      ],
      0,
    );
  else if (d.type === 'shell-updating') showNotice('shell', 'soft', h('span', null, '正在重新打包客户端，好了会自动重新打开…'), 0);
  else if (d.type === 'shell-update-failed') showNotice('shell', 'warn', [h('span', null, '重新打包失败，客户端没动。'), h('pre', { class: 'notice-log' }, d.text || '')], 0);
});

// 小弹出框（顶栏两个、单聊的「归到需求」）：点外面就收起
document.addEventListener('click', (e) => {
  // diff 弹层是从弹出框里点开的，点它不算点外面
  if (e.target.closest?.('.diff-overlay')) return;
  for (const m of document.querySelectorAll('details.pop-menu[open]')) if (!m.contains(e.target)) m.open = false;
});

function renderNewPop() {
  const input = h('input', { type: 'text', class: 'pop-input', placeholder: 'Jira 链接或单号，比如 ABC-123', autocomplete: 'off' });
  const go = () => {
    const v = input.value.trim();
    if (!v) return input.focus();
    // 只写了单号的，借现有台账里 Jira 链接的前缀拼成完整链接；找不到前缀就原样交给 /mpd
    const base = (state.list || []).map((d) => /^(https?:\/\/[^/]+\/browse\/)/.exec(d.link || '')?.[1]).find(Boolean);
    const ref = /^https?:\/\//.test(v) ? v : /^[A-Z]+-\d+$/i.test(v) && base ? `${base}${v.toUpperCase()}` : v;
    location.href = `claude://code/new?q=${encodeURIComponent(`/mpd ${ref}`)}`;
    $('newMenu').open = false;
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  $('newPop').replaceChildren(
    h('div', { class: 'pop-title' }, '为新需求开一个总控'),
    h('p', { class: 'pop-tip' }, 'Claude app 会新开一个会话，开场白「/mpd 链接」已经填好、不会自动发送。把文件夹选成 mpd-control，再按发送。'),
    h('div', { class: 'pop-row' }, input, h('button', { type: 'button', class: 'pop-go', onclick: go }, '在 Claude 里打开')),
  );
}

// ---------- 测试门卡：把测试的问题交给门卡会话（bug-gate），看还有哪些没结束 ----------
// 门卡在转发台账里记了自己的会话就直接打开它（开着的会话不能预填，先复制到剪贴板）；没记就新开一个门卡会话
const GATE_NEEDS_YOU = new Set(['待批准', '需补充', '已修复待审', '已修复待回测', '待你定', '失败', '待认领']);
// 卡片显示的状态：后台按需求台账里测试问题的进度算（门卡台账落后时以它为准），没算就用门卡台账的
const gateShown = (it) => it.shown || it.status;
const GATE_DO = { 待批准: '去批准', 需补充: '问测试', 已修复待审: '审代码', 已修复待回测: '可回给测试', 待你定: '你来定', 失败: '没转出去', 待认领: '认需求' };
// 台账里的时间是「2026-11-23 11:35」（本地时间）
// 已经带了 /bug-gate（比如上次没复制上、框里换成了整段）就不再加
const gateCmd = (v) => (/^\/(mpd:)?bug-gate(\s|$)/.test(v) ? v : v ? `/bug-gate ${v}` : '/bug-gate');
// 已结束的条目：默认收起，按结束时间倒序；门卡台账关了的，和需求台账里都测试通过或不修了的
function gateDone(g) {
  const list = Array.isArray(g.done) ? g.done : [];
  if (!list.length) return null;
  const more = (g.doneTotal || list.length) - list.length;
  return h(
    'details',
    { class: 'gate-done' },
    h('summary', null, `已结束 ${g.doneTotal || list.length} 条`, more > 0 ? h('span', { class: 'gate-age' }, `（列出最近 ${list.length} 条）`) : null),
    list.map((it) =>
      h(
        'div',
        { class: 'gate-item done' },
        h(
          'div',
          { class: 'gate-line' },
          h('span', { class: 'status ok', title: it.derived ? `门卡台账还写着「${it.status}」，需求台账里这条拆出的测试问题都已${it.result === '已结束' ? '测试通过或不修' : it.result}` : `门卡台账：${it.status}` }, it.result || it.status),
          it.key ? h('a', { class: 'gate-key', href: `#/${encodeURIComponent(it.key)}`, onclick: () => ($('gateMenu').open = false) }, it.key) : null,
          h('span', { class: 'gate-sum', title: [it.id, it.source].filter(Boolean).join(' · ') }, it.summary || it.id),
          h('span', { class: 'gate-age', title: it.endedAt ? `结束于 ${it.endedAt}` : '' }, it.endedAt ? gateAgo(it.endedAt) : ''),
        ),
        gateIssues(it, it.key),
      ),
    ),
    gateChanges(list, true),
  );
}

// 这条门卡问题在需求台账里拆成了哪几条测试问题：编号和进度，点了跳到需求详情那一条。修复提交不挂在这里，按「改一次列一次」另列
function gateIssues(it, key) {
  const issues = (Array.isArray(it.issues) ? it.issues : []).filter((x) => x.id);
  if (!issues.length) return null;
  const noCommit = !(Array.isArray(it.commits) && it.commits.length);
  // 都是别人修的：提交在对方仓库，我们台账不记（MPD 规则 test-issues.md 第 8 条）
  const others = Array.isArray(it.others) && it.others.length ? it.others : null;
  return h(
    'div',
    { class: 'gate-cm' },
    others ? h('span', { class: 'gate-cm-label' }, `${others.join('、')}修，提交不记在我们台账`) : noCommit ? h('span', { class: 'gate-cm-label' }, '台账里还没记修复提交') : null,
    h(
      'span',
      { class: 'gate-issues' },
      issues.map((x) =>
        h(
          'a',
          { class: 'gate-issue', href: `#/${encodeURIComponent(key)}/${tabOf('testIssues')}/${encodeURIComponent(x.id)}`, title: `需求台账里的测试问题 ${x.id}${x.progress ? `：${x.progress}` : ''}${x.owner ? `（${x.owner}修）` : ''}${x.fast ? `\n\n${x.fast}` : ''}`, onclick: () => ($('gateMenu').open = false) },
          `${x.id}${x.progress ? ` ${x.progress}` : ''}`,
          x.fast ? h('span', { class: 'fast-pill' }, '自动进 test') : null,
        ),
      ),
    ),
  );
}

// 改动：一次提交一条，新的在前。同一个提交修了几条问题只列一次，写明修的是哪几条；点开看这次提交的 diff（没推送的也能看）
function gateChanges(list, withKey) {
  const map = new Map();
  for (const it of list) {
    for (const c of Array.isArray(it.commits) ? it.commits : []) {
      const had = map.get(c.raw) || { ...c, key: it.key, issues: [] };
      had.issues = [...new Set([...had.issues, ...(c.issues || [])])];
      map.set(c.raw, had);
    }
  }
  const rows = [...map.values()].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  if (!rows.length) return null;
  return h(
    'div',
    { class: 'gate-changes' },
    h('div', { class: 'gate-cm-label' }, `改动 ${rows.length} 次`, h('span', { class: 'gate-age' }, ' · 一次提交一条，新的在前，点开看 diff')),
    rows.map((c) =>
      h(
        'button',
        {
          type: 'button',
          class: 'gate-change',
          title: [`${c.repo}@${c.sha}`, c.subject, c.at ? `提交于 ${fmt(c.at)}` : '', c.issues.length ? `修的是 ${c.issues.join('、')}` : '', '点开看这次改了什么'].filter(Boolean).join('\n'),
          onclick: () => openDiff(c.repo, c.sha),
        },
        h('span', { class: 'gate-change-at' }, c.at ? ago(c.at) : ''),
        h('code', { class: 'gate-change-sha' }, `${c.repo}@${c.sha.slice(0, 9)}`),
        h('span', { class: 'gate-change-sub' }, c.subject || (c.missing ? '本机找不到这个提交' : '')),
        h('span', { class: 'gate-change-fix' }, [withKey ? c.key : '', ...c.issues].filter(Boolean).join(' ')),
      ),
    ),
  );
}
const gateAgo = (at) => (/^\d{4}-\d\d-\d\d \d\d:\d\d/.test(at || '') ? ago(at.replace(' ', 'T')) : '');

async function loadGate() {
  try {
    const res = await fetch('/api/gate', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.gate = await res.json();
  } catch (e) {
    state.gate = { error: `读取门卡台账失败：${e.message}`, items: [] };
  }
  renderGateBtn();
}

function renderGateBtn() {
  const items = state.gate?.items || [];
  const mine = items.filter((x) => GATE_NEEDS_YOU.has(gateShown(x))).length;
  const el = $('gateCount');
  el.hidden = !items.length;
  el.textContent = String(items.length);
  el.classList.toggle('warn', mine > 0);
  $('gateBtn').title = items.length
    ? `门卡转出去的问题还有 ${items.length} 条没结束${mine ? `，其中 ${mine} 条要你处理` : ''}`
    : '把测试提的问题交给门卡，看还有哪些没结束';
}

function renderGatePop() {
  const g = state.gate || { items: [] };
  const href = claudeHref(g.sessionId);
  // 重画时留住已经写的字和光标
  const old = $('gatePop').querySelector('textarea');
  const input = h('textarea', { class: 'pop-input pop-area', rows: 4, placeholder: '测试的原话、截图描述，或 Jira Bug 单号 / 链接（一次可以贴好几条）' });
  if (old) input.value = old.value;
  // 换掉旧框之前先记下光标在不在里面（旧框一拿掉，光标就跑到 body 上了）
  const hadFocus = !!old && document.activeElement === old;
  const hint = h('p', { class: 'pop-tip', hidden: true });
  const say = (text, warn) => {
    hint.textContent = text;
    hint.className = `pop-tip${warn ? ' warn' : ''}`;
    hint.hidden = false;
  };
  // 新开门卡会话：开场白「/bug-gate 原话」预填好、不会自动发送
  const fresh = () => {
    const v = input.value.trim();
    location.href = `claude://code/new?q=${encodeURIComponent(gateCmd(v))}`;
    say('Claude app 新开了一个会话，开场白已经填好：把文件夹选成 mpd-control，再按发送。');
  };
  const open = async () => {
    const v = input.value.trim();
    if (!v) return void (location.href = href);
    const text = gateCmd(v);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      input.value = text;
      input.select();
      return say('没复制上：整段已选中，按 ⌘C 复制，再点「复制并打开门卡」', true);
    }
    location.href = href;
    input.value = '';
    label();
    say('已复制：在门卡会话里按 ⌘V，再按回车。');
  };
  const goBtn = h('button', { type: 'button', class: 'pop-go', onclick: href ? open : fresh }, '新开门卡会话');
  const label = () => href && (goBtn.textContent = input.value.trim() ? '复制并打开门卡' : '打开门卡');
  label();
  input.addEventListener('input', label);
  const liveLine =
    g.live === 'busy'
      ? h('p', { class: 'pop-tip' }, '门卡正在处理上一条，新的贴进去会排在后面。')
      : g.live === 'many'
        ? h('p', { class: 'pop-tip warn' }, `有好几个会话叫「${g.title}」，按钮打开的是转发台账里记的那个。`)
        : null;

  // 没结束的条目，按需求分组
  const items = g.items || [];
  const byKey = new Map();
  for (const it of items) {
    const k = it.key || '（还没认出需求）';
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(it);
  }
  const groups = [...byKey].map(([k, list]) => {
    const d = (state.list || []).find((x) => x.key === k);
    const ctl = claudeHref(list[0].control);
    return h(
      'div',
      { class: 'gate-group' },
      h(
        'div',
        { class: 'gate-group-head' },
        d ? h('a', { href: `#/${encodeURIComponent(k)}`, onclick: () => ($('gateMenu').open = false) }, k) : h('span', null, k),
        d ? h('span', { class: 'gate-name' }, cleanName(d.name)) : null,
        ctl ? h('a', { class: 'gate-ctl', href: ctl, title: '在 Claude app 里打开这个需求的总控' }, '总控') : null,
      ),
      list.map((it) =>
        h(
          'div',
          { class: 'gate-item' },
          h(
            'div',
            { class: 'gate-line' },
            h('span', { class: `status${GATE_NEEDS_YOU.has(gateShown(it)) ? ' warn' : ''}`, title: gateShown(it) !== it.status ? `门卡台账写的是「${it.status}」，${it.others ? `拆出的测试问题都是${it.others.join('、')}修` : '这里按需求台账里测试问题的进度显示'}` : null }, gateShown(it) || '?'),
            GATE_DO[gateShown(it)] ? h('span', { class: 'gate-do' }, GATE_DO[gateShown(it)]) : null,
            h('span', { class: 'gate-sum', title: [it.id, it.source].filter(Boolean).join(' · ') }, it.summary || it.id),
            h('span', { class: 'gate-age', title: `收到 ${it.at}` }, gateAgo(it.at)),
          ),
          gateIssues(it, k),
          it.updated ? h('div', { class: 'gate-upd', title: it.updated }, it.updated) : null,
        ),
      ),
      gateChanges(list, false),
    );
  });

  // replaceChildren 会把 null 当成文字「null」，先滤掉
  $('gatePop').replaceChildren(
    ...[
      h('div', { class: 'pop-title' }, '把测试提的问题交给门卡'),
      h(
        'p',
        { class: 'pop-tip' },
        href
          ? '门卡认出是哪个需求，转给它的总控，修好了再告诉你。点按钮会复制「/bug-gate 原话」并打开门卡会话，到那边按 ⌘V 再回车。'
          : '还没有门卡会话：点按钮在 Claude app 里新开一个，开场白「/bug-gate 原话」已经填好、不会自动发送。门卡会把自己的会话记进转发台账，以后这里直接打开它。',
      ),
      input,
      h('div', { class: 'pop-row' }, goBtn, href ? h('button', { type: 'button', class: 'pop-go ghost', title: '原来的门卡会话归档或删掉了才用：新会话接着用同一份转发台账', onclick: fresh }, '新开一个') : null),
      hint,
      liveLine,
      h('div', { class: 'pop-title' }, items.length ? `还没结束的 ${items.length} 条` : '门卡转出去的问题都结束了'),
      g.error ? h('p', { class: 'pop-tip warn' }, g.error) : null,
      groups.length ? h('div', { class: 'gate-list' }, groups) : null,
      gateDone(g),
      h('p', { class: 'pop-tip' }, g.exists === false ? `还没有转发台账（${g.ledger || '~/.config/bug-gate/intake.md'}），门卡第一次用时会建。` : `门卡维护的转发台账 ${g.ledger || ''}，这里只读。状态以总控回执为准。`),
    ].filter(Boolean),
  );
  if (hadFocus) input.focus();
}

// 需求群怎么看的：钉钉推送连着就是实时，断了或关了就是每 30 秒读一次
function listenTip() {
  const l = state.listen;
  const direct = !l || l.state !== 'ready' ? '' : l.direct === 'on' ? '需求群里的人单聊你也马上显示（单聊不点「收到」）。' : l.direct === 'failed' ? `单聊的推送没连上${l.directError ? `（${l.directError}）` : ''}，先只听 @ 你，30 分钟后再试。` : l.direct === 'off' ? '单聊推送已关。' : '';
  if (l && l.state === 'ready') return `需求群里有人 @ 你，钉钉马上推过来，几秒内提醒、点「收到」；只引用你没 @ 你的，每 2 分钟看一次。${direct}`;
  if (l && l.state === 'off') return '需求群每 30 秒看一次（实时推送已关，单聊也收不到）。';
  return `需求群每 30 秒看一次（钉钉实时推送${l && l.state === 'connecting' ? '正在连' : '没连上'}${l && l.error ? `：${l.error}` : ''}；连上之前收不到单聊）。`;
}
function renderNotifyPop() {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const toggle = (key, label) =>
    h(
      'label',
      { class: 'pop-check' },
      h('input', {
        type: 'checkbox',
        checked: state.notify[key],
        onchange: (e) => {
          state.notify[key] = e.target.checked;
          store.set('notify', state.notify);
        },
      }),
      label,
    );
  const permLine = NATIVE
    ? h('p', { class: 'pop-ok' }, '通知由 MPD 控制台客户端发出；要关掉或改样式，到 系统设置 → 通知 → MPD 控制台。')
    : perm === 'granted'
      ? h('p', { class: 'pop-ok' }, '系统通知已开启')
      : perm === 'denied'
        ? h('p', { class: 'pop-tip warn' }, '通知被浏览器拦了：到浏览器的网站设置里，允许 127.0.0.1:3210 发通知。')
        : perm === 'unsupported'
          ? h('p', { class: 'pop-tip' }, '这个浏览器不支持系统通知。')
          : h('button', { type: 'button', class: 'pop-go', onclick: async () => (await Notification.requestPermission(), renderNotifyPop()) }, '开启系统通知');
  const installed = NATIVE || window.matchMedia('(display-mode: standalone)').matches;
  const v = state.version;
  const versionPart = NATIVE
    ? [
        h('div', { class: 'pop-title' }, '版本和更新'),
        v
          ? h('p', { class: 'pop-tip' }, `运行中 ${v.running || '（服务不是客户端启动的）'}，仓库最新 ${v.head || '?'}，外壳打包于 ${v.built || '?'}。`)
          : h('p', { class: 'pop-tip' }, '读取中…'),
        h(
          'p',
          { class: 'pop-tip' },
          v && v.upstream
            ? '更新来源：仓库的远程。每 30 分钟拉一次，工作区干净且能快进时自动拉；有新提交就重启服务、刷新页面。'
            : '更新来源：本地仓库的提交（仓库还没有远程）。有新提交就重启服务、刷新页面。',
        ),
        h('button', { type: 'button', class: 'pop-go', onclick: () => nativePost({ type: 'check-updates' }) }, '检查更新'),
      ]
    : [];
  $('notifyPop').replaceChildren(
    h('div', { class: 'pop-title' }, '通知'),
    permLine,
    toggle('todo', '有新的待办时提醒'),
    toggle('ctlDone', '总控做完一轮（从在忙变空闲）时提醒'),
    toggle('build', 'test 构建成功或失败时提醒'),
    toggle('group', '需求群里有人 @ 你或引用你时提醒'),
    toggle('direct', '需求群里的人单聊你时提醒'),
    h('p', { class: 'pop-tip' }, `控制台窗口开着（放在后台也行）才会提醒，每 20 秒看一次。${listenTip()}`),
    ...versionPart,
    h('div', { class: 'pop-title' }, '桌面 app'),
    installed
      ? h('p', { class: 'pop-ok' }, NATIVE ? '你正在用 MPD 控制台客户端，Dock 图标上的数字是待办数。关窗口只是隐藏，提醒照常；⌘Q 才退出。' : '已经是独立窗口，Dock 图标上的数字是待办数。')
      : h('p', { class: 'pop-tip' }, '推荐用 MPD 控制台客户端（应用程序文件夹里），它自己带服务。也可以用 Chrome 打开 http://127.0.0.1:3210，点地址栏右边的「安装」图标装成独立窗口。'),
  );
}
$('newMenu').addEventListener('toggle', (e) => e.target.open && (renderNewPop(), setTimeout(() => $('newPop').querySelector('input')?.focus(), 0)));
// 打开时先用上次读到的画出来，读到最新的再重画（写了一半的字留着）
$('gateMenu').addEventListener('toggle', async (e) => {
  if (!e.target.open) return;
  renderGatePop();
  $('gatePop').querySelector('textarea')?.focus();
  await loadGate();
  if ($('gateMenu').open) renderGatePop();
});
$('notifyMenu').addEventListener('toggle', (e) => e.target.open && renderNotifyPop());
for (const m of document.querySelectorAll('details.pop-menu')) m.addEventListener('toggle', syncScrollLock);
$('notifyBtn').append(icon('bell'));

$('searchIcon').append(icon('search'));
refreshBtn.append(icon('refresh'));
applyTheme();
themeBtn.addEventListener('click', () => {
  state.theme = THEME_NEXT[state.theme] || 'auto';
  store.set('theme', state.theme);
  applyTheme();
});
filterEl.addEventListener('input', () => {
  state.filter = filterEl.value.trim();
  const { key } = parseHash();
  if (!key || key === 'board') renderList(key);
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== filterEl) {
    e.preventDefault();
    filterEl.focus();
  }
});
refreshBtn.addEventListener('click', () => (refresh(), loadGroupReplies(true), loadDirect()));
window.addEventListener('hashchange', route);
// 每 20 秒只读一次列表：更新 Dock 角标、发通知，不重画页面；test 构建每 30 秒读一次，只换提示区
setInterval(() => loadList().then(renderChrome), 20_000);
setInterval(loadGate, 60_000);
setInterval(loadBuilds, 30_000);
setInterval(loadGroupReplies, 30_000);
setInterval(loadDirect, 30_000);
// 服务端连着钉钉推送：群里有人 @ 你，服务端读完群就推一句「group」，这里马上去取，不等 30 秒那一轮。
// 断了浏览器会自己重连；推送状态变了（连上、断开）也推过来，通知设置里那句说明跟着变
if ('EventSource' in window) {
  const live = new EventSource('/api/live');
  live.addEventListener('group', () => loadGroupReplies());
  live.addEventListener('direct', () => loadDirect());
  live.addEventListener('listen', (e) => {
    try {
      state.listen = JSON.parse(e.data);
    } catch {}
  });
}
setInterval(() => {
  // 展开着的折叠区、写到一半的答复、正在核对的钉钉发送在自动刷新时会被收起，所以有这些就先不刷新
  if (!app.querySelector('details[open], .reply-box:not([hidden]), .ding-box:not([hidden])')) refresh();
}, 60_000);

(async () => {
  // 先画对应页面的骨架，再取数据
  const first = parseHash().key;
  if (!first || first === 'board') renderList(first);
  await loadList();
  await route();
  loadBuilds();
  loadGroupReplies();
  loadDirect();
  loadGate();
})();
