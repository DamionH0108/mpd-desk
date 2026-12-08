// 审查材料的基准提交：导读、自测报告、需求主线是对着哪个提交写的，分支之后又多了几个提交（多了就是「已过期」）。
// 按这个顺序找基准（找不到就不标，不猜）：
//   1. 页面里的 <meta name="mpd-basis" content="<仓库>@<提交>">（规则约定的写法）
//   2. 需求主线：spine.json 的 basis（字符串，或 { repo, commit }）
//   3. 导读：页面上写的「代码版本 xxx」，以及台账 codeTour 里各版的 basis
//   4. 自测报告：页面数据里的 "basis":"<提交>"（多个时取提交时间最新的）
// 只读本机 git，不 fetch。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECTS = process.env.MPD_PROJECTS_DIR || path.join(os.homedir(), 'LocalWork', 'Projects');
const HEX = /\b[0-9a-f]{7,40}\b/;

function git(dir, args) {
  try {
    return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}
const firstHex = (v) => {
  const s = typeof v === 'string' ? v : v && typeof v === 'object' ? String(v.commit || v.sha || v.basis || '') : '';
  return (HEX.exec(s) || [])[0] || '';
};
const repoOf = (s) => String(s || '').trim().split(/[\s（(]/)[0];
const branchOf = (s) => String(s || '').trim().split(/[\s（(，,；;]/)[0];

// 从页面或文件里找候选提交，返回 [{ sha, repoHint, from }]
function candidates(page, notesDir, ledger) {
  const out = [];
  const file = path.join(notesDir, page.path);
  let text = '';
  if (page.kind === 'html') {
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {}
    const meta = /<meta\s+name=["']mpd-basis["']\s+content=["']([^"']+)["']/i.exec(text);
    if (meta) {
      const [repo, sha] = meta[1].includes('@') ? meta[1].split('@') : ['', meta[1]];
      if (HEX.test(sha)) return [{ sha: firstHex(sha), repoHint: repo.trim(), from: '页面标注' }];
    }
  }
  if (page.id === 'spine') {
    try {
      const spine = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'spine.json'), 'utf8'));
      const sha = firstHex(spine.basis);
      if (sha) out.push({ sha, repoHint: typeof spine.basis === 'object' ? repoOf(spine.basis.repo || '') : '', from: '需求主线 basis' });
    } catch {}
  }
  if (/^tour(-|$)/.test(page.id)) {
    // 页面上写的「代码版本 xxx」，以及台账 codeTour 里各版的 basis（取提交时间最新的）
    for (const m of text.matchAll(/代码版本[^0-9a-f<]{0,6}([0-9a-f]{7,40})/g)) out.push({ sha: m[1], repoHint: '', from: '导读页面的代码版本' });
    for (const m of text.matchAll(/["'](?:head|basis)["']\s*:\s*["']([0-9a-f]{7,40})["']/g)) out.push({ sha: m[1], repoHint: '', from: '导读页面数据' });
    const walk = (v, k) => {
      if (typeof v === 'string' && /basis/i.test(k)) {
        const sha = firstHex(v);
        if (sha) out.push({ sha, repoHint: '', from: `台账 codeTour 的 ${k}` });
      } else if (v && typeof v === 'object' && k !== 'spine') for (const [kk, vv] of Object.entries(v)) walk(vv, kk);
    };
    walk(ledger?.codeTour, 'codeTour');
  }
  if (page.id === 'report' && text) {
    const seen = new Set();
    for (const m of text.matchAll(/["']?basis["']?\s*:\s*["']([0-9a-f]{7,40})["']/g)) {
      if (!seen.has(m[1])) {
        seen.add(m[1]);
        out.push({ sha: m[1], repoHint: '', from: '报告里的 basis' });
      }
    }
  }
  return out;
}

// 基准在哪个执行仓库里、分支之后又有几个提交
function measure(cand, projects) {
  for (const p of projects) {
    const repo = repoOf(p.repo);
    if (cand.repoHint && repo !== cand.repoHint) continue;
    const dir = path.join(PROJECTS, repo);
    if (!repo || !fs.existsSync(path.join(dir, '.git'))) continue;
    const full = git(dir, ['rev-parse', '--verify', '-q', `${cand.sha}^{commit}`]);
    if (!full) continue;
    const branch = branchOf(p.branch);
    const exists = (r) => branch && git(dir, ['rev-parse', '--verify', '-q', `${r}^{commit}`]);
    const originRef = exists(`origin/${branch}`) ? `origin/${branch}` : null;
    const localRef = exists(branch) ? branch : null;
    const at = git(dir, ['log', '-1', '--format=%cI', full]) || '';
    if (!originRef && !localRef) return { repo, sha: full.slice(0, 9), at, from: cand.from, state: 'unknown', why: '找不到执行分支' };
    const isAnc = (a, b) => git(dir, ['merge-base', '--is-ancestor', a, b]) !== null;
    const inOrigin = !!originRef && isAnc(full, originRef);
    const inLocal = !!localRef && isAnc(full, localRef);
    if (!inOrigin && !inLocal) return { repo, sha: full.slice(0, 9), at, from: cand.from, branch, state: 'diverged', why: '分支历史变了（基准不在分支上）' };
    // 比最新的代码：本地分支领先 origin（或分支还没推送）时比本地，否则比 origin
    const tipRef = inLocal && (!originRef || isAnc(originRef, localRef)) ? localRef : inOrigin ? originRef : localRef;
    // 基准只在本地分支上、origin 还没有：用户在推送前审代码时的常见状态，不算历史变了
    const unpushed = !inOrigin;
    const ahead = Number(git(dir, ['rev-list', '--count', '--no-merges', `${full}..${tipRef}`]) || 0);
    const latest = ahead ? git(dir, ['log', '-1', '--no-merges', '--format=%h%x1f%s%x1f%cI', tipRef]) : null;
    const [latestSha = '', latestSubject = '', latestAt = ''] = latest ? latest.split('\x1f') : [];
    return { repo, sha: full.slice(0, 9), at, from: cand.from, branch, state: ahead ? 'stale' : 'current', unpushed, ahead, latestSha, latestSubject, latestAt };
  }
  return null;
}

// pages：reviewPages 的结果；给每个能判断的页面加 basis
export function annotateBasis(pages, notesDir, ledger) {
  const projects = (Array.isArray(ledger?.projects) ? ledger.projects : []).filter((p) => p && typeof p === 'object' && p.repo);
  if (!projects.length) return pages;
  return pages.map((page) => {
    if (!/^tour(-|$)/.test(page.id) && !['report', 'spine'].includes(page.id)) return page;
    const found = candidates(page, notesDir, ledger)
      .map((c) => measure(c, projects))
      .filter(Boolean);
    if (!found.length) return page;
    // 多个候选时取提交时间最新的那个（报告里多轮的 basis）
    found.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return { ...page, basis: found[0] };
  });
}
