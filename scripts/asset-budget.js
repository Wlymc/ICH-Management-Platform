#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) flags[key] = true;
    else {
      flags[key] = value;
      i += 1;
    }
  }
  return flags;
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function parseInitialRefs(html) {
  const refs = [];
  const pattern = /<(?:script|link)\b[^>]+(?:src|href)=["']([^"']+)["']/gi;
  for (const match of html.matchAll(pattern)) {
    refs.push(match[1]);
  }
  return [...new Set(refs)];
}

function resolvePublicUrl(root, url) {
  const pathname = String(url || '').split('?')[0];
  if (pathname.startsWith('/app/')) return path.join(root, 'public', 'app', pathname.slice('/app/'.length));
  if (pathname.startsWith('/assets/')) return path.join(root, 'public', pathname.slice('/assets/'.length));
  if (pathname.startsWith('/')) return path.join(root, 'public', pathname.slice(1));
  return null;
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  const outPath = path.resolve(
    String(flags.out || path.join(ROOT, 'docs', 'reports', 'asset-budget.md')),
  );
  const appDir = path.join(ROOT, 'public', 'app');
  const indexHtml = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
  const initialRefs = parseInitialRefs(indexHtml);
  const initialRows = [];
  for (const ref of initialRefs) {
    const target = resolvePublicUrl(ROOT, ref);
    if (!target || !fs.existsSync(target)) continue;
    const buffer = fs.readFileSync(target);
    initialRows.push({
      ref,
      raw: buffer.length,
      gzip: zlib.gzipSync(buffer, { level: 6 }).length,
      brotli: zlib.brotliCompressSync(buffer).length,
    });
  }

  const appFiles = walk(appDir);
  const byExt = {};
  for (const file of appFiles) {
    const ext = path.extname(file).toLowerCase() || '(none)';
    byExt[ext] = byExt[ext] || { count: 0, bytes: 0 };
    byExt[ext].count += 1;
    byExt[ext].bytes += fs.statSync(file).size;
  }

  const glbFiles = walk(path.join(ROOT, '3D模型')).filter(
    (file) => path.extname(file).toLowerCase() === '.glb',
  );
  const glbSizes = glbFiles.map((file) => fs.statSync(file).size);
  const totalGlb = glbSizes.reduce((sum, value) => sum + value, 0);
  const maxGlb = Math.max(0, ...glbSizes);
  const avgGlb = glbSizes.length ? totalGlb / glbSizes.length : 0;
  const sourceMaps = appFiles.filter((file) => file.endsWith('.map'));
  const initialHasModelViewer = initialRows.some((row) => row.ref.includes('model-viewer'));
  const initialJs = initialRows
    .filter((row) => row.ref.endsWith('.js'))
    .reduce((sum, row) => sum + row.raw, 0);
  const initialCss = initialRows
    .filter((row) => row.ref.endsWith('.css'))
    .reduce((sum, row) => sum + row.raw, 0);

  const markdown = `# 前端资源预算报告

生成日期：${new Date().toISOString().slice(0, 10)}

## 汇总

| 指标 | 当前值 |
| --- | ---: |
| 初始 JS 原始体积 | ${kb(initialJs)} |
| 初始 CSS 原始体积 | ${kb(initialCss)} |
| 首屏是否加载 model-viewer | ${initialHasModelViewer ? '是' : '否'} |
| Source map 文件 | ${sourceMaps.length} 个，${mb(sourceMaps.reduce((sum, file) => sum + fs.statSync(file).size, 0))} |
| GLB 总量 | ${glbFiles.length} 个，${mb(totalGlb)} |
| GLB 平均体积 | ${mb(avgGlb)} |
| GLB 最大体积 | ${mb(maxGlb)} |

## 首屏引用

| 资源 | 原始 | Gzip | Brotli |
| --- | ---: | ---: | ---: |
${initialRows.map((row) => `| ${row.ref} | ${kb(row.raw)} | ${kb(row.gzip)} | ${kb(row.brotli)} |`).join('\n')}

## App 目录文件

| 扩展名 | 数量 | 总量 |
| --- | ---: | ---: |
${Object.entries(byExt).sort((a, b) => b[1].bytes - a[1].bytes).map(([ext, data]) => `| ${ext} | ${data.count} | ${mb(data.bytes)} |`).join('\n')}

## 检查项

- 初始 JS 原始体积不超过 500 KB。
- 初始 CSS 原始体积不超过 150 KB。
- 首屏不加载 model-viewer。
- 生产目录 source map 为 0。
`;

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, markdown, 'utf8');
  console.log(`Asset budget written: ${outPath}`);
  console.log(
    `initialJs=${kb(initialJs)} initialCss=${kb(initialCss)} modelViewer=${initialHasModelViewer} maps=${sourceMaps.length}`,
  );
  console.log(`glb=${mb(totalGlb)} avg=${mb(avgGlb)} max=${mb(maxGlb)}`);
  console.log(
    JSON.stringify({
      initialJsBytes: initialJs,
      initialCssBytes: initialCss,
      initialHasModelViewer,
      sourceMapFiles: sourceMaps.length,
      glbCount: glbFiles.length,
      glbBytes: totalGlb,
    }),
  );
}

try {
  main();
} catch (error) {
  console.error(`Asset budget failed: ${error.message}`);
  process.exit(1);
}
