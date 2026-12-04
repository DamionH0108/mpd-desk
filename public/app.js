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
      // 只放行外链、页内地址、审查材料（/notes/…）和 Claude app 的会话深链
      if (/^(https?:\/\/|#|\/notes\/)/.test(v) || /^claude:\/\/claude\.ai\/epitaxy\/local_[0-9a-f-]+$/.test(v)) el.setAttribute('href', v);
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
const looseTone = (s) => (!s ? '' : /^(待|open|未)/i.test(s.trim()) ? 'warn' : isSettled(s) ? 'ok' : statusTone(s));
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
  if (d.testIssues.open) out.push({ text: `${d.testIssues.open} 个测试问题`, hot: true });
  if (d.questions.open) out.push({ text: `${d.questions.open} 个问题没定` });
  if (d.release.pending) out.push({ text: `上线前还有 ${d.release.pending} 件事`, hot: d.stage === '待上线' });
  if (!out.length) {
    const n = d.threads.execution.length;
    const done = d.threads.execution.filter((t) => t.done).length;
    const calm = { 开发中: n ? `执行线程 ${done}/${n} 完成` : '', 待测试: '等测试接手', 测试中: '测试中', 待上线: '等上线' }[d.stage];
    if (calm) out.push({ text: calm });
  }
  return out.slice(0, 2);
}
const needsAction = (d) => (d.sourceCheck && d.sourceCheck.changed) || d.stageConflict || d.testIssues.open > 0 || (d.release.pending > 0 && d.stage === '待上线');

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

function card(d) {
  const sig = signals(d);
  const sub = subtaskCount(d);
  return h(
    'a',
    { class: 'card', href: `#/${encodeURIComponent(d.key)}` },
    h('div', { class: 'card-top' }, h('span', { class: 'key' }, d.key), priPill(d.priority), h('span', { class: 'time', title: `台账 ${fmt(d.source.mtime)} 更新` }, ago(d.source.mtime))),
    h('div', { class: 'card-title', title: d.name }, cleanName(d.name) || d.key),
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
    { class: 'board' },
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
  const head = id || st || date || opts.badge ? h('div', { class: 'record-head' }, id ? h('span', { class: 'record-id' }, id) : null, st ? status(st, tone) : null, opts.badge || null, date ? h('span', { class: 'record-date' }, date) : null) : null;
  return h('article', { class: 'record', id: opts.anchor && id ? `rec-${opts.anchor}-${id}` : null }, head, title ? h('div', { class: 'record-title' }, title) : null, answer, renderObject(o, depth, used, opts.anchor));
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
    return h('div', { class: 'records' }, v.map((r) => (isObj(r) ? renderRecord(r, 1, { anchor: 'testIssues', idKeys: ['gateId', 'id'], titleKeys: ['summary', 'issue', 'title', 'text'] }) : renderAny(r))));
  },
};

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
  const warn = !n.ref ? '没写对应的台账记录' : !n.found ? '编号在台账里找不到' : n.settled ? `原记录已了结：${n.refStatus}` : '';
  const extraRefs = (n.items || []).filter((it) => it.id !== n.ref).map((it) => h('a', { class: `ref ${it.found ? '' : 'missing'}`, href: `#/${encodeURIComponent(d.key)}/${tabOf(it.field || field)}/${encodeURIComponent(it.id)}`, title: it.status || '' }, it.id));
  const detail = needDetail(n, d);
  const li = h(
    'li',
    { class: `need ${n.settled ? 'is-settled' : ''} ${detail ? 'has-detail' : ''}` },
    h('span', { class: 'need-dot', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'need-body' },
      h('div', { class: 'need-do' }, n.do || '（没写要做什么）'),
      h('div', { class: 'need-meta' }, refChip, extraRefs, n.who ? h('span', null, `找 ${n.who}`) : null, n.due ? h('span', { class: 'need-due' }, n.due) : null, warn ? h('span', { class: 'need-warn', title: warn }, warn) : null, n.settled ? null : replyBtn(n, d)),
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

// 「回复总控」：把一段开头复制好，再在 Claude app 里打开这个需求的总控；你粘贴、写上答复，自己按发送
function replyBtn(n, d) {
  const href = claudeHref(d.threads?.control?.sessionId);
  if (!href) return null;
  const refs = (n.items || []).map((it) => it.id).filter(Boolean);
  const text = `【来自控制台】${d.key} 待办（${(refs.length ? refs : [n.ref]).filter(Boolean).join('、')}）：${n.do}\n我的答复：`;
  return h(
    'button',
    {
      class: 'reply-btn',
      type: 'button',
      title: '复制一段开头，再打开这个需求的总控；粘贴后写上你的答复，自己按发送',
      onclick: async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const btn = e.currentTarget;
        let copied = true;
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          copied = false;
        }
        btn.textContent = copied ? '已复制，粘贴后写答复' : '没复制上，直接打开总控';
        location.href = href;
        setTimeout(() => (btn.textContent = '回复总控'), 4000);
      },
    },
    '回复总控',
  );
}

// 展开后：为什么要做、对应的原题和「没答复前的做法」、可以直接复制发出去的话
function needDetail(n, d) {
  const items = (n.items || []).filter((it) => it.found && it.text);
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
              h('div', { class: 'need-item-head' }, h('span', { class: 'mono' }, it.id), it.status ? status(it.status, looseTone(it.status)) : null),
              h('div', { class: 'need-item-text' }, it.text),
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

function briefCard(d) {
  const b = d.brief;
  if (!b) {
    return h('section', { class: 'brief is-missing' }, h('div', { class: 'brief-head' }, h('h2', null, '简报')), h('p', { class: 'empty' }, '总控还没写简报，下面直接显示完整台账。'));
  }
  const row = (labelText, text, cls) => h('div', { class: `brief-row ${cls || ''}` }, h('span', { class: 'brief-label' }, labelText), h('span', { class: 'brief-text' }, text || '—'));
  const noBlock = !b.blocked || /^无/.test(b.blocked.trim());
  const open = b.needsYou.filter((n) => !n.settled);
  const settled = b.needsYou.filter((n) => n.settled);
  return h(
    'section',
    { class: 'brief' },
    h('div', { class: 'brief-head' }, h('h2', null, '简报'), briefSource(b)),
    h('div', { class: 'brief-rows' }, row('现状', b.now), row('卡在哪', noBlock ? '没有卡点' : b.blocked, noBlock ? '' : 'hot'), row('下一步', b.next)),
    h(
      'div',
      { class: 'brief-needs' },
      h('h3', null, '等你处理', h('span', { class: 'count' }, open.length)),
      open.length ? h('ul', { class: 'needs' }, open.map((n) => needRow(n, d))) : h('p', { class: 'empty' }, '没有等你的事'),
      settled.length ? fold(`原记录已了结的 ${settled.length} 条（简报该更新了）`, h('ul', { class: 'needs' }, settled.map((n) => needRow(n, d)))) : null,
    ),
  );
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
      h('div', { class: 'card-top' }, h('span', { class: 'key' }, d.key), priPill(d.priority), h('span', { class: 'time' }, `${needs.length} 件`)),
      h('div', { class: 'card-title', title: d.name }, cleanName(d.name) || d.key),
      d.brief.now ? h('div', { class: 'todo-now', title: d.brief.now }, d.brief.now) : null,
    ),
    h('ul', { class: 'needs compact' }, needs.map((n) => needRow(n, d))),
    claudeHref(d.threads?.control?.sessionId)
      ? h('div', { class: 'todo-foot' }, liveLine(d), openClaude(d.threads.control.sessionId, '去总控', liveOf(d, d.threads.control.sessionId), '总控'))
      : null,
  );
}

