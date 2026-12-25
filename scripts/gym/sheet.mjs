// Contact sheet of the exercise drawings: every key image of every exercise, to check them by eye.
// Usage: node scripts/gym/sheet.mjs <out.png> [id or file prefix…]   (needs Chrome or Edge)
import './hooks.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const { EXERCISES } = await import('@/domain/gym/catalogue.ts');
const { ExerciseFigure } = await import('@/features/gym/figure/ExerciseFigure.tsx');
const { DEFAULT_LOOK } = await import('@/features/buddy/lookModel.ts');

const [out, ...filters] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/gym/sheet.mjs <out.png> [filter…]');
const chosen = EXERCISES.filter((e) => filters.length === 0 || filters.some((f) => e.id.startsWith(f) || e.pattern === f));
const WOMAN = { ...DEFAULT_LOOK, body: 'woman', hair: 'ponytail', skin: 3, hairColor: 0 };
// The still image is the second one: turned round, every frame gets its place and the crop of the whole loop.
const turned = (frames, k) => frames.map((_, n) => frames[(k - 1 + n + frames.length) % frames.length]);
const cell = (e, i, k) =>
  renderToStaticMarkup(createElement(ExerciseFigure, { animation: { ...e.animation, frames: turned(e.animation.frames, k) }, look: i % 2 ? WOMAN : DEFAULT_LOOK, width: 220, playing: false }));
const rows = chosen.map((e, i) => `<div class="e"><b>${e.id}</b> ${e.name}<div class="f">${e.animation.frames.map((_, k) => `<div>${cell(e, i, k)}</div>`).join('')}</div></div>`);
const html = `<meta charset="utf8"><style>body{margin:8px;font:13px sans-serif;display:flex;flex-wrap:wrap;gap:8px;background:#fff}.e{border:1px solid #ddd;padding:4px}.f{display:flex}.f svg{width:200px;height:167px}</style>${rows.join('')}`;
const page = path.resolve(`${out}.html`);
writeFileSync(page, html);
const browser = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome'].find(existsSync);
if (!browser) throw new Error(`No browser found: open ${page}`);
const height = Math.max(240, Math.ceil(chosen.length / 2) * 215 + 40);
execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=1700,${height}`, `--screenshot=${path.resolve(out)}`, `file:///${page.replaceAll('\\', '/')}`], { stdio: 'ignore' });
console.log(`${chosen.length} exercises → ${path.resolve(out)}`);
