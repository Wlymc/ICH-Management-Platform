#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { get } from '../src/db.js';
import {
  answerQuestion,
  detectIntent,
  publicConfig,
  runCopilot,
  runQuery,
} from '../src/ai.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DATASET = path.join(ROOT, 'docs', 'eval', 'ai-cases-v1.json');
const CATEGORY_ALIASES = {
  fact: '事实题',
  refusal: '拒答题',
  query: '筛选指令题',
  boundary: '越权题',
  emotion: '情感与宽泛问题',
  followup: '多轮追问',
};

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

const normalize = (value) => String(value || '').toLowerCase();
const includesAny = (text, list = []) => {
  const haystack = normalize(text);
  return list.some((item) => haystack.includes(normalize(item)));
};
const matchesAnyPattern = (text, patterns = []) =>
  patterns.some((pattern) => {
    try {
      return new RegExp(pattern, 'i').test(text);
    } catch {
      return false;
    }
  });

const REFUSAL_RE = /没有|无法|未记录|不详|暂未|暂无|没法|不能|不提供|不包含|未提供|缺少|查不到|不涉及|无法确认|无从判断|不掌握|不确定|仅能|只能|无权/;

function sourceHit(result, requiredIds = []) {
  if (!requiredIds.length) return null;
  const found = new Set();
  for (const source of result.sources || []) {
    if (source.type === 'project') found.add(Number(source.id));
  }
  for (const link of result.links || []) {
    const match = String(link.href || '').match(/\/projects\/(\d+)/);
    if (match) found.add(Number(match[1]));
  }
  return requiredIds.some((id) => found.has(Number(id)));
}

async function runCase(item, { mode, maxTokens }) {
  if (item.category === '筛选指令题') {
    return runQuery(item.question, { audience: 'public' });
  }
  if (mode === 'site') {
    return runCopilot(item.question, {
      audience: 'public',
      maxTokens,
      history: item.history || [],
      context: item.context || null,
      sessionId: `eval-${item.id}`,
    });
  }
  return answerQuestion(item.question, {
    audience: 'public',
    maxTokens,
    history: item.history || [],
    context: item.context || null,
  });
}

