#!/usr/bin/env node
/**
 * 生成附件与 3D 模型素材许可台账。
 *
 * 数据来源：站内公开只读接口 /api/public/projects 与 /api/public/projects/:id。
 * 本脚本不直接读取或修改 SQLite 数据库。
 *
 * 用法：
 *   node scripts/asset-license-ledger.js
 *   node scripts/asset-license-ledger.js --base=http://localhost:3000
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { MODELS } from '../src/model-assets.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const flags = {};
  for (const item of argv) {
    if (!item.startsWith('--')) continue;
    const [key, ...rest] = item.slice(2).split('=');
    flags[key] = rest.length ? rest.join('=') : true;
  }
  return flags;
}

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
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${url}`);
  }
  const payload = await response.json();
  if (!payload.ok) throw new Error(payload.error?.message || `API error: ${url}`);
  return payload.data;
}

async function mapLimit(items, limit, mapper) {
  const output = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      output[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return output;
}

function classifyAttachment(attachment) {
  const sourceKind = String(attachment.sourceKind || '').trim();
  const sourceUrl = String(attachment.sourceUrl || '').trim();
  const license = String(attachment.license || '').trim();
  const photographer = String(attachment.photographer || '').trim();
  const isSeedPlaceholder = /seed|占位|平台示例/i.test(sourceKind);
  const isPublicWeb = /公开网络|网络检索|教学演示/i.test(sourceKind);

  if (license && !isPublicWeb) {
    const nonCommercial = /(?:^|\s|-)NC(?:\s|-|$)|非商业|仅教学/i.test(license);
    return {
      license,
      photographer: photographer || '未记录',
      authorizedAt: '未记录',
      commercialOk: nonCommercial ? '否' : '待确认',
      riskLevel: nonCommercial ? '高' : '中',
      usageDecision: nonCommercial
        ? '许可含非商业限制；不得用于商业方案'
        : '需核对许可条款、署名和授权范围后再决定商业使用',
      evidenceStatus: sourceUrl ? '许可字段已记录，待核对原始许可页' : '许可字段已记录，来源链接缺失',
    };
  }

  if (isSeedPlaceholder) {
    return {
      license: '平台示例占位素材（未单独授权登记）',
      photographer: photographer || '平台生成/未记录',
      authorizedAt: '未记录',
      commercialOk: '待确认',
      riskLevel: '中',
      usageDecision: '可用于当前演示；商业发布前需确认素材来源和授权',
      evidenceStatus: '占位素材说明，缺少独立授权记录',
    };
  }

  if (isPublicWeb || /^https?:\/\//i.test(sourceUrl)) {
    return {
      license: license || '未确认（公开网络检索）',
      photographer: photographer || '未记录',
      authorizedAt: '未记录',
      commercialOk: '否',
      riskLevel: '高',
      usageDecision: '公开网络检索图片/音频，不得用于商业方案；正式提交前应替换或补授权',
      evidenceStatus: sourceUrl ? '有来源链接，但许可、摄影者和授权时间缺失' : '来源、许可、摄影者和授权时间均缺失',
    };
  }

  return {
    license: license || '未确认',
    photographer: photographer || '未记录',
    authorizedAt: '未记录',
    commercialOk: '否',
    riskLevel: '高',
    usageDecision: '权属未确认，不得用于商业方案',
    evidenceStatus: '缺少可追溯的来源与授权证据',
  };
}

function classifyModel(model) {
  const license = String(model.license || '').trim();
  const nonCommercial = /(?:^|\s|-)NC(?:\s|-|$)/i.test(license);
  return {
    license: license || '未确认',
    photographer: model.author || '未记录',
    authorizedAt: '未记录（以许可页为准）',
    commercialOk: nonCommercial ? '否' : '是（需署名）',
    riskLevel: nonCommercial ? '高' : '低',
    usageDecision: nonCommercial
      ? '许可含 NC 非商业限制；不得用于商业方案，仅可用于当前非商业展示'
      : '允许商业使用，但必须保留作者署名、许可名称和来源链接',
    evidenceStatus:
      model.author && model.sourceUrl && model.licenseUrl
        ? '作者、许可、许可地址和来源页完整'
        : '模型元数据不完整，需补齐',
  };
}

function buildMarkdown(snapshot, modelRows) {
  const { generatedAt, attachments, models, platformAttachments, excludedAttachments, summary } =
    snapshot;
  const modelRestrictions = modelRows.filter((row) => row.commercial_ok === '否');
  const modelRestrictionLines = modelRestrictions.length
    ? modelRestrictions
        .map(
          (row) =>
            `- \`${row.record_id}\` ${row.title}（项目 #${row.project_id} ${row.project_name}）：${row.license}，商业使用：${row.commercial_ok}。`,
        )
        .join('\n')
    : '- 无';

  return `# 附件与三维模型素材许可台账

生成日期：${generatedAt}

本报告由 \`scripts/asset-license-ledger.js\` 通过站内公开只读接口生成，不直接读取或修改数据库。完整逐条台账见 \`docs/reports/asset-license-ledger.csv\`。

## 汇总

| 记录类型 | 数量 |
| --- | ---: |
| 公开项目附件 | ${attachments} |
| 三维模型 | ${models} |
| 本台账合计 | ${attachments + models} |
| 平台附件总数 | ${platformAttachments} |
| 公开接口未返回的附件 | ${excludedAttachments} |

平台附件总数与公开项目附件数的差额为 ${excludedAttachments} 件，主要是未发布机构图片及草稿项目附件；这些文件未通过公开接口返回，需由管理员在授权范围内另行导出后补入台账。

## 站内附件许可风险

| 判定 | 数量 | 比例 |
| --- | ---: | ---: |
| 不得商业使用（\`commercial_ok=否\`） | ${summary.attachmentsNoCommercial} | ${summary.attachmentsNoCommercialPct} |
| 商业使用待确认（\`commercial_ok=待确认\`） | ${summary.attachmentsPendingCommercial} | ${summary.attachmentsPendingCommercialPct} |
| 明确允许商业使用（\`commercial_ok=是\`） | ${summary.attachmentsCommercialYes} | ${summary.attachmentsCommercialYesPct} |

## 三维模型许可分布

${Object.entries(summary.modelLicenses)
  .map(([license, count]) => `- ${license}：${count}`)
  .join('\n')}

### 含非商业限制的模型

${modelRestrictionLines}

## 使用规则

1. 公开网络检索图片/音频在未补齐许可、摄影者和授权时间前，均标记为 \`commercial_ok=否\`，不得用于商业方案。
2. 2 个 CC BY-NC 4.0 模型和 1 个 CC BY-NC-SA 4.0 模型均标记为不得用于商业方案。
3. CC BY 4.0 模型可在保留作者署名、许可名称和来源链接的前提下用于商业展示。
4. 当前台账是风险清单，不代表已取得图片、音频或模型的商业授权。
`;
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const base = String(flags.base || 'http://localhost:3000').replace(/\/+$/, '');
  const outDir = path.resolve(String(flags['out-dir'] || path.join(ROOT, 'docs', 'reports')));

  const home = await fetchJson(`${base}/api/public/home`);
  const platformAttachments = Number(home.stats?.attachments || 0);
  const firstPage = await fetchJson(`${base}/api/public/projects?pageSize=60&page=1`);
  const projects = [...firstPage.items];
  for (let page = 2; page <= Number(firstPage.totalPages || 1); page += 1) {
    const next = await fetchJson(`${base}/api/public/projects?pageSize=60&page=${page}`);
    projects.push(...next.items);
  }

  const details = await mapLimit(projects, 8, async (project) => {
    const detail = await fetchJson(`${base}/api/public/projects/${project.id}`);
    return { project: detail.project, attachments: detail.attachments || [] };
  });

  const attachmentRows = details.flatMap(({ project, attachments }) =>
    attachments.map((attachment) => {
      const decision = classifyAttachment(attachment);
      return {
        record_type: 'attachment',
        record_id: `attachment:${attachment.id}`,
        project_id: project.id,
        project_name: project.name,
        asset_kind: attachment.kind || '',
        title: attachment.title || attachment.fileName || '',
        asset_url: attachment.url || '',
        external_url: attachment.externalUrl || '',
        source_url: attachment.sourceUrl || '',
        source_kind: attachment.sourceKind || '未记录',
        creator: decision.photographer,
        license: decision.license,
        photographer: decision.photographer,
        authorized_at: decision.authorizedAt,
        commercial_ok: decision.commercialOk,
        risk_level: decision.riskLevel,
        usage_decision: decision.usageDecision,
        evidence_status: decision.evidenceStatus,
      };
    }),
  );

  const projectNames = new Map(projects.map((project) => [Number(project.id), project.name]));
  const modelRows = MODELS.map((model) => {
    const decision = classifyModel(model);
    return {
      record_type: 'model3d',
      record_id: model.id,
      project_id: Number(model.projectId),
      project_name: projectNames.get(Number(model.projectId)) || '',
      asset_kind: '3d-model',
      title: model.title,
      asset_url: model.file,
      external_url: '',
      source_url: model.sourceUrl || '',
      source_kind: 'Sketchfab 三维模型',
      creator: model.author || '',
      license: decision.license,
      photographer: decision.photographer,
      authorized_at: decision.authorizedAt,
      commercial_ok: decision.commercialOk,
      risk_level: decision.riskLevel,
      usage_decision: decision.usageDecision,
      evidence_status: decision.evidenceStatus,
    };
  });

  const rows = [...attachmentRows, ...modelRows];
  const headers = [
    'record_type',
    'record_id',
    'project_id',
    'project_name',
    'asset_kind',
    'title',
    'asset_url',
    'external_url',
    'source_url',
    'source_kind',
    'creator',
    'license',
    'photographer',
    'authorized_at',
    'commercial_ok',
    'risk_level',
    'usage_decision',
    'evidence_status',
  ];

  const pct = (value, total) =>
    total ? `${((value / total) * 100).toFixed(1)}%` : '0.0%';
  const attachmentNoCommercial = attachmentRows.filter(
    (row) => row.commercial_ok === '否',
  ).length;
  const attachmentPending = attachmentRows.filter(
    (row) => row.commercial_ok === '待确认',
  ).length;
  const attachmentYes = attachmentRows.filter(
    (row) => String(row.commercial_ok).startsWith('是'),
  ).length;
  const modelLicenses = {};
  for (const row of modelRows) {
    modelLicenses[row.license] = (modelLicenses[row.license] || 0) + 1;
  }

  const snapshot = {
    generatedAt: new Date().toISOString().slice(0, 10),
    attachments: attachmentRows.length,
    models: modelRows.length,
    platformAttachments,
    excludedAttachments: Math.max(0, platformAttachments - attachmentRows.length),
    summary: {
      attachmentsNoCommercial: attachmentNoCommercial,
      attachmentsNoCommercialPct: pct(attachmentNoCommercial, attachmentRows.length),
      attachmentsPendingCommercial: attachmentPending,
      attachmentsPendingCommercialPct: pct(attachmentPending, attachmentRows.length),
      attachmentsCommercialYes: attachmentYes,
      attachmentsCommercialYesPct: pct(attachmentYes, attachmentRows.length),
      modelLicenses,
    },
  };

  fs.mkdirSync(outDir, { recursive: true });
  const csvPath = path.join(outDir, 'asset-license-ledger.csv');
  const markdownPath = path.join(outDir, 'asset-license-ledger.md');
  writeCsv(csvPath, headers, rows);
  fs.writeFileSync(markdownPath, buildMarkdown(snapshot, modelRows), 'utf8');

  console.log(`Ledger written: ${csvPath}`);
  console.log(`Summary: ${markdownPath}`);
  console.log(
    JSON.stringify({
      attachments: attachmentRows.length,
      models: modelRows.length,
      platformAttachments,
      excludedAttachments: Math.max(0, platformAttachments - attachmentRows.length),
      noCommercial: attachmentNoCommercial,
      pendingCommercial: attachmentPending,
      commercialYes: attachmentYes,
    }),
  );
}

main().catch((error) => {
  console.error(`Asset ledger failed: ${error.message}`);
  process.exit(1);
});
