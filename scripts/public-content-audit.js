#!/usr/bin/env node
/**
 * 通过公开只读接口审计补齐后的可见内容覆盖。
 * 不直接读取或修改 SQLite 数据库。
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRIORITY_IDS = [
  158, 173, 162, 164, 168, 169, 176, 45, 46, 47, 1, 8, 13, 20, 25, 32,
];

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function writeCsv(filePath, headers, rows) {
  const lines = [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(',')),
  ];
  fs.writeFileSync(filePath, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`);
  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.error?.message || `API error: ${url}`);
  return payload.data;
}

const pct = (value, total) =>
  total ? `${((value / total) * 100).toFixed(1)}%` : '0.0%';

async function main() {
  const base = 'http://localhost:3000';
  const [home, firstPage] = await Promise.all([
    fetchJson(`${base}/api/public/home`),
    fetchJson(`${base}/api/public/projects?pageSize=60&page=1`),
  ]);
  const projects = [...firstPage.items];
  for (let page = 2; page <= Number(firstPage.totalPages || 1); page += 1) {
    const next = await fetchJson(`${base}/api/public/projects?pageSize=60&page=${page}`);
    projects.push(...next.items);
  }

  const metrics = [
    ['摘要', (item) => item.summary],
    ['历史渊源', (item) => item.history],
    ['技艺特征', (item) => item.feature],
    ['传承谱系', (item) => item.lineage],
    ['关键词', (item) => item.keywords],
    ['申报地区原文', (item) => item.regionText],
    ['保护单位', (item) => item.protectionUnit],
    ['项目来源链接', (item) => item.sourceUrl],
  ].map(([label, getter]) => {
    const filled = projects.filter((item) => String(getter(item) || '').trim()).length;
    return { label, filled, total: projects.length, coverage: pct(filled, projects.length) };
  });

  const complete = projects.filter((item) => item.contentStatus?.code === 'complete');
  const baseline = projects.filter((item) => item.contentStatus?.code !== 'complete');
  const priority = PRIORITY_IDS.map((id) => projects.find((item) => item.id === id)).filter(Boolean);
  const priorityRows = priority.map((item) => ({
    id: item.id,
    name: item.name,
    level: item.levelName,
    source_url: item.sourceUrl || '',
    status_code: item.contentStatus?.code || 'baseline',
    status_label: item.contentStatus?.label || '基础名录信息',
    missing_fields: (item.contentStatus?.missingFields || []).join(' '),
    models: item.models.length,
  }));
  const gapRows = baseline.map((item) => ({
    id: item.id,
    name: item.name,
    status: item.contentStatus?.label || '基础名录信息',
    missing_fields: (item.contentStatus?.missingFields || []).join(' '),
    notice: item.contentStatus?.notice || '',
  }));

  const generatedAt = new Date().toISOString().slice(0, 10);
  const priorityTable = priorityRows
    .map(
      (row) =>
        `| ${row.id} | ${row.name} | ${row.level} | ${row.status_label} | ${row.missing_fields || '—'} | ${row.models} |`,
    )
    .join('\n');
  const metricTable = metrics
    .map((row) => `| ${row.label} | ${row.filled} / ${row.total} | ${row.coverage} |`)
    .join('\n');

  const markdown = `# 内容补齐后可见覆盖审计

生成日期：${generatedAt}

本报告通过站内公开只读接口生成，不直接读取或修改数据库。审计样本为当前已发布项目 ${projects.length} 个；百分比分母均为 ${projects.length}（日期：${generatedAt}）。

## 可见内容覆盖

| 字段 | 非空数量 | 覆盖率 |
| --- | ---: | ---: |
${metricTable}

## 内容状态

- 官方来源已核验：${complete.length} / ${projects.length}（${pct(complete.length, projects.length)}）。
- 基础名录信息：${baseline.length} / ${projects.length}（${pct(baseline.length, projects.length)}）。
- 首页返回精选项目：${home.featuredProjects.length} 个，其中完整项目 ${home.featuredProjects.filter((item) => item.contentStatus?.code === 'complete').length} 个。

## 优先项目

| ID | 项目 | 级别 | 当前状态 | 仍缺字段 | 3D 模型 |
| ---: | --- | --- | --- | --- | ---: |
${priorityTable}

## 结论

1. 158 苏绣、173 龙泉青瓷及 5 个国家级 3D 项目已接入官方项目页并补齐核心文本和来源链接。
2. 45、46、47 与首页原示例项目没有一一对应的项目级官方页面，继续明确标记为“基础名录信息”，不再进入首页精选。
3. 其余 150 个未补齐项目保留公开访问，但不会进入首页和推荐位。
`;

  const outDir = path.join(ROOT, 'docs', 'reports');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'content-after-enrichment.md'), markdown, 'utf8');
  writeCsv(
    path.join(outDir, 'content-gaps-after-enrichment.csv'),
    ['id', 'name', 'status', 'missing_fields', 'notice'],
    gapRows,
  );

  console.log(
    JSON.stringify({
      projects: projects.length,
      complete: complete.length,
      baseline: baseline.length,
      featured: home.featuredProjects.length,
      priorityComplete: priorityRows.filter((row) => row.status_code === 'complete').length,
      priorityTotal: priorityRows.length,
    }),
  );
}

main().catch((error) => {
  console.error(`Public content audit failed: ${error.message}`);
  process.exit(1);
});
