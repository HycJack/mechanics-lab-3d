// 无头浏览器截图工具
//   node tools/shot.mjs --bench <id> --out shots/<id>-1.png [--az 32 --el 26 --zoom 1] [--ops '{...}'] [--params '{...}']
//        [--t 1.5] [--noise 0] [--nobg] [--size 1100x760] [--eval "js 表达式"] [--nobuild]
//   node tools/shot.mjs --url "file:///.../dist/index.html" --out shots/app.png [--eval "..."] [--wait 800]
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    const next = process.argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[k] = true;
    else { args[k] = next; i++; }
  }
}
const [W, H] = (args.size || '1100x760').split('x').map(Number);
const CHROME = [
  process.env.CHROME_PATH,
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => p && fs.existsSync(p));

let url = args.url;
if (!url) {
  const id = args.bench;
  if (!id) { console.error('need --bench <id> or --url'); process.exit(2); }
  if (!args.nobuild) execFileSync(process.execPath, [path.join(root, 'build.mjs'), '--preview-only', '--only', id], { stdio: 'inherit' });
  url = pathToFileURL(path.join(root, `dist/preview-${id}.html`)).href;
  const q = new URLSearchParams();
  for (const k of ['az', 'el', 'zoom', 'ops', 'params', 't', 'noise']) if (args[k] !== undefined) q.set(k, args[k]);
  if (args.nobg) q.set('bench', '0');
  const s = q.toString();
  if (s) url += '?' + s;
}

// Linux（GitHub runner 的容器）没有可用的沙箱，/dev/shm 也小
const LINUX_ARGS = process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [...LINUX_ARGS, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', '--hide-scrollbars', '--mute-audio', `--window-size=${W},${H}`],
});
let failed = false;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    const t = m.type();
    if (t === 'error' || t === 'warn' || args.verbose) console.log(`[console.${t}]`, m.text());
  });
  page.on('pageerror', (e) => { failed = true; console.log('[pageerror]', e.message); });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.waitForFunction('window.__ready === true', { timeout: 180000 });
  if (args.eval) {
    const r = await page.evaluate(args.eval);
    if (r !== undefined) console.log('[eval]', typeof r === 'string' ? r : JSON.stringify(r));
  }
  if (args.wait) await new Promise((r) => setTimeout(r, Number(args.wait)));
  const out = path.resolve(root, args.out || 'shots/shot.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  console.log('saved', path.relative(root, out));
} catch (e) {
  failed = true;
  console.error('[shot error]', e.message);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
