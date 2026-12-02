#!/usr/bin/env node
// 把旧地址（各需求以前自己开的端口）浏览器里存的审查标记，搬进审查台的标记文件 <单号>-审查/marks.json。
//
// 用法：
//   node tools/import-marks.mjs <单号> <导出文件.json> [--from 127.0.0.1:3173] [--write] [--force]
//
// - 导出文件：在旧地址的页面里把 localStorage 全部读出来存成 JSON。可以是 { "<key>": "<值>" }，
//   也可以是 { "origin": "...", "items": { "<key>": "<值>" } }。
// - 默认只试跑，打印打算怎么搬；加 --write 才真的写。
// - 只收这个需求现在的页面里用到的 key，并且按页面成组：一页的 key 要么一起搬，要么都不搬。
// - 标记文件里已经有这一页的任何一个 key（你在审查台里已经标过），整页跳过；--force 才覆盖，
//   覆盖时整页换成导出里的那一套（导出里没有的 key 从文件里删掉），不新旧混用。
// - 搬的时候别在浏览器里开着这一页：开着的页面下次存标记会把搬来的覆盖掉。
// - 每条写入都记进 marks-log.jsonl，带上来源。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadOne } from '../lib/ledger.mjs';
import { findNotesDir, reviewPages, pageKeys, readMarks, writeMarks, marksFile } from '../lib/notes.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const positional = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--from'));
const [key, exportFile] = positional;
if (!key || !exportFile) {
  console.error('用法：node tools/import-marks.mjs <单号> <导出文件.json> [--from <来源地址>] [--write] [--force]');
  process.exit(2);
}
const write = flag('--write');
const force = flag('--force');

const CONTROL = process.env.MPD_CONTROL_DIR || path.join(os.homedir(), 'LocalWork', 'Projects', 'mpd-control');
const tilde = (p) => p.replace(os.homedir(), '~');

const raw = JSON.parse(fs.readFileSync(exportFile, 'utf8'));
const items = raw && typeof raw.items === 'object' && raw.items ? raw.items : raw;
const from = opt('--from') || raw.origin || path.basename(exportFile);
for (const [k, v] of Object.entries(items)) if (typeof v !== 'string') throw new Error(`导出文件里 ${k} 的值不是字符串`);

const one = loadOne(CONTROL, key);
if (!one) throw new Error(`没有 ${key} 的台账`);
const notes = findNotesDir(key, String(one.ledger?.claudeThreads?.control?.sessionId || ''));
if (!notes) throw new Error(`找不到 ${key} 的笔记目录`);
const groups = pageKeys(notes, reviewPages(key, notes));
const marks = readMarks(key, notes) || { keys: {} };

console.log(`${key}：笔记目录 ${tilde(notes.dir)}`);
console.log(`来源：${from}；导出里有 ${Object.keys(items).length} 个 key`);
console.log(`标记文件：${tilde(marksFile(key, notes))}${readMarks(key, notes) ? '' : '（还没有）'}`);
console.log(write ? '模式：写入' : '模式：试跑（加 --write 才写）');
console.log('');

const used = new Set();
let written = 0;
for (const g of groups) {
  const present = g.keys.filter((k) => k in items);
  g.keys.forEach((k) => used.add(k));
  const existing = g.keys.filter((k) => k in marks.keys);
  let action;
  if (!present.length) action = '导出里没有这一页的标记，跳过';
  else if (existing.length && !force) action = `标记文件里已有 ${existing.join('、')}（审查台里标过），整页跳过；要覆盖加 --force`;
  else {
    const drop = force ? existing.filter((k) => !(k in items)) : [];
    action = `搬 ${present.length} 个：${present.map((k) => `${k}（${items[k].length} 字）`).join('、')}${drop.length ? `；文件里删掉导出没有的 ${drop.join('、')}` : ''}`;
  }
  console.log(`- ${g.label}  ${g.page}`);
  console.log(`  页面用到：${g.keys.join('、')}`);
  console.log(`  ${action}`);
  if (present.length && (!existing.length || force) && write) {
    const changes = Object.fromEntries(present.map((k) => [k, items[k]]));
    if (force) for (const k of existing) if (!(k in items)) changes[k] = null;
    writeMarks(key, notes, g.page, changes, { source: `从 ${from} 搬来` });
    written += present.length;
  }
}
const unused = Object.keys(items).filter((k) => !used.has(k));
if (unused.length) console.log(`\n现在的页面没用到、不搬：${unused.join('、')}`);
console.log(write ? `\n已写入 ${written} 个 key。` : '\n试跑结束，没有写任何文件。');
