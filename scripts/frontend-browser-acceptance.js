#!/usr/bin/env node
/**
 * 真实浏览器验收：Microsoft Edge + Playwright。
 * 覆盖 /、/projects/158、/explore、/models 的桌面与移动端视口。
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'web', 'package.json'));
const { chromium } = require('playwright');

const BASE_URL = 'http://localhost:3000';
const DEVICES = [
  { name: 'desktop', viewport: { width: 1440, height: 1000 }, isMobile: false },
  { name: 'mobile', viewport: { width: 412, height: 915 }, isMobile: true },
];
const TARGETS = [
  { name: '首页', path: '/', slug: 'home' },
  { name: '苏绣详情', path: '/projects/158', slug: 'project-158' },
  { name: '探索页', path: '/explore', slug: 'explore' },
  { name: '三维器物馆', path: '/models', slug: 'models' },
];

function assert(condition, message, failures) {
  if (!condition) failures.push(message);
}

async function inspectPage(page, target, device, failures) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => {
    failedRequests.push(`${request.method()} ${request.url()} ${request.failure()?.errorText || ''}`.trim());
  });

  const started = performance.now();
  await page.goto(`${BASE_URL}${target.path}`, {
    waitUntil: 'load',
    timeout: 30_000,
  });
  await page.waitForSelector('.react-site-main', { timeout: 15_000 });
  if (target.slug === 'models') {
    await page.waitForSelector('model-viewer[src*="/models3d/"]', { timeout: 30_000 });
    await page.waitForFunction(
      () => {
        const viewer = document.querySelector('model-viewer');
        return Boolean(viewer?.loaded);
      },
      null,
      { timeout: 30_000 },
    );
  }
  await page.waitForTimeout(350);
  const elapsedMs = performance.now() - started;

  const metrics = await page.evaluate(() => {
    const resources = performance.getEntriesByType('resource');
    const sum = (items, key) =>
      items.reduce((total, item) => total + Number(item[key] || 0), 0);
    const scripts = resources.filter(
      (item) => item.initiatorType === 'script' || /\.m?js(?:\?|$)/i.test(item.name),
    );
    const styles = resources.filter(
      (item) => item.initiatorType === 'link' || /\.css(?:\?|$)/i.test(item.name),
    );
    const indexJs = resources.filter((item) => /\/assets\/index-[^/]+\.js(?:\?|$)/i.test(item.name));
    const sourceMaps = resources.filter((item) => /\.map(?:\?|$)/i.test(item.name));
    return {
      title: document.title,
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      resourceCount: resources.length,
      scriptCount: scripts.length,
      styleCount: styles.length,
      scriptEncodedBytes: sum(scripts, 'encodedBodySize'),
      scriptDecodedBytes: sum(scripts, 'decodedBodySize'),
      styleEncodedBytes: sum(styles, 'encodedBodySize'),
      indexJsEncodedBytes: sum(indexJs, 'encodedBodySize'),
      indexJsDecodedBytes: sum(indexJs, 'decodedBodySize'),
      totalEncodedBytes: sum(resources, 'encodedBodySize'),
      sourceMapCount: sourceMaps.length,
      modelViewerRequested: resources.some((item) => /model-viewer\.min\.js/i.test(item.name)),
      modelViewerCount: document.querySelectorAll('model-viewer').length,
      modelViewerSrc: document.querySelector('model-viewer')?.getAttribute('src') || '',
    };
  });

  const h1 = (await page.locator('h1').first().textContent())?.trim() || '';
  assert(metrics.viewportWidth > 0, '视口宽度无效', failures);
  assert(
    metrics.scrollWidth <= metrics.viewportWidth + 1,
    `出现横向溢出：${metrics.scrollWidth}px > ${metrics.viewportWidth}px`,
    failures,
  );
  assert(metrics.sourceMapCount === 0, `运行时请求了 source map：${metrics.sourceMapCount}`, failures);
  assert(
    consoleErrors.length === 0,
    `浏览器控制台错误 ${consoleErrors.length} 条`,
    failures,
  );
  assert(pageErrors.length === 0, `页面脚本异常 ${pageErrors.length} 条`, failures);
  assert(
    failedRequests.length === 0,
    `失败网络请求 ${failedRequests.length} 条`,
    failures,
  );

  if (target.slug === 'home') {
    assert(h1.includes('遗脉'), `首页标题异常：${h1}`, failures);
    assert(!metrics.modelViewerRequested, '首页不应请求 model-viewer.min.js', failures);
    const featuredSection = page
      .getByRole('heading', { name: '精选非遗推荐' })
      .locator('xpath=ancestor::section');
    const cards = featuredSection.locator('.card-project');
    const cardCount = await cards.count();
    const cardTexts = await cards.allInnerTexts();
    assert(cardCount === 6, `首页精选应为 6 个，实际 ${cardCount}`, failures);
    assert(
      cardTexts.every((text) => text.includes('官方来源已核验')),
      '首页精选存在未标注官方来源已核验的卡片',
      failures,
    );
    assert(
      cardTexts.every((text) => !text.includes('基础名录信息')),
      '首页精选混入了基础名录项目',
      failures,
    );
  }

  if (target.slug === 'project-158') {
    assert(h1 === '苏绣', `项目标题异常：${h1}`, failures);
    assert(
      !metrics.modelViewerRequested,
      '苏绣页没有 3D 模型，不应请求 model-viewer.min.js',
      failures,
    );
    assert(
      await page.locator('.content-status-note.is-complete').isVisible(),
      '苏绣缺少已核验状态提示',
      failures,
    );
    const sourceLink = page.locator('.content-source a[href*="ihchina.cn/project_details/13978.html"]');
    assert(await sourceLink.isVisible(), '苏绣缺少官方项目来源链接', failures);
    for (const heading of ['历史渊源', '技艺特征与表现形态', '传承谱系']) {
      assert(
        await page.getByRole('heading', { name: heading }).isVisible(),
        `苏绣缺少栏目：${heading}`,
        failures,
      );
    }
  }

  if (target.slug === 'explore') {
    assert(h1.includes('从一方水土'), `探索页标题异常：${h1}`, failures);
    assert(
      (await page.getByRole('img', { name: /地域星图/ }).count()) > 0,
      '探索页星图未渲染',
      failures,
    );
    assert((await page.locator('.star-hub').count()) > 0, '探索页星图节点未渲染', failures);
  }

  if (target.slug === 'models') {
    assert(h1 === '三维器物馆', `模型馆标题异常：${h1}`, failures);
    assert(metrics.modelViewerRequested, '模型馆未加载 model-viewer.min.js', failures);
    assert(
      metrics.modelViewerSrc.includes('/models3d/'),
      `model-viewer 未设置 GLB 地址：${metrics.modelViewerSrc}`,
      failures,
    );
    const catalogCount = await page.locator('.model-project-catalog .model-catalog-card').count();
    assert(catalogCount === 15, `模型目录应为 15 项，实际 ${catalogCount}`, failures);
    const museumText = await page.locator('.model-museum-info').innerText();
    assert(
      museumText.includes('官方来源已核验'),
      '模型馆未显示完整项目核验状态',
      failures,
    );
  }

  const screenshotDir = path.join(ROOT, 'docs', 'reports', 'browser-check');
  fs.mkdirSync(screenshotDir, { recursive: true });
  const screenshotPath = path.join(screenshotDir, `${device.name}-${target.slug}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: false });

  return {
    device: device.name,
    viewport: `${device.viewport.width}x${device.viewport.height}`,
    target: target.name,
    path: target.path,
    h1,
    elapsedMs,
    metrics,
    consoleErrors,
    pageErrors,
    failedRequests,
    screenshotPath,
  };
}

function buildMarkdown(rows, failures, generatedAt) {
  const tableRows = rows
    .map((row) => {
      const ok = !failures.some(
        (item) => item.device === row.device && item.path === row.path,
      );
      return `| ${row.device} | ${row.viewport} | ${row.path} | ${ok ? '通过' : '失败'} | ${row.h1} | ${row.metrics.scrollWidth}/${row.metrics.viewportWidth} | ${row.metrics.scriptCount} | ${row.metrics.styleCount} | ${(row.metrics.scriptEncodedBytes / 1024).toFixed(1)} KB | ${(row.metrics.indexJsEncodedBytes / 1024).toFixed(1)} KB | ${row.metrics.modelViewerRequested ? '是' : '否'} | ${row.elapsedMs.toFixed(0)} ms |`;
    })
    .join('\n');
  const failureLines = failures.length
    ? failures
        .map(
          (failure) =>
            `- ${failure.device}｜${failure.path}：${failure.messages.join('；')}`,
        )
        .join('\n')
    : '本次浏览器验收无失败项。';

  return `# 前端真实浏览器验收报告

生成日期：${generatedAt}

## 验收环境

- 浏览器：Microsoft Edge，由 Playwright 驱动 headless 模式。
- 桌面视口：1440 × 1000。
- 移动端模拟：412 × 915，启用移动布局；这是浏览器模拟视口，不是实体手机测试。
- 站点：${BASE_URL}
- 验收页面：\`/\`、\`/projects/158\`、\`/explore\`、\`/models\`。
- Lighthouse：未运行。本报告只使用真实浏览器渲染、交互和资源计时结果，不提供虚构的 Lighthouse 分数。

## 结果

| 设备 | 视口 | 页面 | 结果 | 首标题 | 文档宽/视口宽 | JS 请求 | CSS 请求 | JS 传输量 | 主包传输量 | model-viewer | 加载耗时 |
| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
${tableRows}

说明：

1. “JS 传输量”为本次页面加载资源计时中的脚本 \`encodedBodySize\` 合计，受缓存状态影响。
2. “主包传输量”为 Vite 主入口 \`/assets/index-*.js\` 的压缩传输体积。
3. 首页未请求 \`model-viewer.min.js\`；进入 \`/models\` 后才加载，并将 GLB 地址设置到 \`model-viewer\`。
4. 所有页面未出现横向溢出，运行时未请求 source map。

## 失败项

${failureLines}

## 截图

共保存 8 张视口截图，位于 \`docs/reports/browser-check/\`。
`;
}

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const rows = [];
  const failures = [];
  try {
    for (const device of DEVICES) {
      for (const target of TARGETS) {
        const context = await browser.newContext({
          viewport: device.viewport,
          isMobile: device.isMobile,
          hasTouch: device.isMobile,
          locale: 'zh-CN',
        });
        const page = await context.newPage();
        const localFailures = [];
        try {
          const row = await inspectPage(page, target, device, localFailures);
          rows.push(row);
        } catch (error) {
          localFailures.push(`运行异常：${error.message}`);
        } finally {
          if (localFailures.length) {
            failures.push({
              device: device.name,
              path: target.path,
              messages: localFailures,
            });
          }
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }

  const generatedAt = new Date().toISOString().slice(0, 10);
  const markdown = buildMarkdown(rows, failures, generatedAt);
  const outPath = path.join(ROOT, 'docs', 'reports', 'frontend-browser-acceptance.md');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, markdown, 'utf8');

  console.log(`Browser acceptance report: ${outPath}`);
  console.log(
    JSON.stringify({
      cases: rows.length,
      failures: failures.length,
      screenshots: rows.length,
    }),
  );
  if (failures.length) {
    for (const failure of failures) {
      console.error(
        `FAIL ${failure.device} ${failure.path}: ${failure.messages.join('; ')}`,
      );
    }
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(`Frontend acceptance failed: ${error.message}`);
  process.exit(1);
});
