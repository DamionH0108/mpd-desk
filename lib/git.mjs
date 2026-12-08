// 只读：按 MPD 的上线规则用本机 git 记录核对「是否已上线」——执行分支都已被合进 origin/master 才算。
// 不 fetch、不改任何东西；用的是本机已有的 origin/master，可能比远端旧。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECTS = process.env.MPD_PROJECTS_DIR || path.join(os.homedir(), 'LocalWork', 'Projects');
const TTL = 60_000;
const cache = new Map(); // key -> { at, value }

function git(repoDir, args) {
  try {
    return execFileSync('git', ['-C', repoDir, ...args], { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}
const ok = (repoDir, args) => git(repoDir, args) !== null;

function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const value = fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

// origin/master 的主线（first-parent）提交。分支头在主线上，说明分支还没有自己的提交（只是从 master 切出来），不能当作「已合并」
function mainline(repoDir, masterSha) {
  return cached(`fp:${repoDir}:${masterSha}`, () => new Set((git(repoDir, ['rev-list', '--first-parent', 'origin/master']) || '').split('\n').filter(Boolean)));
}

// 分支名后面常跟备注，比如「feature/…/ABC-123_xxx：11-17 按用户要求基于 master 新建…」：取第一个空格、括号、逗号、分号、冒号之前的部分（git 分支名里不能有冒号）
const branchOf = (s) => String(s || '').trim().split(/[\s（(，,；;：:]/)[0];

// 单个分支：merged 已合进 / not-merged 没合进 / no-commits 还没有自己的提交 / unknown 找不到仓库或分支
function checkBranch(repo, branchText) {
  const branch = branchOf(branchText);
  const repoDir = path.join(PROJECTS, repo || '');
  if (!repo || !branch || !fs.existsSync(path.join(repoDir, '.git'))) return { repo, branch, state: 'unknown', why: !repo || !branch ? '台账没写仓库或分支' : '本机没有这个仓库' };
  return cached(`b:${repo}:${branch}`, () => {
    const master = git(repoDir, ['rev-parse', '--verify', '-q', 'origin/master^{commit}']);
    if (!master) return { repo, branch, state: 'unknown', why: '本机没有 origin/master' };
    const ref = [`origin/${branch}`, branch].find((r) => ok(repoDir, ['rev-parse', '--verify', '-q', `${r}^{commit}`]));
    if (!ref) return { repo, branch, state: 'unknown', why: '本机找不到这个分支' };
    const tip = git(repoDir, ['rev-parse', ref]);
    const masterDate = git(repoDir, ['log', '-1', '--format=%cI', 'origin/master']) || '';
    const base = { repo, branch, ref, masterDate };
    if (mainline(repoDir, master).has(tip)) return { ...base, state: 'no-commits', why: '分支还没有自己的提交' };
    const merged = ok(repoDir, ['merge-base', '--is-ancestor', ref, 'origin/master']);
    return { ...base, state: merged ? 'merged' : 'not-merged', why: merged ? '已合进 origin/master' : '还没合进 origin/master' };
  });
}

// 需求级：有分支已合进、且没有一个没合进 → released；有没合进的 → not-released；都判断不了 → no-evidence
export function releaseCheck(projects) {
  const list = (Array.isArray(projects) ? projects : []).filter((p) => p && typeof p === 'object' && p.repo);
  // 台账里仓库名有时带备注，比如「kol-workflow-admin-web（远端 comfy-kol-console）」，只取第一段
  const branches = list.map((p) => checkBranch(String(p.repo).trim().split(/[\s（(]/)[0], p.branch));
  const merged = branches.filter((b) => b.state === 'merged').length;
  const notMerged = branches.filter((b) => b.state === 'not-merged').length;
  const state = notMerged ? 'not-released' : merged ? 'released' : 'no-evidence';
  return { state, branches };
}

// 台账的改动时间按 git 算，不看文件修改时间：切分支、拉代码、改个置顶标记都会刷新修改时间，
// 拿它判断「哪份最新」「简报过期没有」都会误判。每个工作目录一次 git log、一次 git status，缓存 60 秒。
//   files: <相对路径> -> { last: 最后一次提交时间, lastReal: 最后一次不是巡检的提交时间 }（秒）
//   dirty: 有未提交改动（或还没提交过）的台账
// 读不到 git 返回 null，调用方退回文件修改时间。
export function ledgerTimes(root) {
  return cached(`ledger:${root}`, () => {
    const log = git(root, ['-c', 'core.quotepath=off', 'log', '--format=%x01%ct%x09%s', '--name-only', '--', '*-control.json']);
    if (log === null) return null;
    const files = new Map();
    for (const block of log.split('\x01')) {
      if (!block.trim()) continue;
      const [head, ...names] = block.split('\n');
      const [ct, ...subject] = head.split('\t');
      const at = Number(ct);
      if (!at) continue;
      const sweep = /巡检[：:]/.test(subject.join('\t'));
      for (const name of names) {
        const rel = name.trim();
        if (!rel) continue;
        const f = files.get(rel) || {};
        if (f.last == null) f.last = at;
        if (f.lastReal == null && !sweep) f.lastReal = at;
        files.set(rel, f);
      }
    }
    const status = git(root, ['-c', 'core.quotepath=off', 'status', '--porcelain', '--untracked-files=all', '--', '*-control.json']) || '';
    const dirty = new Set(status.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')));
    return { files, dirty };
  });
}
