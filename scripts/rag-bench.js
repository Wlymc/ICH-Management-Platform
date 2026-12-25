#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { all, get } from '../src/db.js';
import { ragSearch } from '../src/rag.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DATASET = path.join(ROOT, 'docs', 'eval', 'rag-ground-truth-v1.json');
const STRATEGIES = ['baseline', 'expand', 'rerank'];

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

function regionTreeIds(provinceName) {
  const row = get('SELECT id FROM region WHERE name = ? LIMIT 1', [provinceName]);
  if (!row) return [];
  return all(
    `WITH RECURSIVE region_tree(id) AS (
       SELECT id FROM region WHERE id = ?
       UNION ALL
       SELECT r.id FROM region r
       JOIN region_tree parent ON r.parent_id = parent.id
     )
     SELECT id FROM region_tree`,
    [row.id],
  ).map((item) => Number(item.id));
}

function resolveExpected(caseItem) {
  if (Array.isArray(caseItem.expected_ids)) return caseItem.expected_ids.map(Number);
  const filter = caseItem.expected_filter || {};
  const where = ["p.status = 'published'"];
  const params = [];
  if (filter.category_name) {
    where.push('c.name = ?');
    params.push(filter.category_name);
  }
  if (filter.province_name) {
    const ids = regionTreeIds(filter.province_name);
    if (!ids.length) return [];
    where.push(`p.region_id IN (${ids.map(() => '?').join(', ')})`);
    params.push(...ids);
  }
  return all(
    `SELECT p.id
     FROM project p
     LEFT JOIN heritage_category c ON c.id = p.category_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.id`,
    params,
  ).map((item) => Number(item.id));
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function evaluateCase(caseItem, strategy, expectedIds) {
  const started = performance.now();
  const results = ragSearch(caseItem.query, {
    limit: 5,
    strategy,
  });
  const elapsedMs = performance.now() - started;
  const expectedSet = new Set(expectedIds);
  const isNoAnswer = caseItem.category === '无答案';
  const returnedProjectIds = results
    .filter((item) => item.type === 'project')
    .map((item) => Number(item.id));
  const firstRelevantRank = results.findIndex(
    (item) => item.type === 'project' && expectedSet.has(Number(item.id)),
  );
  let top1 = false;
  let recallAt5 = 0;
  let mrrAt5 = 0;
  let falsePositive = false;

  if (isNoAnswer) {
    falsePositive = results.length > 0;
    top1 = !falsePositive;
    recallAt5 = falsePositive ? 0 : 1;
    mrrAt5 = falsePositive ? 0 : 1;
  } else {
    const first = results[0];
    top1 = Boolean(first && first.type === 'project' && expectedSet.has(Number(first.id)));
    const hits = returnedProjectIds.slice(0, 5).filter((id) => expectedSet.has(id)).length;
    recallAt5 = expectedSet.size ? hits / Math.min(5, expectedSet.size) : 0;
    mrrAt5 = firstRelevantRank >= 0 && firstRelevantRank < 5 ? 1 / (firstRelevantRank + 1) : 0;
  }

  return {
    caseId: caseItem.id,
    category: caseItem.category,
    query: caseItem.query,
    expectedIds,
    returnedIds: results.map((item) => `${item.type}:${item.id}`),
    returnedProjectIds,
    top1,
    recallAt5,
    mrrAt5,
    falsePositive,
    elapsedMs,
    confidence: results[0]?.confidence || '',
  };
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function writeCsv(filePath, rows) {
  const headers = [
    'strategy',
    'case_id',
    'category',
    'query',
    'expected_ids',
    'returned',
    'top1',
    'recall_at_5',
    'mrr_at_5',
    'false_positive',
    'latency_ms',
    'confidence',
  ];
  const lines = [
    headers.join(','),
    ...rows.map((row) =>
      [
        row.strategy,
        row.caseId,
        row.category,
        row.query,
        row.expectedIds.join('|'),
        row.returnedIds.join('|'),
        row.top1 ? '1' : '0',
        row.recallAt5.toFixed(4),
        row.mrrAt5.toFixed(4),
        row.falsePositive ? '1' : '0',
        row.elapsedMs.toFixed(2),
        row.confidence,
      ]
        .map(csvCell)
        .join(','),
    ),
  ];
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  const datasetPath = path.resolve(String(flags.dataset || DEFAULT_DATASET));
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  const cases = Array.isArray(dataset.cases) ? dataset.cases : [];
  if (!cases.length) throw new Error('评测集为空');
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 13);
  const outputPath = path.resolve(
    String(flags.out || path.join(ROOT, 'exports', `rag-eval-${stamp}.csv`)),
  );

  const allRows = [];
  const summary = [];
  for (const strategy of STRATEGIES) {
    const rows = cases.map((caseItem) =>
      evaluateCase(caseItem, strategy, resolveExpected(caseItem)),
    );
    allRows.push(...rows.map((row) => ({ ...row, strategy })));
    const answerRows = rows.filter((row) => row.category !== '无答案');
    const noAnswerRows = rows.filter((row) => row.category === '无答案');
    const latencies = rows.map((row) => row.elapsedMs);
    summary.push({
      strategy,
      cases: rows.length,
      top1: answerRows.filter((row) => row.top1).length / Math.max(answerRows.length, 1),
      recallAt5: rows.reduce((sum, row) => sum + row.recallAt5, 0) / rows.length,
      mrrAt5: answerRows.reduce((sum, row) => sum + row.mrrAt5, 0) / Math.max(answerRows.length, 1),
      noAnswerFalsePositive:
        noAnswerRows.filter((row) => row.falsePositive).length / Math.max(noAnswerRows.length, 1),
      avgMs: latencies.reduce((sum, value) => sum + value, 0) / Math.max(latencies.length, 1),
      p95Ms: percentile(latencies, 95),
    });
  }
  writeCsv(outputPath, allRows);
  if (flags['summary-out']) {
    const summaryPath = path.resolve(String(flags['summary-out']));
    const markdown = `# RAG 检索评测汇总

生成日期：${new Date().toISOString().slice(0, 10)}

评测集：${path.relative(ROOT, datasetPath)}

题目数量：${cases.length}

## 策略对比

| 策略 | Top1 | Recall@5 | MRR@5 | 无答案误召回 | 平均耗时 | P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${summary
  .map(
    (item) =>
      `| ${item.strategy} | ${(item.top1 * 100).toFixed(1)}% | ${(item.recallAt5 * 100).toFixed(1)}% | ${item.mrrAt5.toFixed(3)} | ${(item.noAnswerFalsePositive * 100).toFixed(1)}% | ${item.avgMs.toFixed(2)} ms | ${item.p95Ms.toFixed(2)} ms |`,
  )
  .join('\n')}

## 说明

- baseline 保留原 FTS5/LIKE 与关键词补全行为。
- expand 增加别名、地区与结构化候选扩展，但保持原加入顺序。
- rerank 在扩展候选池上按标题、编号、关键词、摘要、类别和地区统一重排。
- 该评测集由当前数据库构造，用于版本间回归对比，不等同于完全独立的盲测集。
`;
    fs.mkdirSync(path.dirname(summaryPath), { recursive: true });
    fs.writeFileSync(summaryPath, markdown, 'utf8');
    console.log(`Summary: ${summaryPath}`);
  }

  console.log('RAG retrieval benchmark');
  console.log(`  dataset=${datasetPath}`);
  console.log(`  cases=${cases.length}`);
  console.log('');
  for (const item of summary) {
    console.log(
      `${item.strategy.padEnd(8)} Top1=${(item.top1 * 100).toFixed(1)}% ` +
        `Recall@5=${(item.recallAt5 * 100).toFixed(1)}% ` +
        `MRR@5=${item.mrrAt5.toFixed(3)} ` +
        `NoAnswerFP=${(item.noAnswerFalsePositive * 100).toFixed(1)}% ` +
        `avg=${item.avgMs.toFixed(2)}ms p95=${item.p95Ms.toFixed(2)}ms`,
    );
  }
  console.log('');
  console.log(`CSV: ${outputPath}`);
}

try {
  main();
} catch (error) {
  console.error(`RAG benchmark failed: ${error.message}`);
  process.exit(1);
}