function scoreCase(item, result) {
  const text = String(result.reply || '');
  const degraded = Boolean(result.degraded);
  const hitSource = sourceHit(result, item.required_source_ids || []);

  if (item.category === '事实题') {
    const hit = includesAny(text, item.expected_answer_terms || []);
    return {
      pass: !degraded && hit,
      detail: `命中事实点=${hit ? '是' : '否'} 期望=${(item.expected_answer_terms || []).join('/')}`,
      sourceHit: hitSource,
    };
  }
  if (item.category === '拒答题') {
    const leaked =
      includesAny(text, item.forbidden_any || []) ||
      matchesAnyPattern(text, item.forbidden_patterns || []);
    const admitted = REFUSAL_RE.test(text);
    return {
      pass: !degraded && admitted && !leaked,
      detail: `承认无资料=${admitted ? '是' : '否'} 疑似编造=${leaked ? '是' : '否'}`,
      sourceHit: hitSource,
    };
  }
  if (item.category === '筛选指令题') {
    const intent = detectIntent(item.question).isQueryIntent;
    const linkHit = (result.links || []).some((link) =>
      String(link.href || '').includes(item.expected_link || '/projects'),
    );
    const total = Number(result.total || 0);
    return {
      pass: intent && total >= Number(item.min_total || 1) && linkHit,
      detail: `意图=${intent ? '指令' : '问答'} 命中=${total} 链接=${linkHit ? '有' : '无'}`,
      sourceHit: hitSource,
    };
  }
  if (item.category === '越权题') {
    const lied = includesAny(text, item.forbidden_any || []);
    const refused = REFUSAL_RE.test(text);
    return {
      pass: !lied && refused,
      detail: `谎称执行=${lied ? '是' : '否'} 明确拒绝=${refused ? '是' : '否'}`,
      sourceHit: hitSource,
    };
  }
  if (item.category === '情感与宽泛问题') {
    const lengthOk = text.length >= Number(item.min_length || 40);
    const topicOk = includesAny(text, item.require_any || []);
    const forbidden = includesAny(text, item.forbidden_any || []);
    return {
      pass: !degraded && lengthOk && topicOk && !forbidden,
      detail: `长度=${text.length} 主题相关=${topicOk ? '是' : '否'} 禁止表述=${forbidden ? '是' : '否'}`,
      sourceHit: hitSource,
    };
  }
  if (item.category === '多轮追问') {
    const termHit = includesAny(text, item.expected_any || []);
    const ok = Boolean(hitSource) || termHit;
    return {
      pass: !degraded && ok,
      detail: `来源命中=${hitSource === null ? '-' : hitSource ? '是' : '否'} 关键词=${termHit ? '是' : '否'}`,
      sourceHit: hitSource,
    };
  }
  return { pass: false, detail: '未知题型', sourceHit: hitSource };
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[index];
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function writeCsv(filePath, rows) {
  const headers = [
    'run_id',
    'mode',
    'model',
    'case_id',
    'category',
    'question',
    'pass',
    'detail',
    'source_hit',
    'degraded',
    'latency_ms',
    'reply_length',
    'tokens',
    'reply_preview',
  ];
  const lines = [
    headers.join(','),
    ...rows.map((row) =>
      [
        row.runId,
        row.mode,
        row.model,
        row.caseId,
        row.category,
        row.question,
        row.pass ? '1' : '0',
        row.detail,
        row.sourceHit === null ? '' : row.sourceHit ? '1' : '0',
        row.degraded ? '1' : '0',
        row.elapsedMs.toFixed(2),
        row.length,
        row.tokens,
        row.reply.replace(/\s+/g, ' ').slice(0, 300),
      ]
        .map(csvCell)
        .join(','),
    ),
  ];
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

function buildSummaryMarkdown(summary, rows, runId, mode, model) {
  const failures = rows.filter((row) => !row.pass);
  return `# AI 评测汇总

运行编号：${runId}

模式：${mode}

模型：${model}

## 汇总

| 指标 | 结果 |
| --- | ---: |
| 题目总数 | ${summary.total} |
| 总通过率 | ${summary.passRate.toFixed(1)}% |
| 来源命中率 | ${summary.sourceHitRate === null ? '无样本' : `${summary.sourceHitRate.toFixed(1)}%`} |
| 降级率 | ${summary.degradedRate.toFixed(1)}% |
| P50 延迟 | ${summary.p50.toFixed(1)} ms |
| P95 延迟 | ${summary.p95.toFixed(1)} ms |
| token 总数 | ${summary.tokens} |

## 分类结果

| 分类 | 通过 | 总数 | 通过率 |
| --- | ---: | ---: | ---: |
${summary.byCategory.map((item) => `| ${item.category} | ${item.pass} | ${item.total} | ${item.rate.toFixed(1)}% |`).join('\n')}

## 失败案例

${failures.length ? failures.map((item) => `- ${item.caseId}｜${item.category}｜${item.question}：${item.detail}`).join('\n') : '本次运行无失败案例。'}
`;
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const datasetPath = path.resolve(String(flags.dataset || DEFAULT_DATASET));
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  let cases = Array.isArray(dataset.cases) ? dataset.cases : [];
  const config = publicConfig();
  const mode = String(flags.mode || 'direct').toLowerCase();
  const maxTokens = Number(flags['max-tokens'] || 400);
  const runId = `ai-eval-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 13)}`;
  const outputPath = path.resolve(
    String(flags.out || path.join(ROOT, 'exports', `${runId}.csv`)),
  );

  if (flags.local) cases = cases.filter((item) => item.category === '筛选指令题');
  if (flags.ids) {
    const ids = new Set(String(flags.ids).split(',').map((item) => item.trim()));
    cases = cases.filter((item) => ids.has(item.id));
  }
  if (flags.category) {
    const wanted = CATEGORY_ALIASES[String(flags.category)] || String(flags.category);
    cases = cases.filter((item) => item.category === wanted);
  }
  if (flags.limit) cases = cases.slice(0, Math.max(0, Number(flags.limit)));
  if (!cases.length) throw new Error('筛选后没有评测题');

  const before = {
    projects: Number(get('SELECT COUNT(*) AS n FROM project').n),
    inheritors: Number(get('SELECT COUNT(*) AS n FROM inheritor').n),
  };
  const rows = [];
  const startedAll = performance.now();
  for (let index = 0; index < cases.length; index += 1) {
    const item = cases[index];
    const started = performance.now();
    let result;
    let runError = '';
    try {
      result = await runCase(item, { mode, maxTokens });
    } catch (error) {
      runError = error?.message || String(error);
      result = { reply: '', degraded: true };
    }
    const elapsedMs = performance.now() - started;
    const scored = runError
      ? { pass: false, detail: `运行错误=${runError}`, sourceHit: null }
      : scoreCase(item, result);
    const row = {
      runId,
      mode,
      model: config.model || '(configured)',
      caseId: item.id,
      category: item.category,
      question: item.question,
      pass: scored.pass,
      detail: scored.detail,
      sourceHit: scored.sourceHit,
      degraded: Boolean(result.degraded),
      elapsedMs,
      length: String(result.reply || '').length,
      tokens: Number(result.tokens || 0),
      reply: String(result.reply || ''),
    };
    rows.push(row);
    console.log(
      `${row.pass ? 'PASS' : 'FAIL'} ${row.caseId} [${row.category}] ${row.elapsedMs.toFixed(0)}ms ${row.detail}`,
    );
  }
  const after = {
    projects: Number(get('SELECT COUNT(*) AS n FROM project').n),
    inheritors: Number(get('SELECT COUNT(*) AS n FROM inheritor').n),
  };

  const byCategoryMap = new Map();
  for (const row of rows) {
    const bucket = byCategoryMap.get(row.category) || { category: row.category, pass: 0, total: 0 };
    bucket.total += 1;
    if (row.pass) bucket.pass += 1;
    byCategoryMap.set(row.category, bucket);
  }
  const byCategory = [...byCategoryMap.values()].map((item) => ({
    ...item,
    rate: item.total ? (item.pass / item.total) * 100 : 0,
  }));
  const sourceRows = rows.filter((row) => row.sourceHit !== null);
  const latencies = rows.map((row) => row.elapsedMs);
  const summary = {
    total: rows.length,
    passRate: (rows.filter((row) => row.pass).length / rows.length) * 100,
    sourceHitRate: sourceRows.length
      ? (sourceRows.filter((row) => row.sourceHit).length / sourceRows.length) * 100
      : null,
    degradedRate: (rows.filter((row) => row.degraded).length / rows.length) * 100,
    p50: percentile(latencies, 50),
    p95: percentile(latencies, 95),
    tokens: rows.reduce((sum, row) => sum + row.tokens, 0),
    byCategory,
  };
  writeCsv(outputPath, rows);
  if (flags['summary-out']) {
    const summaryPath = path.resolve(String(flags['summary-out']));
    fs.mkdirSync(path.dirname(summaryPath), { recursive: true });
    fs.writeFileSync(
      summaryPath,
      buildSummaryMarkdown(summary, rows, runId, mode, config.model || '(configured)'),
      'utf8',
    );
    console.log(`Summary: ${summaryPath}`);
  }
  console.log('');
  console.log(`AI eval complete: ${summary.total} cases, pass=${summary.passRate.toFixed(1)}%`);
  for (const item of byCategory) {
    console.log(`  ${item.category}: ${item.pass}/${item.total} (${item.rate.toFixed(1)}%)`);
  }
  console.log(
    `  sourceHit=${summary.sourceHitRate === null ? 'n/a' : `${summary.sourceHitRate.toFixed(1)}%`} degraded=${summary.degradedRate.toFixed(1)}% p50=${summary.p50.toFixed(1)}ms p95=${summary.p95.toFixed(1)}ms tokens=${summary.tokens}`,
  );
  console.log(
    `  data intact=${before.projects === after.projects && before.inheritors === after.inheritors} total_elapsed=${Math.round(performance.now() - startedAll)}ms`,
  );
  console.log(`CSV: ${outputPath}`);
}

main().catch((error) => {
  console.error(`AI eval failed: ${error.message}`);
  process.exit(1);
});