function renderInbox() {
  const loading = !state.list;
  const active = loading ? [] : state.list.filter((d) => INBOX_STAGES.includes(d.stage) && matches(d, state.filter));
  const open = (d) => (d.brief ? d.brief.needsYou.filter((n) => !n.settled) : []);
  const total = active.reduce((s, d) => s + open(d).length, 0);
  const withNeeds = active.filter((d) => open(d).length).length;
  const anyDraft = active.some((d) => d.brief && d.brief.source === '草稿');
  const chip = (d) => h('a', { class: 'mini-chip', href: `#/${encodeURIComponent(d.key)}`, title: d.name }, d.key);

  const head = h('div', { class: 'page-head' }, h('div', null, h('h1', null, '等你处理'), h('p', null, loading ? '读取台账中…' : total ? `${total} 件事，来自 ${withNeeds} 个需求` : '现在没有等你的事')));
  const board = h(
    'div',
    { class: 'board' },
    INBOX_STAGES.filter((stage) => stage !== '已上线' || active.some((d) => d.stage === stage && open(d).length)).map((stage) => {
      const inStage = active.filter((d) => d.stage === stage).sort(sortDemands);
      const busy = inStage.filter((d) => open(d).length);
      const released = stage === '已上线';
      const quiet = inStage.filter((d) => d.brief && !open(d).length);
      const noBrief = inStage.filter((d) => !d.brief);
      const count = busy.reduce((s, d) => s + open(d).length, 0);
      return h(
        'section',
        { class: `col tone-${STAGE_TONE[stage]}` },
        h('header', { class: 'col-head' }, h('span', { class: 'dot' }), h('h2', null, stage), h('span', { class: 'count', title: '等你处理的事' }, loading ? '·' : count)),
        h(
          'div',
          { class: 'cards' },
          loading ? [h('div', { class: 'skeleton' }), h('div', { class: 'skeleton' })] : busy.length ? busy.map((d) => todoCard(d, open(d))) : h('div', { class: 'col-empty' }, '没有等你的事'),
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
    const el = [...app.querySelectorAll('.tab-panel:not([hidden]) [id^="rec-"]')].find((x) => x.id.slice(x.id.indexOf('-', 4) + 1) === ref);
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
    const res = await fetch('/api/demands', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.list = data.demands;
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
state.notify = { todo: true, ctlDone: true, build: true, ...store.get('notify', {}) };
// 按需求设置通知：all 全部 / todo 只要新待办 / none 不接收。只存在这台电脑上
state.mute = store.get('mute', {});
const muteOf = (key) => state.mute[key] || 'all';
const MUTE_LABEL = { all: '通知：全部', todo: '通知：只要新待办', none: '通知：不接收' };
const openNeedsOf = (d) => (d.brief ? d.brief.needsYou.filter((n) => !n.settled) : []);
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
  const count = list.filter((d) => INBOX_STAGES.includes(d.stage)).reduce((s, d) => s + openNeedsOf(d).length, 0);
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

// 顶栏的两个小弹出框：点外面就收起
document.addEventListener('click', (e) => {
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
    h('p', { class: 'pop-tip' }, '控制台窗口开着（放在后台也行）才会提醒，每 20 秒看一次。'),
    ...versionPart,
    h('div', { class: 'pop-title' }, '桌面 app'),
    installed
      ? h('p', { class: 'pop-ok' }, NATIVE ? '你正在用 MPD 控制台客户端，Dock 图标上的数字是待办数。关窗口只是隐藏，提醒照常；⌘Q 才退出。' : '已经是独立窗口，Dock 图标上的数字是待办数。')
      : h('p', { class: 'pop-tip' }, '推荐用 MPD 控制台客户端（应用程序文件夹里），它自己带服务。也可以用 Chrome 打开 http://127.0.0.1:3210，点地址栏右边的「安装」图标装成独立窗口。'),
  );
}
$('newMenu').addEventListener('toggle', (e) => e.target.open && (renderNewPop(), setTimeout(() => $('newPop').querySelector('input')?.focus(), 0)));
$('notifyMenu').addEventListener('toggle', (e) => e.target.open && renderNotifyPop());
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
refreshBtn.addEventListener('click', refresh);
window.addEventListener('hashchange', route);
// 每 20 秒只读一次列表：更新 Dock 角标、发通知，不重画页面；test 构建每 30 秒读一次，只换提示区
setInterval(() => loadList().then(renderChrome), 20_000);
setInterval(loadBuilds, 30_000);
setInterval(() => {
  // 展开着的折叠区在自动刷新时会被收起，所以有展开的就先不刷新
  if (!app.querySelector('details[open]')) refresh();
}, 60_000);

(async () => {
  // 先画对应页面的骨架，再取数据
  const first = parseHash().key;
  if (!first || first === 'board') renderList(first);
  await loadList();
  await route();
  loadBuilds();
})();
