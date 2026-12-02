// test 构建：在做的需求，执行分支合进 test 以后，GitLab 上 test 分支的流水线跑到哪了、本需求的代码部署上去没有。
// 和 MPD 规则「Test Build Reminder」同一个口径：用 glab api 查 test 分支的流水线；只读，不触发、不重跑任何流水线，git 也不 fetch。
// 判断「含本需求代码」用本机 git：执行分支的提交是那次流水线提交的祖先。
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECTS = process.env.MPD_PROJECTS_DIR || path.join(os.homedir(), 'LocalWork', 'Projects');
const TTL = 30_000;
const GLAB = [process.env.MPD_GLAB_BIN, 'glab', '/opt/homebrew/bin/glab', '/usr/local/bin/glab'].filter(Boolean);
const RUNNING = new Set(['created', 'waiting_for_resource', 'preparing', 'pending', 'running', 'scheduled', 'manual']);

function run(cmd, args, timeout = 10000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { encoding: 'utf8', timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve(err ? { ok: false, code: err.code, out: '' } : { ok: true, code: 0, out: stdout.trim() }));
  });
}
const git = (dir, args) => run('git', ['-C', dir, ...args], 8000);

const cache = new Map();
async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

let glabBin = null;
async function glabApi(endpoint) {
  for (const bin of glabBin ? [glabBin] : GLAB) {
    const r = await run(bin, ['api', endpoint], 15000);
    if (r.ok) {
      glabBin = bin;
      try {
        return { ok: true, data: JSON.parse(r.out) };
      } catch {
        return { ok: false, error: 'glab 返回的不是 JSON' };
      }
    }
    if (glabBin) return { ok: false, error: 'glab api 调用失败（检查 glab auth status）' };
  }
  return { ok: false, error: '找不到 glab，或 glab api 调用失败（检查 glab auth status）' };
}

// 仓库在 GitLab 上的项目路径，从 origin 地址里取
async function projectPath(dir) {
  const r = await git(dir, ['remote', 'get-url', 'origin']);
  if (!r.ok) return null;
  return r.out.replace(/^(https?:\/\/[^/]+\/|git@[^:]+:)/, '').replace(/\.git$/, '');
}

async function testPipelines(dir) {
  return cached(`p:${dir}`, async () => {
    const proj = await projectPath(dir);
    if (!proj) return { ok: false, error: '读不到 origin 地址' };
    const r = await glabApi(`projects/${encodeURIComponent(proj)}/pipelines?ref=test&per_page=8`);
    if (!r.ok) return r;
    const list = (Array.isArray(r.data) ? r.data : []).map((p) => ({ id: p.id, status: String(p.status || ''), sha: String(p.sha || ''), url: String(p.web_url || ''), at: String(p.updated_at || p.created_at || '') }));
    return { ok: true, list };
  });
}

// tip 是不是 sha 的祖先：true / false / null（本机没有那个提交，判断不了）
async function contains(dir, tip, sha) {
  return cached(`c:${dir}:${tip}:${sha}`, async () => {
    const r = await git(dir, ['merge-base', '--is-ancestor', tip, sha]);
    if (r.ok) return true;
    return r.code === 1 ? false : null;
  });
}

const branchOf = (s) => String(s || '').trim().split(/[\s（(，,；;]/)[0];
const repoOf = (s) => String(s || '').trim().split(/[\s（(]/)[0];

// 一个执行分支：没合进 test 的返回 null（不显示）
async function checkOne(repo, branchText) {
  const branch = branchOf(branchText);
  const dir = path.join(PROJECTS, repo || '');
  if (!repo || !branch || !fs.existsSync(path.join(dir, '.git'))) return null;
  let tip = null;
  for (const ref of [`origin/${branch}`, branch]) {
    const r = await git(dir, ['rev-parse', '--verify', '-q', `${ref}^{commit}`]);
    if (r.ok) {
      tip = r.out;
      break;
    }
  }
  if (!tip) return null;
  const inTest = await git(dir, ['merge-base', '--is-ancestor', tip, 'origin/test']);
  if (!inTest.ok) return null;
  // 「构建了什么」：本需求分支最新一次提交的说明和时间，人一看就知道是哪次改动
  const tipLog = await git(dir, ['log', '-1', '--format=%s%x1f%cI', tip]);
  const [subject = '', tipAt = ''] = tipLog.ok ? tipLog.out.split('\x1f') : [];
  const base = { repo, branch, tip: tip.slice(0, 9), subject, tipAt };
  const p = await testPipelines(dir);
  if (!p.ok) return { ...base, state: 'unknown', why: p.error };
  const flags = await Promise.all(p.list.map((x) => contains(dir, tip, x.sha)));
  const withFlag = p.list.map((x, i) => ({ ...x, has: flags[i] }));
  const lastSuccess = withFlag.find((x) => x.status === 'success');
  const latestHas = withFlag.find((x) => x.has === true);
  const pick = (x) => (x ? { id: x.id, status: x.status, url: x.url, at: x.at, sha: x.sha.slice(0, 9) } : null);
  const titled = async (x) => {
    const o = pick(x);
    if (!o) return o;
    const s = await git(dir, ['log', '-1', '--format=%s', x.sha]);
    return { ...o, title: s.ok ? s.out : '' };
  };
  const latest = pick(withFlag[0]);
  if (lastSuccess && lastSuccess.has === true) {
    // 已部署：最近一次成功的构建里有本需求的代码；之后若有新的构建在跑或失败，一并带上
    const newer = withFlag[0] && withFlag[0].id !== lastSuccess.id ? latest : null;
    return { ...base, state: 'deployed', pipeline: await titled(lastSuccess), newer };
  }
  if (latestHas && RUNNING.has(latestHas.status)) return { ...base, state: 'building', pipeline: await titled(latestHas) };
  if (latestHas && (latestHas.status === 'failed' || latestHas.status === 'canceled')) return { ...base, state: 'failed', pipeline: await titled(latestHas) };
  if (withFlag.some((x) => x.has === null)) return { ...base, state: 'unknown', why: '本机没有流水线对应的提交（本机记录可能比远端旧）', pipeline: latest };
  return { ...base, state: 'waiting', why: '已合进 test，还没有对应的流水线', pipeline: latest };
}

// 并发跑，最多同时 limit 个
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

// demands: [{ key, name, stage, projects }] → 每个合进 test 的执行分支一条
export async function buildStatus(demands) {
  const jobs = [];
  for (const d of demands) {
    for (const p of Array.isArray(d.projects) ? d.projects : []) {
      if (p && typeof p === 'object' && p.repo) jobs.push({ d, repo: repoOf(p.repo), branch: p.branch });
    }
  }
  const results = await pool(jobs, 4, async (j) => {
    const r = await checkOne(j.repo, j.branch);
    return r ? { key: j.d.key, name: j.d.name, stage: j.d.stage, ...r } : null;
  });
  const items = results.filter(Boolean);
  // 同一个需求同一个仓库可能有多个分支，各留一条；按构建时间新的在前
  items.sort((a, b) => String(b.pipeline?.at || '').localeCompare(String(a.pipeline?.at || '')));
  return { at: new Date().toISOString(), ok: !items.some((x) => x.state === 'unknown' && /glab/.test(x.why || '')), items };
}
