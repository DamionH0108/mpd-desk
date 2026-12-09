// 问卷：控制台只读两样东西。
// 1. 问卷状态：跑问卷工具的命令行 `asks <单号>`（它自己读登录配置，控制台不碰 token），缓存 60 秒
// 2. 问卷链接：问卷工具只在生成时给一次，总控生成后写进本目录 asks/<单号>.json（只在本机，不进版本库）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ASKS = process.env.MPD_ASKS_DIR || path.join(here, '..', 'asks');
const KEY_RE = /^[A-Za-z][A-Za-z0-9_-]{0,40}$/;

// 本机配置 local.json（不进版本库，没有也能跑）：
//   asksPluginDir     问卷工具的目录，下一层是版本号，命令行在 <版本>/runtime/cli.js
//   asksToolName      「让总控处理」复制的话里怎么称呼它，不写就叫「问卷工具」
//   asksMergeCommand  总控合并已填问卷用的命令，同样写进那段话
const LOCAL = process.env.MPD_LOCAL_CONFIG || path.join(here, '..', 'local.json');
function localConfig() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL, 'utf8')) || {};
  } catch {
    return {};
  }
}

// 本机问卷链接：{ "<编号>": { "url": "https://…", "questions": 4, "items": [生成问卷时交给 create_ask 的题目] } }
export function askLink(key, id) {
  if (!KEY_RE.test(key)) return null;
  try {
    const all = JSON.parse(fs.readFileSync(path.join(ASKS, `${key}.json`), 'utf8'));
    const v = all && all[String(id)];
    return v && /^https:\/\/\S+$/.test(String(v.url || '')) ? { url: String(v.url), questions: Number(v.questions) || 0, items: askItems(v.items) } : null;
  } catch {
    return null;
  }
}

// 题目只给页面看：题号、题目、引文、选项（第一个是推荐），都截短；问卷工具会自动加「其他」「暂时定不了」
const cut = (v, n) => String(v ?? '').trim().slice(0, n);
function askItems(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 10).map((q) => ({
    qid: cut(q && q.qid, 12),
    title: cut(q && (q.title || q.question), 400),
    quotes: (Array.isArray(q && q.quotes) ? q.quotes : []).slice(0, 3).map((x) => cut(typeof x === 'string' ? x : x && (x.text || x.quote), 300)).filter(Boolean),
    options: (Array.isArray(q && q.options) ? q.options : []).slice(0, 6).map((o) => (typeof o === 'string' ? { label: cut(o, 120), description: '' } : { label: cut(o && o.label, 120), description: cut(o && o.description, 300) })).filter((o) => o.label),
  })).filter((q) => q.title);
}

// 给页面的问卷：有没有链接、题目（不带链接本身）
function localPart(key, id) {
  const v = askLink(key, id);
  return { hasLink: Boolean(v), items: v ? v.items : [] };
}

// 问卷工具的命令行：MPD_ASKS_CLI 指定，否则取 local.json 里 asksPluginDir 目录下版本最新的一个
function asksCli() {
  if (process.env.MPD_ASKS_CLI) return process.env.MPD_ASKS_CLI;
  const root = String(localConfig().asksPluginDir || '').replace(/^~(?=\/)/, os.homedir());
  if (!root) return '';
  let vers = [];
  try {
    vers = fs.readdirSync(root).filter((v) => /^\d+(\.\d+)*$/.test(v));
  } catch {
    return '';
  }
  const num = (v) => v.split('.').map(Number);
  vers.sort((a, b) => {
    const x = num(a);
    const y = num(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  });
  for (const v of vers.reverse()) {
    const f = path.join(root, v, 'runtime', 'cli.js');
    if (fs.existsSync(f)) return f;
  }
  return '';
}

function run(args, timeoutMs = 20000) {
  return new Promise((resolve) => {
    const cli = asksCli();
    if (!cli) return resolve({ code: -1, out: '', err: '没配问卷工具（local.json 的 asksPluginDir）' });
    let out = '';
    let err = '';
    const child = spawn(process.execPath, [cli, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.stdout.on('data', (c) => (out += c));
    child.stderr.on('data', (c) => (err += c));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: -1, out, err: e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
  });
}

export const ASK_STATUS = { open: '还没填', answered: '已填', expired: '已过期', revoked: '已撤回' };

// 每题结果：问卷工具的命令行打印成 Q6:D21（定了，决策编号）或 Q7:skipped 这类
export const OUTCOME = { resolved: '已定', skipped: '暂时定不了', ignored: '已在别处定了', proposed: '待负责人批准' };

// `asks` 每份问卷一行：
//   #32 张三（产品） open Q1、Q2、Q3
//   #33 张三（设计） answered·待合并 Q6、Q7 → Q6:D21 Q7:skipped
export function parseAsks(text) {
  const asks = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    const m = /^#(\d+)\s+(.+?)\s+(open|answered|expired|revoked)(·待合并)?(?:\s+(.*))?$/.exec(line) || /^#(\d+)\s+(.+?)\s+([a-z_]+)(·待合并)?(?:\s+(.*))?$/.exec(line);
    if (!m) continue;
    const [qpart, rpart = ''] = String(m[5] || '').split('→');
    const results = rpart
      .trim()
      .split(/\s+/)
      .map((x) => /^(Q\d+):(\S+)$/.exec(x))
      .filter(Boolean)
      .map(([, qid, r]) => ({ qid, decision: /^D\d+$/.test(r) ? r : '', outcome: /^D\d+$/.test(r) ? 'resolved' : r }));
    asks.push({ id: Number(m[1]), who: m[2].trim(), status: m[3], unmerged: Boolean(m[4]), qids: qpart.split(/[、,，\s]+/).filter((q) => /^Q\d+$/.test(q)), results });
  }
  return asks;
}

const cache = new Map();
export async function listAsks(key) {
  if (!KEY_RE.test(key)) return { ok: false, asks: [] };
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const r = await run(['asks', key]);
  const cfg = localConfig();
  const value = r.code === 0 ? { ok: true, asks: parseAsks(r.out).map((a) => ({ ...a, ...localPart(key, a.id) })), tool: { name: cfg.asksToolName || '', mergeCommand: cfg.asksMergeCommand || '' } } : { ok: false, asks: [], error: (r.err || r.out).trim().split('\n').pop() || '问卷工具读不出来' };
  cache.set(key, { at: Date.now(), value });
  return value;
}
export const forgetAsks = (key) => cache.delete(key);
