// 构建脚本
//   node build.mjs             → dist/index.html（完整应用，单文件自包含，双击即可打开）
//   node build.mjs --preview   → 另外为每个试验台构建独立预览页 dist/preview-<id>.html
//   node build.mjs --preview-only --only <id>   → 只构建一个预览页（截图工具用）
//   node build.mjs --dev       → 不压缩，便于调试
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const dev = argv.includes('--dev');
// 不设 legalComments：esbuild 打包时默认把 @license 之类的版权声明留在产物末尾（three.js 是 MIT，必须带着）
const common = { bundle: true, format: 'iife', minify: !dev, write: false, target: ['es2020'], charset: 'utf8', logLevel: 'warning' };
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');

async function buildApp() {
  const r = await build({ ...common, entryPoints: [path.join(root, 'src/main.js')] });
  const js = safe(r.outputFiles[0].text);
  const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
  let html = fs.readFileSync(path.join(root, 'src/index.template.html'), 'utf8');
  html = html.replace('/*__INLINE_CSS__*/', () => css).replace('/*__INLINE_JS__*/', () => js);
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist/index.html'), html);
  console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`);
}

async function buildPreviews() {
  const dir = path.join(root, 'src/benches');
  const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
  let files = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js');
  files = only ? files.filter((f) => f === `${only}.js`) : files.filter((f) => !f.startsWith('_'));
  if (only && !files.length) {
    console.error(`没有这个试验台：${only}`);
    process.exit(2);
  }
  const tpl = fs.readFileSync(path.join(root, 'src/preview.html'), 'utf8');
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  for (const f of files) {
    const id = path.basename(f, '.js');
    const r = await build({
      ...common,
      entryPoints: [path.join(root, 'src/preview.js')],
      plugins: [{ name: 'virtual-bench', setup(b) { b.onResolve({ filter: /^virtual:bench$/ }, () => ({ path: path.join(dir, f) })); } }],
    });
    const html = tpl.replace('/*__INLINE_JS__*/', () => safe(r.outputFiles[0].text));
    fs.writeFileSync(path.join(root, `dist/preview-${id}.html`), html);
    console.log(`dist/preview-${id}.html`);
  }
}

const t0 = Date.now();
if (!argv.includes('--preview-only')) await buildApp();
if (argv.includes('--preview') || argv.includes('--preview-only')) await buildPreviews();
console.log(`done in ${Date.now() - t0} ms`);
